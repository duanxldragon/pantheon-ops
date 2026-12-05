package extensions

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/maintenance"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	errParamInvalid = "param.invalid"
	orderIDDesc     = "id desc"
)

// SystemNotification represents an in-app notification or system announcement.
type SystemNotification struct {
	ID          uint64     `gorm:"primaryKey;autoIncrement;column:id" json:"id"`
	TenantID    uint64     `gorm:"not null;default:0;index;column:tenant_id" json:"tenantId"`
	RecipientID uint64     `gorm:"not null;default:0;index;column:recipient_id" json:"recipientId"`
	Category    string     `gorm:"size:32;not null;default:announcement;column:category" json:"category"`
	Severity    string     `gorm:"size:16;not null;default:info;column:severity" json:"severity"`
	Title       string     `gorm:"size:200;not null;column:title" json:"title"`
	Content     string     `gorm:"type:text;not null;column:content" json:"content"`
	ReadAt      *time.Time `gorm:"column:read_at" json:"readAt,omitempty"`
	CreatedBy   uint64     `gorm:"not null;default:0;column:created_by" json:"createdBy"`
	CreatedAt   time.Time  `gorm:"column:created_at" json:"createdAt"`
}

// TableName returns the database table name for SystemNotification.
func (SystemNotification) TableName() string { return "system_notification" }

// SystemFileAsset tracks uploaded asset metadata for quota and cleanup.
type SystemFileAsset struct {
	ID            uint64         `gorm:"primaryKey;autoIncrement;column:id" json:"id"`
	TenantID      uint64         `gorm:"not null;default:0;index;column:tenant_id" json:"tenantId"`
	OwnerID       uint64         `gorm:"not null;default:0;index;column:owner_id" json:"ownerId"`
	FileName      string         `gorm:"size:255;not null;column:file_name" json:"fileName"`
	ObjectKey     string         `gorm:"size:512;not null;column:object_key" json:"objectKey"`
	StorageDriver string         `gorm:"size:32;not null;default:local;column:storage_driver" json:"storageDriver"`
	MimeType      string         `gorm:"size:128;not null;default:'';column:mime_type" json:"mimeType"`
	SizeBytes     int64          `gorm:"not null;default:0;column:size_bytes" json:"sizeBytes"`
	SHA256        string         `gorm:"size:64;not null;default:'';column:sha256" json:"sha256"`
	CreatedAt     time.Time      `gorm:"column:created_at" json:"createdAt"`
	DeletedAt     gorm.DeletedAt `gorm:"index;column:deleted_at" json:"-"`
}

// TableName returns the database table name for SystemFileAsset.
func (SystemFileAsset) TableName() string { return "system_file_asset" }

// SystemAPIKey stores SHA-256 hashed personal/service access tokens.
type SystemAPIKey struct {
	ID         uint64     `gorm:"primaryKey;autoIncrement;column:id" json:"id"`
	TenantID   uint64     `gorm:"not null;default:0;index;column:tenant_id" json:"tenantId"`
	UserID     uint64     `gorm:"not null;index;column:user_id" json:"userId"`
	Name       string     `gorm:"size:128;not null;column:name" json:"name"`
	KeyPrefix  string     `gorm:"size:16;not null;column:key_prefix" json:"keyPrefix"`
	KeyHash    string     `gorm:"size:64;uniqueIndex;not null;column:key_hash" json:"-"`
	Scopes     string     `gorm:"size:512;not null;default:read;column:scopes" json:"scopes"`
	ExpiresAt  *time.Time `gorm:"column:expires_at" json:"expiresAt,omitempty"`
	LastUsedAt *time.Time `gorm:"column:last_used_at" json:"lastUsedAt,omitempty"`
	RevokedAt  *time.Time `gorm:"column:revoked_at" json:"revokedAt,omitempty"`
	CreatedAt  time.Time  `gorm:"column:created_at" json:"createdAt"`
}

// TableName returns the database table name for SystemAPIKey.
func (SystemAPIKey) TableName() string { return "system_api_key" }

