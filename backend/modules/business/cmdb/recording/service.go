package recording

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/webshell"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"

	"gorm.io/gorm"
)

const (
	defaultRetentionDays     = 30
	maxRetentionDays         = 365
	maxSessionRecordingBytes = 2 << 20
)

// Policy is the effective recording configuration for one request.
type Policy struct {
	Enabled       bool `json:"enabled"`
	RetentionDays int  `json:"retentionDays"`
}

// DefaultPolicy is used when no tenant setting row exists yet.
func DefaultPolicy() Policy {
	return Policy{Enabled: false, RetentionDays: defaultRetentionDays}
}

// ParsePolicy converts raw setting values into a bounded policy.
func ParsePolicy(enabledRaw, retentionRaw string) Policy {
	policy := DefaultPolicy()
	switch strings.ToLower(strings.TrimSpace(enabledRaw)) {
	case "true", "1", "yes", "on":
		policy.Enabled = true
	case "false", "0", "no", "off":
		policy.Enabled = false
	}
	if days, err := strconv.Atoi(strings.TrimSpace(retentionRaw)); err == nil && days > 0 && days <= maxRetentionDays {
		policy.RetentionDays = days
	}
	return policy
}

func normalizePolicy(policy Policy) Policy {
	out := DefaultPolicy()
	out.Enabled = policy.Enabled
	if policy.RetentionDays > 0 && policy.RetentionDays <= maxRetentionDays {
		out.RetentionDays = policy.RetentionDays
	}
	return out
}

// Service stores encrypted WebShell terminal recordings and per-tenant
// recording switch/retention settings.
type Service struct {
	db  *gorm.DB
	now func() time.Time
}

// NewService builds the recording service over the CMDB database.
func NewService(db *gorm.DB) *Service {
	return &Service{db: db, now: time.Now}
}

// Migrate ensures the recording tables exist for tests and AutoMigrate
// deployments; production schema changes also ship SQL 000060.
func (s *Service) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.AutoMigrate(&Recording{}, &Setting{})
}

// Policy returns the tenant's recording policy, falling back to disabled.
func (s *Service) Policy(ctx context.Context, tenantID uint64) Policy {
	if s == nil || s.db == nil {
		return DefaultPolicy()
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var row Setting
	err := s.db.WithContext(ctx).Where("tenant_id = ?", tenantID).First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return DefaultPolicy()
	}
	if err != nil {
		return DefaultPolicy()
	}
	return normalizePolicy(Policy{Enabled: row.Enabled, RetentionDays: row.RetentionDays})
}

// UpdatePolicy persists the tenant's recording switch and retention window.
func (s *Service) UpdatePolicy(ctx context.Context, tenantID uint64, policy Policy, actor string) (Policy, error) {
	if s == nil || s.db == nil {
		return DefaultPolicy(), errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	normalized := normalizePolicy(policy)
	now := s.now().UTC()
	var row Setting
	err := s.db.WithContext(ctx).Where("tenant_id = ?", tenantID).First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		row = Setting{TenantID: tenantID, Enabled: normalized.Enabled, RetentionDays: normalized.RetentionDays, UpdatedBy: actor, UpdatedAt: now}
		if err := s.db.WithContext(ctx).Create(&row).Error; err != nil {
			return DefaultPolicy(), err
		}
		return normalized, nil
	}
	if err != nil {
		return DefaultPolicy(), err
	}
	if err := s.db.WithContext(ctx).Model(&Setting{}).Where("id = ? AND tenant_id = ?", row.ID, tenantID). // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
														Updates(map[string]interface{}{
			"enabled":        normalized.Enabled,
			"retention_days": normalized.RetentionDays,
			"updated_by":     actor,
			"updated_at":     now,
		}).Error; err != nil {
		return DefaultPolicy(), err
	}
	return normalized, nil
}

// List returns metadata-only recordings for one tenant host, newest first.
func (s *Service) List(ctx context.Context, tenantID, hostID uint64, limit int) ([]Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	var rows []Recording
	if err := s.db.WithContext(ctx).
		Where("tenant_id = ? AND host_id = ?", tenantID, hostID).
		Order("started_at DESC, id DESC").Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]Response, 0, len(rows))
	for i := range rows {
		out = append(out, toResponse(&rows[i]))
	}
	return out, nil
}

// Get returns one metadata-only recording for a tenant host.
func (s *Service) Get(ctx context.Context, tenantID, hostID, recordingID uint64) (*Response, error) {
	row, err := s.find(ctx, tenantID, hostID, recordingID)
	if err != nil {
		return nil, err
	}
	resp := toResponse(row)
	return &resp, nil
}

