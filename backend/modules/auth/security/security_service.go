package security

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/duanxldragon/pantheon-base/backend/modules/auth/session"
	"github.com/duanxldragon/pantheon-base/backend/pkg/authsession"
	"github.com/duanxldragon/pantheon-base/backend/pkg/authtoken"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	commonsecurity "github.com/duanxldragon/pantheon-base/backend/pkg/common/security"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/authuser"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/impexp"
	"github.com/duanxldragon/pantheon-base/backend/pkg/logging"
	"github.com/duanxldragon/pantheon-base/backend/pkg/maintenance"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"go.uber.org/zap"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

const (
	condEventAcknowledged = "acknowledged_at IS NOT NULL"
	condUserIDEquals      = "user_id = ?"
	// orderEventRecent is the list order shared by every security-event read
	// path, so a page and its export always agree on the sequence.
	orderEventRecent = "created_at desc, id desc"
)

// PolicyProvider abstracts runtime auth policy.
type PolicyProvider interface {
	GetAuthRuntimePolicy() AuthRuntimePolicy
}

// SessionRevoker allows password update to revoke other sessions.
type SessionRevoker interface {
	RevokeOtherSessions(userID uint64, currentSessionID string) error
}

// SessionCounter counts active sessions for a user.
type SessionCounter interface {
	CountActiveSessions(userID uint64, now time.Time) (int64, error)
}

// UserLoader was an unused indirection over the system user model; it is
// superseded by authuser.Repository (pkg/contracts/authuser), injected at the
// composition root.

// SecurityEventRecorder persists security events.
type SecurityEventRecorder struct {
	db *gorm.DB
}

func NewSecurityEventRecorder(db *gorm.DB) *SecurityEventRecorder {
	return &SecurityEventRecorder{db: db}
}

func (r *SecurityEventRecorder) Record(event SystemAuthSecurityEvent) {
	if r.db == nil {
		return
	}
	if strings.TrimSpace(event.EventType) == "" || strings.TrimSpace(event.MessageKey) == "" {
		return
	}
	if strings.TrimSpace(event.Severity) == "" {
		event.Severity = "medium"
	}
	event.SourceKey = strings.TrimSpace(event.SourceKey)
	event.Username = strings.TrimSpace(event.Username)
	if err := r.db.Create(&event).Error; err != nil {
		logging.Warn("record security event failed",
			zap.String("event_type", event.EventType), zap.Error(err))
	}
}

// AuthRuntimePolicy is the runtime security policy snapshot.
type AuthRuntimePolicy struct {
	PasswordMinLength       int
	PasswordRequireDigit    bool
	PasswordRequireUpper    bool
	PasswordHistoryLimit    int
	PasswordExpireDays      int
	MaxFailedAttempts       int
	LockMinutes             int
	SourceMaxFailedAttempts int
	SourceWindowMinutes     int
	SourceLockMinutes       int
	SessionIdleMinutes      int
	MaxActiveSessions       int
	SessionRetentionDays    int
	SecurityEventEnabled    bool
	CaptchaEnabled          bool
	MFAEnabled              bool
	SSOEnabled              bool
}

// Service handles password management and security event tracking.
type Service struct {
	db     *gorm.DB
	policy PolicyProvider
	// userRepo is the credential port over system user state, injected at the
	// composition root so auth never imports modules/system/iam/user
	// (docs/designs/REPOSITORY_LAYOUT.md §8.2).
	userRepo authuser.Repository
	// Scoper carries the per-request tenant context with the shared read
	// filter (contract §3.2/§3.3).
	tenant.Scoper
}

// SecurityEventRetentionTaskName is the maintenance registry key for the
// periodic security-event retention sweep.
const SecurityEventRetentionTaskName = "auth.security_event_retention"

// WithTenantContext returns a copy of the service bound to the per-request
// tenant context.
func (s *Service) WithTenantContext(ctx *tenant.Context) *Service {
	clone := *s
	clone.TenantCtx = ctx
	return &clone
}

