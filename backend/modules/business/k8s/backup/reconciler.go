package backup

import (
	"context"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/logging"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"go.uber.org/zap"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"

	"gorm.io/gorm"
)

// Reconciler synchronizes Velero backup/restore/schedule state from the cluster CRDs.
type Reconciler struct {
	db             *gorm.DB
	clusterService *cluster.ClusterService
	interval       time.Duration
	stopCh         chan struct{}
	stopOnce       sync.Once
	// veleroClientFor overrides cluster-derived client construction in tests.
	veleroClientFor func(context.Context, uint64, uint64) (*VeleroClient, error)
}

// NewReconciler creates a reconciler
func NewReconciler(db *gorm.DB, clusterService *cluster.ClusterService, interval time.Duration) *Reconciler {
	return &Reconciler{
		db:             db,
		clusterService: clusterService,
		interval:       interval,
		stopCh:         make(chan struct{}),
	}
}

// Start begins the reconciliation loop
func (r *Reconciler) Start(ctx context.Context) {
	ticker := time.NewTicker(r.interval)
	defer ticker.Stop()

	logging.Info("Velero reconciler started", zap.Duration("interval", r.interval))

	for {
		select {
		case <-ctx.Done():
			logging.Info("Velero reconciler stopped")
			return
		case <-r.stopCh:
			logging.Info("Velero reconciler stopped")
			return
		case <-ticker.C:
			if err := r.reconcile(ctx); err != nil {
				logging.Error("velero reconciliation failed", zap.Error(err))
			}
		}
	}
}

// Stop stops the reconciler
func (r *Reconciler) Stop() {
	r.stopOnce.Do(func() { close(r.stopCh) })
}

// veleroClient builds a Velero client for a cluster. The durable row's tenant
// is rebound explicitly so a corrupted or reassigned cluster id cannot cross
// the tenant boundary from the background loop.
func (r *Reconciler) veleroClient(ctx context.Context, tenantID, clusterID uint64) (*VeleroClient, error) {
	if r.veleroClientFor != nil {
		return r.veleroClientFor(ctx, tenantID, clusterID)
	}
	clusterSvc := r.clusterService.WithTenantContext(&tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti})
	clientset, err := clusterSvc.GetClientsetWithContext(ctx, clusterID, nil)
	if err != nil {
		return nil, err
	}
	dynamicClient, err := clusterSvc.GetDynamicClient(clusterID, nil)
	if err != nil {
		return nil, err
	}
	return NewVeleroClient(clientset, dynamicClient), nil
}

// reconcile synchronizes all Velero states
func (r *Reconciler) reconcile(ctx context.Context) error {
	if err := r.reconcileBackups(ctx); err != nil {
		logging.Error("backup reconciliation failed", zap.Error(err))
	}
	if err := r.reconcileRestores(ctx); err != nil {
		logging.Error("restore reconciliation failed", zap.Error(err))
	}
	if err := r.reconcileSchedules(ctx); err != nil {
		logging.Error("schedule reconciliation failed", zap.Error(err))
	}
	return nil
}

// reconcileBackups synchronizes backup states
func (r *Reconciler) reconcileBackups(ctx context.Context) error {
	var backups []VeleroBackup
	if err := r.db.Where("status IN ?", []string{StatusNew, StatusInProgress}).Find(&backups).Error; err != nil {
		return err
	}
	for i := range backups {
		if err := r.reconcileBackup(ctx, &backups[i]); err != nil {
			logging.Error("backup reconciliation failed",
				zap.String("backup", backups[i].Name), zap.Error(err))
		}
	}
	return nil
}

// reconcileBackup synchronizes one backup state from its Velero Backup CRD.
func (r *Reconciler) reconcileBackup(ctx context.Context, backup *VeleroBackup) error {
	vc, err := r.veleroClient(ctx, backup.TenantID, backup.ClusterID)
	if err != nil {
		return err
	}
	obj, err := vc.GetBackup(ctx, backup.Name)
	if err != nil {
		if apierrors.IsNotFound(err) {
			// The CRD no longer exists; reflect that in the local record.
			return r.db.Model(backup).Update("status", StatusFailed).Error
		}
		return err
	}

	status, ok := nestedMap(obj.Object, "status")
	if !ok {
		return nil // status not populated yet; wait for the next tick
	}

	updates := map[string]interface{}{}
	if phase := nestedString(status, "phase"); phase != "" {
		updates["phase"] = phase
		updates["status"] = mapVeleroPhase(phase)
	}
	if v, ok := nestedInt64(status, "errors"); ok {
		updates["errors"] = v
	}
	if v, ok := nestedInt64(status, "warnings"); ok {
		updates["warnings"] = v
	}
	if v, ok := nestedInt64(status, "volumeSnapshotsAttempted"); ok {
		updates["volume_snapshots_count"] = v
	}
	if v, ok := nestedInt64(status, "backupItemOperationsAttempted"); ok {
		updates["backup_size"] = v
	}
	if ts, ok := statusTimestamp(status, "startTimestamp"); ok {
		updates["start_time"] = ts
	}
	if ts, ok := statusTimestamp(status, "completionTimestamp"); ok {
		updates["completion_time"] = ts
	}
	if ts, ok := statusTimestamp(status, "expiration"); ok {
		updates["expiration"] = ts
	}

	if len(updates) == 0 {
		return nil
	}
	return r.db.Model(backup).Updates(updates).Error
}

