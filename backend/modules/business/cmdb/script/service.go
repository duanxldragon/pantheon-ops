package script

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	mysqlDriver "github.com/go-sql-driver/mysql"
	"gorm.io/gorm"
)

func isDuplicateKeyError(err error) bool {
	var mysqlErr *mysqlDriver.MySQLError
	return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
}

const maxListedScripts = 200

// CommandExecutor is implemented by the existing single-host command service.
type CommandExecutor interface {
	Execute(ctx context.Context, tenantID, userID, hostID uint64, req command.ExecuteRequest, dataScope *common.DataScopeReq) (*command.ExecuteResponse, error)
}

// InspectionExecutor is implemented by the inspection service custom DSL runner.
type InspectionExecutor interface {
	RunCustom(ctx context.Context, tenantID, userID, hostID uint64, req inspection.CustomInspectionRequest, dataScope *common.DataScopeReq) (*inspection.RunResponse, error)
}

// Service manages marketplace script definitions and runs them through the
// existing bounded single-host command/inspection execution services.
type Service struct {
	db          *gorm.DB
	commands    CommandExecutor
	inspections InspectionExecutor
}

// NewService builds the CMDB script marketplace service.
func NewService(db *gorm.DB, commands CommandExecutor, inspections InspectionExecutor) *Service {
	return &Service{db: db, commands: commands, inspections: inspections}
}

// Migrate ensures the script marketplace table exists for tests and
// AutoMigrate deployments; production schema changes also ship SQL 000057.
func (s *Service) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.AutoMigrate(&Script{})
}

func responseOf(row *Script) *Response {
	if row == nil {
		return nil
	}
	params, err := parseParametersJSON(row.Parameters)
	if err != nil {
		params = []ParameterDef{}
	}
	checks, err := parseChecksJSON(row.Checks)
	if err != nil {
		checks = []CheckDef{}
	}
	return &Response{
		ID:             row.ID,
		Key:            row.Key,
		Name:           row.Name,
		Description:    row.Description,
		Kind:           row.Kind,
		Body:           row.Body,
		Parameters:     params,
		Checks:         checks,
		TimeoutSeconds: row.TimeoutSeconds,
		Status:         row.Status,
		Version:        row.Version,
		Builtin:        row.IsBuiltin,
		CreatedBy:      row.CreatedBy,
		UpdatedBy:      row.UpdatedBy,
		CreatedAt:      row.CreatedAt.Format(time.RFC3339),
		UpdatedAt:      row.UpdatedAt.Format(time.RFC3339),
	}
}

func escapeLikePattern(value string) string {
	return strings.NewReplacer("\\", "\\\\", "%", "\\%", "_", "\\_").Replace(value)
}

// List returns built-in and current-tenant scripts, excluding other tenants.
func (s *Service) List(ctx context.Context, tenantID uint64, query ListQuery) ([]Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(KeyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	tx := s.db.WithContext(ctx).Model(&Script{}).
		Where("is_builtin = ? OR tenant_id = ?", true, tenantID)
	if kind := strings.ToLower(strings.TrimSpace(query.Kind)); kind == KindCommand || kind == KindInspection {
		tx = tx.Where("kind = ?", kind)
	}
	if status := strings.ToLower(strings.TrimSpace(query.Status)); status == StatusActive || status == StatusDisabled {
		tx = tx.Where("status = ?", status)
	}
	if keyword := strings.ToLower(strings.TrimSpace(query.Keyword)); keyword != "" {
		pattern := "%" + escapeLikePattern(keyword) + "%"
		tx = tx.Where("(LOWER(name) LIKE ? OR LOWER(`key`) LIKE ?)", pattern, pattern)
	}
	var rows []Script
	if err := tx.Order("is_builtin DESC, updated_at DESC, id DESC").Limit(maxListedScripts).Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]Response, 0, len(rows))
	for i := range rows {
		out = append(out, *responseOf(&rows[i]))
	}
	return out, nil
}

