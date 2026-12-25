package schedule

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	mysqlDriver "github.com/go-sql-driver/mysql"
	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// ScriptRunner is implemented by the existing script marketplace service.
type ScriptRunner interface {
	Get(ctx context.Context, tenantID, id uint64) (*script.Response, error)
	RunCommand(ctx context.Context, tenantID, userID, hostID, scriptID uint64, values map[string]interface{}, dataScope *common.DataScopeReq) (*script.CommandRunResponse, error)
	RunInspection(ctx context.Context, tenantID, userID, hostID, scriptID uint64, values map[string]interface{}, dataScope *common.DataScopeReq) (*inspection.RunResponse, error)
}

// HostAuthorizer resolves one host inside the caller's tenant and DataScope.
type HostAuthorizer interface {
	ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error)
}

// Service manages tenant scheduled script jobs, metadata-only execution
// history and cross-instance single-flight leases.
type Service struct {
	db           *gorm.DB
	scripts      ScriptRunner
	hosts        HostAuthorizer
	now          func() time.Time
	instanceID   string
	leaseSeconds int
	maxRun       time.Duration
	workers      int
	tickInterval time.Duration
}

// NewService builds the CMDB schedule center service.
func NewService(db *gorm.DB, scripts ScriptRunner, hosts HostAuthorizer) *Service {
	return &Service{
		db:           db,
		scripts:      scripts,
		hosts:        hosts,
		now:          time.Now,
		instanceID:   newInstanceID(),
		leaseSeconds: defaultLeaseSeconds,
		maxRun:       maxJobDuration,
		workers:      workerConcurrency,
		tickInterval: DefaultTickInterval,
	}
}

const defaultLeaseSeconds = 60

const scheduleByIDAndTenantWhere = "id = ? AND tenant_id = ?"

func newInstanceID() string {
	return strconv.Itoa(os.Getpid()) + "-" + strconv.FormatInt(time.Now().UnixNano(), 10)
}

// Migrate ensures the schedule tables exist for tests and AutoMigrate
// deployments; production schema changes also ship SQL 000058.
func (s *Service) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.AutoMigrate(&Job{}, &Run{}, &Lease{})
}

func isDuplicateKeyError(err error) bool {
	var mysqlErr *mysqlDriver.MySQLError
	return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
}

func hasControlChars(value string, allowWhitespace bool) bool {
	for _, r := range value {
		if r == 0 {
			return true
		}
		if allowWhitespace && (r == '\n' || r == '\r' || r == '\t') {
			continue
		}
		if unicode.IsControl(r) {
			return true
		}
	}
	return false
}

func escapeLike(value string) string {
	return strings.NewReplacer("\\", "\\\\", "%", "\\%", "_", "\\_").Replace(value)
}

func utcTimePtr(value time.Time) *time.Time {
	utc := value.UTC()
	return &utc
}

func formatTimePtr(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := value.UTC().Format(time.RFC3339)
	return &formatted
}

func encodeUint64s(ids []uint64) datatypes.JSON {
	if ids == nil {
		ids = []uint64{}
	}
	raw, _ := json.Marshal(ids)
	return datatypes.JSON(raw)
}

func decodeUint64s(raw datatypes.JSON) []uint64 {
	ids := []uint64{}
	if len(raw) == 0 {
		return ids
	}
	_ = json.Unmarshal(raw, &ids)
	if ids == nil {
		ids = []uint64{}
	}
	return ids
}

func encodeParams(values map[string]interface{}) datatypes.JSON {
	if values == nil {
		values = map[string]interface{}{}
	}
	raw, _ := json.Marshal(values)
	return datatypes.JSON(raw)
}

func decodeParams(raw datatypes.JSON) map[string]interface{} {
	values := map[string]interface{}{}
	if len(raw) == 0 {
		return values
	}
	_ = json.Unmarshal(raw, &values)
	if values == nil {
		values = map[string]interface{}{}
	}
	return values
}

func encodeHostResults(results []HostResult) datatypes.JSON {
	if results == nil {
		results = []HostResult{}
	}
	raw, _ := json.Marshal(results)
	return datatypes.JSON(raw)
}

func decodeHostResults(raw datatypes.JSON) []HostResult {
	results := []HostResult{}
	if len(raw) == 0 {
		return results
	}
	_ = json.Unmarshal(raw, &results)
	if results == nil {
		results = []HostResult{}
	}
	return results
}