// reconcileRestores synchronizes restore states
func (r *Reconciler) reconcileRestores(ctx context.Context) error {
	var restores []VeleroRestore
	if err := r.db.Where("status IN ?", []string{StatusNew, StatusInProgress}).Find(&restores).Error; err != nil {
		return err
	}
	for i := range restores {
		if err := r.reconcileRestore(ctx, &restores[i]); err != nil {
			logging.Error("restore reconciliation failed",
				zap.String("restore", restores[i].Name), zap.Error(err))
		}
	}
	return nil
}

// reconcileRestore synchronizes one restore state from its Velero Restore CRD.
func (r *Reconciler) reconcileRestore(ctx context.Context, restore *VeleroRestore) error {
	vc, err := r.veleroClient(ctx, restore.TenantID, restore.ClusterID)
	if err != nil {
		return err
	}
	obj, err := vc.GetRestore(ctx, restore.Name)
	if err != nil {
		if apierrors.IsNotFound(err) {
			return r.db.Model(restore).Update("status", StatusFailed).Error
		}
		return err
	}

	status, ok := nestedMap(obj.Object, "status")
	if !ok {
		return nil
	}

	updates := map[string]interface{}{}
	if phase := nestedString(status, "phase"); phase != "" {
		updates["phase"] = phase
		updates["status"] = mapVeleroPhase(phase)
	}
	if v, ok := nestedInt64(status, "errors"); ok {
		updates["errors"] = v
	}
	if v, ok := nestedInt64(status, "warnings"); ok {
		updates["warnings"] = v
	}
	if ts, ok := statusTimestamp(status, "startTimestamp"); ok {
		updates["start_time"] = ts
	}
	if ts, ok := statusTimestamp(status, "completionTimestamp"); ok {
		updates["completion_time"] = ts
	}

	if len(updates) == 0 {
		return nil
	}
	return r.db.Model(restore).Updates(updates).Error
}

// reconcileSchedules synchronizes schedule phase and last/next backup times.
//
// shortcut: full-table scan every tick; upgrade to a bounded/updated_at filter
// when one tenant's schedule count grows large.
func (r *Reconciler) reconcileSchedules(ctx context.Context) error {
	var schedules []VeleroSchedule
	if err := r.db.Find(&schedules).Error; err != nil {
		return err
	}
	for i := range schedules {
		if err := r.reconcileSchedule(ctx, &schedules[i]); err != nil {
			logging.Error("schedule reconciliation failed",
				zap.String("schedule", schedules[i].Name), zap.Error(err))
		}
	}
	return nil
}

// reconcileSchedule synchronizes one schedule state from its Velero Schedule CRD.
func (r *Reconciler) reconcileSchedule(ctx context.Context, schedule *VeleroSchedule) error {
	vc, err := r.veleroClient(ctx, schedule.TenantID, schedule.ClusterID)
	if err != nil {
		return err
	}
	obj, err := vc.GetSchedule(ctx, schedule.Name)
	if err != nil {
		if apierrors.IsNotFound(err) {
			return r.db.Model(schedule).Update("phase", StatusFailed).Error
		}
		return err
	}

	status, ok := nestedMap(obj.Object, "status")
	if !ok {
		return nil
	}

	updates := map[string]interface{}{}
	if phase := nestedString(status, "phase"); phase != "" {
		updates["phase"] = phase
	}
	if ts, ok := statusTimestamp(status, "lastBackup"); ok {
		updates["last_backup_time"] = ts
	}
	if ts, ok := statusTimestamp(status, "nextBackup"); ok {
		updates["next_backup_time"] = ts
	}
	if len(updates) == 0 {
		return nil
	}
	return r.db.Model(schedule).Updates(updates).Error
}

