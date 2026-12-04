package backup

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

const backupOpTimeout = 30 * time.Second

// SQL fragments shared by the Velero registry queries below.
const (
	orderByCreatedAtDesc = "created_at DESC"
	whereByID            = "id = ?"
	whereClusterID       = "cluster_id = ?"
	whereClusterIDIn     = "cluster_id IN ?"
)

// BackupService manages Velero backup resources through DB + K8s API.
//
//nolint:revive // the exported service name keeps the backup domain prefix for API clarity.
type BackupService struct {
	tenant.Scoper
	db               *gorm.DB
	clusterService   *cluster.ClusterService
	namespaceService *namespace.NamespaceService
	// veleroClientFor overrides cluster-derived client construction in tests.
	veleroClientFor func(context.Context, uint64, *common.DataScopeReq) (*VeleroClient, error)
}

// NewBackupService creates a new BackupService.
func NewBackupService(db *gorm.DB, clusterService *cluster.ClusterService, namespaceService *namespace.NamespaceService) *BackupService {
	return &BackupService{
		db:               db,
		clusterService:   clusterService,
		namespaceService: namespaceService,
	}
}

// WithTenantContext binds the request tenant and the derived cluster and
// namespace services to a shallow clone.
func (s *BackupService) WithTenantContext(ctx *tenant.Context) *BackupService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	if s.clusterService != nil {
		clone.clusterService = s.clusterService.WithTenantContext(ctx)
	}
	if s.namespaceService != nil {
		clone.namespaceService = s.namespaceService.WithTenantContext(ctx)
	}
	return &clone
}

func (s *BackupService) scoped(db *gorm.DB) *gorm.DB { return s.Scoped(db) }

// Migrate creates or updates database schema.
func (s *BackupService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(
		&VeleroBackup{},
		&VeleroSchedule{},
		&VeleroRestore{},
		&VeleroStorageLocation{},
	)
}

// --- Storage Location ---

func optionalScope(scopes []*common.DataScopeReq) *common.DataScopeReq {
	if len(scopes) == 0 {
		return nil
	}
	return scopes[0]
}

func normalizeBackupPage(page, pageSize int) (int, int) {
	if page <= 0 {
		page = 1
	}
	if pageSize <= 0 {
		pageSize = 20
	}
	if pageSize > 200 {
		pageSize = 200
	}
	return page, pageSize
}

func (s *BackupService) requireClusterInScope(clusterID uint64, dataScope *common.DataScopeReq) error {
	if dataScope == nil || dataScope.IsAdmin {
		return nil
	}
	if clusterID == 0 {
		return common.NewForbidden("permission.denied")
	}
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if id == clusterID {
			return nil
		}
	}
	return common.NewForbidden("permission.denied")
}

// CreateStorageLocation persists a Velero backup storage location in the
// registry and, when a cluster is bound, projects it as a
// BackupStorageLocation CRD plus its credential secret.
func (s *BackupService) CreateStorageLocation(req CreateStorageLocationRequest, createdBy string, scopes ...*common.DataScopeReq) (*StorageLocationResponse, error) {
	dataScope := optionalScope(scopes)
	if err := s.requireClusterInScope(req.ClusterID, dataScope); err != nil {
		return nil, err
	}
	encAccessKeyID, err := secrets.Encrypt(req.AccessKeyID)
	if err != nil {
		return nil, fmt.Errorf("encrypt_access_key: %w", err)
	}
	encSecretAccessKey, err := secrets.Encrypt(req.SecretAccessKey)
	if err != nil {
		return nil, fmt.Errorf("encrypt_secret_key: %w", err)
	}
	record := &VeleroStorageLocation{
		TenantID:        s.TenantOwnerID(),
		Name:            req.Name,
		ClusterID:       req.ClusterID,
		Provider:        req.Provider,
		Bucket:          req.Bucket,
		Region:          req.Region,
		Endpoint:        req.Endpoint,
		AccessKeyID:     encAccessKeyID,
		SecretAccessKey: encSecretAccessKey,
		IsDefault:       req.IsDefault,
	}
	if req.Config != nil {
		b, _ := json.Marshal(req.Config)
		record.Config = b
	}
	// Provider first: a failed CRD apply must not leave the registry claiming a
	// location the cluster never adopted.
	if req.ClusterID > 0 {
		if err := s.applyStorageLocationCRD(context.Background(), req.ClusterID, record, req.AccessKeyID, req.SecretAccessKey, dataScope); err != nil {
			return nil, err
		}
	}
	// If marking as default, clear other defaults inside the same cluster.
	if req.IsDefault {
		_ = s.scoped(s.db.Model(&VeleroStorageLocation{})).
			Where("is_default = ? AND cluster_id = ?", true, req.ClusterID).Update("is_default", false).Error
	}
	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}
	return s.toStorageLocationResponse(record), nil
}