// NewService creates a SecurityService.
func NewService(db *gorm.DB, userRepo authuser.Repository, policy PolicyProvider) *Service {
	return &Service{db: db, userRepo: userRepo, policy: policy}
}

// VerifyPasswordForOperation checks the password and issues a short-lived operation token.
func (s *Service) VerifyPasswordForOperation(userID uint64, sessionID, password string) (string, error) {
	return s.VerifyPasswordForOperationWithContext(context.Background(), userID, sessionID, password)
}

func (s *Service) VerifyPasswordForOperationWithContext(ctx context.Context, userID uint64, sessionID, password string) (string, error) {
	if s.db == nil {
		return "", common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if strings.TrimSpace(sessionID) == "" {
		return "", errors.New("auth.operation.verification_mismatch")
	}
	currentUser, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		return "", err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(currentUser.Password), []byte(password)); err != nil {
		return "", errors.New("auth.password.verify_failed")
	}
	token, err := authtoken.GenerateOperationTokenWithContext(ctx, userID, sessionID, authtoken.ScopeSecureAction, 5*time.Minute, database.RDB)
	if err != nil {
		return "", err
	}
	return token, nil
}

// UpdatePassword changes the user's password with policy enforcement.
func (s *Service) UpdatePassword(userID uint64, currentSessionID string, req *PasswordChangeReq) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	oldPassword := strings.TrimSpace(req.OldPassword)
	newPassword := strings.TrimSpace(req.NewPassword)
	policy := s.policy.GetAuthRuntimePolicy()

	if len(newPassword) < policy.PasswordMinLength {
		return errors.New("user.update.error.password_too_short")
	}
	if !passwordMatchesComplexity(newPassword, policy) {
		return errors.New("user.update.error.password_weak")
	}

	currentUser, err := s.userRepo.FindByID(context.Background(), userID)
	if err != nil {
		return err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(currentUser.Password), []byte(oldPassword)); err != nil {
		return errors.New("user.password.error.old_password_invalid")
	}
	if oldPassword == newPassword {
		return errors.New("user.password.error.same_as_old")
	}
	if err := s.ensurePasswordNotRecentlyUsed(userID, newPassword, currentUser.Password, policy); err != nil {
		return err
	}

	passwordHash, err := bcrypt.GenerateFromPassword([]byte(newPassword), commonsecurity.GetBcryptCost())
	if err != nil {
		return err
	}
	return s.persistPasswordUpdate(*currentUser, userID, currentSessionID, string(passwordHash), policy.PasswordHistoryLimit > 0)
}

// ListSecurityEvents returns paginated security events.
func (s *Service) ListSecurityEvents(query *SecurityEventQuery) (*SecurityEventPageResp, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	// Read path: retention is swept by the registered maintenance task, not
	// while serving this list (task 2026-09-22-request-path-maintenance).
	page, pageSize, offset := normalizeSecurityEventPageQuery(query)
	db := applySecurityEventFilters(s.Scoped(s.db.Model(&SystemAuthSecurityEvent{})), query)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	// Whole-filtered-set aggregates so the governance bar shows global numbers.
	var acknowledgedCount int64
	if err := applySecurityEventFilters(s.Scoped(s.db.Model(&SystemAuthSecurityEvent{})), query).
		Where(condEventAcknowledged).
		Count(&acknowledgedCount).Error; err != nil {
		return nil, err
	}
	var highSeverityCount int64
	if err := applySecurityEventFilters(s.Scoped(s.db.Model(&SystemAuthSecurityEvent{})), query).
		Where("severity = ?", "high").
		Count(&highSeverityCount).Error; err != nil {
		return nil, err
	}
	var events []SystemAuthSecurityEvent
	if err := db.Order(orderEventRecent).Offset(offset).Limit(pageSize).Find(&events).Error; err != nil {
		return nil, err
	}
	return &SecurityEventPageResp{
		Items:             toSecurityEventRespList(events),
		Total:             total,
		PendingCount:      total - acknowledgedCount,
		AcknowledgedCount: acknowledgedCount,
		HighSeverityCount: highSeverityCount,
		Page:              page,
		PageSize:          pageSize,
	}, nil
}

