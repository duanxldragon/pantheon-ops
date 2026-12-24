package sync

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/logging"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"go.uber.org/zap"
	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// Unified Sync Center sentinel errors.
var (
	ErrSyncSourceNotFound    = errors.New("sync.source.not_found")
	ErrSyncSourceTypeInvalid = errors.New("sync.source.type_invalid")
	ErrSyncAdapterNotFound   = errors.New("sync.adapter.not_found")
	ErrSyncLeaseBusy         = errors.New("sync.lease.already_held")
	ErrSyncResourceNotFound  = errors.New("sync.resource.not_found")
	ErrSyncDriftNotFound     = errors.New("sync.drift.not_found")
)

const (
	defaultSyncPageSize = 20
	maxSyncPageSize     = 100
	defaultLeaseTTL     = 2 * time.Minute
	syncWhereID         = "id = ?"
	syncWhereSourceID   = "source_id = ?"
	syncWhereStatus     = "status = ?"
)

// EngineOptions configures SyncEngine background scheduling and lease behavior.
type EngineOptions struct {
	HolderID     string
	PollInterval time.Duration
	LeaseTTL     time.Duration
}

// SyncEngine is the Unified Resource Sync Center orchestrator coordinating
// distributed single-cluster leases, K8s skeleton discovery, VM/MySQL/Redis
// adapters, 3-tier ownership merging, 5-state lifecycle tracking, and lineage.
type SyncEngine struct { //nolint:revive // domain-prefixed exported type matching Sync Center module convention
	tenant.Scoper
	db            *gorm.DB
	rdb           *redis.Client
	clusterSvc    *cluster.ClusterService
	scopeReader   bizcap.BizScopeReader
	hostDiscovery bizcap.CMDBHostDiscoveryCapability
	leaseMgr      *LeaseManager
	holderID      string
	pollInterval  time.Duration
	leaseTTL      time.Duration

	adapterMu          sync.RWMutex
	adapters           map[string]DiscoveryAdapter
	vmAdapter          *VMProbeAdapter
	integrationEnabled func(string) bool

	lifeMu   sync.Mutex
	started  bool
	cancel   context.CancelFunc
	wg       sync.WaitGroup
	stopOnce sync.Once
}

// NewSyncEngine constructs a SyncEngine with default adapters for K8s, VM,
// MySQL, and Redis registered out of the box.
func NewSyncEngine(db *gorm.DB, rdb *redis.Client, clusterSvc *cluster.ClusterService, opts ...EngineOptions) *SyncEngine {
	var cfg EngineOptions
	if len(opts) > 0 {
		cfg = opts[0]
	}
	if strings.TrimSpace(cfg.HolderID) == "" {
		hostName, _ := os.Hostname()
		if hostName == "" {
			hostName = "pantheon-ops"
		}
		cfg.HolderID = fmt.Sprintf("%s-%d", hostName, os.Getpid())
	}
	if cfg.PollInterval <= 0 {
		cfg.PollInterval = 30 * time.Second
	}
	if cfg.LeaseTTL <= 0 {
		cfg.LeaseTTL = defaultLeaseTTL
	}

	eng := &SyncEngine{
		db:           db,
		rdb:          rdb,
		clusterSvc:   clusterSvc,
		leaseMgr:     NewLeaseManager(db, rdb),
		holderID:     cfg.HolderID,
		pollInterval: cfg.PollInterval,
		leaseTTL:     cfg.LeaseTTL,
		adapters:     make(map[string]DiscoveryAdapter),
	}
	eng.RegisterAdapter(NewK8sDiscoveryAdapter(clusterSvc, nil))
	vmAdapter := NewVMProbeAdapter(nil, VMProbeConfig{ReadSSHBanner: true}, nil)
	eng.vmAdapter = vmAdapter
	eng.RegisterAdapter(vmAdapter)
	eng.RegisterAdapter(NewMySQLDiscoveryAdapter(nil, 3*time.Second))
	eng.RegisterAdapter(NewRedisDiscoveryAdapter(nil, 3*time.Second))
	return eng
}

// SetHostDiscoveryCapability wires the CMDB host discovery provider used by
// the VM probe adapter and lineage matching.
func (e *SyncEngine) SetHostDiscoveryCapability(hosts bizcap.CMDBHostDiscoveryCapability) {
	if e == nil {
		return
	}
	e.hostDiscovery = hosts
	if e.vmAdapter != nil {
		e.vmAdapter.SetHostDiscoveryCapability(hosts)
	}
}

// SetIntegrationEnabledChecker installs the composition-root integration gate
// for adapters backed by optional cross-module integrations.
func (e *SyncEngine) SetIntegrationEnabledChecker(checker func(string) bool) {
	if e == nil {
		return
	}
	e.integrationEnabled = checker
	if e.vmAdapter != nil {
		e.vmAdapter.SetIntegrationEnabledChecker(checker)
	}
}