// SystemScheduledJob models a managed Cron/scheduled task definition.
type SystemScheduledJob struct {
	ID          uint64     `gorm:"primaryKey;autoIncrement;column:id" json:"id"`
	TenantID    uint64     `gorm:"not null;default:0;index;column:tenant_id" json:"tenantId"`
	Name        string     `gorm:"size:128;not null;column:name" json:"name"`
	CronExpr    string     `gorm:"size:64;not null;column:cron_expr" json:"cronExpr"`
	HandlerKey  string     `gorm:"size:128;not null;column:handler_key" json:"handlerKey"`
	PayloadJSON string     `gorm:"type:text;column:payload_json" json:"payloadJson,omitempty"`
	Enabled     int        `gorm:"not null;default:1;column:enabled" json:"enabled"`
	LastRunAt   *time.Time `gorm:"column:last_run_at" json:"lastRunAt,omitempty"`
	LastStatus  string     `gorm:"size:32;not null;default:idle;column:last_status" json:"lastStatus"`
	CreatedAt   time.Time  `gorm:"column:created_at" json:"createdAt"`
	UpdatedAt   time.Time  `gorm:"column:updated_at" json:"updatedAt"`
}

// TableName returns the database table name for SystemScheduledJob.
func (SystemScheduledJob) TableName() string { return "system_scheduled_job" }

// SystemScheduledJobLog records each execution of a SystemScheduledJob.
type SystemScheduledJobLog struct {
	ID         uint64    `gorm:"primaryKey;autoIncrement;column:id" json:"id"`
	TenantID   uint64    `gorm:"not null;default:0;index;column:tenant_id" json:"tenantId"`
	JobID      uint64    `gorm:"not null;index;column:job_id" json:"jobId"`
	Status     string    `gorm:"size:32;not null;column:status" json:"status"`
	DurationMs int64     `gorm:"not null;default:0;column:duration_ms" json:"durationMs"`
	Message    string    `gorm:"type:text;column:message" json:"message,omitempty"`
	StartedAt  time.Time `gorm:"column:started_at" json:"startedAt"`
}

// TableName returns the database table name for SystemScheduledJobLog.
func (SystemScheduledJobLog) TableName() string { return "system_scheduled_job_log" }

// Service implements tenant-isolated general-admin extensions (notifications,
// file asset registry, API keys, and scheduled jobs).
type Service struct {
	db *gorm.DB
	tenant.Scoper
}

// NewService constructs a Service backed by the given database handle.
func NewService(db *gorm.DB) *Service {
	return &Service{db: db}
}

// WithTenantContext returns a shallow clone bound to the caller's tenant context.
func (s *Service) WithTenantContext(ctx *tenant.Context) *Service {
	if ctx == nil {
		return s
	}
	clone := *s
	clone.TenantCtx = ctx
	return &clone
}

// Migrate ensures the extension tables exist in development or test databases.
func (s *Service) Migrate() error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	return s.db.AutoMigrate(
		&SystemNotification{},
		&SystemFileAsset{},
		&SystemAPIKey{},
		&SystemScheduledJob{},
		&SystemScheduledJobLog{},
	)
}

func (s *Service) ownerTenantID() uint64 {
	if s.TenantCtx != nil && s.TenantCtx.IsMulti() {
		return s.TenantCtx.TenantID
	}
	return tenant.PlatformGlobalTenantID
}

// --- Notifications ---

// CreateNotificationReq defines the payload to publish an announcement or user notification.
type CreateNotificationReq struct {
	RecipientID uint64 `json:"recipientId"`
	Category    string `json:"category"`
	Severity    string `json:"severity"`
	Title       string `json:"title" binding:"required"`
	Content     string `json:"content" binding:"required"`
}

// CreateNotification inserts a tenant-scoped notification or announcement.
func (s *Service) CreateNotification(actorID uint64, req *CreateNotificationReq) (*SystemNotification, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if req == nil || strings.TrimSpace(req.Title) == "" || strings.TrimSpace(req.Content) == "" {
		return nil, common.NewBadRequest(errParamInvalid)
	}
	category := strings.TrimSpace(req.Category)
	if category == "" {
		category = "announcement"
	}
	severity := strings.TrimSpace(req.Severity)
	if severity == "" {
		severity = "info"
	}
	row := &SystemNotification{
		TenantID:    s.ownerTenantID(),
		RecipientID: req.RecipientID,
		Category:    category,
		Severity:    severity,
		Title:       strings.TrimSpace(req.Title),
		Content:     strings.TrimSpace(req.Content),
		CreatedBy:   actorID,
		CreatedAt:   time.Now(),
	}
	if err := s.db.Create(row).Error; err != nil {
		return nil, err
	}
	return row, nil
}

