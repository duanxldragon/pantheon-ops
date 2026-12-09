package observability

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/datatypes"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// errAlertRuleInvalid marks a rule whose name or expression is empty after
// trimming so the handler can answer 400 instead of a provider failure.
var errAlertRuleInvalid = errors.New("observability.alert_rule_invalid")

// AlertRuleService manages alert rules.
type AlertRuleService struct {
	db          *gorm.DB
	tenantID    uint64
	tenantBound bool
}

// NewAlertRuleService creates a new AlertRuleService.
func NewAlertRuleService(db *gorm.DB) *AlertRuleService {
	return &AlertRuleService{db: db}
}

// WithTenantContext binds a copy for one request or background rule. Unbound
// constructors stay tenant 0, never all tenants.
func (s *AlertRuleService) WithTenantContext(tc *tenant.Context) (*AlertRuleService, error) {
	if s == nil || s.db == nil || tc == nil || (tc.Mode != tenant.ModeCompat && tc.Mode != tenant.ModeMulti) || (tc.Mode == tenant.ModeCompat && tc.TenantID != 0) {
		return nil, ErrWorkspaceDenied
	}
	copied := *s
	copied.tenantID = tc.TenantID
	copied.tenantBound = true
	return &copied, nil
}

func (s *AlertRuleService) tenantDB() *gorm.DB { return s.db.Where(tenantIDWhereClause, s.tenantID) }

// Migrate creates or updates database schema.
func (s *AlertRuleService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&AlertRule{}, &AlertEvent{})
}

// Create adds a new alert rule.
func (s *AlertRuleService) createLocked(dto AlertRuleDTO, createdBy string, scopes ...*common.DataScopeReq) (*AlertRuleResponse, error) {
	dto.Name = strings.TrimSpace(dto.Name)
	dto.Query = strings.TrimSpace(dto.Query)
	if dto.Name == "" || dto.Query == "" {
		return nil, errAlertRuleInvalid
	}
	scope := firstDataScope(scopes)
	// Verify datasource exists in the caller's tenant.
	var ds PrometheusDatasource
	if err := s.tenantDB().Scopes(database.WithDataScope(scope)).First(&ds, dto.DatasourceID).Error; err != nil {
		return nil, fmt.Errorf("datasource.not_found: %w", err)
	}
	if err := s.validateNotificationChannels(dto.NotificationChannels, ds.DeptID, scope); err != nil {
		return nil, err
	}

	labelsJSON, _ := json.Marshal(dto.Labels)
	annotationsJSON, _ := json.Marshal(dto.Annotations)
	channelsJSON, _ := json.Marshal(dto.NotificationChannels)

	record := &AlertRule{
		TenantID:             s.tenantID,
		DeptID:               ds.DeptID,
		Name:                 dto.Name,
		DatasourceID:         dto.DatasourceID,
		Enabled:              dto.Enabled,
		Query:                dto.Query,
		Interval:             dto.Interval,
		ForDuration:          dto.ForDuration,
		Severity:             dto.Severity,
		Labels:               datatypes.JSON(labelsJSON),
		Annotations:          datatypes.JSON(annotationsJSON),
		NotificationChannels: datatypes.JSON(channelsJSON),
		Status:               "active",
		CreatedBy:            createdBy,
	}

	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}

	return s.toResponse(record, &ds), nil
}