func jobResponse(row *Job) *Response {
	if row == nil {
		return nil
	}
	return &Response{
		ID:             row.ID,
		Name:           row.Name,
		Description:    row.Description,
		ScriptID:       row.ScriptID,
		ScriptKey:      row.ScriptKey,
		ScriptName:     row.ScriptName,
		ScriptKind:     row.ScriptKind,
		ScriptBuiltin:  row.ScriptBuiltin,
		HostIDs:        decodeUint64s(row.HostIDs),
		Params:         decodeParams(row.Params),
		CronExpr:       row.CronExpr,
		Timezone:       row.Timezone,
		Enabled:        row.Enabled,
		NextFireAt:     formatTimePtr(row.NextFireAt),
		LastRunAt:      formatTimePtr(row.LastRunAt),
		LastRunID:      row.LastRunID,
		LastRunStatus:  row.LastRunStatus,
		LastErrorKey:   row.LastErrorKey,
		LastDurationMs: row.LastDurationMs,
		CreatedBy:      row.CreatedBy,
		UpdatedBy:      row.UpdatedBy,
		CreatedAt:      row.CreatedAt.UTC().Format(time.RFC3339),
		UpdatedAt:      row.UpdatedAt.UTC().Format(time.RFC3339),
	}
}

func runResponse(row *Run) *RunResponse {
	if row == nil {
		return nil
	}
	return &RunResponse{
		ID:            row.ID,
		JobID:         row.JobID,
		TriggerSource: row.TriggerSource,
		ScheduledFor:  formatTimePtr(row.ScheduledFor),
		Status:        row.Status,
		HostCount:     row.HostCount,
		SuccessCount:  row.SuccessCount,
		FailedCount:   row.FailedCount,
		ErrorKey:      row.ErrorKey,
		DurationMs:    row.DurationMs,
		OperatorID:    row.OperatorID,
		HostResults:   decodeHostResults(row.HostResults),
		StartedAt:     row.StartedAt.UTC().Format(time.RFC3339),
		FinishedAt:    formatTimePtr(row.FinishedAt),
	}
}

func normalizeNameDescription(name, description string) (string, string, error) {
	name = strings.TrimSpace(name)
	description = strings.TrimSpace(description)
	if name == "" {
		return "", "", errors.New(keyNameRequired)
	}
	if hasControlChars(name, false) {
		return "", "", errors.New(keyNameInvalid)
	}
	if utf8.RuneCountInString(name) > maxJobNameRunes {
		return "", "", errors.New(keyNameTooLong)
	}
	if hasControlChars(description, false) || utf8.RuneCountInString(description) > maxJobDescriptionRunes {
		return "", "", errors.New(keyDescriptionTooLong)
	}
	return name, description, nil
}

func normalizeHostIDs(ids []uint64) ([]uint64, error) {
	if len(ids) == 0 {
		return nil, errors.New(keyHostsRequired)
	}
	if len(ids) > maxScheduleHosts {
		return nil, errors.New(keyTooManyHosts)
	}
	out := make([]uint64, len(ids))
	seen := make(map[uint64]struct{}, len(ids))
	for i, id := range ids {
		if id == 0 {
			return nil, errors.New(keyInvalidHost)
		}
		if _, duplicate := seen[id]; duplicate {
			return nil, errors.New(keyInvalidHost)
		}
		seen[id] = struct{}{}
		out[i] = id
	}
	return out, nil
}

func validateParamsSize(values map[string]interface{}) (datatypes.JSON, error) {
	encoded := encodeParams(values)
	if len(encoded) > maxScheduleParamsBytes {
		return nil, errors.New(keyParamsTooLong)
	}
	return encoded, nil
}

func (s *Service) scriptFor(ctx context.Context, tenantID, scriptID uint64) (*script.Response, error) {
	if scriptID == 0 {
		return nil, errors.New(keyScriptRequired)
	}
	if s == nil || s.scripts == nil {
		return nil, errors.New(keyRequestFailed)
	}
	row, err := s.scripts.Get(ctx, tenantID, scriptID)
	if err != nil {
		return nil, err
	}
	if row == nil {
		return nil, errors.New(script.KeyNotFound)
	}
	return row, nil
}