func (s *Service) find(ctx context.Context, tenantID, hostID, recordingID uint64) (*Recording, error) {
	if s == nil || s.db == nil || recordingID == 0 {
		return nil, errors.New(keyNotFound)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var row Recording
	err := s.db.WithContext(ctx).
		Where("id = ? AND tenant_id = ? AND host_id = ?", recordingID, tenantID, hostID).
		First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errors.New(keyNotFound)
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

// Replay decrypts one recording for the authorized tenant host. The caller is
// responsible for permission checks; the plaintext never leaves this response.
func (s *Service) Replay(ctx context.Context, tenantID, hostID, recordingID uint64) (*ReplayResponse, error) {
	row, err := s.find(ctx, tenantID, hostID, recordingID)
	if err != nil {
		return nil, err
	}
	plain, err := secrets.Decrypt(row.ContentCipher)
	if err != nil {
		return nil, errors.New(keyReplayFailed)
	}
	return &ReplayResponse{
		ID:         row.ID,
		SessionID:  row.SessionID,
		Status:     row.Status,
		Format:     row.Format,
		Cols:       row.Cols,
		Rows:       row.Rows,
		EventCount: row.EventCount,
		Bytes:      row.Bytes,
		StartedAt:  row.StartedAt.UTC().Format(time.RFC3339),
		EndedAt:    formatTimePtr(row.EndedAt),
		Content:    plain,
	}, nil
}

// PurgeExpired deletes recordings whose retention window has ended.
func (s *Service) PurgeExpired(ctx context.Context, now time.Time) (int64, error) {
	if s == nil || s.db == nil {
		return 0, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	result := s.db.WithContext(ctx).
		Where("expires_at IS NOT NULL AND expires_at < ?", now.UTC()).
		Delete(&Recording{})
	if result.Error != nil {
		return 0, result.Error
	}
	return result.RowsAffected, nil
}

// RunRetention periodically deletes expired recordings until ctx is canceled.
func (s *Service) RunRetention(ctx context.Context, interval time.Duration) {
	if s == nil || s.db == nil {
		return
	}
	if interval <= 0 {
		interval = time.Hour
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, _ = s.PurgeExpired(ctx, s.now())
		}
	}
}

// Start begins recording one WebShell session. It implements webshell.Recorder.
func (s *Service) Start(meta webshell.RecordingMeta) (webshell.RecordingHandle, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(keyRequestFailed)
	}
	now := s.now().UTC()
	cols := clamp(meta.Cols, 20, 500, 80)
	rows := clamp(meta.Rows, 5, 200, 24)
	retention := meta.RetentionDays
	if retention < 0 || retention > maxRetentionDays {
		retention = defaultRetentionDays
	}
	var expiresAt *time.Time
	if retention > 0 {
		expires := now.Add(time.Duration(retention) * 24 * time.Hour)
		expiresAt = &expires
	}
	row := Recording{
		TenantID:  meta.TenantID,
		HostID:    meta.HostID,
		HostName:  meta.HostName,
		SessionID: meta.SessionID,
		Actor:     meta.Actor,
		Status:    StatusRecording,
		Format:    recordingFormat,
		Cols:      cols,
		Rows:      rows,
		StartedAt: now,
		ExpiresAt: expiresAt,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.db.Create(&row).Error; err != nil {
		return nil, err
	}
	header, _ := json.Marshal(map[string]interface{}{
		"version":   2,
		"width":     cols,
		"height":    rows,
		"timestamp": now.Unix(),
		"host":      meta.HostName,
		"actor":     meta.Actor,
		"title":     "pantheon-cmdb-webshell",
	})
	handle := &sessionRecording{
		service: s,
		id:      row.ID,
		started: now,
		header:  append(header, '\n'),
		cols:    cols,
		rows:    rows,
	}
	return handle, nil
}

func clamp(value, lower, upper, fallback int) int {
	if value < lower || value > upper {
		return fallback
	}
	return value
}

type sessionRecording struct {
	service *Service

	mu         sync.Mutex
	id         uint64
	started    time.Time
	header     []byte
	events     strings.Builder
	eventCount int
	truncated  bool
	closed     bool
	cols       int
	rows       int
}

func (r *sessionRecording) appendEvent(kind string, elapsed time.Duration, data string, resizeCols, resizeRows int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed || r.truncated {
		return
	}
	if len(r.header)+r.events.Len()+len(data)+64 > maxSessionRecordingBytes {
		r.truncated = true
		return
	}
	var line []byte
	switch kind {
	case "o", "i":
		if data == "" || !utf8.ValidString(data) {
			return
		}
		payload, _ := json.Marshal([]interface{}{roundSeconds(elapsed), kind, data})
		line = payload
	case "r":
		payload, _ := json.Marshal([]interface{}{roundSeconds(elapsed), "r", fmt.Sprintf("%dx%d", resizeCols, resizeRows)})
		line = payload
	default:
		return
	}
	r.events.Write(line)
	r.events.WriteByte('\n')
	r.eventCount++
}

func roundSeconds(d time.Duration) float64 {
	if d < 0 {
		return 0
	}
	return float64(d.Milliseconds()) / 1000
}

// OnInput records a terminal input control message.
func (r *sessionRecording) OnInput(elapsed time.Duration, data string) {
	r.appendEvent("i", elapsed, data, 0, 0)
}

// OnOutput records a terminal output chunk.
func (r *sessionRecording) OnOutput(elapsed time.Duration, data string) {
	r.appendEvent("o", elapsed, data, 0, 0)
}

// OnResize records a terminal resize event.
func (r *sessionRecording) OnResize(elapsed time.Duration, cols, rows int) {
	r.mu.Lock()
	r.cols, r.rows = cols, rows
	r.mu.Unlock()
	r.appendEvent("r", elapsed, "", cols, rows)
}

// Close finalizes the recording, encrypting content at rest.
func (r *sessionRecording) Close(string) {
	r.mu.Lock()
	if r.closed {
		r.mu.Unlock()
		return
	}
	r.closed = true
	content := string(r.header) + r.events.String()
	status := StatusCompleted
	if r.truncated {
		status = StatusTruncated
	}
	id := r.id
	eventCount := r.eventCount
	size := int64(len(content))
	r.mu.Unlock()

	cipher, err := secrets.Encrypt(content)
	if err != nil {
		cipher = ""
		status = StatusTruncated
	}
	s := r.service
	if s == nil || s.db == nil {
		return
	}
	now := s.now().UTC()
	_ = s.db.Model(&Recording{}).Where("id = ?", id).Updates(map[string]interface{}{
		"content_cipher": cipher,
		"status":         status,
		"event_count":    eventCount,
		"bytes":          size,
		"ended_at":       now,
		"updated_at":     now,
	}).Error
}