// ListStorageLocations returns the stored Velero backup storage locations.
func (s *BackupService) ListStorageLocations(scopes ...*common.DataScopeReq) ([]StorageLocationResponse, error) {
	return s.ListStorageLocationsByCluster(0, scopes...)
}

// ListStorageLocationsByCluster returns the stored locations bound to a cluster.
// A zero clusterID keeps the previous global listing behaviour.
func (s *BackupService) ListStorageLocationsByCluster(clusterID uint64, scopes ...*common.DataScopeReq) ([]StorageLocationResponse, error) {
	dataScope := optionalScope(scopes)
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if ids != nil && len(ids) == 0 {
		return []StorageLocationResponse{}, nil
	}
	var records []VeleroStorageLocation
	query := s.scoped(s.db)
	if ids != nil {
		query = query.Where(whereClusterIDIn, ids)
	}
	if clusterID > 0 {
		query = query.Where(whereClusterID, clusterID)
	}
	if err := query.Order(orderByCreatedAtDesc).Find(&records).Error; err != nil {
		return nil, err
	}
	items := make([]StorageLocationResponse, len(records))
	for i, r := range records {
		items[i] = *s.toStorageLocationResponse(&r)
	}
	return items, nil
}

// GetStorageLocation returns the storage location identified by id.
func (s *BackupService) GetStorageLocation(id uint64, scopes ...*common.DataScopeReq) (*StorageLocationResponse, error) {
	dataScope := optionalScope(scopes)
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	q := s.scoped(s.db.Model(&VeleroStorageLocation{}))
	if ids != nil {
		if len(ids) == 0 {
			return nil, gorm.ErrRecordNotFound
		}
		q = q.Where(whereClusterIDIn, ids)
	}
	var record VeleroStorageLocation
	if err := q.First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toStorageLocationResponse(&record), nil
}

// UpdateStorageLocation applies req to the stored location in the registry and
// re-applies the bound cluster's BackupStorageLocation CRD.
func (s *BackupService) UpdateStorageLocation(id uint64, req CreateStorageLocationRequest, scopes ...*common.DataScopeReq) error {
	dataScope := optionalScope(scopes)
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return err
	}
	q := s.scoped(s.db.Model(&VeleroStorageLocation{}))
	if ids != nil {
		if len(ids) == 0 {
			return errors.New("backup.not_found")
		}
		q = q.Where(whereClusterIDIn, ids)
	}
	var current VeleroStorageLocation
	if err := q.First(&current, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("backup.not_found")
		}
		return err
	}
	updates := map[string]interface{}{
		"name":     req.Name,
		"provider": req.Provider,
		"bucket":   req.Bucket,
		"region":   req.Region,
		"endpoint": req.Endpoint,
	}
	clusterID := current.ClusterID
	if req.ClusterID > 0 {
		if err := s.requireClusterInScope(req.ClusterID, dataScope); err != nil {
			return err
		}
		clusterID = req.ClusterID
		updates["cluster_id"] = req.ClusterID
	}
	merged := current
	merged.Name = req.Name
	merged.ClusterID = clusterID
	merged.Provider = req.Provider
	merged.Bucket = req.Bucket
	merged.Region = req.Region
	merged.Endpoint = req.Endpoint
	accessKey, secretKey := req.AccessKeyID, req.SecretAccessKey
	if accessKey == "" {
		accessKey, _ = secrets.Decrypt(current.AccessKeyID)
	}
	if secretKey == "" {
		secretKey, _ = secrets.Decrypt(current.SecretAccessKey)
	}
	if req.IsDefault {
		merged.IsDefault = true
	}
	// Provider first: apply the CRD before touching the registry row.
	if clusterID > 0 {
		if err := s.applyStorageLocationCRD(context.Background(), clusterID, &merged, accessKey, secretKey, dataScope); err != nil {
			return err
		}
	}
	if req.AccessKeyID != "" {
		enc, err := secrets.Encrypt(req.AccessKeyID)
		if err != nil {
			return err
		}
		updates["access_key_id"] = enc
	}
	if req.SecretAccessKey != "" {
		enc, err := secrets.Encrypt(req.SecretAccessKey)
		if err != nil {
			return err
		}
		updates["secret_access_key"] = enc
	}
	if req.Config != nil {
		b, _ := json.Marshal(req.Config)
		updates["config"] = b
	}
	if req.IsDefault {
		_ = s.scoped(s.db.Model(&VeleroStorageLocation{})).
			Where("is_default = ? AND cluster_id = ?", true, clusterID).Update("is_default", false).Error
		updates["is_default"] = true
	}
	result := s.scoped(s.db.Model(&VeleroStorageLocation{})).Where("id = ?", id).Updates(updates) // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New("backup.not_found")
	}
	return nil
}