// ListNotifications returns tenant-scoped notifications visible to the given user.
func (s *Service) ListNotifications(userID uint64, unreadOnly bool, limit int) ([]SystemNotification, int64, error) {
	if s.db == nil {
		return nil, 0, common.ErrDatabaseNotInitialized
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	q := s.Scoped(s.db.Model(&SystemNotification{})).Where("recipient_id = 0 OR recipient_id = ?", userID)
	var unreadCount int64
	if err := q.Session(&gorm.Session{}).Where("read_at IS NULL").Count(&unreadCount).Error; err != nil {
		return nil, 0, err
	}
	if unreadOnly {
		q = q.Where("read_at IS NULL")
	}
	var items []SystemNotification
	if err := q.Order(orderIDDesc).Limit(limit).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, unreadCount, nil
}

// MarkNotificationRead marks a single notification as read for the caller.
func (s *Service) MarkNotificationRead(userID, id uint64) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	now := time.Now()
	return s.Scoped(s.db.Model(&SystemNotification{})).
		Where("id = ? AND (recipient_id = 0 OR recipient_id = ?) AND read_at IS NULL", id, userID).
		Update("read_at", &now).Error
}

// MarkAllNotificationsRead marks all unread notifications visible to the caller as read.
func (s *Service) MarkAllNotificationsRead(userID uint64) (int64, error) {
	if s.db == nil {
		return 0, common.ErrDatabaseNotInitialized
	}
	now := time.Now()
	res := s.Scoped(s.db.Model(&SystemNotification{})).
		Where("(recipient_id = 0 OR recipient_id = ?) AND read_at IS NULL", userID).
		Update("read_at", &now)
	return res.RowsAffected, res.Error
}

// --- File Asset Registry ---

// RegisterFileAssetReq carries metadata for a newly stored file asset.
type RegisterFileAssetReq struct {
	FileName      string `json:"fileName" binding:"required"`
	ObjectKey     string `json:"objectKey" binding:"required"`
	StorageDriver string `json:"storageDriver"`
	MimeType      string `json:"mimeType"`
	SizeBytes     int64  `json:"sizeBytes"`
	SHA256        string `json:"sha256"`
}

// RegisterFileAsset records file asset metadata under the caller's tenant.
func (s *Service) RegisterFileAsset(ownerID uint64, req *RegisterFileAssetReq) (*SystemFileAsset, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if req == nil || strings.TrimSpace(req.FileName) == "" || strings.TrimSpace(req.ObjectKey) == "" {
		return nil, common.NewBadRequest(errParamInvalid)
	}
	driver := strings.TrimSpace(req.StorageDriver)
	if driver == "" {
		driver = "local"
	}
	asset := &SystemFileAsset{
		TenantID:      s.ownerTenantID(),
		OwnerID:       ownerID,
		FileName:      strings.TrimSpace(req.FileName),
		ObjectKey:     strings.TrimSpace(req.ObjectKey),
		StorageDriver: driver,
		MimeType:      strings.TrimSpace(req.MimeType),
		SizeBytes:     req.SizeBytes,
		SHA256:        strings.TrimSpace(req.SHA256),
		CreatedAt:     time.Now(),
	}
	if err := s.db.Create(asset).Error; err != nil {
		return nil, err
	}
	return asset, nil
}

// ListFileAssets returns paginated tenant-scoped file assets and total byte usage.
func (s *Service) ListFileAssets(keyword string, page, pageSize int) ([]SystemFileAsset, int64, int64, error) {
	if s.db == nil {
		return nil, 0, 0, common.ErrDatabaseNotInitialized
	}
	if page <= 0 {
		page = 1
	}
	if pageSize <= 0 || pageSize > 100 {
		pageSize = 20
	}
	q := s.Scoped(s.db.Model(&SystemFileAsset{}))
	if kw := strings.TrimSpace(keyword); kw != "" {
		q = q.Where("file_name LIKE ?", "%"+kw+"%")
	}
	var total int64
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, 0, err
	}
	var totalBytes int64
	_ = q.Session(&gorm.Session{}).Select("COALESCE(SUM(size_bytes), 0)").Scan(&totalBytes).Error
	var items []SystemFileAsset
	if err := q.Order(orderIDDesc).Offset((page - 1) * pageSize).Limit(pageSize).Find(&items).Error; err != nil {
		return nil, 0, 0, err
	}
	return items, total, totalBytes, nil
}

// DeleteFileAsset soft-deletes a tenant-scoped file asset record by ID.
func (s *Service) DeleteFileAsset(id uint64) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	res := s.Scoped(s.db.Model(&SystemFileAsset{})).Where("id = ?", id).Delete(&SystemFileAsset{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return common.NewNotFound("file.not_found")
	}
	return nil
}