func (e *SyncEngine) discoveryIntegrationEnabled() bool {
	if e == nil || e.integrationEnabled == nil {
		return true
	}
	return e.integrationEnabled("k8s.cmdb.vm_discovery")
}

// InitSyncCenterModule initializes the Sync Center service and migrates tables.
func InitSyncCenterModule(db *gorm.DB, rdb *redis.Client, clusterSvc *cluster.ClusterService) *SyncEngine {
	eng := NewSyncEngine(db, rdb, clusterSvc)
	_ = eng.Migrate()
	return eng
}

// WithTenantContext binds the request tenant to a shallow clone of SyncEngine.
func (e *SyncEngine) WithTenantContext(ctx *tenant.Context) *SyncEngine {
	clone := &SyncEngine{
		Scoper:             tenant.Scoper{TenantCtx: ctx},
		db:                 e.db,
		rdb:                e.rdb,
		clusterSvc:         e.clusterSvc,
		scopeReader:        e.scopeReader,
		hostDiscovery:      e.hostDiscovery,
		integrationEnabled: e.integrationEnabled,
		leaseMgr:           e.leaseMgr,
		holderID:           e.holderID,
		pollInterval:       e.pollInterval,
		leaseTTL:           e.leaseTTL,
	}
	e.adapterMu.RLock()
	clone.adapters = make(map[string]DiscoveryAdapter, len(e.adapters))
	for k, v := range e.adapters {
		clone.adapters[k] = v
	}
	e.adapterMu.RUnlock()
	return clone
}

// Migrate creates or upgrades all Sync Center database tables.
func (e *SyncEngine) Migrate() error {
	if e == nil || e.db == nil {
		return nil
	}
	return e.db.AutoMigrate(
		&SyncSource{},
		&SyncTask{},
		&SyncResourceState{},
		&SyncDriftEvent{},
		&SyncLease{},
	)
}

// SetBizScopeReader injects the business-scope capability contract used to
// resolve BizScope names/statuses in lineage queries without cross-module SQL.
func (e *SyncEngine) SetBizScopeReader(reader bizcap.BizScopeReader) {
	if e == nil {
		return
	}
	e.scopeReader = reader
}

// RegisterAdapter registers or replaces a DiscoveryAdapter for its SourceType.
func (e *SyncEngine) RegisterAdapter(adapter DiscoveryAdapter) {
	if e == nil || adapter == nil {
		return
	}
	e.adapterMu.Lock()
	defer e.adapterMu.Unlock()
	e.adapters[adapter.SourceType()] = adapter
}

// LeaseManager exposes the underlying distributed lease manager.
func (e *SyncEngine) LeaseManager() *LeaseManager {
	if e == nil {
		return nil
	}
	return e.leaseMgr
}

// RegisterRoutes exposes Sync Center REST APIs on a tenant-scoped router group.
func (e *SyncEngine) RegisterRoutes(r gin.IRoutes) {
	if e == nil || r == nil {
		return
	}
	NewSyncHandler(e).RegisterRoutes(r)
}

// Start launches the scheduled discovery loop for enabled sync sources.
func (e *SyncEngine) Start(ctx context.Context) {
	e.lifeMu.Lock()
	if e.started {
		e.lifeMu.Unlock()
		return
	}
	runCtx, cancel := context.WithCancel(ctx)
	e.cancel = cancel
	e.started = true
	e.wg.Add(1)
	e.lifeMu.Unlock()

	go func() {
		defer e.wg.Done()
		ticker := time.NewTicker(e.pollInterval)
		defer ticker.Stop()

		for {
			select {
			case <-runCtx.Done():
				return
			case <-ticker.C:
				if err := e.RunScheduledOnce(runCtx); err != nil {
					logging.Error("sync center scheduled tick failed", zap.Error(err))
				}
			}
		}
	}()
}