// DeleteStorageLocation removes the bound CRD and then the registry row.
func (s *BackupService) DeleteStorageLocation(id uint64, scopes ...*common.DataScopeReq) error {
	dataScope := optionalScope(scopes)
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return err
	}
	q := s.scoped(s.db.Model(&VeleroStorageLocation{}))
	if ids != nil {
		if len(ids) == 0 {
			return errors.New("backup.not_found")
		}
		q = q.Where(whereClusterIDIn, ids)
	}
	var record VeleroStorageLocation
	if err := q.First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("backup.not_found")
		}
		return err
	}
	if record.ClusterID > 0 {
		if err := s.removeStorageLocationCRD(context.Background(), record.ClusterID, &record, dataScope); err != nil {
			return err
		}
	}
	result := s.scoped(s.db).Delete(&VeleroStorageLocation{}, id)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New("backup.not_found")
	}
	return nil
}

func (s *BackupService) toStorageLocationResponse(r *VeleroStorageLocation) *StorageLocationResponse {
	return &StorageLocationResponse{
		ID:        r.ID,
		Name:      r.Name,
		ClusterID: r.ClusterID,
		Provider:  r.Provider,
		Bucket:    r.Bucket,
		Region:    r.Region,
		Endpoint:  r.Endpoint,
		IsDefault: r.IsDefault,
		Phase:     r.Phase,
		Message:   r.Message,
		CreatedAt: r.CreatedAt,
		UpdatedAt: r.UpdatedAt,
	}
}

// --- Backup ---

// CreateBackup starts a Velero backup on the target cluster and records it.
func (s *BackupService) CreateBackup(ctx context.Context, req CreateBackupRequest, dataScope *common.DataScopeReq, createdBy string) (*BackupResponse, error) {
	// Validate cluster exists
	if _, err := s.veleroClient(ctx, req.ClusterID, dataScope); err != nil {
		return nil, fmt.Errorf("cluster.not_found: %w", err)
	}

	record := &VeleroBackup{
		TenantID:        s.TenantOwnerID(),
		Name:            req.Name,
		ClusterID:       req.ClusterID,
		BackupType:      req.BackupType,
		IncludePVs:      req.IncludePVs,
		TTL:             req.TTL,
		LabelSelector:   req.LabelSelector,
		StorageLocation: req.StorageLocation,
		Status:          StatusNew,
		CreatedBy:       createdBy,
	}
	if len(req.IncludedNamespaces) > 0 {
		b, _ := json.Marshal(req.IncludedNamespaces)
		record.IncludedNamespaces = b
	}
	if len(req.ExcludedNamespaces) > 0 {
		b, _ := json.Marshal(req.ExcludedNamespaces)
		record.ExcludedNamespaces = b
	}
	if len(req.IncludedResources) > 0 {
		b, _ := json.Marshal(req.IncludedResources)
		record.IncludedResources = b
	}
	if len(req.ExcludedResources) > 0 {
		b, _ := json.Marshal(req.ExcludedResources)
		record.ExcludedResources = b
	}

	// Create the Velero Backup CRD on the cluster (best-effort, async); the
	// DB record is created first so the async path can reference its ID.
	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}
	go func() {
		if err := s.createBackupCRD(context.Background(), req, dataScope); err != nil {
			_ = s.scoped(s.db.Model(&VeleroBackup{})).Where(whereByID, record.ID).
				Updates(map[string]interface{}{"status": StatusFailed}).Error
		}
	}()
	return s.toBackupResponse(record), nil
}