// List returns alert rules with filtering.
func (s *AlertRuleService) List(query AlertRuleListQuery, scopes ...*common.DataScopeReq) (*AlertRuleListResponse, error) {
	scope := firstDataScope(scopes)
	db := s.tenantDB().Model(&AlertRule{}).Scopes(database.WithDataScope(scope)).Where("datasource_id IN (?)", s.tenantDB().Model(&PrometheusDatasource{}).Scopes(database.WithDataScope(scope)).Select("id"))

	if query.Keyword != "" {
		db = db.Where("name LIKE ?", "%"+query.Keyword+"%")
	}
	if query.DatasourceID > 0 {
		db = db.Where("datasource_id = ?", query.DatasourceID)
	}
	if query.Severity != "" {
		db = db.Where("severity = ?", query.Severity)
	}
	if query.Status != "" {
		db = db.Where("status = ?", query.Status)
	}
	if query.Enabled != nil {
		db = db.Where("enabled = ?", *query.Enabled)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 {
		query.PageSize = 20
	}

	var records []AlertRule
	offset := (query.Page - 1) * query.PageSize
	if err := db.Order("created_at DESC").Offset(offset).Limit(query.PageSize).Find(&records).Error; err != nil {
		return nil, err
	}

	// Load datasource names
	dsMap := make(map[uint64]*PrometheusDatasource)
	for _, r := range records {
		if _, exists := dsMap[r.DatasourceID]; !exists {
			var ds PrometheusDatasource
			if err := s.tenantDB().Scopes(database.WithDataScope(scope)).First(&ds, r.DatasourceID).Error; err == nil {
				dsMap[r.DatasourceID] = &ds
			}
		}
	}

	items := make([]AlertRuleResponse, len(records))
	for i, r := range records {
		items[i] = *s.toResponse(&r, dsMap[r.DatasourceID])
	}

	return &AlertRuleListResponse{
		Items:    items,
		Total:    total,
		Page:     query.Page,
		PageSize: query.PageSize,
	}, nil
}

// GetByID retrieves an alert rule by ID.
func (s *AlertRuleService) GetByID(id uint64, scopes ...*common.DataScopeReq) (*AlertRuleResponse, error) {
	scope := firstDataScope(scopes)
	var record AlertRule
	if err := s.tenantDB().Scopes(database.WithDataScope(scope)).First(&record, id).Error; err != nil {
		return nil, err
	}

	var ds PrometheusDatasource
	if err := s.tenantDB().Scopes(database.WithDataScope(scope)).First(&ds, record.DatasourceID).Error; err != nil {
		return nil, ErrWorkspaceDenied
	}

	return s.toResponse(&record, &ds), nil
}

// Update modifies an existing alert rule.
func (s *AlertRuleService) updateLocked(id uint64, dto AlertRuleDTO, scopes ...*common.DataScopeReq) error {
	dto.Name = strings.TrimSpace(dto.Name)
	dto.Query = strings.TrimSpace(dto.Query)
	if dto.Name == "" || dto.Query == "" {
		return errAlertRuleInvalid
	}
	scope := firstDataScope(scopes)
	var record AlertRule
	if err := s.tenantDB().Scopes(database.WithDataScope(scope)).First(&record, id).Error; err != nil {
		return err
	}
	var datasource PrometheusDatasource
	if err := s.tenantDB().Scopes(database.WithDataScope(scope)).First(&datasource, dto.DatasourceID).Error; err != nil {
		return err
	}
	if err := s.validateNotificationChannels(dto.NotificationChannels, datasource.DeptID, scope); err != nil {
		return err
	}
	labelsJSON, _ := json.Marshal(dto.Labels)
	annotationsJSON, _ := json.Marshal(dto.Annotations)
	channelsJSON, _ := json.Marshal(dto.NotificationChannels)

	updates := map[string]interface{}{
		"name":                  dto.Name,
		"datasource_id":         dto.DatasourceID,
		"enabled":               dto.Enabled,
		"query":                 dto.Query,
		"interval":              dto.Interval,
		"for_duration":          dto.ForDuration,
		"severity":              dto.Severity,
		"labels":                labelsJSON,
		"annotations":           annotationsJSON,
		"notification_channels": channelsJSON,
	}

	updates["dept_id"] = datasource.DeptID
	return s.db.Model(&record).Updates(updates).Error
}

func (s *AlertRuleService) validateNotificationChannels(channelIDs []uint64, deptID uint64, scope *common.DataScopeReq) error {
	if len(channelIDs) == 0 {
		return nil
	}
	var count int64
	if err := s.tenantDB().Model(&NotificationChannel{}).
		Scopes(database.WithDataScope(scope)).
		Where("id IN ? AND dept_id = ?", channelIDs, deptID).
		Count(&count).Error; err != nil {
		return err
	}
	if count != int64(len(channelIDs)) {
		return errors.New("observability.notification_channel_forbidden")
	}
	return nil
}

// Delete removes an alert rule.
func (s *AlertRuleService) Delete(id uint64, scopes ...*common.DataScopeReq) error {
	result := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).Where("id = ?", id).Delete(&AlertRule{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

// ToggleEnabled enables or disables an alert rule.
func (s *AlertRuleService) ToggleEnabled(id uint64, enabled bool, scopes ...*common.DataScopeReq) error {
	result := s.tenantDB().Model(&AlertRule{}).Scopes(database.WithDataScope(firstDataScope(scopes))).Where("id = ?", id).Update("enabled", enabled)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

// RecordEvent records an alert event.
func (s *AlertRuleService) RecordEvent(ruleID uint64, value float64, status string) error {
	_, err := s.RecordEventReturningID(ruleID, value, status)
	return err
}

// RecordEventReturningID records an alert event and returns the persisted event ID.
func (s *AlertRuleService) RecordEventReturningID(ruleID uint64, value float64, status string) (uint64, error) {
	var rule AlertRule
	if err := s.tenantDB().First(&rule, ruleID).Error; err != nil {
		return 0, err
	}

	now := time.Now()
	event := &AlertEvent{
		TenantID:    s.tenantID,
		DeptID:      rule.DeptID,
		RuleID:      rule.ID,
		RuleName:    rule.Name,
		Severity:    rule.Severity,
		Status:      status,
		Value:       value,
		Query:       rule.Query,
		Labels:      rule.Labels,
		Annotations: rule.Annotations,
		FiredAt:     now,
	}
	if status == "resolved" {
		event.ResolvedAt = &now
	}

	if err := s.db.Create(event).Error; err != nil {
		return 0, err
	}

	// Update rule statistics
	updates := map[string]interface{}{
		"last_evaluation": now,
	}
	if status == "firing" {
		updates["last_fired"] = now
		updates["fired_count"] = gorm.Expr("fired_count + 1")
	}

	if err := s.tenantDB().Model(&rule).Updates(updates).Error; err != nil {
		return event.ID, err
	}
	return event.ID, nil
}

// ListEvents returns alert events.
func (s *AlertRuleService) ListEvents(query AlertEventListQuery, scopes ...*common.DataScopeReq) (*AlertEventListResponse, error) {
	db := s.tenantDB().Model(&AlertEvent{}).Scopes(database.WithDataScope(firstDataScope(scopes)))

	if query.RuleID > 0 {
		db = db.Where("rule_id = ?", query.RuleID)
	}
	if query.Severity != "" {
		db = db.Where("severity = ?", query.Severity)
	}
	if query.Status != "" {
		db = db.Where("status = ?", query.Status)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 {
		query.PageSize = 50
	}

	var records []AlertEvent
	offset := (query.Page - 1) * query.PageSize
	if err := db.Order("fired_at DESC").Offset(offset).Limit(query.PageSize).Find(&records).Error; err != nil {
		return nil, err
	}

	items := make([]AlertEventResponse, len(records))
	for i, r := range records {
		items[i] = *s.toEventResponse(&r)
	}

	return &AlertEventListResponse{
		Items:    items,
		Total:    total,
		Page:     query.Page,
		PageSize: query.PageSize,
	}, nil
}

func (s *AlertRuleService) toResponse(r *AlertRule, ds *PrometheusDatasource) *AlertRuleResponse {
	var labels map[string]string
	var annotations map[string]string
	var channels []uint64

	_ = json.Unmarshal(r.Labels, &labels)
	_ = json.Unmarshal(r.Annotations, &annotations)
	_ = json.Unmarshal(r.NotificationChannels, &channels)

	resp := &AlertRuleResponse{
		ID:                   r.ID,
		DeptID:               r.DeptID,
		Name:                 r.Name,
		DatasourceID:         r.DatasourceID,
		Enabled:              r.Enabled,
		Query:                r.Query,
		Interval:             r.Interval,
		ForDuration:          r.ForDuration,
		Severity:             r.Severity,
		Labels:               labels,
		Annotations:          annotations,
		NotificationChannels: channels,
		Status:               r.Status,
		LastEvaluation:       r.LastEvaluation,
		LastFired:            r.LastFired,
		FiredCount:           r.FiredCount,
		CreatedAt:            r.CreatedAt,
		CreatedBy:            r.CreatedBy,
	}

	if ds != nil {
		resp.DatasourceName = ds.Name
	}

	return resp
}

func (s *AlertRuleService) toEventResponse(e *AlertEvent) *AlertEventResponse {
	var labels map[string]string
	var annotations map[string]string

	_ = json.Unmarshal(e.Labels, &labels)
	_ = json.Unmarshal(e.Annotations, &annotations)

	return &AlertEventResponse{
		ID:              e.ID,
		DeptID:          e.DeptID,
		RuleID:          e.RuleID,
		RuleName:        e.RuleName,
		Severity:        e.Severity,
		Status:          e.Status,
		Value:           e.Value,
		Query:           e.Query,
		Labels:          labels,
		Annotations:     annotations,
		FiredAt:         e.FiredAt,
		AckBy:           e.AckBy,
		AckAt:           e.AckAt,
		SilencedUntil:   e.SilencedUntil,
		DispositionNote: e.DispositionNote,
		ResolvedAt:      e.ResolvedAt,
		CreatedAt:       e.CreatedAt,
	}
}

// AckEvent marks a fired alert event as acknowledged by the operator.
func (s *AlertRuleService) AckEvent(id uint64, actor, note string, scopes ...*common.DataScopeReq) (*AlertEventResponse, error) {
	var event AlertEvent
	if err := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).First(&event, id).Error; err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	event.Status = "acknowledged"
	event.AckBy = strings.TrimSpace(actor)
	event.AckAt = &now
	if trimmed := strings.TrimSpace(note); trimmed != "" {
		event.DispositionNote = trimmed
	}
	if err := s.tenantDB().Save(&event).Error; err != nil {
		return nil, err
	}
	return s.toEventResponse(&event), nil
}

// SilenceEvent silences an alert event for durationMinutes and records the operator reason.
func (s *AlertRuleService) SilenceEvent(id uint64, actor string, durationMinutes int, reason string, scopes ...*common.DataScopeReq) (*AlertEventResponse, error) {
	if durationMinutes == 0 {
		durationMinutes = 60
	}
	if durationMinutes < 1 || durationMinutes > 43200 {
		return nil, errAlertRuleInvalid
	}
	var event AlertEvent
	if err := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).First(&event, id).Error; err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	until := now.Add(time.Duration(durationMinutes) * time.Minute)
	event.Status = "silenced"
	event.SilencedUntil = &until
	if event.AckBy == "" {
		event.AckBy = strings.TrimSpace(actor)
	}
	if event.AckAt == nil {
		event.AckAt = &now
	}
	if trimmed := strings.TrimSpace(reason); trimmed != "" {
		event.DispositionNote = trimmed
	}
	if err := s.tenantDB().Save(&event).Error; err != nil {
		return nil, err
	}
	return s.toEventResponse(&event), nil
}

// ResolveEvent marks an alert event as resolved and records the resolution timestamp and note.
func (s *AlertRuleService) ResolveEvent(id uint64, actor, note string, scopes ...*common.DataScopeReq) (*AlertEventResponse, error) {
	var event AlertEvent
	if err := s.tenantDB().Scopes(database.WithDataScope(firstDataScope(scopes))).First(&event, id).Error; err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	event.Status = "resolved"
	event.ResolvedAt = &now
	if event.AckBy == "" {
		event.AckBy = strings.TrimSpace(actor)
	}
	if event.AckAt == nil {
		event.AckAt = &now
	}
	if trimmed := strings.TrimSpace(note); trimmed != "" {
		event.DispositionNote = trimmed
	}
	if err := s.tenantDB().Save(&event).Error; err != nil {
		return nil, err
	}
	return s.toEventResponse(&event), nil
}

// Create persists a new alert rule in a transaction that locks its datasource.
func (s *AlertRuleService) Create(dto AlertRuleDTO, createdBy string, scopes ...*common.DataScopeReq) (*AlertRuleResponse, error) {
	var result *AlertRuleResponse
	err := s.db.Transaction(func(tx *gorm.DB) error {
		var source PrometheusDatasource
		if err := tx.Where(tenantIDWhereClause, s.tenantID).Scopes(database.WithDataScope(firstDataScope(scopes))).Clauses(clause.Locking{Strength: "UPDATE"}).First(&source, dto.DatasourceID).Error; err != nil {
			return ErrWorkspaceDenied
		}
		var err error
		copied := *s
		copied.db = tx
		result, err = copied.createLocked(dto, createdBy, scopes...)
		return err
	})
	return result, err
}

// Update applies changes to an alert rule in a transaction that locks its datasource.
func (s *AlertRuleService) Update(id uint64, dto AlertRuleDTO, scopes ...*common.DataScopeReq) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		var source PrometheusDatasource
		if err := tx.Where(tenantIDWhereClause, s.tenantID).Scopes(database.WithDataScope(firstDataScope(scopes))).Clauses(clause.Locking{Strength: "UPDATE"}).First(&source, dto.DatasourceID).Error; err != nil {
			return ErrWorkspaceDenied
		}
		copied := *s
		copied.db = tx
		return copied.updateLocked(id, dto, scopes...)
	})
}
