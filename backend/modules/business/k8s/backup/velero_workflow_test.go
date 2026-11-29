package backup

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/datatypes"
	"gorm.io/gorm"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/client-go/dynamic"
	dynamicfake "k8s.io/client-go/dynamic/fake"
	k8sfake "k8s.io/client-go/kubernetes/fake"
	k8stesting "k8s.io/client-go/testing"
)

func fakeVeleroClient(dynamicClient dynamic.Interface) *VeleroClient {
	return NewVeleroClient(k8sfake.NewSimpleClientset(), dynamicClient)
}

func waitFor(t *testing.T, what string, check func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if check() {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func backupStatus(db *gorm.DB, id uint64) string {
	var row VeleroBackup
	if err := db.First(&row, id).Error; err != nil {
		return ""
	}
	return row.Status
}

func restoreStatus(db *gorm.DB, id uint64) string {
	var row VeleroRestore
	if err := db.First(&row, id).Error; err != nil {
		return ""
	}
	return row.Status
}

func schedulePhase(db *gorm.DB, id uint64) string {
	var row VeleroSchedule
	if err := db.First(&row, id).Error; err != nil {
		return ""
	}
	return row.Phase
}

// TestVeleroWorkflowProviderChains drives backup, restore and schedule
// creation through the real Velero CRD client (K8s API stubbed) and checks the
// durable status the UI reads, including provider and deadline failures.
func TestVeleroWorkflowProviderChains(t *testing.T) {
	db := testmysql.Open(t)
	if db == nil {
		return
	}
	if err := db.AutoMigrate(&VeleroBackup{}, &VeleroSchedule{}, &VeleroRestore{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()
	svc := NewBackupService(db, nil, nil).WithTenantContext(backupMultiTenant(11))

	// Success path: every chain reaches the provider and the row records it.
	dynamicClient := dynamicfake.NewSimpleDynamicClient(runtime.NewScheme())
	svc.veleroClientFor = func(context.Context, uint64, *common.DataScopeReq) (*VeleroClient, error) {
		return fakeVeleroClient(dynamicClient), nil
	}

	backup, err := svc.CreateBackup(ctx, CreateBackupRequest{
		Name: "chain-backup", ClusterID: 1, BackupType: BackupTypeFull, IncludePVs: true, TTL: 24,
	}, nil, "1")
	if err != nil {
		t.Fatalf("create backup: %v", err)
	}
	waitFor(t, "backup CRD", func() bool {
		_, err := dynamicClient.Resource(backupGVR).Namespace(veleroNamespace).Get(ctx, "chain-backup", metav1.GetOptions{})
		return err == nil
	})
	obj, err := dynamicClient.Resource(backupGVR).Namespace(veleroNamespace).Get(ctx, "chain-backup", metav1.GetOptions{})
	if err != nil {
		t.Fatalf("read backup CRD: %v", err)
	}
	if ttl, _, _ := unstructured.NestedString(obj.Object, "spec", "ttl"); ttl != "24h" {
		t.Fatalf("backup CRD ttl = %q", ttl)
	}
	if got := backupStatus(db, backup.ID); got != StatusNew {
		t.Fatalf("backup status after provider create = %s", got)
	}

	schedule, err := svc.CreateSchedule(ctx, CreateScheduleRequest{
		Name: "chain-schedule", ClusterID: 1, CronExpression: "0 2 * * *", Enabled: true,
		BackupTemplate: CreateBackupRequest{BackupType: BackupTypeFull},
	}, nil, "1")
	if err != nil {
		t.Fatalf("create schedule: %v", err)
	}
	waitFor(t, "schedule CRD", func() bool {
		_, err := dynamicClient.Resource(scheduleGVR).Namespace(veleroNamespace).Get(ctx, "chain-schedule", metav1.GetOptions{})
		return err == nil
	})
	if got := schedulePhase(db, schedule.ID); got != "" {
		t.Fatalf("schedule phase after provider create = %s", got)
	}

	// Pause/resume must reach the provider; the DB follows only on success.
	if err := svc.PauseSchedule(schedule.ID); err != nil {
		t.Fatalf("pause schedule: %v", err)
	}
	paused, err := dynamicClient.Resource(scheduleGVR).Namespace(veleroNamespace).Get(ctx, "chain-schedule", metav1.GetOptions{})
	if err != nil {
		t.Fatalf("read paused CRD: %v", err)
	}
	if suspend, found, _ := unstructured.NestedBool(paused.Object, "spec", "suspend"); !found || !suspend {
		t.Fatal("pause did not suspend the schedule CRD")
	}
	if err := svc.ResumeSchedule(schedule.ID); err != nil {
		t.Fatalf("resume schedule: %v", err)
	}
	resumed, err := dynamicClient.Resource(scheduleGVR).Namespace(veleroNamespace).Get(ctx, "chain-schedule", metav1.GetOptions{})
	if err != nil {
		t.Fatalf("read resumed CRD: %v", err)
	}
	if suspend, _, _ := unstructured.NestedBool(resumed.Object, "spec", "suspend"); suspend {
		t.Fatal("resume did not clear the schedule CRD suspend flag")
	}

	restore, err := svc.CreateRestore(ctx, CreateRestoreRequest{
		Name: "chain-restore", ClusterID: 1, BackupName: "chain-backup", RestorePVs: true,
	}, nil, "1")
	if err != nil {
		t.Fatalf("create restore: %v", err)
	}
	waitFor(t, "restore CRD", func() bool {
		_, err := dynamicClient.Resource(restoreGVR).Namespace(veleroNamespace).Get(ctx, "chain-restore", metav1.GetOptions{})
		return err == nil
	})
	if got := restoreStatus(db, restore.ID); got != StatusNew {
		t.Fatalf("restore status after provider create = %s", got)
	}

	// Failure path: provider errors mark the row failed instead of success.
	failing := dynamicfake.NewSimpleDynamicClient(runtime.NewScheme())
	failing.PrependReactor("create", "*", func(k8stesting.Action) (bool, runtime.Object, error) {
		return true, nil, apierrors.NewInternalError(errors.New("provider unavailable"))
	})
	svc.veleroClientFor = func(context.Context, uint64, *common.DataScopeReq) (*VeleroClient, error) {
		return fakeVeleroClient(failing), nil
	}

	failedBackup, err := svc.CreateBackup(ctx, CreateBackupRequest{Name: "failed-backup", ClusterID: 1, BackupType: BackupTypeFull}, nil, "1")
	if err != nil {
		t.Fatalf("create failed backup: %v", err)
	}
	waitFor(t, "failed backup status", func() bool { return backupStatus(db, failedBackup.ID) == StatusFailed })

	failedSchedule, err := svc.CreateSchedule(ctx, CreateScheduleRequest{
		Name: "failed-schedule", ClusterID: 1, CronExpression: "0 2 * * *",
		BackupTemplate: CreateBackupRequest{BackupType: BackupTypeFull},
	}, nil, "1")
	if err != nil {
		t.Fatalf("create failed schedule: %v", err)
	}
	waitFor(t, "failed schedule phase", func() bool { return schedulePhase(db, failedSchedule.ID) == StatusFailed })

	failedRestore, err := svc.CreateRestore(ctx, CreateRestoreRequest{
		Name: "failed-restore", ClusterID: 1, BackupName: "chain-backup",
	}, nil, "1")
	if err != nil {
		t.Fatalf("create failed restore: %v", err)
	}
	waitFor(t, "failed restore status", func() bool { return restoreStatus(db, failedRestore.ID) == StatusFailed })

	// A failed pause must leave the registry's enabled flag untouched.
	rejectUpdate := dynamicfake.NewSimpleDynamicClient(runtime.NewScheme(), &unstructured.Unstructured{Object: map[string]interface{}{
		"apiVersion": veleroAPIVersion,
		"kind":       "Schedule",
		"metadata":   map[string]interface{}{"name": "chain-schedule", "namespace": veleroNamespace},
		"spec":       map[string]interface{}{"schedule": "0 2 * * *"},
	}})
	rejectUpdate.PrependReactor("update", "schedules", func(k8stesting.Action) (bool, runtime.Object, error) {
		return true, nil, apierrors.NewInternalError(errors.New("provider unavailable"))
	})
	svc.veleroClientFor = func(context.Context, uint64, *common.DataScopeReq) (*VeleroClient, error) {
		return fakeVeleroClient(rejectUpdate), nil
	}
	if err := svc.PauseSchedule(schedule.ID); err == nil {
		t.Fatal("provider pause failure was reported as success")
	}
	var afterFailedPause VeleroSchedule
	if err := db.First(&afterFailedPause, schedule.ID).Error; err != nil {
		t.Fatalf("reload schedule: %v", err)
	}
	if !afterFailedPause.Enabled {
		t.Fatal("failed pause changed the registry enabled flag")
	}

	// Deadline classification: a timeout is an error, never a silent success.
	timeoutClient := dynamicfake.NewSimpleDynamicClient(runtime.NewScheme())
	timeoutClient.PrependReactor("create", "*", func(k8stesting.Action) (bool, runtime.Object, error) {
		return true, nil, context.DeadlineExceeded
	})
	svc.veleroClientFor = func(context.Context, uint64, *common.DataScopeReq) (*VeleroClient, error) {
		return fakeVeleroClient(timeoutClient), nil
	}
	if err := svc.createBackupCRD(ctx, CreateBackupRequest{Name: "timeout-backup", ClusterID: 1}, nil); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("deadline error not propagated: %v", err)
	}
}

// TestVeleroReconcilerSyncsProviderState covers phase mapping, schedule status
// population, provider-error retention and the background tenant boundary.
func TestVeleroReconcilerSyncsProviderState(t *testing.T) {
	db := testmysql.Open(t)
	if db == nil {
		return
	}
	if err := db.AutoMigrate(&VeleroBackup{}, &VeleroSchedule{}, &VeleroRestore{}, &cluster.Cluster{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()

	rows := []VeleroBackup{
		{TenantID: 11, Name: "b-done", ClusterID: 7, BackupType: BackupTypeFull, TTL: 1, IncludePVs: true, Status: StatusInProgress},
		{TenantID: 11, Name: "b-partial", ClusterID: 7, BackupType: BackupTypeFull, TTL: 1, IncludePVs: true, Status: StatusNew},
		{TenantID: 11, Name: "b-missing", ClusterID: 7, BackupType: BackupTypeFull, TTL: 1, IncludePVs: true, Status: StatusNew},
		{TenantID: 11, Name: "b-provider-error", ClusterID: 7, BackupType: BackupTypeFull, TTL: 1, IncludePVs: true, Status: StatusNew},
	}
	for i := range rows {
		if err := db.Create(&rows[i]).Error; err != nil {
			t.Fatalf("seed backup: %v", err)
		}
	}
	schedules := []VeleroSchedule{
		{TenantID: 11, Name: "s-synced", ClusterID: 7, CronExpression: "0 2 * * *", Enabled: true, BackupTemplate: datatypes.JSON([]byte("{}"))},
		{TenantID: 11, Name: "s-missing", ClusterID: 7, CronExpression: "0 2 * * *", Enabled: true, BackupTemplate: datatypes.JSON([]byte("{}"))},
	}
	for i := range schedules {
		if err := db.Create(&schedules[i]).Error; err != nil {
			t.Fatalf("seed schedule: %v", err)
		}
	}

	backupObj := func(name, phase string) *unstructured.Unstructured {
		return &unstructured.Unstructured{Object: map[string]interface{}{
			"apiVersion": veleroAPIVersion,
			"kind":       "Backup",
			"metadata":   map[string]interface{}{"name": name, "namespace": veleroNamespace},
			"status":     map[string]interface{}{"phase": phase},
		}}
	}
	syncedSchedule := &unstructured.Unstructured{Object: map[string]interface{}{
		"apiVersion": veleroAPIVersion,
		"kind":       "Schedule",
		"metadata":   map[string]interface{}{"name": "s-synced", "namespace": veleroNamespace},
		"status": map[string]interface{}{
			"phase":      "Enabled",
			"lastBackup": "2026-11-27T10:00:00Z",
			"nextBackup": "2026-11-28T10:00:00Z",
		},
	}}
	dynamicClient := dynamicfake.NewSimpleDynamicClient(runtime.NewScheme(),
		backupObj("b-done", "Completed"),
		backupObj("b-partial", "PartiallyFailed"),
		syncedSchedule,
	)
	dynamicClient.PrependReactor("get", "backups", func(action k8stesting.Action) (bool, runtime.Object, error) {
		if action.(k8stesting.GetAction).GetName() == "b-provider-error" {
			return true, nil, apierrors.NewInternalError(errors.New("boom"))
		}
		return false, nil, nil
	})

	reconciler := NewReconciler(db, nil, time.Minute)
	reconciler.veleroClientFor = func(context.Context, uint64, uint64) (*VeleroClient, error) {
		return fakeVeleroClient(dynamicClient), nil
	}
	if err := reconciler.reconcile(ctx); err != nil {
		t.Fatalf("reconcile: %v", err)
	}

	if got := backupStatus(db, rows[0].ID); got != StatusCompleted {
		t.Fatalf("b-done status = %s", got)
	}
	if got := backupStatus(db, rows[1].ID); got != StatusFailed {
		t.Fatalf("b-partial status = %s", got)
	}
	if got := backupStatus(db, rows[2].ID); got != StatusFailed {
		t.Fatalf("b-missing status = %s", got)
	}
	if got := backupStatus(db, rows[3].ID); got != StatusNew {
		t.Fatalf("provider error must not overwrite status, got = %s", got)
	}

	var synced VeleroSchedule
	if err := db.First(&synced, schedules[0].ID).Error; err != nil {
		t.Fatalf("reload schedule: %v", err)
	}
	if synced.Phase != "Enabled" || synced.LastBackupTime == nil || synced.NextBackupTime == nil {
		t.Fatalf("schedule status not synced: %+v", synced)
	}
	if !synced.LastBackupTime.Equal(time.Date(2026, 11, 27, 10, 0, 0, 0, time.UTC)) {
		t.Fatalf("schedule last backuptime = %s", synced.LastBackupTime)
	}
	if got := schedulePhase(db, schedules[1].ID); got != StatusFailed {
		t.Fatalf("missing schedule phase = %s", got)
	}

	// Background tenant boundary: a cluster owned by tenant 11 must not be
	// usable from a tenant 22 row, and a refused lookup must leave the row alone.
	foreign := cluster.Cluster{TenantID: 11, Code: "cluster-a", Name: "cluster-a", Environment: "test"}
	if err := db.Create(&foreign).Error; err != nil {
		t.Fatalf("seed cluster: %v", err)
	}
	cross := VeleroBackup{TenantID: 22, Name: "cross-tenant", ClusterID: foreign.ID, BackupType: BackupTypeFull, TTL: 1, IncludePVs: true, Status: StatusNew}
	if err := db.Create(&cross).Error; err != nil {
		t.Fatalf("seed cross-tenant backup: %v", err)
	}
	scopedReconciler := NewReconciler(db, cluster.NewClusterService(db), time.Minute)
	if err := scopedReconciler.reconcileBackup(ctx, &cross); err == nil {
		t.Fatal("cross-tenant cluster lookup was allowed")
	}
	if got := backupStatus(db, cross.ID); got != StatusNew {
		t.Fatalf("cross-tenant row changed to %s", got)
	}
}