// ListBackups returns stored backups filtered by query and data scope.
func (s *BackupService) ListBackups(query BackupListQuery, dataScope *common.DataScopeReq) (*BackupListResponse, error) {
	var records []VeleroBackup
	db := s.scoped(s.db.Model(&VeleroBackup{})).Where(whereClusterID, query.ClusterID)
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if ids != nil {
		db = db.Where(whereClusterIDIn, ids)
	}
	if query.Status != "" {
		db = db.Where("status = ?", query.Status)
	}
	if query.BackupType != "" {
		db = db.Where("backup_type = ?", query.BackupType)
	}
	if query.Name != "" {
		db = db.Where("name LIKE ?", "%"+query.Name+"%")
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	page, pageSize := normalizeBackupPage(query.Page, query.PageSize)
	if err := db.Order(orderByCreatedAtDesc).Offset((page - 1) * pageSize).Limit(pageSize).Find(&records).Error; err != nil {
		return nil, err
	}

	items := make([]BackupResponse, len(records))
	for i, r := range records {
		items[i] = *s.toBackupResponse(&r)
	}
	return &BackupListResponse{Items: items, Total: total, Page: page, PageSize: pageSize}, nil
}

// GetBackup returns the recorded backup identified by id within the data scope.
func (s *BackupService) GetBackup(id uint64, dataScope *common.DataScopeReq) (*BackupResponse, error) {
	var record VeleroBackup
	q := s.scoped(s.db.Model(&VeleroBackup{}))
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if ids != nil {
		q = q.Where(whereClusterIDIn, ids)
	}
	if err := q.First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toBackupResponse(&record), nil
}

// DeleteBackup deletes the backup from Velero and drops its record.
func (s *BackupService) DeleteBackup(id uint64, dataScope *common.DataScopeReq) error {
	var record VeleroBackup
	q := s.scoped(s.db.Model(&VeleroBackup{}))
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return err
	}
	if ids != nil {
		q = q.Where(whereClusterIDIn, ids)
	}
	if err := q.First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("backup.not_found")
		}
		return err
	}
	// Delete the Velero Backup CRD on the cluster first so remote state does
	// not outlive the local record.
	if err := s.deleteBackupCRD(context.Background(), record.ClusterID, record.Name, dataScope); err != nil {
		return fmt.Errorf("backup.crd_delete_failed: %w", err)
	}
	return s.scoped(s.db).Delete(&VeleroBackup{}, id).Error
}

func (s *BackupService) toBackupResponse(r *VeleroBackup) *BackupResponse {
	resp := &BackupResponse{
		ID:                   r.ID,
		Name:                 r.Name,
		ClusterID:            r.ClusterID,
		BackupType:           r.BackupType,
		IncludePVs:           r.IncludePVs,
		TTL:                  r.TTL,
		Status:               r.Status,
		Phase:                r.Phase,
		StartTime:            r.StartTime,
		CompletionTime:       r.CompletionTime,
		Expiration:           r.Expiration,
		Errors:               r.Errors,
		Warnings:             r.Warnings,
		BackupSize:           r.BackupSize,
		StorageLocation:      r.StorageLocation,
		VolumeSnapshotsCount: r.VolumeSnapshotsCount,
		CreatedAt:            r.CreatedAt,
		CreatedBy:            r.CreatedBy,
	}
	_ = json.Unmarshal(r.IncludedNamespaces, &resp.IncludedNamespaces)
	_ = json.Unmarshal(r.ExcludedNamespaces, &resp.ExcludedNamespaces)
	_ = json.Unmarshal(r.IncludedResources, &resp.IncludedResources)
	_ = json.Unmarshal(r.ExcludedResources, &resp.ExcludedResources)
	return resp
}

// --- Schedule ---

// CreateSchedule registers a recurring backup both on the cluster and in the registry.
func (s *BackupService) CreateSchedule(ctx context.Context, req CreateScheduleRequest, dataScope *common.DataScopeReq, createdBy string) (*ScheduleResponse, error) {
	if _, err := s.veleroClient(ctx, req.ClusterID, dataScope); err != nil {
		return nil, fmt.Errorf("cluster.not_found: %w", err)
	}

	tplJSON, _ := json.Marshal(req.BackupTemplate)
	record := &VeleroSchedule{
		TenantID:       s.TenantOwnerID(),
		Name:           req.Name,
		ClusterID:      req.ClusterID,
		CronExpression: req.CronExpression,
		Enabled:        req.Enabled,
		BackupTemplate: datatypes.JSON(tplJSON),
		CreatedBy:      createdBy,
	}
	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}
	// Create the Velero Schedule CRD on the cluster (best-effort, async).
	go func() {
		if err := s.createScheduleCRD(context.Background(), req, dataScope); err != nil {
			_ = s.scoped(s.db.Model(&VeleroSchedule{})).Where(whereByID, record.ID).
				Updates(map[string]interface{}{"phase": "Failed"}).Error
		}
	}()
	return s.toScheduleResponse(record), nil
}