// Script returns one visible script for handler-side permission validation.
func (s *Service) Script(ctx context.Context, tenantID, scriptID uint64) (*script.Response, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	return s.scriptFor(ctx, tenantID, scriptID)
}

func (s *Service) validateScriptAndParams(ctx context.Context, tenantID uint64, req Request) (*script.Response, datatypes.JSON, error) {
	row, err := s.scriptFor(ctx, tenantID, req.ScriptID)
	if err != nil {
		return nil, nil, err
	}
	if row.Status != script.StatusActive {
		return nil, nil, errors.New(script.KeyDisabled)
	}
	paramsJSON, err := validateParamsSize(req.Params)
	if err != nil {
		return nil, nil, err
	}
	if err := script.ValidateParameterValues(row.Parameters, req.Params); err != nil {
		return nil, nil, err
	}
	return row, paramsJSON, nil
}

func (s *Service) authorizeHosts(ctx context.Context, hostIDs []uint64, dataScope *common.DataScopeReq) error {
	if s == nil || s.hosts == nil {
		return errors.New(keyRequestFailed)
	}
	for _, hostID := range hostIDs {
		target, err := s.hosts.ResolveRemoteTarget(ctx, hostID, dataScope)
		if err != nil {
			return err
		}
		if target == nil || target.HostID == 0 {
			return errors.New("business.cmdb.host.notFound")
		}
	}
	return nil
}

func (s *Service) normalizedCron(req Request, now time.Time) (normalized string, timezone string, next *time.Time, err error) {
	parsed, err := ParseCron(req.CronExpr)
	if err != nil {
		return "", "", nil, err
	}
	tzName, location, err := ParseTimezone(req.Timezone)
	if err != nil {
		return "", "", nil, err
	}
	if req.Enabled {
		fireAt, nextErr := parsed.Next(now, location)
		if nextErr != nil {
			return "", "", nil, nextErr
		}
		next = utcTimePtr(fireAt)
	}
	return parsed.Expr, tzName, next, nil
}

// List returns current-tenant schedule jobs with keyword/state/kind filters.
func (s *Service) List(ctx context.Context, tenantID uint64, query ListQuery) ([]Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	tx := s.db.WithContext(ctx).Model(&Job{}).Where("tenant_id = ?", tenantID)
	if keyword := strings.ToLower(strings.TrimSpace(query.Keyword)); keyword != "" {
		pattern := "%" + escapeLike(keyword) + "%"
		tx = tx.Where("(LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(script_key) LIKE ?)", pattern, pattern, pattern)
	}
	switch strings.ToLower(strings.TrimSpace(query.Enabled)) {
	case "true", "1", "enabled":
		tx = tx.Where("enabled = ?", true)
	case "false", "0", "disabled":
		tx = tx.Where("enabled = ?", false)
	}
	if kind := strings.ToLower(strings.TrimSpace(query.ScriptKind)); kind == script.KindCommand || kind == script.KindInspection {
		tx = tx.Where("script_kind = ?", kind)
	}
	var rows []Job
	if err := tx.Order("updated_at DESC, id DESC").Limit(maxListedJobs).Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]Response, 0, len(rows))
	for i := range rows {
		out = append(out, *jobResponse(&rows[i]))
	}
	return out, nil
}