// --- API Keys / Personal Access Tokens ---

// CreateAPIKeyReq specifies parameters for issuing a personal or service API key.
type CreateAPIKeyReq struct {
	Name          string `json:"name" binding:"required"`
	Scopes        string `json:"scopes"`
	ExpiresInDays int    `json:"expiresInDays"`
}

// CreateAPIKeyResp returns the persisted key record and one-time plaintext token.
type CreateAPIKeyResp struct {
	Key       *SystemAPIKey `json:"key"`
	Plaintext string        `json:"plaintext"`
}

// CreateAPIKey mints a new SHA-256 hashed API key owned by userID in the caller's tenant.
func (s *Service) CreateAPIKey(userID uint64, req *CreateAPIKeyReq) (*CreateAPIKeyResp, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if req == nil || strings.TrimSpace(req.Name) == "" {
		return nil, common.NewBadRequest(errParamInvalid)
	}
	var raw [24]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return nil, err
	}
	plaintext := "pk_" + hex.EncodeToString(raw[:])
	sum := sha256.Sum256([]byte(plaintext))
	scopes := strings.TrimSpace(req.Scopes)
	if scopes == "" {
		scopes = "read"
	}
	var expiresAt *time.Time
	if req.ExpiresInDays > 0 {
		t := time.Now().AddDate(0, 0, req.ExpiresInDays)
		expiresAt = &t
	}
	row := &SystemAPIKey{
		TenantID:  s.ownerTenantID(),
		UserID:    userID,
		Name:      strings.TrimSpace(req.Name),
		KeyPrefix: plaintext[:11],
		KeyHash:   hex.EncodeToString(sum[:]),
		Scopes:    scopes,
		ExpiresAt: expiresAt,
		CreatedAt: time.Now(),
	}
	if err := s.db.Create(row).Error; err != nil {
		return nil, err
	}
	return &CreateAPIKeyResp{Key: row, Plaintext: plaintext}, nil
}

// ListAPIKeys returns API keys owned by userID within the caller's tenant.
func (s *Service) ListAPIKeys(userID uint64) ([]SystemAPIKey, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var items []SystemAPIKey
	err := s.Scoped(s.db.Model(&SystemAPIKey{})).Where("user_id = ?", userID).Order(orderIDDesc).Find(&items).Error
	return items, err
}

// RevokeAPIKey marks an active API key owned by userID as revoked.
func (s *Service) RevokeAPIKey(userID, id uint64) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	now := time.Now()
	res := s.Scoped(s.db.Model(&SystemAPIKey{})).
		Where("id = ? AND user_id = ? AND revoked_at IS NULL", id, userID).
		Update("revoked_at", &now)
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return common.NewNotFound("api_key.not_found")
	}
	return nil
}

// ValidateAPIKey verifies a plaintext API key against stored SHA-256 hashes and expiry.
func (s *Service) ValidateAPIKey(plaintext string) (*SystemAPIKey, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	trimmed := strings.TrimSpace(plaintext)
	if trimmed == "" {
		return nil, common.ErrUnauthorized
	}
	sum := sha256.Sum256([]byte(trimmed))
	hash := hex.EncodeToString(sum[:])
	var row SystemAPIKey
	if err := s.db.Where("key_hash = ? AND revoked_at IS NULL", hash).First(&row).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.ErrUnauthorized
		}
		return nil, err
	}
	now := time.Now()
	if row.ExpiresAt != nil && !row.ExpiresAt.After(now) {
		return nil, common.ErrUnauthorized
	}
	_ = s.db.Model(&row).Update("last_used_at", &now).Error
	return &row, nil
}

// --- Scheduled Jobs ---

// UpsertScheduledJobReq carries the fields to create or update a scheduled job.
type UpsertScheduledJobReq struct {
	Name        string `json:"name" binding:"required"`
	CronExpr    string `json:"cronExpr" binding:"required"`
	HandlerKey  string `json:"handlerKey" binding:"required"`
	PayloadJSON string `json:"payloadJson"`
	Enabled     *int   `json:"enabled"`
}