// ListSchedules returns stored schedules filtered by query and data scope.
func (s *BackupService) ListSchedules(query ScheduleListQuery, dataScope *common.DataScopeReq) (*ScheduleListResponse, error) {
	var records []VeleroSchedule
	db := s.scoped(s.db.Model(&VeleroSchedule{})).Where(whereClusterID, query.ClusterID)
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if ids != nil {
		db = db.Where(whereClusterIDIn, ids)
	}

	var total int64
	if err := db.Model(&VeleroSchedule{}).Count(&total).Error; err != nil {
		return nil, err
	}
	page, pageSize := normalizeBackupPage(query.Page, query.PageSize)
	if err := db.Order(orderByCreatedAtDesc).Offset((page - 1) * pageSize).Limit(pageSize).Find(&records).Error; err != nil {
		return nil, err
	}

	items := make([]ScheduleResponse, len(records))
	for i, r := range records {
		items[i] = *s.toScheduleResponse(&r)
	}
	return &ScheduleListResponse{Items: items, Total: total, Page: page, PageSize: pageSize}, nil
}

// GetSchedule returns the recorded schedule identified by id within the data scope.
func (s *BackupService) GetSchedule(id uint64, dataScope *common.DataScopeReq) (*ScheduleResponse, error) {
	var record VeleroSchedule
	q := s.scoped(s.db.Model(&VeleroSchedule{}))
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if ids != nil {
		q = q.Where(whereClusterIDIn, ids)
	}
	if err := q.First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toScheduleResponse(&record), nil
}

// UpdateSchedule applies req to the stored schedule and re-applies it on the
// cluster. A rename moves the CRD as well, so the registry and the cluster never
// disagree about which schedules exist.
func (s *BackupService) UpdateSchedule(id uint64, req CreateScheduleRequest) error {
	var current VeleroSchedule
	if err := s.scoped(s.db).First(&current, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("schedule.not_found")
		}
		return err
	}
	clusterID := current.ClusterID
	if req.ClusterID > 0 {
		clusterID = req.ClusterID
	}

	// Provider first: the CRD must adopt the new spec before the registry
	// reports it, otherwise the UI advertises a schedule the cluster ignores.
	vc, err := s.veleroClient(context.Background(), clusterID, nil)
	if err != nil {
		return fmt.Errorf("schedule.crd_update_failed: %w", err)
	}
	opCtx, cancel := shared.WithCustomTimeout(context.Background(), backupOpTimeout)
	defer cancel()
	spec := scheduleCRDSpec(req)
	spec["paused"] = !req.Enabled
	if err := vc.ReplaceScheduleSpec(opCtx, req.Name, spec); err != nil {
		return fmt.Errorf("schedule.crd_update_failed: %w", err)
	}
	if req.Name != current.Name {
		if err := vc.DeleteSchedule(opCtx, current.Name); err != nil {
			// Roll back the new name so the registry keeps matching the cluster.
			_ = vc.DeleteSchedule(opCtx, req.Name)
			return fmt.Errorf("schedule.crd_update_failed: %w", err)
		}
	}

	tplJSON, _ := json.Marshal(req.BackupTemplate)
	result := s.scoped(s.db.Model(&VeleroSchedule{})).Where(whereByID, id).Updates(map[string]interface{}{ // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		"name":            req.Name,
		"cluster_id":      clusterID,
		"cron_expression": req.CronExpression,
		"enabled":         req.Enabled,
		"backup_template": tplJSON,
	})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New("schedule.not_found")
	}
	return nil
}

// DeleteSchedule removes the schedule from the cluster and from the registry.
func (s *BackupService) DeleteSchedule(id uint64, dataScope *common.DataScopeReq) error {
	var record VeleroSchedule
	q := s.scoped(s.db.Model(&VeleroSchedule{}))
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return err
	}
	if ids != nil {
		q = q.Where(whereClusterIDIn, ids)
	}
	if err := q.First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("schedule.not_found")
		}
		return err
	}
	if err := s.deleteScheduleCRD(context.Background(), record.ClusterID, record.Name, dataScope); err != nil {
		return fmt.Errorf("schedule.crd_delete_failed: %w", err)
	}
	return s.scoped(s.db).Delete(&VeleroSchedule{}, id).Error
}

// PauseSchedule suspends the schedule on the cluster and marks it paused.
func (s *BackupService) PauseSchedule(id uint64) error {
	return s.updateScheduleEnabled(id, false)
}

// ResumeSchedule re-activates the schedule on the cluster and marks it active.
func (s *BackupService) ResumeSchedule(id uint64) error {
	return s.updateScheduleEnabled(id, true)
}