// Stop gracefully shuts down the Sync Center scheduler (ready for shutdown hooks).
func (e *SyncEngine) Stop(ctx context.Context) error {
	e.stopOnce.Do(func() {
		e.lifeMu.Lock()
		cancel := e.cancel
		e.lifeMu.Unlock()
		if cancel != nil {
			cancel()
		}
	})
	done := make(chan struct{})
	go func() {
		e.wg.Wait()
		close(done)
	}()
	if ctx == nil {
		<-done
		return nil
	}
	select {
	case <-done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// RunScheduledOnce triggers all enabled sync sources whose sync interval is due.
func (e *SyncEngine) RunScheduledOnce(ctx context.Context) error {
	if e == nil || e.db == nil {
		return nil
	}
	var sources []SyncSource
	if err := e.db.WithContext(ctx).Where("enabled = ?", true).Find(&sources).Error; err != nil {
		return err
	}
	now := time.Now().UTC()
	for i := range sources {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		src := &sources[i]
		interval := time.Duration(src.SyncIntervalSec) * time.Second
		if interval <= 0 {
			interval = 5 * time.Minute
		}
		if src.LastSyncAt != nil && now.Sub(*src.LastSyncAt) < interval {
			continue
		}
		tctx := &tenant.Context{TenantID: src.TenantID, Mode: tenant.ModeMulti}
		if src.TenantID == 0 {
			tctx = &tenant.Context{TenantID: 0, Mode: tenant.ModeCompat}
		}
		_, _ = e.WithTenantContext(tctx).TriggerSync(ctx, src.ID, TriggerScheduled, "system:scheduler")
	}
	return nil
}

// ---------------------------------------------------------------------------
// Source CRUD
// ---------------------------------------------------------------------------

// UpsertSyncSourceRequest creates or updates a SyncSource.
type UpsertSyncSourceRequest struct {
	Name            string         `json:"name" binding:"required"`
	SourceType      string         `json:"sourceType" binding:"required"`
	TargetRefID     uint64         `json:"targetRefId"`
	Endpoint        string         `json:"endpoint"`
	Config          map[string]any `json:"config"`
	Enabled         *bool          `json:"enabled"`
	SyncIntervalSec int            `json:"syncIntervalSec"`
	WatchEnabled    bool           `json:"watchEnabled"`
	OwnershipPolicy string         `json:"ownershipPolicy"`
}

// CreateSource registers a new synchronization source.
func (e *SyncEngine) CreateSource(ctx context.Context, req UpsertSyncSourceRequest, actor string) (*SyncSource, error) {
	if e == nil || e.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	sourceType := strings.ToLower(strings.TrimSpace(req.SourceType))
	if !isValidSourceType(sourceType) {
		return nil, fmt.Errorf("%w: %q", ErrSyncSourceTypeInvalid, req.SourceType)
	}
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	interval := req.SyncIntervalSec
	if interval <= 0 {
		interval = 300
	}
	ownership := strings.TrimSpace(req.OwnershipPolicy)
	if ownership == "" {
		ownership = OwnershipExternalAuthoritative
	}
	cfgRaw := datatypes.JSON([]byte("{}"))
	if len(req.Config) > 0 {
		b, err := json.Marshal(req.Config)
		if err != nil {
			return nil, err
		}
		cfgRaw = datatypes.JSON(b)
	}
	now := time.Now().UTC()
	src := SyncSource{
		TenantID:        e.TenantOwnerID(),
		Name:            strings.TrimSpace(req.Name),
		SourceType:      sourceType,
		TargetRefID:     req.TargetRefID,
		Endpoint:        strings.TrimSpace(req.Endpoint),
		ConfigJSON:      cfgRaw,
		Enabled:         enabled,
		SyncIntervalSec: interval,
		WatchEnabled:    req.WatchEnabled,
		OwnershipPolicy: ownership,
		Status:          "idle",
		CreatedBy:       strings.TrimSpace(actor),
		UpdatedBy:       strings.TrimSpace(actor),
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	if err := e.db.WithContext(ctx).Create(&src).Error; err != nil {
		return nil, err
	}
	return &src, nil
}

// ListSources lists tenant-scoped SyncSources.
func (e *SyncEngine) ListSources(ctx context.Context, sourceType string, page, pageSize int) ([]SyncSource, int64, error) {
	if e == nil || e.db == nil {
		return nil, 0, common.ErrDatabaseNotInitialized
	}
	p, ps, offset := common.NormalizePagination(page, pageSize, maxSyncPageSize)
	if pageSize <= 0 {
		ps = defaultSyncPageSize
		offset = (p - 1) * ps
	}
	db := e.Scoped(e.db.WithContext(ctx).Model(&SyncSource{}))
	if strings.TrimSpace(sourceType) != "" {
		db = db.Where("source_type = ?", strings.ToLower(strings.TrimSpace(sourceType)))
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var items []SyncSource
	if err := db.Order("id DESC").Offset(offset).Limit(ps).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// GetSource retrieves one tenant-scoped SyncSource.
func (e *SyncEngine) GetSource(ctx context.Context, id uint64) (*SyncSource, error) {
	if e == nil || e.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var src SyncSource
	if err := e.Scoped(e.db.WithContext(ctx)).Where(syncWhereID, id).First(&src).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrSyncSourceNotFound
		}
		return nil, err
	}
	return &src, nil
}

// UpdateSource updates an existing SyncSource.
func (e *SyncEngine) UpdateSource(ctx context.Context, id uint64, req UpsertSyncSourceRequest, actor string) (*SyncSource, error) {
	src, err := e.GetSource(ctx, id)
	if err != nil {
		return nil, err
	}
	updates := map[string]any{
		"name":          strings.TrimSpace(req.Name),
		"endpoint":      strings.TrimSpace(req.Endpoint),
		"watch_enabled": req.WatchEnabled,
		"updated_by":    strings.TrimSpace(actor),
		"updated_at":    time.Now().UTC(),
	}
	if req.TargetRefID > 0 {
		updates["target_ref_id"] = req.TargetRefID
	}
	if req.Enabled != nil {
		updates["enabled"] = *req.Enabled
	}
	if req.SyncIntervalSec > 0 {
		updates["sync_interval_sec"] = req.SyncIntervalSec
	}
	if strings.TrimSpace(req.OwnershipPolicy) != "" {
		updates["ownership_policy"] = strings.TrimSpace(req.OwnershipPolicy)
	}
	if req.Config != nil {
		b, err := json.Marshal(req.Config)
		if err != nil {
			return nil, err
		}
		updates["config_json"] = datatypes.JSON(b)
	}
	if err := e.Scoped(e.db.WithContext(ctx).Model(&SyncSource{})).Where(syncWhereID, src.ID).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	return e.GetSource(ctx, src.ID)
}

// DeleteSource soft-deletes a SyncSource.
func (e *SyncEngine) DeleteSource(ctx context.Context, id uint64) error {
	if e == nil || e.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	res := e.Scoped(e.db.WithContext(ctx).Model(&SyncSource{})).Where(syncWhereID, id).Delete(&SyncSource{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrSyncSourceNotFound
	}
	return nil
}

// ---------------------------------------------------------------------------
// Core Synchronization Execution Engine
// ---------------------------------------------------------------------------

// TriggerSync executes a lease-protected discovery & consistency merge for one
// SyncSource, enforcing:
//   - Single-cluster / single-source distributed lease exclusion
//   - High-churn `Pod`/`Event` persistence blocklist
//   - Three-tier ownership preservation (platform-authoritative fields NEVER overwritten)
//   - 5-state lifecycle transitions (`Discovered`/`Managed`/`Drifted`/`Unreachable`/`Deleted`)
func (e *SyncEngine) TriggerSync(ctx context.Context, sourceID uint64, triggerType, actor string) (*SyncTask, error) {
	src, err := e.GetSource(ctx, sourceID)
	if err != nil {
		return nil, err
	}
	e.adapterMu.RLock()
	adapter, ok := e.adapters[src.SourceType]
	e.adapterMu.RUnlock()
	if !ok || adapter == nil {
		return nil, fmt.Errorf("%w: %s", ErrSyncAdapterNotFound, src.SourceType)
	}
	if strings.TrimSpace(triggerType) == "" {
		triggerType = TriggerManual
	}

	clusterID := uint64(0)
	if src.SourceType == SourceTypeK8sCluster {
		clusterID = src.TargetRefID
	}

	leaseKey := ClusterLeaseKey(src.TenantID, src.ID, clusterID)
	fencingToken, acquired, err := e.leaseMgr.Acquire(ctx, leaseKey, e.holderID, e.leaseTTL)
	if err != nil {
		return nil, err
	}
	if !acquired {
		skipped := SyncTask{
			TenantID:     src.TenantID,
			SourceID:     src.ID,
			ClusterID:    clusterID,
			SourceType:   src.SourceType,
			TriggerType:  triggerType,
			Status:       TaskStatusSkipped,
			ErrorMessage: ErrSyncLeaseBusy.Error(),
			TriggeredBy:  strings.TrimSpace(actor),
			CreatedAt:    time.Now().UTC(),
			UpdatedAt:    time.Now().UTC(),
		}
		_ = e.db.WithContext(ctx).Create(&skipped).Error
		return &skipped, ErrSyncLeaseBusy
	}
	defer func() {
		_ = e.leaseMgr.Release(context.Background(), leaseKey, e.holderID)
	}()

	started := time.Now().UTC()
	task := SyncTask{
		TenantID:     src.TenantID,
		SourceID:     src.ID,
		ClusterID:    clusterID,
		SourceType:   src.SourceType,
		TriggerType:  triggerType,
		Status:       TaskStatusRunning,
		FencingToken: fencingToken,
		StartedAt:    &started,
		TriggeredBy:  strings.TrimSpace(actor),
		CreatedAt:    started,
		UpdatedAt:    started,
	}
	if err := e.db.WithContext(ctx).Create(&task).Error; err != nil {
		return nil, err
	}

	discResult, discErr := adapter.Discover(ctx, src)
	finished := time.Now().UTC()
	durationMs := finished.Sub(started).Milliseconds()

	if discErr != nil {
		// Source unreachable: transition non-deleted tracked resources to Unreachable
		// WITHOUT overwriting platform-authoritative fields.
		_ = e.db.WithContext(ctx).Model(&SyncResourceState{}).
			Where("tenant_id = ? AND source_id = ? AND lifecycle_state != ?", src.TenantID, src.ID, LifecycleDeleted).
			Updates(map[string]any{
				"lifecycle_state": LifecycleUnreachable,
				"updated_at":      finished,
			}).Error

		_ = e.db.WithContext(ctx).Model(&SyncSource{}).
			Where(syncWhereID, src.ID).
			Updates(map[string]any{
				"status":       "unreachable",
				"last_sync_at": &finished,
				"last_error":   discErr.Error(),
				"updated_at":   finished,
			}).Error

		_ = e.db.WithContext(ctx).Model(&SyncTask{}).
			Where(syncWhereID, task.ID).
			Updates(map[string]any{
				"status":        TaskStatusFailed,
				"finished_at":   &finished,
				"duration_ms":   durationMs,
				"error_message": discErr.Error(),
				"updated_at":    finished,
			}).Error
		task.Status = TaskStatusFailed
		task.FinishedAt = &finished
		task.DurationMs = durationMs
		task.ErrorMessage = discErr.Error()
		return &task, discErr
	}

	stats, persistErr := e.PersistDiscoveredResources(ctx, src, clusterID, discResult.Resources, finished)
	stats.rejectedHighChurn += discResult.RejectedHighChurnCount

	if persistErr != nil {
		_ = e.db.WithContext(ctx).Model(&SyncTask{}).
			Where(syncWhereID, task.ID).
			Updates(map[string]any{
				"status":        TaskStatusFailed,
				"finished_at":   &finished,
				"duration_ms":   durationMs,
				"error_message": persistErr.Error(),
				"updated_at":    finished,
			}).Error
		task.Status = TaskStatusFailed
		task.ErrorMessage = persistErr.Error()
		return &task, persistErr
	}

	_ = e.db.WithContext(ctx).Model(&SyncSource{}).
		Where(syncWhereID, src.ID).
		Updates(map[string]any{
			"status":       "healthy",
			"last_sync_at": &finished,
			"last_error":   "",
			"updated_at":   finished,
		}).Error

	_ = e.db.WithContext(ctx).Model(&SyncTask{}).
		Where(syncWhereID, task.ID).
		Updates(map[string]any{
			"status":                    TaskStatusSucceeded,
			"finished_at":               &finished,
			"duration_ms":               durationMs,
			"discovered_count":          stats.discovered,
			"updated_count":             stats.updated,
			"drifted_count":             stats.drifted,
			"deleted_count":             stats.deleted,
			"rejected_high_churn_count": stats.rejectedHighChurn,
			"updated_at":                finished,
		}).Error

	task.Status = TaskStatusSucceeded
	task.FinishedAt = &finished
	task.DurationMs = durationMs
	task.DiscoveredCount = stats.discovered
	task.UpdatedCount = stats.updated
	task.DriftedCount = stats.drifted
	task.DeletedCount = stats.deleted
	task.RejectedHighChurnCount = stats.rejectedHighChurn
	return &task, nil
}

type persistStats struct {
	discovered        int
	updated           int
	drifted           int
	deleted           int
	rejectedHighChurn int
}

// PersistDiscoveredResources filters out high-churn `Pod`/`Event` kinds,
// merges each allowed resource through MergeResourceSnapshot, and transitions
// previously-known absent resources into Deleted.
func (e *SyncEngine) PersistDiscoveredResources(
	ctx context.Context,
	src *SyncSource,
	clusterID uint64,
	incoming []DiscoveredResource,
	now time.Time,
) (persistStats, error) {
	var stats persistStats
	var existingRows []SyncResourceState
	if err := e.db.WithContext(ctx).
		Where("tenant_id = ? AND source_id = ?", src.TenantID, src.ID).
		Find(&existingRows).Error; err != nil {
		return stats, err
	}

	byKey := make(map[string]*SyncResourceState, len(existingRows))
	for i := range existingRows {
		r := &existingRows[i]
		byKey[resourceIdentityKey(r.ResourceKind, r.Namespace, r.ResourceName)] = r
	}
	seenKeys := make(map[string]struct{}, len(incoming))

	for _, item := range incoming {
		if !IsAllowedSkeletonKind(item.Kind) {
			stats.rejectedHighChurn++
			continue
		}
		key := resourceIdentityKey(item.Kind, item.Namespace, item.Name)
		seenKeys[key] = struct{}{}
		if err := e.persistSingleDiscoveredItem(ctx, src, clusterID, byKey[key], item, now, &stats); err != nil {
			return stats, err
		}
	}

	// Transition previously active resources absent from this snapshot to Deleted.
	// Guard: if every incoming item was rejected as a high-churn kind (e.g. a
	// Pod/Event-only batch), do not mark valid skeleton resources Deleted.
	if len(incoming) > 0 && stats.rejectedHighChurn == len(incoming) {
		return stats, nil
	}
	deleted, err := e.markAbsentResourcesDeleted(ctx, byKey, seenKeys, now)
	if err != nil {
		return stats, err
	}
	stats.deleted += deleted

	return stats, nil
}

func (e *SyncEngine) persistSingleDiscoveredItem(
	ctx context.Context,
	src *SyncSource,
	clusterID uint64,
	existing *SyncResourceState,
	item DiscoveredResource,
	now time.Time,
	stats *persistStats,
) error {
	if item.OwnershipMode == "" {
		item.OwnershipMode = src.OwnershipPolicy
	}
	merged, drifts, changed := MergeResourceSnapshot(src.TenantID, src.ID, clusterID, existing, item, now)
	if existing == nil {
		if err := e.db.WithContext(ctx).Create(&merged).Error; err != nil {
			return err
		}
		stats.discovered++
		return nil
	}
	if changed || len(drifts) > 0 {
		// Explicitly update ONLY external-authoritative & lifecycle columns.
		// Platform-authoritative columns (business_scope_id, app_name, owner,
		// labels_json, desired_spec_json) are NEVER included in this update map!
		if err := e.db.WithContext(ctx).Model(&SyncResourceState{}).
			Where(syncWhereID, existing.ID).
			Updates(map[string]any{
				"external_uid":       merged.ExternalUID,
				"resource_version":   merged.ResourceVersion,
				"lifecycle_state":    merged.LifecycleState,
				"external_spec_json": merged.ExternalSpecJSON,
				"checksum":           merged.Checksum,
				"last_seen_at":       merged.LastSeenAt,
				"deleted_at_ext":     nil,
				"updated_at":         now,
			}).Error; err != nil {
			return err
		}
		stats.updated++
	}
	for _, drift := range drifts {
		drift.ResourceStateID = existing.ID
		if err := e.db.WithContext(ctx).Create(&drift).Error; err != nil {
			return err
		}
		stats.drifted++
	}
	return nil
}

func (e *SyncEngine) markAbsentResourcesDeleted(
	ctx context.Context,
	byKey map[string]*SyncResourceState,
	seenKeys map[string]struct{},
	now time.Time,
) (int, error) {
	deleted := 0
	for key, row := range byKey {
		if _, present := seenKeys[key]; present || row.LifecycleState == LifecycleDeleted {
			continue
		}
		if err := e.db.WithContext(ctx).Model(&SyncResourceState{}).
			Where(syncWhereID, row.ID).
			Updates(map[string]any{
				"lifecycle_state": LifecycleDeleted,
				"deleted_at_ext":  &now,
				"updated_at":      now,
			}).Error; err != nil {
			return deleted, err
		}
		deleted++
	}
	return deleted, nil
}

// ---------------------------------------------------------------------------
// Platform-Authoritative Metadata Management & Query APIs
// ---------------------------------------------------------------------------

// UpdatePlatformOwnershipRequest updates ONLY platform-authoritative fields
// (business scope, app name, owner, platform labels, controlled desired spec).
type UpdatePlatformOwnershipRequest struct {
	BusinessScopeID uint64            `json:"businessScopeId"`
	AppName         string            `json:"appName"`
	Owner           string            `json:"owner"`
	Labels          map[string]string `json:"labels"`
	OwnershipMode   string            `json:"ownershipMode"`
	DesiredSpec     map[string]any    `json:"desiredSpec"`
}

// UpdatePlatformOwnership mutates platform-authoritative attributes and
// promotes a `Discovered` resource into `Managed`.
func (e *SyncEngine) UpdatePlatformOwnership(ctx context.Context, id uint64, req UpdatePlatformOwnershipRequest) (*SyncResourceState, error) {
	if e == nil || e.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var row SyncResourceState
	if err := e.Scoped(e.db.WithContext(ctx)).Where(syncWhereID, id).First(&row).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrSyncResourceNotFound
		}
		return nil, err
	}
	now := time.Now().UTC()
	updates := map[string]any{
		"business_scope_id": req.BusinessScopeID,
		"app_name":          strings.TrimSpace(req.AppName),
		"owner":             strings.TrimSpace(req.Owner),
		"updated_at":        now,
	}
	if req.Labels != nil {
		b, err := json.Marshal(req.Labels)
		if err != nil {
			return nil, err
		}
		updates["labels_json"] = datatypes.JSON(b)
	}
	if strings.TrimSpace(req.OwnershipMode) != "" {
		updates["ownership_mode"] = strings.TrimSpace(req.OwnershipMode)
	}
	if req.DesiredSpec != nil {
		b, err := json.Marshal(req.DesiredSpec)
		if err != nil {
			return nil, err
		}
		updates["desired_spec_json"] = datatypes.JSON(b)
	}
	if row.LifecycleState == LifecycleDiscovered {
		updates["lifecycle_state"] = LifecycleManaged
	}
	if err := e.Scoped(e.db.WithContext(ctx).Model(&SyncResourceState{})).Where(syncWhereID, row.ID).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	var updated SyncResourceState
	if err := e.Scoped(e.db.WithContext(ctx)).Where(syncWhereID, row.ID).First(&updated).Error; err != nil {
		return nil, err
	}
	return &updated, nil
}

// ResourceQuery filters discovered SyncResourceState listings.
type ResourceQuery struct {
	SourceID        uint64 `form:"sourceId"`
	ClusterID       uint64 `form:"clusterId"`
	ResourceKind    string `form:"resourceKind"`
	Namespace       string `form:"namespace"`
	LifecycleState  string `form:"lifecycleState"`
	BusinessScopeID uint64 `form:"businessScopeId"`
	Page            int    `form:"page"`
	PageSize        int    `form:"pageSize"`
}

// ListResources returns tenant-scoped discovered resources.
func (e *SyncEngine) ListResources(ctx context.Context, q ResourceQuery) ([]SyncResourceState, int64, error) {
	if e == nil || e.db == nil {
		return nil, 0, common.ErrDatabaseNotInitialized
	}
	p, ps, offset := common.NormalizePagination(q.Page, q.PageSize, maxSyncPageSize)
	if q.PageSize <= 0 {
		ps = defaultSyncPageSize
		offset = (p - 1) * ps
	}
	db := e.Scoped(e.db.WithContext(ctx).Model(&SyncResourceState{}))
	if q.SourceID > 0 {
		db = db.Where(syncWhereSourceID, q.SourceID)
	}
	if q.ClusterID > 0 {
		db = db.Where("cluster_id = ?", q.ClusterID)
	}
	if strings.TrimSpace(q.ResourceKind) != "" {
		db = db.Where("resource_kind = ?", strings.TrimSpace(q.ResourceKind))
	}
	if strings.TrimSpace(q.Namespace) != "" {
		db = db.Where("namespace = ?", strings.TrimSpace(q.Namespace))
	}
	if strings.TrimSpace(q.LifecycleState) != "" {
		db = db.Where("lifecycle_state = ?", strings.TrimSpace(q.LifecycleState))
	}
	if q.BusinessScopeID > 0 {
		db = db.Where("business_scope_id = ?", q.BusinessScopeID)
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var items []SyncResourceState
	if err := db.Order("updated_at DESC, id DESC").Offset(offset).Limit(ps).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// ListTasks returns tenant-scoped SyncTask history.
func (e *SyncEngine) ListTasks(ctx context.Context, sourceID uint64, status string, page, pageSize int) ([]SyncTask, int64, error) {
	if e == nil || e.db == nil {
		return nil, 0, common.ErrDatabaseNotInitialized
	}
	p, ps, offset := common.NormalizePagination(page, pageSize, maxSyncPageSize)
	if pageSize <= 0 {
		ps = defaultSyncPageSize
		offset = (p - 1) * ps
	}
	db := e.Scoped(e.db.WithContext(ctx).Model(&SyncTask{}))
	if sourceID > 0 {
		db = db.Where(syncWhereSourceID, sourceID)
	}
	if strings.TrimSpace(status) != "" {
		db = db.Where(syncWhereStatus, strings.TrimSpace(status))
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var items []SyncTask
	if err := db.Order("id DESC").Offset(offset).Limit(ps).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// ListDrifts returns tenant-scoped SyncDriftEvent listings.
func (e *SyncEngine) ListDrifts(ctx context.Context, sourceID uint64, status, severity string, page, pageSize int) ([]SyncDriftEvent, int64, error) {
	if e == nil || e.db == nil {
		return nil, 0, common.ErrDatabaseNotInitialized
	}
	p, ps, offset := common.NormalizePagination(page, pageSize, maxSyncPageSize)
	if pageSize <= 0 {
		ps = defaultSyncPageSize
		offset = (p - 1) * ps
	}
	db := e.Scoped(e.db.WithContext(ctx).Model(&SyncDriftEvent{}))
	if sourceID > 0 {
		db = db.Where(syncWhereSourceID, sourceID)
	}
	if strings.TrimSpace(status) != "" {
		db = db.Where(syncWhereStatus, strings.TrimSpace(status))
	}
	if strings.TrimSpace(severity) != "" {
		db = db.Where("severity = ?", strings.TrimSpace(severity))
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var items []SyncDriftEvent
	if err := db.Order("detected_at DESC, id DESC").Offset(offset).Limit(ps).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// AcknowledgeDrift marks a SyncDriftEvent acknowledged.
func (e *SyncEngine) AcknowledgeDrift(ctx context.Context, id uint64, actor, remark string) (*SyncDriftEvent, error) {
	return e.transitionDrift(ctx, id, DriftStatusAcknowledged, actor, remark)
}

// ResolveDrift marks a SyncDriftEvent resolved.
func (e *SyncEngine) ResolveDrift(ctx context.Context, id uint64, actor, remark string) (*SyncDriftEvent, error) {
	return e.transitionDrift(ctx, id, DriftStatusResolved, actor, remark)
}

func (e *SyncEngine) transitionDrift(ctx context.Context, id uint64, nextStatus, actor, remark string) (*SyncDriftEvent, error) {
	if e == nil || e.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	now := time.Now().UTC()
	driftUpdates := map[string]any{
		"status":          nextStatus,
		"acknowledged_by": strings.TrimSpace(actor),
		"acknowledged_at": &now,
		"remark":          strings.TrimSpace(remark),
		"updated_at":      now,
	}
	res := e.Scoped(e.db.WithContext(ctx).Model(&SyncDriftEvent{})).Where(syncWhereID, id).Updates(driftUpdates) // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return nil, ErrSyncDriftNotFound
	}
	var ev SyncDriftEvent
	if err := e.Scoped(e.db.WithContext(ctx)).Where(syncWhereID, id).First(&ev).Error; err != nil {
		return nil, err
	}
	return &ev, nil
}

// HealthOverview summarizes Sync Center operational health.
type HealthOverview struct {
	TotalSources         int64            `json:"totalSources"`
	HealthySources       int64            `json:"healthySources"`
	UnreachableSources   int64            `json:"unreachableSources"`
	OpenDrifts           int64            `json:"openDrifts"`
	CriticalOpenDrifts   int64            `json:"criticalOpenDrifts"`
	ResourcesByLifecycle map[string]int64 `json:"resourcesByLifecycle"`
	RecentFailedTasks    int64            `json:"recentFailedTasks"`
}

// GetHealthOverview computes real-time Sync Center health statistics.
func (e *SyncEngine) GetHealthOverview(ctx context.Context) (*HealthOverview, error) {
	if e == nil || e.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	out := &HealthOverview{
		ResourcesByLifecycle: map[string]int64{
			LifecycleDiscovered:  0,
			LifecycleManaged:     0,
			LifecycleDrifted:     0,
			LifecycleUnreachable: 0,
			LifecycleDeleted:     0,
		},
	}

	_ = e.Scoped(e.db.WithContext(ctx).Model(&SyncSource{})).Count(&out.TotalSources).Error
	_ = e.Scoped(e.db.WithContext(ctx).Model(&SyncSource{})).Where(syncWhereStatus, "healthy").Count(&out.HealthySources).Error
	_ = e.Scoped(e.db.WithContext(ctx).Model(&SyncSource{})).Where(syncWhereStatus, "unreachable").Count(&out.UnreachableSources).Error
	_ = e.Scoped(e.db.WithContext(ctx).Model(&SyncDriftEvent{})).Where(syncWhereStatus, DriftStatusOpen).Count(&out.OpenDrifts).Error
	_ = e.Scoped(e.db.WithContext(ctx).Model(&SyncDriftEvent{})).Where("status = ? AND severity = ?", DriftStatusOpen, DriftSeverityCritical).Count(&out.CriticalOpenDrifts).Error
	_ = e.Scoped(e.db.WithContext(ctx).Model(&SyncTask{})).Where("status = ? AND created_at >= ?", TaskStatusFailed, time.Now().UTC().Add(-24*time.Hour)).Count(&out.RecentFailedTasks).Error

	type stateCount struct {
		LifecycleState string
		Count          int64
	}
	var counts []stateCount
	if err := e.Scoped(e.db.WithContext(ctx).Model(&SyncResourceState{})).
		Select("lifecycle_state, COUNT(*) AS count").
		Group("lifecycle_state").
		Scan(&counts).Error; err == nil {
		for _, c := range counts {
			out.ResourcesByLifecycle[c.LifecycleState] = c.Count
		}
	}
	return out, nil
}

func isValidSourceType(t string) bool {
	switch t {
	case SourceTypeK8sCluster, SourceTypeVMHost, SourceTypeMySQL, SourceTypeRedis:
		return true
	default:
		return false
	}
}

func resourceIdentityKey(kind, ns, name string) string {
	return strings.TrimSpace(kind) + "\x00" + strings.TrimSpace(ns) + "\x00" + strings.TrimSpace(name)
}