func (s *Service) getModel(ctx context.Context, tenantID, id uint64) (*Script, error) {
	if s == nil || s.db == nil || id == 0 {
		return nil, errors.New(KeyNotFound)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var row Script
	err := s.db.WithContext(ctx).
		Where("id = ? AND (is_builtin = ? OR tenant_id = ?)", id, true, tenantID).
		First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errors.New(KeyNotFound)
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

// Get returns one visible built-in or tenant script.
func (s *Service) Get(ctx context.Context, tenantID, id uint64) (*Response, error) {
	row, err := s.getModel(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	return responseOf(row), nil
}

// Create inserts one tenant-owned script after strict validation and key
// uniqueness across built-ins and the caller tenant.
func (s *Service) Create(ctx context.Context, tenantID, userID uint64, req Request) (*Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(KeyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	def, err := ValidateDefinition(req)
	if err != nil {
		return nil, err
	}
	var existing int64
	if err := s.db.WithContext(ctx).Model(&Script{}).
		Where("`key` = ? AND (is_builtin = ? OR tenant_id = ?)", def.Key, true, tenantID).
		Count(&existing).Error; err != nil {
		return nil, err
	}
	if existing > 0 {
		return nil, errors.New(KeyKeyExists)
	}
	now := time.Now()
	actor := strconv.FormatUint(userID, 10)
	row := Script{
		TenantID:       tenantID,
		Key:            def.Key,
		Name:           def.Name,
		Description:    def.Description,
		Kind:           def.Kind,
		IsBuiltin:      false,
		Body:           def.Body,
		Parameters:     def.ParametersJSON,
		Checks:         def.ChecksJSON,
		TimeoutSeconds: def.TimeoutSeconds,
		Status:         def.Status,
		Version:        1,
		CreatedBy:      actor,
		UpdatedBy:      actor,
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	if err := s.db.WithContext(ctx).Create(&row).Error; err != nil {
		if isDuplicateKeyError(err) {
			return nil, errors.New(KeyKeyExists)
		}
		return nil, err
	}
	return responseOf(&row), nil
}

// Update replaces one tenant-owned script; built-ins are immutable.
func (s *Service) Update(ctx context.Context, tenantID, userID, id uint64, req Request) (*Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(KeyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	existing, err := s.getModel(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	if existing.IsBuiltin {
		return nil, errors.New(KeyBuiltinReadonly)
	}
	if existing.TenantID != tenantID {
		return nil, errors.New(KeyNotFound)
	}
	def, err := ValidateDefinition(req)
	if err != nil {
		return nil, err
	}
	if def.Key != existing.Key {
		return nil, errors.New(KeyKeyImmutable)
	}
	if def.Kind != existing.Kind {
		return nil, errors.New(KeyKindImmutable)
	}
	var duplicate int64
	if err := s.db.WithContext(ctx).Model(&Script{}).
		Where("`key` = ? AND id <> ? AND (is_builtin = ? OR tenant_id = ?)", def.Key, id, true, tenantID).
		Count(&duplicate).Error; err != nil {
		return nil, err
	}
	if duplicate > 0 {
		return nil, errors.New(KeyKeyExists)
	}
	now := time.Now()
	actor := strconv.FormatUint(userID, 10)
	updates := map[string]interface{}{
		"key":             def.Key,
		"name":            def.Name,
		"description":     def.Description,
		"kind":            def.Kind,
		"body":            def.Body,
		"parameters":      def.ParametersJSON,
		"checks":          def.ChecksJSON,
		"timeout_seconds": def.TimeoutSeconds,
		"status":          def.Status,
		"version":         existing.Version + 1,
		"updated_by":      actor,
		"updated_at":      now,
	}
	result := s.db.WithContext(ctx).Model(&Script{}). // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
								Where("id = ? AND tenant_id = ? AND is_builtin = ?", id, tenantID, false).
								Updates(updates) // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
	if result.Error != nil {
		if isDuplicateKeyError(result.Error) {
			return nil, errors.New(KeyKeyExists)
		}
		return nil, result.Error
	}
	if result.RowsAffected == 0 {
		return nil, errors.New(KeyNotFound)
	}
	return s.Get(ctx, tenantID, id)
}

// Delete removes one tenant-owned script; built-ins cannot be deleted.
func (s *Service) Delete(ctx context.Context, tenantID, id uint64) error {
	if s == nil || s.db == nil {
		return errors.New(KeyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	existing, err := s.getModel(ctx, tenantID, id)
	if err != nil {
		return err
	}
	if existing.IsBuiltin {
		return errors.New(KeyBuiltinReadonly)
	}
	if existing.TenantID != tenantID {
		return errors.New(KeyNotFound)
	}
	result := s.db.WithContext(ctx).Where("id = ? AND tenant_id = ? AND is_builtin = ?", id, tenantID, false).Delete(&Script{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New(KeyNotFound)
	}
	return nil
}

func (s *Service) runnable(ctx context.Context, tenantID, id uint64, wantKind string) (*Script, []ParameterDef, []CheckDef, error) {
	row, err := s.getModel(ctx, tenantID, id)
	if err != nil {
		return nil, nil, nil, err
	}
	if row.Kind != wantKind {
		return nil, nil, nil, errors.New(KeyKindMismatch)
	}
	if row.Status != StatusActive {
		return nil, nil, nil, errors.New(KeyDisabled)
	}
	params, err := parseParametersJSON(row.Parameters)
	if err != nil {
		return nil, nil, nil, errors.New(KeyParametersInvalid)
	}
	checks, err := parseChecksJSON(row.Checks)
	if err != nil {
		return nil, nil, nil, errors.New(KeyChecksInvalid)
	}
	return row, params, checks, nil
}

// RunCommand renders and executes a command-kind script through the existing
// single-host command service; output remains transient in the response.
func (s *Service) RunCommand(
	ctx context.Context,
	tenantID, userID, hostID, scriptID uint64,
	values map[string]interface{},
	dataScope *common.DataScopeReq,
) (*CommandRunResponse, error) {
	if s == nil || s.commands == nil {
		return nil, errors.New(KeyRequestFailed)
	}
	row, params, _, err := s.runnable(ctx, tenantID, scriptID, KindCommand)
	if err != nil {
		return nil, err
	}
	rendered, err := RenderTemplate(row.Body, params, values)
	if err != nil {
		return nil, err
	}
	resp, err := s.commands.Execute(ctx, tenantID, userID, hostID, command.ExecuteRequest{
		Command:        rendered,
		TimeoutSeconds: row.TimeoutSeconds,
	}, dataScope)
	if err != nil {
		return nil, err
	}
	if resp == nil {
		return nil, errors.New(KeyRequestFailed)
	}
	return &CommandRunResponse{
		ScriptID:    row.ID,
		ScriptKey:   row.Key,
		ID:          resp.ID,
		HostID:      resp.HostID,
		Result:      resp.Result,
		ExitCode:    resp.ExitCode,
		Stdout:      resp.Stdout,
		Stderr:      resp.Stderr,
		Truncated:   resp.Truncated,
		OutputBytes: resp.OutputBytes,
		DurationMs:  resp.DurationMs,
		OccurredAt:  resp.OccurredAt,
	}, nil
}

// RunInspection renders declared DSL checks and executes them through the
// inspection service; only check statuses/fixed summaries enter history.
func (s *Service) RunInspection(
	ctx context.Context,
	tenantID, userID, hostID, scriptID uint64,
	values map[string]interface{},
	dataScope *common.DataScopeReq,
) (*inspection.RunResponse, error) {
	if s == nil || s.inspections == nil {
		return nil, errors.New(KeyRequestFailed)
	}
	row, params, checks, err := s.runnable(ctx, tenantID, scriptID, KindInspection)
	if err != nil {
		return nil, err
	}
	commands, err := renderChecks(checks, params, values)
	if err != nil {
		return nil, err
	}
	specs := make([]inspection.CustomCheckSpec, 0, len(checks))
	for i, check := range checks {
		expectExitCode := 0
		if check.ExpectExitCode != nil {
			expectExitCode = *check.ExpectExitCode
		}
		specs = append(specs, inspection.CustomCheckSpec{
			ID:             check.ID,
			Command:        commands[i],
			ExpectExitCode: expectExitCode,
			ExpectContains: check.ExpectContains,
			WarnOnly:       check.WarnOnly,
		})
	}
	return s.inspections.RunCustom(ctx, tenantID, userID, hostID, inspection.CustomInspectionRequest{
		Profile:        "dsl:" + row.Key,
		Checks:         specs,
		TimeoutSeconds: row.TimeoutSeconds,
	}, dataScope)
}

func intPtr(value int) *int {
	return &value
}

func builtinScriptRequests() []Request {
	return []Request{
		{
			Key:            "uptime",
			Name:           "系统运行时间",
			Description:    "查看 Linux 主机运行时间与负载概况。",
			Kind:           KindCommand,
			Body:           "uptime",
			TimeoutSeconds: 15,
			Status:         StatusActive,
		},
		{
			Key:            "disk-usage",
			Name:           "磁盘使用率",
			Description:    "查看指定挂载点或目录所在设备的磁盘使用率。",
			Kind:           KindCommand,
			Body:           "df -h -- {{path}}",
			TimeoutSeconds: 15,
			Status:         StatusActive,
			Parameters: []ParameterDef{{
				Key:         "path",
				Label:       "路径",
				Type:        "string",
				Required:    true,
				Default:     "/",
				Pattern:     `^/[A-Za-z0-9._/-]*$`,
				MaxLength:   200,
				Description: "Linux 绝对路径，例如 / 或 /var/log",
			}},
		},
		{
			Key:            "service-status",
			Name:           "服务状态查询",
			Description:    "查询一个 systemd 服务单元的当前状态。",
			Kind:           KindCommand,
			Body:           "systemctl is-active -- {{service}}",
			TimeoutSeconds: 15,
			Status:         StatusActive,
			Parameters: []ParameterDef{{
				Key:         "service",
				Label:       "服务单元",
				Type:        "string",
				Required:    true,
				Pattern:     `^[A-Za-z0-9_.@-]+$`,
				MaxLength:   64,
				Description: "服务名，例如 sshd 或 nginx.service",
			}},
		},
		{
			Key:         "linux-readiness",
			Name:        "Linux 基础就绪巡检",
			Description: "通过声明式只读检查验证内核、根目录、负载与 systemd 状态。",
			Kind:        KindInspection,
			Checks: []CheckDef{
				{ID: "kernel", Label: "内核信息可读", Command: "uname -s", ExpectExitCode: intPtr(0)},
				{ID: "root-readable", Label: "根目录可读", Command: "test -r /", ExpectExitCode: intPtr(0)},
				{ID: "loadavg-readable", Label: "负载信息可读", Command: "cat /proc/loadavg", ExpectExitCode: intPtr(0)},
				{ID: "systemd-running", Label: "systemd 正常运行", Command: "systemctl is-system-running", ExpectExitCode: intPtr(0), WarnOnly: true},
			},
			TimeoutSeconds: 10,
			Status:         StatusActive,
		},
	}
}

// SeedBuiltins ensures the read-only global marketplace scripts exist. It is
// idempotent and safe to call before tests/migrations create the table.
func SeedBuiltins(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("biz_cmdb_script") || !db.Migrator().HasColumn(&Script{}, "is_builtin") {
		return nil
	}
	now := time.Now()
	for _, req := range builtinScriptRequests() {
		def, err := ValidateDefinition(req)
		if err != nil {
			return err
		}
		var existing Script
		err = db.Where("tenant_id = 0 AND `key` = ?", def.Key).Limit(1).First(&existing).Error
		if err == nil {
			if !existing.IsBuiltin {
				if err := db.Model(&Script{}).Where("id = ?", existing.ID).Updates(map[string]interface{}{
					"name":            def.Name,
					"description":     def.Description,
					"kind":            def.Kind,
					"is_builtin":      true,
					"body":            def.Body,
					"parameters":      def.ParametersJSON,
					"checks":          def.ChecksJSON,
					"timeout_seconds": def.TimeoutSeconds,
					"status":          def.Status,
					"updated_at":      now,
				}).Error; err != nil {
					return err
				}
			}
			continue
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		row := Script{
			TenantID:       0,
			Key:            def.Key,
			Name:           def.Name,
			Description:    def.Description,
			Kind:           def.Kind,
			IsBuiltin:      true,
			Body:           def.Body,
			Parameters:     def.ParametersJSON,
			Checks:         def.ChecksJSON,
			TimeoutSeconds: def.TimeoutSeconds,
			Status:         def.Status,
			Version:        1,
			CreatedBy:      "system",
			UpdatedBy:      "system",
			CreatedAt:      now,
			UpdatedAt:      now,
		}
		if err := db.Create(&row).Error; err != nil {
			return err
		}
	}
	return nil
}