func (s *BackupService) updateScheduleEnabled(id uint64, enabled bool) error {
	var record VeleroSchedule
	if err := s.scoped(s.db).First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("schedule.not_found")
		}
		return err
	}
	// Provider first: a failed suspend/resume must not leave the registry
	// claiming a state the cluster never adopted.
	if err := s.setScheduleSuspended(context.Background(), record.ClusterID, record.Name, !enabled); err != nil {
		return fmt.Errorf("schedule.crd_update_failed: %w", err)
	}
	return s.scoped(s.db.Model(&VeleroSchedule{})).Where(whereByID, id).Update("enabled", enabled).Error
}

func (s *BackupService) setScheduleSuspended(ctx context.Context, clusterID uint64, name string, suspend bool) error {
	vc, err := s.veleroClient(ctx, clusterID, nil)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	return vc.SetScheduleSuspend(opCtx, name, suspend)
}

func (s *BackupService) toScheduleResponse(r *VeleroSchedule) *ScheduleResponse {
	var tpl map[string]any
	_ = json.Unmarshal(r.BackupTemplate, &tpl)
	return &ScheduleResponse{
		ID:               r.ID,
		Name:             r.Name,
		ClusterID:        r.ClusterID,
		CronExpression:   r.CronExpression,
		Enabled:          r.Enabled,
		BackupTemplate:   tpl,
		LastBackupTime:   r.LastBackupTime,
		NextBackupTime:   r.NextBackupTime,
		LastBackupStatus: r.LastBackupStatus,
		Phase:            r.Phase,
		CreatedAt:        r.CreatedAt,
		CreatedBy:        r.CreatedBy,
	}
}

// --- Restore ---

// CreateRestore starts a Velero restore for a recorded backup and persists the attempt.
func (s *BackupService) CreateRestore(ctx context.Context, req CreateRestoreRequest, dataScope *common.DataScopeReq, createdBy string) (*RestoreResponse, error) {
	// Validate backup exists
	var backup VeleroBackup
	if err := s.scoped(s.db).Where("name = ? AND cluster_id = ?", req.BackupName, req.ClusterID).First(&backup).Error; err != nil {
		return nil, fmt.Errorf("backup.not_found: %w", err)
	}
	_ = backup

	record := &VeleroRestore{
		TenantID:   s.TenantOwnerID(),
		Name:       req.Name,
		ClusterID:  req.ClusterID,
		BackupName: req.BackupName,
		RestorePVs: req.RestorePVs,
		Status:     StatusNew,
		CreatedBy:  createdBy,
	}
	if len(req.NamespaceMapping) > 0 {
		b, _ := json.Marshal(req.NamespaceMapping)
		record.NamespaceMapping = b
	}
	if len(req.IncludedNamespaces) > 0 {
		b, _ := json.Marshal(req.IncludedNamespaces)
		record.IncludedNamespaces = b
	}
	if len(req.ExcludedNamespaces) > 0 {
		b, _ := json.Marshal(req.ExcludedNamespaces)
		record.ExcludedNamespaces = b
	}
	if len(req.IncludedResources) > 0 {
		b, _ := json.Marshal(req.IncludedResources)
		record.IncludedResources = b
	}
	if len(req.ExcludedResources) > 0 {
		b, _ := json.Marshal(req.ExcludedResources)
		record.ExcludedResources = b
	}

	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}
	// Create the Velero Restore CRD on the cluster (best-effort, async).
	go func() {
		if err := s.createRestoreCRD(context.Background(), req, dataScope); err != nil {
			_ = s.scoped(s.db.Model(&VeleroRestore{})).Where(whereByID, record.ID).
				Updates(map[string]interface{}{"status": StatusFailed}).Error
		}
	}()
	return s.toRestoreResponse(record), nil
}

// ListRestores returns stored restores filtered by query and data scope.
func (s *BackupService) ListRestores(query RestoreListQuery, dataScope *common.DataScopeReq) (*RestoreListResponse, error) {
	var records []VeleroRestore
	db := s.scoped(s.db.Model(&VeleroRestore{})).Where(whereClusterID, query.ClusterID)
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if ids != nil {
		db = db.Where(whereClusterIDIn, ids)
	}
	if query.Status != "" {
		db = db.Where("status = ?", query.Status)
	}

	var total int64
	if err := db.Model(&VeleroRestore{}).Count(&total).Error; err != nil {
		return nil, err
	}
	page, pageSize := normalizeBackupPage(query.Page, query.PageSize)
	if err := db.Order(orderByCreatedAtDesc).Offset((page - 1) * pageSize).Limit(pageSize).Find(&records).Error; err != nil {
		return nil, err
	}

	items := make([]RestoreResponse, len(records))
	for i, r := range records {
		items[i] = *s.toRestoreResponse(&r)
	}
	return &RestoreListResponse{Items: items, Total: total, Page: page, PageSize: pageSize}, nil
}

