package filedist

import (
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func multiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader}
}

// TestFiledistTenantIsolationAcrossStorageAndTasks covers T14's dual-tenant
// contract for filedist: two tenants may reuse the same natural storage name,
// every read/write of storage, file and task rows stays inside the caller's
// tenant, and the task rows persist the creating tenant for the async worker.
func TestFiledistTenantIsolationAcrossStorageAndTasks(t *testing.T) {
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&FileStorage{}, &FileRecord{}, &DistributionTask{}, &DistributionTarget{}); err != nil {
		t.Fatal(err)
	}

	storageA := NewStorageService(db).WithTenantContext(multiTenant(11))
	storageB := NewStorageService(db).WithTenantContext(multiTenant(22))

	stA, err := storageA.CreateStorage(StorageDTO{Name: "shared", Type: "local", BasePath: t.TempDir()}, "a")
	if err != nil {
		t.Fatalf("tenant 11 storage: %v", err)
	}
	stB, err := storageB.CreateStorage(StorageDTO{Name: "shared", Type: "local", BasePath: t.TempDir()}, "b")
	if err != nil {
		t.Fatalf("tenant 22 reusing the same storage name: %v", err)
	}

	listA, err := storageA.ListStorages()
	if err != nil || listA.Total != 1 || listA.Items[0].ID != stA.ID {
		t.Fatalf("tenant 11 storage list = %+v, %v", listA, err)
	}
	if _, err := storageB.GetStorageByID(stA.ID); err == nil {
		t.Fatal("tenant 22 read tenant 11 storage")
	}

	now := time.Now()
	fileA := FileRecord{TenantID: 11, StorageID: stA.ID, Name: "a.txt", Path: "a.txt", Size: 1, UploadedAt: now}
	fileB := FileRecord{TenantID: 22, StorageID: stB.ID, Name: "b.txt", Path: "b.txt", Size: 1, UploadedAt: now}
	for _, file := range []*FileRecord{&fileA, &fileB} {
		if err := db.Create(file).Error; err != nil {
			t.Fatal(err)
		}
	}
	if _, err := storageB.GetFileByID(fileA.ID); err == nil {
		t.Fatal("tenant 22 read tenant 11 file")
	}
	if err := storageB.DeleteFile(fileA.ID); err == nil {
		t.Fatal("tenant 22 deleted tenant 11 file")
	}

	scheduled := now.Add(time.Hour)
	distA := NewDistributionService(db, storageA, NewTransferEngine(db, storageA, 1)).WithTenantContext(multiTenant(11))
	distB := NewDistributionService(db, storageB, NewTransferEngine(db, storageB, 1)).WithTenantContext(multiTenant(22))
	created, err := distA.CreateTask(DistributionTaskDTO{
		Name:        "pkg",
		FileID:      fileA.ID,
		ScheduledAt: &scheduled,
		Targets:     []TargetConfig{{Host: "127.0.0.1", TargetPath: "/tmp/a.txt", Username: "u", HostFingerprint: "SHA256:fixture"}},
	}, "a")
	if err != nil {
		t.Fatalf("tenant 11 task: %v", err)
	}

	var storedTask DistributionTask
	if err := db.First(&storedTask, created.ID).Error; err != nil {
		t.Fatal(err)
	}
	if storedTask.TenantID != 11 {
		t.Fatalf("task tenant_id = %d, want 11", storedTask.TenantID)
	}
	var storedTargets []DistributionTarget
	if err := db.Where("task_id = ?", created.ID).Find(&storedTargets).Error; err != nil {
		t.Fatal(err)
	}
	if len(storedTargets) != 1 || storedTargets[0].TenantID != 11 {
		t.Fatalf("target tenant stamp: %+v", storedTargets)
	}

	if _, err := distB.GetTaskByID(created.ID); err == nil {
		t.Fatal("tenant 22 read tenant 11 task")
	}
	if _, err := distB.GetTaskProgress(created.ID); err == nil {
		t.Fatal("tenant 22 read tenant 11 task progress")
	}
	// Cross-tenant target reads now fail closed instead of returning an empty list.
	if targets, err := distB.GetTaskTargets(created.ID); err == nil {
		t.Fatalf("tenant 22 read tenant 11 targets: %+v", targets)
	}
	if err := distB.CancelTask(created.ID); err == nil {
		t.Fatal("tenant 22 cancelled tenant 11 task")
	}
	if err := distB.DeleteTask(created.ID); err == nil {
		t.Fatal("tenant 22 deleted tenant 11 task")
	}

	listTasksA, err := distA.ListTasks(TaskListQuery{Page: 1, PageSize: 10})
	if err != nil || listTasksA.Total != 1 {
		t.Fatalf("tenant 11 task list = %+v, %v", listTasksA, err)
	}
	listTasksB, err := distB.ListTasks(TaskListQuery{Page: 1, PageSize: 10})
	if err != nil || listTasksB.Total != 0 {
		t.Fatalf("tenant 22 task list = %+v, %v", listTasksB, err)
	}
	if targets, err := distA.GetTaskTargets(created.ID); err != nil || len(targets) != 1 {
		t.Fatalf("tenant 11 task targets = %+v, %v", targets, err)
	}
	if err := distA.DeleteTask(created.ID); err != nil {
		t.Fatalf("tenant 11 delete own task: %v", err)
	}
}