// ExportSecurityEvents exports security events as CSV. It reuses the exact
// list-scope filters (keyword/type/severity/time window/acknowledgement) so
// the file always matches the filtered view being exported.
func (s *Service) ExportSecurityEvents(query *SecurityEventQuery) (*impexp.CSVFile, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var events []SystemAuthSecurityEvent
	db := applySecurityEventFilters(s.Scoped(s.db.Model(&SystemAuthSecurityEvent{})), query)
	if err := db.Order(orderEventRecent).Limit(impexp.MaxExportRows()).Find(&events).Error; err != nil {
		return nil, err
	}

	items := toSecurityEventRespList(events)
	rows := make([][]string, 0, len(items))
	for _, item := range items {
		acknowledgedAt := ""
		if item.AcknowledgedAt != nil {
			acknowledgedAt = *item.AcknowledgedAt
		}
		rows = append(rows, []string{
			strconv.FormatUint(item.ID, 10),
			item.Username, item.EventType, item.Severity, item.SourceKey, item.IP,
			item.UserAgent, item.MessageKey, item.Metadata, acknowledgedAt,
			item.AcknowledgedByUser, item.AcknowledgementNote, item.CreatedAt,
		})
	}
	return &impexp.CSVFile{
		Filename: "system-security-event-export.csv",
		Headers: []string{
			"id", "username", "eventType", "severity", "sourceKey", "ip", "userAgent",
			"messageKey", "metadata", "acknowledgedAt", "acknowledgedByUser",
			"acknowledgementNote", "createdAt",
		},
		Rows: rows,
	}, nil
}

// CleanupSecurityEvents removes historical security events. Only acknowledged
// (resolved) events are eligible so that pending alerts are never swept away.
func (s *Service) CleanupSecurityEvents(retentionDays int, startedAt, endedAt string) (int64, error) {
	if s.db == nil {
		return 0, common.ErrDatabaseNotInitialized
	}
	window, err := parseSecurityEventCleanupWindow(startedAt, endedAt)
	if err != nil {
		return 0, err
	}
	db := s.Scoped(s.db.Model(&SystemAuthSecurityEvent{})).Where(condEventAcknowledged)
	if window != nil {
		db = db.Where("created_at >= ? AND created_at <= ?", window.StartedAt, window.EndedAt)
	} else {
		if !s.isAllowedSecurityEventRetentionDays(retentionDays) {
			return 0, errors.New("auth.security_event.cleanup.days_invalid")
		}
		cutoff := time.Now().AddDate(0, 0, -retentionDays)
		db = db.Where("created_at < ?", cutoff)
	}
	result := db.Delete(&SystemAuthSecurityEvent{})
	return result.RowsAffected, result.Error
}

type securityEventCleanupWindow struct {
	StartedAt time.Time
	EndedAt   time.Time
}

func parseSecurityEventCleanupWindow(startedAt, endedAt string) (*securityEventCleanupWindow, error) {
	window, err := authsession.ParseCleanupWindow(startedAt, endedAt, "auth.security_event.cleanup.range_invalid")
	if err != nil {
		return nil, err
	}
	if window == nil {
		return nil, nil
	}
	return &securityEventCleanupWindow{StartedAt: window.StartedAt, EndedAt: window.EndedAt}, nil
}

func (s *Service) isAllowedSecurityEventRetentionDays(retentionDays int) bool {
	for _, allowed := range s.getSecurityEventRetentionOptions() {
		if allowed == retentionDays {
			return true
		}
	}
	return false
}