// GetRestore returns the recorded restore identified by id within the data scope.
func (s *BackupService) GetRestore(id uint64, dataScope *common.DataScopeReq) (*RestoreResponse, error) {
	var record VeleroRestore
	q := s.scoped(s.db.Model(&VeleroRestore{}))
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if ids != nil {
		q = q.Where(whereClusterIDIn, ids)
	}
	if err := q.First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toRestoreResponse(&record), nil
}

// DeleteRestore removes the restore from the cluster and drops its record.
func (s *BackupService) DeleteRestore(id uint64, dataScope *common.DataScopeReq) error {
	var record VeleroRestore
	q := s.scoped(s.db.Model(&VeleroRestore{}))
	ids, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return err
	}
	if ids != nil {
		q = q.Where(whereClusterIDIn, ids)
	}
	if err := q.First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("restore.not_found")
		}
		return err
	}
	if err := s.deleteRestoreCRD(context.Background(), record.ClusterID, record.Name, dataScope); err != nil {
		return fmt.Errorf("restore.crd_delete_failed: %w", err)
	}
	return s.scoped(s.db).Delete(&VeleroRestore{}, id).Error
}

func (s *BackupService) toRestoreResponse(r *VeleroRestore) *RestoreResponse {
	resp := &RestoreResponse{
		ID:             r.ID,
		Name:           r.Name,
		ClusterID:      r.ClusterID,
		BackupName:     r.BackupName,
		RestorePVs:     r.RestorePVs,
		Status:         r.Status,
		Phase:          r.Phase,
		StartTime:      r.StartTime,
		CompletionTime: r.CompletionTime,
		Errors:         r.Errors,
		Warnings:       r.Warnings,
		CreatedAt:      r.CreatedAt,
		CreatedBy:      r.CreatedBy,
	}
	_ = json.Unmarshal(r.NamespaceMapping, &resp.NamespaceMapping)
	_ = json.Unmarshal(r.IncludedNamespaces, &resp.IncludedNamespaces)
	_ = json.Unmarshal(r.ExcludedNamespaces, &resp.ExcludedNamespaces)
	_ = json.Unmarshal(r.IncludedResources, &resp.IncludedResources)
	_ = json.Unmarshal(r.ExcludedResources, &resp.ExcludedResources)
	return resp
}

// --- Velero Status ---