// CleanupExpiredBackups removes expired backup CRDs and local records.
func (r *Reconciler) CleanupExpiredBackups(ctx context.Context) error {
	var backups []VeleroBackup
	if err := r.db.Where("expiration IS NOT NULL AND expiration < ? AND status = ?",
		time.Now(), StatusCompleted).Find(&backups).Error; err != nil {
		return err
	}

	for i := range backups {
		backup := &backups[i]
		logging.Info("cleaning up expired backup",
			zap.String("backup", backup.Name),
			zap.Time("expiration", *backup.Expiration))

		vc, err := r.veleroClient(ctx, backup.TenantID, backup.ClusterID)
		if err == nil {
			_ = vc.DeleteBackup(ctx, backup.Name)
		}
		if err := r.db.Delete(backup).Error; err != nil {
			logging.Error("failed to delete expired backup",
				zap.String("backup", backup.Name), zap.Error(err))
		}
	}
	return nil
}

// BackgroundRuntime owns the Velero reconciler and expired-backup cleanup loops.
type BackgroundRuntime struct {
	db             *gorm.DB
	clusterService *cluster.ClusterService
	cancel         context.CancelFunc
	done           chan struct{}
	once           sync.Once
	startOnce      sync.Once
}

// NewBackgroundRuntime creates a runtime that starts only when Start is called.
func NewBackgroundRuntime(db *gorm.DB, clusterService *cluster.ClusterService) *BackgroundRuntime {
	return &BackgroundRuntime{db: db, clusterService: clusterService, done: make(chan struct{})}
}

// Start launches the Velero state reconciler and expired-backup cleanup bound
// to parent. Repeated calls are ignored.
func (r *BackgroundRuntime) Start(parent context.Context) {
	if r == nil {
		return
	}
	r.startOnce.Do(func() {
		if parent == nil {
			parent = context.Background()
		}
		ctx, cancel := context.WithCancel(parent)
		r.cancel = cancel
		go func() {
			defer close(r.done)
			reconciler := NewReconciler(r.db, r.clusterService, 60*time.Second)
			var wg sync.WaitGroup
			wg.Add(2)
			go func() {
				defer wg.Done()
				reconciler.Start(ctx)
			}()
			go func() {
				defer wg.Done()
				cleanupExpiredLoop(ctx, reconciler)
			}()
			wg.Wait()
		}()
	})
}

// StartBackground starts the Velero state reconciler and expired-backup
// cleanup bound to the supplied parent context. Callers must call Stop during
// shutdown; cancellation of parent also stops both loops.
func StartBackground(parent context.Context, db *gorm.DB, clusterService *cluster.ClusterService) *BackgroundRuntime {
	runtime := NewBackgroundRuntime(db, clusterService)
	runtime.Start(parent)
	return runtime
}

func cleanupExpiredLoop(ctx context.Context, reconciler *Reconciler) {
	ticker := time.NewTicker(1 * time.Hour)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := reconciler.CleanupExpiredBackups(ctx); err != nil {
				logging.Error("cleanup expired backups failed", zap.Error(err))
			}
		}
	}
}

// Stop cancels both loops and waits for them to exit, bounded by ctx.
func (r *BackgroundRuntime) Stop(ctx context.Context) error {
	if r == nil {
		return nil
	}
	r.once.Do(func() {
		if r.cancel != nil {
			r.cancel()
		}
	})
	if ctx == nil {
		ctx = context.Background()
	}
	select {
	case <-r.done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// mapVeleroPhase maps a Velero CRD phase to the local status vocabulary.
func mapVeleroPhase(phase string) string {
	switch phase {
	case "New":
		return StatusNew
	case "InProgress", "Deleting":
		return StatusInProgress
	case StatusCompleted:
		return StatusCompleted
	default: // Failed, PartiallyFailed, anything else
		return StatusFailed
	}
}

func nestedMap(obj map[string]interface{}, key string) (map[string]interface{}, bool) {
	value, found, err := unstructured.NestedMap(obj, key)
	return value, found && err == nil
}

func nestedString(obj map[string]interface{}, key string) string {
	value, found, err := unstructured.NestedString(obj, key)
	if err != nil || !found {
		return ""
	}
	return value
}

func nestedInt64(obj map[string]interface{}, key string) (int64, bool) {
	value, found, err := unstructured.NestedInt64(obj, key)
	return value, found && err == nil
}

// statusTimestamp reads an RFC3339 timestamp field from a Velero CRD status.
func statusTimestamp(status map[string]interface{}, key string) (time.Time, bool) {
	ts := nestedString(status, key)
	if ts == "" {
		return time.Time{}, false
	}
	parsed, err := time.Parse(time.RFC3339, ts)
	if err != nil {
		return time.Time{}, false
	}
	return parsed, true
}