// CreateScheduledJob registers a tenant-scoped scheduled job definition.
func (s *Service) CreateScheduledJob(req *UpsertScheduledJobReq) (*SystemScheduledJob, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if req == nil || strings.TrimSpace(req.Name) == "" || strings.TrimSpace(req.CronExpr) == "" || strings.TrimSpace(req.HandlerKey) == "" {
		return nil, common.NewBadRequest(errParamInvalid)
	}
	enabled := common.StatusEnabled
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	now := time.Now()
	row := &SystemScheduledJob{
		TenantID:    s.ownerTenantID(),
		Name:        strings.TrimSpace(req.Name),
		CronExpr:    strings.TrimSpace(req.CronExpr),
		HandlerKey:  strings.TrimSpace(req.HandlerKey),
		PayloadJSON: strings.TrimSpace(req.PayloadJSON),
		Enabled:     enabled,
		LastStatus:  "idle",
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := s.db.Create(row).Error; err != nil {
		return nil, err
	}
	return row, nil
}

// ListScheduledJobs returns all scheduled jobs visible in the caller's tenant.
func (s *Service) ListScheduledJobs() ([]SystemScheduledJob, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var items []SystemScheduledJob
	err := s.Scoped(s.db.Model(&SystemScheduledJob{})).Order(orderIDDesc).Find(&items).Error
	return items, err
}

// TriggerScheduledJob executes the job's registered maintenance handler immediately and records a log row.
func (s *Service) TriggerScheduledJob(ctx context.Context, id uint64) (*SystemScheduledJobLog, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var job SystemScheduledJob
	if err := s.Scoped(s.db.Model(&SystemScheduledJob{})).Where("id = ?", id).First(&job).Error; err != nil {
		return nil, database.TranslateNotFound(err, common.NewNotFound("job.not_found"))
	}
	started := time.Now()
	status := "succeeded"
	message := "triggered"
	if res, ok := maintenance.Default().RunNow(ctx, job.HandlerKey); ok {
		status = string(res.Outcome)
		if res.Err != nil {
			message = res.Err.Error()
		}
	}
	durationMs := time.Since(started).Milliseconds()
	logRow := &SystemScheduledJobLog{
		TenantID:   job.TenantID,
		JobID:      job.ID,
		Status:     status,
		DurationMs: durationMs,
		Message:    message,
		StartedAt:  started,
	}
	_ = s.db.Create(logRow).Error
	_ = s.db.Model(&job).Updates(map[string]any{
		"last_run_at": &started,
		"last_status": status,
		"updated_at":  time.Now(),
	}).Error
	return logRow, nil
}

// ListScheduledJobLogs returns recent execution logs for a tenant-scoped scheduled job.
func (s *Service) ListScheduledJobLogs(jobID uint64, limit int) ([]SystemScheduledJobLog, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	var items []SystemScheduledJobLog
	err := s.Scoped(s.db.Model(&SystemScheduledJobLog{})).Where("job_id = ?", jobID).Order(orderIDDesc).Limit(limit).Find(&items).Error
	return items, err
}

// Handler wires HTTP endpoints for the general-admin extension capabilities.
type Handler struct {
	svc *Service
}

// NewHandler creates an HTTP Handler backed by svc.
func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

func (h *Handler) scoped(c *gin.Context) *Service {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterModule wires the Stage B general-admin extension module into /system.
func RegisterModule(r *gin.RouterGroup, db *gorm.DB, opts contracts.SystemGroupOptions) contracts.BackendModule {
	svc := NewService(db)
	handler := NewHandler(svc)
	return contracts.FuncModule{
		ModuleName:  "system-extensions",
		MigrateFunc: func(_ *gorm.DB) error { return svc.Migrate() },
		Register: func(rg *gin.RouterGroup) {
			authGroup := contracts.SystemAuthGroup(rg, "/system", opts)
			{
				authGroup.GET("/notifications", handler.listNotifications)
				authGroup.POST("/notifications/:id/read", handler.markNotificationRead)
				authGroup.POST("/notifications/read-all", handler.markAllNotificationsRead)

				authGroup.GET("/api-keys", handler.listAPIKeys)
				authGroup.POST("/api-keys", handler.createAPIKey)
				authGroup.DELETE("/api-keys/:id", handler.revokeAPIKey)
			}

			protected := contracts.SystemProtectedGroup(rg, "/system", opts)
			{
				protected.POST("/notifications", handler.createNotification)

				protected.GET("/files", handler.listFileAssets)
				protected.POST("/files", handler.registerFileAsset)
				protected.DELETE("/files/:id", handler.deleteFileAsset)

				protected.GET("/jobs", handler.listJobs)
				protected.POST("/jobs", handler.createJob)
				protected.POST("/jobs/:id/trigger", handler.triggerJob)
				protected.GET("/jobs/:id/logs", handler.listJobLogs)
			}
		},
	}
}

func (h *Handler) listNotifications(c *gin.Context) {
	unreadOnly := strings.EqualFold(c.Query("unreadOnly"), "true")
	items, unreadCount, err := h.scoped(c).ListNotifications(common.GetUserID(c), unreadOnly, 50)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "notification.list.error")
		return
	}
	common.Success(c, gin.H{"items": items, "unreadCount": unreadCount})
}