func (s *Service) getSecurityEventRetentionOptions() []int {
	fallback := []int{1, 7, 30}
	if s.db == nil {
		return fallback
	}
	var row struct {
		SettingValue string `gorm:"column:setting_value"`
	}
	if err := s.db.Table("system_setting").Select("setting_value").
		Where("tenant_id = ? AND setting_key = ?", tenant.PlatformGlobalTenantID, "audit.security_event_retention_options").Take(&row).Error; err != nil {
		return fallback
	}
	var values []int
	if err := json.Unmarshal([]byte(strings.TrimSpace(row.SettingValue)), &values); err != nil {
		return fallback
	}
	normalized := make([]int, 0, len(values))
	seen := make(map[int]struct{}, len(values))
	for _, value := range values {
		if value <= 0 {
			continue
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		normalized = append(normalized, value)
	}
	if len(normalized) == 0 {
		return fallback
	}
	sort.Ints(normalized)
	return normalized
}

// AcknowledgeSecurityEvent marks a security event as acknowledged.
func (s *Service) AcknowledgeSecurityEvent(eventID, actorID uint64, actorUsername, note string) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	note = strings.TrimSpace(note)
	if note == "" {
		return common.NewBadRequest("auth.security_event.acknowledge.note_required")
	}
	result := s.Scoped(s.db.Model(&SystemAuthSecurityEvent{})).
		Where("id = ?", eventID).
		Updates(map[string]interface{}{
			"acknowledged_at":      time.Now(),
			"acknowledged_by":      actorID,
			"acknowledged_by_user": strings.TrimSpace(actorUsername),
			"acknowledgement_note": note,
		})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

// BatchAcknowledgeSecurityEvents acknowledges multiple pending events in one
// call. Already-acknowledged events are skipped so earlier acknowledgement
// notes are never overwritten.
func (s *Service) BatchAcknowledgeSecurityEvents(eventIDs []uint64, actorID uint64, actorUsername, note string) (int64, error) {
	if s.db == nil {
		return 0, common.ErrDatabaseNotInitialized
	}
	note = strings.TrimSpace(note)
	if note == "" {
		return 0, common.NewBadRequest("auth.security_event.acknowledge.note_required")
	}
	normalized := make([]uint64, 0, len(eventIDs))
	seen := make(map[uint64]struct{}, len(eventIDs))
	for _, id := range eventIDs {
		if id == 0 {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		normalized = append(normalized, id)
	}
	if len(normalized) == 0 {
		return 0, common.NewBadRequest("auth.security_event.acknowledge.ids_required")
	}
	// Cap batch input so a single request cannot smuggle an arbitrarily
	// large IN clause past BodySizeLimit.
	if len(normalized) > 500 {
		return 0, common.NewBadRequest("param.invalid")
	}
	result := s.Scoped(s.db.Model(&SystemAuthSecurityEvent{})).
		Where("id IN ? AND acknowledged_at IS NULL", normalized).
		Updates(map[string]interface{}{
			"acknowledged_at":      time.Now(),
			"acknowledged_by":      actorID,
			"acknowledged_by_user": strings.TrimSpace(actorUsername),
			"acknowledgement_note": note,
		})
	return result.RowsAffected, result.Error
}

const defaultSecurityEventRetentionDays = 180

// RunSecurityEventRetention deletes acknowledged events older than
// audit.security_event_retention_days (default 180). Pending events are never
// swept — they require an explicit acknowledgement first.
//
// It is a maintenance entry point: the background maintenance runner and the
// explicit cleanup endpoint call it, request paths do not. Throttling and
// overlap protection live in the maintenance registry.
func (s *Service) RunSecurityEventRetention() error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	now := time.Now()
	retentionDays := s.getSecurityEventRetentionDays()
	cutoff := now.AddDate(0, 0, -retentionDays)
	return s.db.
		Where("acknowledged_at IS NOT NULL AND created_at < ?", cutoff).
		Delete(&SystemAuthSecurityEvent{}).Error
}

// RegisterMaintenanceTasks registers the security-event retention sweep with
// the background maintenance registry.
func (s *Service) RegisterMaintenanceTasks(reg *maintenance.Registry) {
	reg.Register(maintenance.Task{
		Name:     SecurityEventRetentionTaskName,
		Interval: maintenance.DefaultInterval,
		Run: func(context.Context) error {
			return s.RunSecurityEventRetention()
		},
	})
}

func (s *Service) getSecurityEventRetentionDays() int {
	if s.db == nil {
		return defaultSecurityEventRetentionDays
	}
	var row struct {
		SettingValue string `gorm:"column:setting_value"`
	}
	if err := s.db.Table("system_setting").Select("setting_value").
		Where("tenant_id = ? AND setting_key = ?", tenant.PlatformGlobalTenantID, "audit.security_event_retention_days").Take(&row).Error; err != nil {
		return defaultSecurityEventRetentionDays
	}
	value, err := strconv.Atoi(strings.TrimSpace(row.SettingValue))
	if err != nil || value <= 0 {
		return defaultSecurityEventRetentionDays
	}
	return value
}

// CountActiveSessions returns how many active sessions a user has.
func (s *Service) CountActiveSessions(userID uint64, now time.Time) (int64, error) {
	if s.db == nil {
		return 0, common.ErrDatabaseNotInitialized
	}
	policy := s.policy.GetAuthRuntimePolicy()
	var count int64
	err := authsession.ApplyActiveScope(s.db.Model(&session.SystemUserSession{}), "", now, policy.SessionIdleMinutes).
		Where(condUserIDEquals, userID).
		Count(&count).Error
	return count, err
}

// GetPasswordExpiresAt returns when the user's password expires (nil if never).
func (s *Service) GetPasswordExpiresAt(userID uint64) *string {
	policy := s.policy.GetAuthRuntimePolicy()
	if policy.PasswordExpireDays <= 0 {
		return nil
	}
	changedAt := s.passwordLastChangedAt(userID)
	if changedAt.IsZero() {
		return nil
	}
	expiresAt := changedAt.AddDate(0, 0, policy.PasswordExpireDays).Format(time.RFC3339)
	return &expiresAt
}

// IsPasswordExpired checks if the user's password has expired.
func (s *Service) IsPasswordExpired(userID uint64) bool {
	expiresAt := s.GetPasswordExpiresAt(userID)
	if expiresAt == nil {
		return false
	}
	parsed, err := time.Parse(time.RFC3339, *expiresAt)
	if err != nil {
		return false
	}
	return !parsed.After(time.Now())
}

// ListRecentSecurityEvents returns recent security events for a user.
func (s *Service) ListRecentSecurityEvents(userID uint64, limit int) []SecurityEventResp {
	if s.db == nil || userID == 0 || limit <= 0 {
		return []SecurityEventResp{}
	}
	var events []SystemAuthSecurityEvent
	if err := s.Scoped(s.db).Where(condUserIDEquals, userID).Order(orderEventRecent).Limit(limit).Find(&events).Error; err != nil {
		return []SecurityEventResp{}
	}
	return toSecurityEventRespList(events)
}

// RevokeOtherSessionsForUser revokes all sessions for a user except the current one.
// This is called after a password change.
func (s *Service) RevokeOtherSessionsForUser(tx *gorm.DB, userID uint64, currentSessionID string) error {
	if strings.TrimSpace(currentSessionID) == "" {
		return nil
	}
	// 先收集将被吊销的会话 ID，事务提交后级联删除 Redis refresh entry。
	var sessionIDs []string
	if err := tx.Model(&session.SystemUserSession{}).
		Where("user_id = ? AND session_id <> ? AND revoked_at IS NULL", userID, currentSessionID).
		Pluck("session_id", &sessionIDs).Error; err != nil {
		return err
	}
	now := time.Now()
	if err := tx.Model(&session.SystemUserSession{}).
		Where("user_id = ? AND session_id <> ? AND revoked_at IS NULL", userID, currentSessionID).
		Updates(map[string]interface{}{"revoked_at": &now}).Error; err != nil {
		return err
	}
	// 改密撤销与其他撤销路径同一失效语义：access token 黑名单 + refresh
	// 级联删除。任一失败返回错误回滚事务，不让被撤销会话留下可用 token。
	for _, sid := range sessionIDs {
		if err := session.RevokeSessionArtifacts(sid); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) ensurePasswordNotRecentlyUsed(userID uint64, newPassword, currentPasswordHash string, policy AuthRuntimePolicy) error {
	if policy.PasswordHistoryLimit <= 0 {
		return nil
	}
	if bcrypt.CompareHashAndPassword([]byte(currentPasswordHash), []byte(newPassword)) == nil {
		return errors.New("user.password.error.reused")
	}
	var rows []SystemUserPasswordHistory
	if err := s.db.Where(condUserIDEquals, userID).
		Order("changed_at desc, id desc").
		Limit(policy.PasswordHistoryLimit).
		Find(&rows).Error; err != nil {
		return err
	}
	for _, row := range rows {
		if bcrypt.CompareHashAndPassword([]byte(row.PasswordHash), []byte(newPassword)) == nil {
			return errors.New("user.password.error.reused")
		}
	}
	return nil
}

func (s *Service) passwordLastChangedAt(userID uint64) time.Time {
	var row SystemUserPasswordHistory
	if err := s.db.Where(condUserIDEquals, userID).Order("changed_at desc, id desc").First(&row).Error; err == nil {
		return row.ChangedAt
	}
	currentUser, err := s.userRepo.FindByID(context.Background(), userID)
	if err == nil {
		if !currentUser.UpdatedAt.IsZero() {
			return currentUser.UpdatedAt
		}
		return currentUser.CreatedAt
	}
	return time.Time{}
}

func (s *Service) persistPasswordUpdate(currentUser authuser.User, userID uint64, currentSessionID, passwordHash string, keepHistory bool) error {
	// RotatePassword owns the transaction and runs the auth-side writes
	// (password history, other-session revocation) inside it, so a credential
	// change never lands without its history row and session revocations.
	return s.userRepo.RotatePassword(context.Background(), userID, passwordHash, func(tx *gorm.DB) error {
		if keepHistory {
			if err := tx.Create(&SystemUserPasswordHistory{
				UserID:       currentUser.ID,
				PasswordHash: currentUser.Password,
				ChangedAt:    time.Now(),
			}).Error; err != nil {
				return err
			}
		}
		return s.RevokeOtherSessionsForUser(tx, userID, currentSessionID)
	})
}

func applySecurityEventFilters(db *gorm.DB, query *SecurityEventQuery) *gorm.DB {
	if query == nil {
		return db
	}
	if strings.TrimSpace(query.Keyword) != "" {
		keyword := "%" + common.EscapeLikePattern(strings.TrimSpace(query.Keyword)) + "%"
		db = db.Where("username LIKE ?", keyword)
	}
	if strings.TrimSpace(query.Username) != "" {
		db = db.Where("username LIKE ?", "%"+common.EscapeLikePattern(strings.TrimSpace(query.Username))+"%")
	}
	if strings.TrimSpace(query.EventType) != "" {
		db = db.Where("event_type = ?", strings.TrimSpace(query.EventType))
	}
	if strings.TrimSpace(query.Severity) != "" {
		db = db.Where("severity = ?", strings.TrimSpace(query.Severity))
	}
	if start, ok := parseSecurityEventFilterTime(query.StartedAt); ok {
		db = db.Where("created_at >= ?", start)
	}
	if end, ok := parseSecurityEventFilterTime(query.EndedAt); ok {
		db = db.Where("created_at <= ?", end)
	}
	if query.Acknowledged == nil {
		return db
	}
	if *query.Acknowledged {
		return db.Where(condEventAcknowledged)
	}
	return db.Where("acknowledged_at IS NULL")
}

// parseSecurityEventFilterTime accepts the same formats the login-log list
// filter does, so all audit toolbars share one frontend time-range component.
func parseSecurityEventFilterTime(value string) (time.Time, bool) {
	value = strings.TrimSpace(value)
	if value == "" {
		return time.Time{}, false
	}
	for _, layout := range []string{time.RFC3339, "2006-01-02 15:04:05", "2006-01-02 15:04"} {
		if parsed, err := time.ParseInLocation(layout, value, time.Local); err == nil {
			return parsed, true
		}
	}
	return time.Time{}, false
}

func passwordMatchesComplexity(password string, policy AuthRuntimePolicy) bool {
	if !policy.PasswordRequireDigit && !policy.PasswordRequireUpper {
		return true
	}
	hasDigit := false
	hasUpper := false
	for _, r := range password {
		if unicode.IsDigit(r) {
			hasDigit = true
		}
		if unicode.IsUpper(r) {
			hasUpper = true
		}
	}
	if policy.PasswordRequireDigit && !hasDigit {
		return false
	}
	if policy.PasswordRequireUpper && !hasUpper {
		return false
	}
	return true
}

func toSecurityEventRespList(events []SystemAuthSecurityEvent) []SecurityEventResp {
	result := make([]SecurityEventResp, 0, len(events))
	for _, item := range events {
		result = append(result, SecurityEventResp{
			ID:                  item.ID,
			UserID:              item.UserID,
			Username:            item.Username,
			EventType:           item.EventType,
			Severity:            item.Severity,
			SourceKey:           item.SourceKey,
			IP:                  item.IP,
			UserAgent:           item.UserAgent,
			MessageKey:          item.MessageKey,
			Metadata:            item.Metadata,
			AcknowledgedAt:      formatNullableTime(item.AcknowledgedAt),
			AcknowledgedBy:      item.AcknowledgedBy,
			AcknowledgedByUser:  item.AcknowledgedByUser,
			AcknowledgementNote: item.AcknowledgementNote,
			CreatedAt:           item.CreatedAt.Format(time.RFC3339),
		})
	}
	return result
}

func formatNullableTime(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := value.Format(time.RFC3339)
	return &formatted
}

// normalizeSecurityEventPageQuery clamps the security event query through the
// shared pagination helper with the security module's own cap; the nil-extract
// prelude keeps the service's nil-tolerant contract.
func normalizeSecurityEventPageQuery(query *SecurityEventQuery) (int, int, int) {
	var page, pageSize int
	if query != nil {
		page, pageSize = query.Page, query.PageSize
	}
	return common.NormalizePagination(page, pageSize, 100)
}

// PasswordChangeReq is the password update request DTO.
type PasswordChangeReq struct {
	OldPassword string `json:"oldPassword" binding:"required"`
	NewPassword string `json:"newPassword" binding:"required"`
}

// SecurityEventQuery mirrors the auth-layer DTO.
type SecurityEventQuery struct {
	Keyword      string `form:"keyword" json:"keyword"`
	Username     string `form:"username" json:"username"`
	EventType    string `form:"eventType" json:"eventType"`
	Severity     string `form:"severity" json:"severity"`
	Acknowledged *bool  `form:"acknowledged" json:"acknowledged"`
	StartedAt    string `form:"startedAt" json:"startedAt"`
	EndedAt      string `form:"endedAt" json:"endedAt"`
	Page         int    `form:"page" json:"page"`
	PageSize     int    `form:"pageSize" json:"pageSize"`
}

// SecurityEventResp mirrors the auth-layer DTO.
type SecurityEventResp struct {
	ID                  uint64  `json:"id"`
	UserID              uint64  `json:"userId"`
	Username            string  `json:"username"`
	EventType           string  `json:"eventType"`
	Severity            string  `json:"severity"`
	SourceKey           string  `json:"sourceKey"`
	IP                  string  `json:"ip"`
	UserAgent           string  `json:"userAgent"`
	MessageKey          string  `json:"messageKey"`
	Metadata            string  `json:"metadata"`
	AcknowledgedAt      *string `json:"acknowledgedAt"`
	AcknowledgedBy      uint64  `json:"acknowledgedBy"`
	AcknowledgedByUser  string  `json:"acknowledgedByUser"`
	AcknowledgementNote string  `json:"acknowledgementNote"`
	CreatedAt           string  `json:"createdAt"`
}

// SecurityEventPageResp mirrors the auth-layer DTO.
type SecurityEventPageResp struct {
	Items []SecurityEventResp `json:"items"`
	Total int64               `json:"total"`
	// Whole-filtered-set aggregates (all pages) so the governance bar shows
	// global numbers instead of page-local ones.
	PendingCount      int64 `json:"pendingCount"`
	AcknowledgedCount int64 `json:"acknowledgedCount"`
	HighSeverityCount int64 `json:"highSeverityCount"`
	Page              int   `json:"page"`
	PageSize          int   `json:"pageSize"`
}