func (s *Service) getJob(ctx context.Context, tenantID, id uint64) (*Job, error) {
	if s == nil || s.db == nil || id == 0 {
		return nil, errors.New(keyNotFound)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var row Job
	err := s.db.WithContext(ctx).Where(scheduleByIDAndTenantWhere, id, tenantID).First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errors.New(keyNotFound)
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

// Get returns one current-tenant schedule job.
func (s *Service) Get(ctx context.Context, tenantID, id uint64) (*Response, error) {
	row, err := s.getJob(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	return jobResponse(row), nil
}

// Create validates and inserts one tenant schedule job plus its lease row.
func (s *Service) Create(ctx context.Context, tenantID, userID uint64, req Request, dataScope *common.DataScopeReq) (*Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	name, description, err := normalizeNameDescription(req.Name, req.Description)
	if err != nil {
		return nil, err
	}
	scriptRow, paramsJSON, err := s.validateScriptAndParams(ctx, tenantID, req)
	if err != nil {
		return nil, err
	}
	hostIDs, err := normalizeHostIDs(req.HostIDs)
	if err != nil {
		return nil, err
	}
	if err := s.authorizeHosts(ctx, hostIDs, dataScope); err != nil {
		return nil, err
	}
	now := s.now()
	cronExpr, timezone, next, err := s.normalizedCron(req, now)
	if err != nil {
		return nil, err
	}
	var existing int64
	if err := s.db.WithContext(ctx).Model(&Job{}).Where("tenant_id = ? AND name = ?", tenantID, name).Count(&existing).Error; err != nil {
		return nil, err
	}
	if existing > 0 {
		return nil, errors.New(keyNameExists)
	}
	actor := strconv.FormatUint(userID, 10)
	row := Job{
		TenantID:      tenantID,
		Name:          name,
		Description:   description,
		ScriptID:      scriptRow.ID,
		ScriptKey:     scriptRow.Key,
		ScriptName:    scriptRow.Name,
		ScriptKind:    scriptRow.Kind,
		ScriptBuiltin: scriptRow.Builtin,
		CronExpr:      cronExpr,
		Timezone:      timezone,
		HostIDs:       encodeUint64s(hostIDs),
		Params:        paramsJSON,
		Enabled:       req.Enabled,
		NextFireAt:    next,
		CreatedBy:     actor,
		UpdatedBy:     actor,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	txCtx, cancel := writeContext(ctx)
	defer cancel()
	if err := s.db.WithContext(txCtx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&row).Error; err != nil {
			if isDuplicateKeyError(err) {
				return errors.New(keyNameExists)
			}
			return err
		}
		lease := Lease{JobID: row.ID, CreatedAt: now, UpdatedAt: now}
		return tx.Create(&lease).Error
	}); err != nil {
		return nil, err
	}
	return jobResponse(&row), nil
}

// Update replaces one tenant schedule job, preserving its next fire cursor when
// cron, timezone and enabled state are unchanged.
func (s *Service) Update(ctx context.Context, tenantID, userID, id uint64, req Request, dataScope *common.DataScopeReq) (*Response, error) {
	existing, err := s.getJob(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	name, description, err := normalizeNameDescription(req.Name, req.Description)
	if err != nil {
		return nil, err
	}
	scriptRow, paramsJSON, err := s.validateScriptAndParams(ctx, tenantID, req)
	if err != nil {
		return nil, err
	}
	hostIDs, err := normalizeHostIDs(req.HostIDs)
	if err != nil {
		return nil, err
	}
	if err := s.authorizeHosts(ctx, hostIDs, dataScope); err != nil {
		return nil, err
	}
	now := s.now()
	parsed, err := ParseCron(req.CronExpr)
	if err != nil {
		return nil, err
	}
	timezone, location, err := ParseTimezone(req.Timezone)
	if err != nil {
		return nil, err
	}
	var next *time.Time
	if req.Enabled {
		if existing.Enabled && existing.CronExpr == parsed.Expr && existing.Timezone == timezone && existing.NextFireAt != nil {
			next = existing.NextFireAt
		} else {
			fireAt, nextErr := parsed.Next(now, location)
			if nextErr != nil {
				return nil, nextErr
			}
			next = utcTimePtr(fireAt)
		}
	}
	var duplicate int64
	if err := s.db.WithContext(ctx).Model(&Job{}).
		Where("tenant_id = ? AND name = ? AND id <> ?", tenantID, name, id).Count(&duplicate).Error; err != nil {
		return nil, err
	}
	if duplicate > 0 {
		return nil, errors.New(keyNameExists)
	}
	updates := map[string]interface{}{
		"name":           name,
		"description":    description,
		"script_id":      scriptRow.ID,
		"script_key":     scriptRow.Key,
		"script_name":    scriptRow.Name,
		"script_kind":    scriptRow.Kind,
		"script_builtin": scriptRow.Builtin,
		"cron_expr":      parsed.Expr,
		"timezone":       timezone,
		"host_ids":       encodeUint64s(hostIDs),
		"params":         paramsJSON,
		"enabled":        req.Enabled,
		"next_fire_at":   next,
		"updated_by":     strconv.FormatUint(userID, 10),
		"updated_at":     now,
	}
	writeCtx, cancel := writeContext(ctx)
	defer cancel()
	result := s.db.WithContext(writeCtx).Model(&Job{}). // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
								Where(scheduleByIDAndTenantWhere, id, tenantID).
								Updates(updates) // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
	if result.Error != nil {
		if isDuplicateKeyError(result.Error) {
			return nil, errors.New(keyNameExists)
		}
		return nil, result.Error
	}
	if result.RowsAffected == 0 {
		if _, getErr := s.getJob(ctx, tenantID, id); getErr != nil {
			return nil, getErr
		}
	}
	return s.Get(ctx, tenantID, id)
}

// Delete removes one tenant job and its lease/run history.
func (s *Service) Delete(ctx context.Context, tenantID, id uint64) error {
	if _, err := s.getJob(ctx, tenantID, id); err != nil {
		return err
	}
	writeCtx, cancel := writeContext(ctx)
	defer cancel()
	return s.db.WithContext(writeCtx).Transaction(func(tx *gorm.DB) error {
		// Keep lock ordering consistent with claim/finalize: lease -> run -> job.
		if err := tx.Where("job_id = ?", id).Delete(&Lease{}).Error; err != nil {
			return err
		}
		if err := tx.Where("tenant_id = ? AND job_id = ?", tenantID, id).Delete(&Run{}).Error; err != nil {
			return err
		}
		result := tx.Where(scheduleByIDAndTenantWhere, id, tenantID).Delete(&Job{})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errors.New(keyNotFound)
		}
		return nil
	})
}

// SetEnabled enables or disables automatic scheduling for one tenant job.
func (s *Service) SetEnabled(ctx context.Context, tenantID, userID, id uint64, enabled bool) (*Response, error) {
	existing, err := s.getJob(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	if existing.Enabled == enabled && (!enabled || existing.NextFireAt != nil) {
		return jobResponse(existing), nil
	}
	now := s.now()
	var next *time.Time
	if enabled {
		parsed, err := ParseCron(existing.CronExpr)
		if err != nil {
			return nil, err
		}
		_, location, err := ParseTimezone(existing.Timezone)
		if err != nil {
			return nil, err
		}
		fireAt, err := parsed.Next(now, location)
		if err != nil {
			return nil, err
		}
		next = utcTimePtr(fireAt)
	}
	result := s.db.WithContext(ctx).Model(&Job{}).
		Where(scheduleByIDAndTenantWhere, id, tenantID).
		Updates(map[string]interface{}{
			"enabled":      enabled,
			"next_fire_at": next,
			"updated_by":   strconv.FormatUint(userID, 10),
			"updated_at":   now,
		})
	if result.Error != nil {
		return nil, result.Error
	}
	if result.RowsAffected == 0 {
		if _, getErr := s.getJob(ctx, tenantID, id); getErr != nil {
			return nil, getErr
		}
	}
	return s.Get(ctx, tenantID, id)
}

// Preview validates a cron/timezone pair and returns the next five fire times.
func (s *Service) Preview(ctx context.Context, req PreviewRequest) (*PreviewResponse, error) {
	now := s.now()
	expr, timezone, next, err := PreviewCron(req.CronExpr, req.Timezone, now, 5)
	if err != nil {
		return nil, err
	}
	out := PreviewResponse{CronExpr: expr, Timezone: timezone, NextFireAt: make([]string, 0, len(next))}
	for _, fireAt := range next {
		out.NextFireAt = append(out.NextFireAt, fireAt.Format(time.RFC3339))
	}
	return &out, nil
}

// ListRuns returns metadata-only execution history for one tenant job, newest
// first, bounded by limit (default 20, max 100).
func (s *Service) ListRuns(ctx context.Context, tenantID, jobID uint64, limit int) ([]RunResponse, error) {
	if _, err := s.getJob(ctx, tenantID, jobID); err != nil {
		return nil, err
	}
	if limit <= 0 {
		limit = defaultListedRuns
	}
	if limit > maxListedRuns {
		limit = maxListedRuns
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var rows []Run
	if err := s.db.WithContext(ctx).
		Where("tenant_id = ? AND job_id = ?", tenantID, jobID).
		Order("id DESC").Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]RunResponse, 0, len(rows))
	for i := range rows {
		out = append(out, *runResponse(&rows[i]))
	}
	return out, nil
}