// GetVeleroStatus reads the live Velero deployment state of the given cluster.
func (s *BackupService) GetVeleroStatus(ctx context.Context, clusterID uint64, dataScope *common.DataScopeReq) (*VeleroStatusResponse, error) {
	clientset, err := s.clusterService.GetClientsetWithContext(ctx, clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()

	// Get dynamic client for Velero CRD operations
	dynamicClient, err := s.clusterService.GetDynamicClient(clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	vc := NewVeleroClient(clientset, dynamicClient)
	installed, err := vc.IsInstalled(opCtx)
	if err != nil {
		return nil, err
	}

	resp := &VeleroStatusResponse{Installed: installed}
	if installed {
		version, _ := vc.GetVersion(opCtx)
		resp.Version = version
		resp.Namespace = "velero"
		pods, _ := vc.GetRunningPods(opCtx)
		resp.RunningPods = pods
	}

	// Prefer the live CRD count so the summary reflects the cluster, not the
	// registry; fall back to the registry when listing the CRDs fails.
	if installed {
		if locations, err := NewVeleroClient(clientset, dynamicClient).ListBackupStorageLocations(opCtx); err == nil {
			resp.StorageLocations = len(locations.Items)
			return resp, nil
		}
	}
	var count int64
	_ = s.scoped(s.db.Model(&VeleroStorageLocation{})).Count(&count).Error
	resp.StorageLocations = int(count)

	return resp, nil
}

// veleroClient builds a Velero dynamic client for a cluster, scoped by dataScope.
// It is also the cluster-access gate for create/delete operations.
func (s *BackupService) veleroClient(ctx context.Context, clusterID uint64, dataScope *common.DataScopeReq) (*VeleroClient, error) {
	if s.veleroClientFor != nil {
		return s.veleroClientFor(ctx, clusterID, dataScope)
	}
	clientset, err := s.clusterService.GetClientsetWithContext(ctx, clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	dynamicClient, err := s.clusterService.GetDynamicClient(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	return NewVeleroClient(clientset, dynamicClient), nil
}

// backupCRDSpec builds the Velero Backup CRD spec from the request.
func backupCRDSpec(req CreateBackupRequest) map[string]interface{} {
	spec := map[string]interface{}{
		"includedNamespaces":      req.IncludedNamespaces,
		"excludedNamespaces":      req.ExcludedNamespaces,
		"includedResources":       req.IncludedResources,
		"excludedResources":       req.ExcludedResources,
		"includeClusterResources": true,
		"snapshotVolumes":         req.IncludePVs,
	}
	if req.TTL > 0 {
		spec["ttl"] = fmt.Sprintf("%dh", req.TTL)
	}
	if req.LabelSelector != "" {
		spec["labelSelector"] = parseLabelSelector(req.LabelSelector)
	}
	if req.StorageLocation != "" {
		spec["storageLocation"] = req.StorageLocation
	}
	return spec
}

// parseLabelSelector converts "k1=v1,k2=v2" into a Velero LabelSelector object.
func parseLabelSelector(selector string) map[string]interface{} {
	matchLabels := map[string]interface{}{}
	for _, part := range strings.Split(selector, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		kv := strings.SplitN(part, "=", 2)
		if len(kv) == 2 {
			matchLabels[kv[0]] = kv[1]
		}
	}
	return map[string]interface{}{"matchLabels": matchLabels}
}

// scheduleCRDSpec builds the Velero Schedule CRD spec from the request.
func scheduleCRDSpec(req CreateScheduleRequest) map[string]interface{} {
	return map[string]interface{}{
		"schedule": req.CronExpression,
		"paused":   !req.Enabled,
		"template": backupCRDSpec(req.BackupTemplate),
	}
}

// restoreCRDSpec builds the Velero Restore CRD spec from the request.
func restoreCRDSpec(req CreateRestoreRequest) map[string]interface{} {
	spec := map[string]interface{}{
		"backupName":              req.BackupName,
		"restorePVs":              req.RestorePVs,
		"includedNamespaces":      req.IncludedNamespaces,
		"excludedNamespaces":      req.ExcludedNamespaces,
		"includedResources":       req.IncludedResources,
		"excludedResources":       req.ExcludedResources,
		"includeClusterResources": true,
	}
	if len(req.NamespaceMapping) > 0 {
		spec["namespaceMapping"] = req.NamespaceMapping
	}
	return spec
}

// createBackupCRD creates the Velero Backup CRD on the target cluster.
func (s *BackupService) createBackupCRD(ctx context.Context, req CreateBackupRequest, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, req.ClusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	return vc.CreateBackup(opCtx, req.Name, backupCRDSpec(req))
}

// createScheduleCRD creates the Velero Schedule CRD on the target cluster.
func (s *BackupService) createScheduleCRD(ctx context.Context, req CreateScheduleRequest, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, req.ClusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	return vc.CreateSchedule(opCtx, req.Name, scheduleCRDSpec(req))
}

// createRestoreCRD creates the Velero Restore CRD on the target cluster.
func (s *BackupService) createRestoreCRD(ctx context.Context, req CreateRestoreRequest, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, req.ClusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	return vc.CreateRestore(opCtx, req.Name, restoreCRDSpec(req))
}

// deleteBackupCRD deletes the Velero Backup CRD on the target cluster.
func (s *BackupService) deleteBackupCRD(ctx context.Context, clusterID uint64, name string, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, clusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	return vc.DeleteBackup(opCtx, name)
}

// deleteScheduleCRD deletes the Velero Schedule CRD on the target cluster.
func (s *BackupService) deleteScheduleCRD(ctx context.Context, clusterID uint64, name string, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, clusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	return vc.DeleteSchedule(opCtx, name)
}

// deleteRestoreCRD deletes the Velero Restore CRD on the target cluster.
func (s *BackupService) deleteRestoreCRD(ctx context.Context, clusterID uint64, name string, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, clusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	return vc.DeleteRestore(opCtx, name)
}

// scopedClusterIDs returns the cluster IDs visible under dataScope, or nil when
// no scope filter applies (admin / no scope request).
func (s *BackupService) scopedClusterIDs(dataScope *common.DataScopeReq) ([]uint64, error) {
	if dataScope == nil || dataScope.IsAdmin {
		return nil, nil
	}
	var ids []uint64
	err := s.scoped(s.db.Model(&cluster.Cluster{})).Scopes(database.WithDataScope(dataScope)).Pluck("id", &ids).Error
	return ids, err
}