func (h *Handler) createNotification(c *gin.Context) {
	common.SetAuditMetadata(c, "system.notification.create", common.BusinessInsert)
	var req CreateNotificationReq
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, common.MessageParamInvalid)
		return
	}
	item, err := h.scoped(c).CreateNotification(common.GetUserID(c), &req)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "notification.create.error")
		return
	}
	common.Success(c, item)
}

func (h *Handler) markNotificationRead(c *gin.Context) {
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	if err := h.scoped(c).MarkNotificationRead(common.GetUserID(c), id); err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "notification.read.error")
		return
	}
	common.Success(c, gin.H{"read": true})
}

func (h *Handler) markAllNotificationsRead(c *gin.Context) {
	count, err := h.scoped(c).MarkAllNotificationsRead(common.GetUserID(c))
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "notification.read.error")
		return
	}
	common.Success(c, gin.H{"updatedCount": count})
}

func (h *Handler) listFileAssets(c *gin.Context) {
	items, total, totalBytes, err := h.scoped(c).ListFileAssets(c.Query("keyword"), 1, 50)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "file.list.error")
		return
	}
	common.Success(c, gin.H{"items": items, "total": total, "totalBytes": totalBytes})
}

func (h *Handler) registerFileAsset(c *gin.Context) {
	common.SetAuditMetadata(c, "system.file.register", common.BusinessInsert)
	var req RegisterFileAssetReq
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, common.MessageParamInvalid)
		return
	}
	item, err := h.scoped(c).RegisterFileAsset(common.GetUserID(c), &req)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "file.register.error")
		return
	}
	common.Success(c, item)
}

func (h *Handler) deleteFileAsset(c *gin.Context) {
	common.SetAuditMetadata(c, "system.file.delete", common.BusinessDelete)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	if err := h.scoped(c).DeleteFileAsset(id); err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "file.delete.error")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

func (h *Handler) listAPIKeys(c *gin.Context) {
	items, err := h.scoped(c).ListAPIKeys(common.GetUserID(c))
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "api_key.list.error")
		return
	}
	common.Success(c, gin.H{"items": items})
}

func (h *Handler) createAPIKey(c *gin.Context) {
	common.SetAuditMetadata(c, "system.api_key.create", common.BusinessInsert)
	var req CreateAPIKeyReq
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, common.MessageParamInvalid)
		return
	}
	resp, err := h.scoped(c).CreateAPIKey(common.GetUserID(c), &req)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "api_key.create.error")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) revokeAPIKey(c *gin.Context) {
	common.SetAuditMetadata(c, "system.api_key.revoke", common.BusinessDelete)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	if err := h.scoped(c).RevokeAPIKey(common.GetUserID(c), id); err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "api_key.revoke.error")
		return
	}
	common.Success(c, gin.H{"revoked": true})
}

func (h *Handler) listJobs(c *gin.Context) {
	items, err := h.scoped(c).ListScheduledJobs()
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "job.list.error")
		return
	}
	common.Success(c, gin.H{"items": items})
}

func (h *Handler) createJob(c *gin.Context) {
	common.SetAuditMetadata(c, "system.job.create", common.BusinessInsert)
	var req UpsertScheduledJobReq
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, common.MessageParamInvalid)
		return
	}
	item, err := h.scoped(c).CreateScheduledJob(&req)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "job.create.error")
		return
	}
	common.Success(c, item)
}

func (h *Handler) triggerJob(c *gin.Context) {
	common.SetAuditMetadata(c, "system.job.trigger", common.BusinessOther)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	logRow, err := h.scoped(c).TriggerScheduledJob(c.Request.Context(), id)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "job.trigger.error")
		return
	}
	common.Success(c, logRow)
}

func (h *Handler) listJobLogs(c *gin.Context) {
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	items, err := h.scoped(c).ListScheduledJobLogs(id, 50)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "job.logs.error")
		return
	}
	common.Success(c, gin.H{"items": items})
}
