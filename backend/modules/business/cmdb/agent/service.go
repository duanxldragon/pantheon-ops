package agent

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	mysqlDriver "github.com/go-sql-driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Service manages tenant Agent bindings, one-time tokens and the
// token-authenticated read-only report path.
type Service struct {
	db  *gorm.DB
	now func() time.Time
}

// NewService builds the CMDB Agent management service.
func NewService(db *gorm.DB) *Service {
	return &Service{db: db, now: time.Now}
}

const agentByIDAndTenantWhere = "id = ? AND tenant_id = ?"

// Migrate ensures the agent table exists for tests and AutoMigrate
// deployments; production schema changes also ship SQL 000059.
func (s *Service) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.AutoMigrate(&Agent{})
}

func isDuplicateKeyError(err error) bool {
	var mysqlErr *mysqlDriver.MySQLError
	return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
}

func hasControlChars(value string) bool {
	for _, r := range value {
		if unicode.IsControl(r) {
			return true
		}
	}
	return false
}

func escapeLike(value string) string {
	return strings.NewReplacer("\\", "\\\\", "%", "\\%", "_", "\\_").Replace(value)
}

func formatTimePtr(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := value.UTC().Format(time.RFC3339)
	return &formatted
}

func normalizeAgentName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" {
		return "", errors.New(keyNameRequired)
	}
	if hasControlChars(name) {
		return "", errors.New(keyNameInvalid)
	}
	if utf8.RuneCountInString(name) > maxAgentNameRunes {
		return "", errors.New(keyNameTooLong)
	}
	return name, nil
}

type hostInfo struct {
	ID       uint64
	Hostname string
	IP       string
	Status   string
}

func (s *Service) hostInfos(ctx context.Context, tenantID uint64, hostIDs []uint64) (map[uint64]hostInfo, error) {
	out := make(map[uint64]hostInfo, len(hostIDs))
	if len(hostIDs) == 0 {
		return out, nil
	}
	var rows []host.Host
	if err := s.db.WithContext(ctx).
		Select("id", "hostname", "ip", "status").
		Where("tenant_id = ? AND id IN ?", tenantID, hostIDs).
		Find(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		out[row.ID] = hostInfo{ID: row.ID, Hostname: row.Hostname, IP: row.IP, Status: row.Status}
	}
	return out, nil
}

func agentResponse(row *Agent, hostRow hostInfo, includeToken string) *Response {
	if row == nil {
		return nil
	}
	resp := &Response{
		ID:               row.ID,
		Name:             row.Name,
		HostID:           row.HostID,
		HostName:         hostRow.Hostname,
		HostIP:           hostRow.IP,
		HostStatus:       hostRow.Status,
		Status:           row.Status,
		TokenHint:        row.TokenHint,
		Token:            includeToken,
		LastReportAt:     formatTimePtr(row.LastReportAt),
		LastAgentVersion: row.LastAgentVer,
		ReportCount:      row.ReportCount,
		CreatedBy:        row.CreatedBy,
		UpdatedBy:        row.UpdatedBy,
		CreatedAt:        row.CreatedAt.UTC().Format(time.RFC3339),
		UpdatedAt:        row.UpdatedAt.UTC().Format(time.RFC3339),
	}
	return resp
}

func (s *Service) getRow(ctx context.Context, tenantID, id uint64) (*Agent, error) {
	if s == nil || s.db == nil || id == 0 {
		return nil, errors.New(keyNotFound)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var row Agent
	err := s.db.WithContext(ctx).Where(agentByIDAndTenantWhere, id, tenantID).First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errors.New(keyNotFound)
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func (s *Service) responseFor(ctx context.Context, tenantID uint64, row *Agent, token string) (*Response, error) {
	infos, err := s.hostInfos(ctx, tenantID, []uint64{row.HostID})
	if err != nil {
		return nil, err
	}
	return agentResponse(row, infos[row.HostID], token), nil
}

// List returns current-tenant agents with keyword/status filters.
func (s *Service) List(ctx context.Context, tenantID uint64, query ListQuery) ([]Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	tx := s.db.WithContext(ctx).Model(&Agent{}).
		Select("biz_cmdb_agent.*").
		Joins("LEFT JOIN biz_cmdb_host ON biz_cmdb_host.id = biz_cmdb_agent.host_id AND biz_cmdb_host.tenant_id = biz_cmdb_agent.tenant_id AND biz_cmdb_host.deleted_at IS NULL").
		Where("biz_cmdb_agent.tenant_id = ?", tenantID)
	if keyword := strings.ToLower(strings.TrimSpace(query.Keyword)); keyword != "" {
		pattern := "%" + escapeLike(keyword) + "%"
		tx = tx.Where("(LOWER(biz_cmdb_agent.name) LIKE ? OR LOWER(biz_cmdb_host.hostname) LIKE ? OR LOWER(biz_cmdb_host.ip) LIKE ?)", pattern, pattern, pattern)
	}
	if status := strings.ToLower(strings.TrimSpace(query.Status)); status == StatusActive || status == StatusDisabled {
		tx = tx.Where("biz_cmdb_agent.status = ?", status)
	}
	var rows []Agent
	if err := tx.Order("biz_cmdb_agent.updated_at DESC, biz_cmdb_agent.id DESC").Limit(maxListedAgents).Find(&rows).Error; err != nil {
		return nil, err
	}
	hostIDs := make([]uint64, 0, len(rows))
	for _, row := range rows {
		hostIDs = append(hostIDs, row.HostID)
	}
	infos, err := s.hostInfos(ctx, tenantID, hostIDs)
	if err != nil {
		return nil, err
	}
	out := make([]Response, 0, len(rows))
	for i := range rows {
		out = append(out, *agentResponse(&rows[i], infos[rows[i].HostID], ""))
	}
	return out, nil
}

// Get returns one current-tenant agent without secrets.
func (s *Service) Get(ctx context.Context, tenantID, id uint64) (*Response, error) {
	row, err := s.getRow(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	return s.responseFor(ctx, tenantID, row, "")
}

func (s *Service) authorizeHost(ctx context.Context, tenantID, hostID uint64, dataScope *common.DataScopeReq) (*host.Host, error) {
	if hostID == 0 {
		return nil, errors.New(keyHostRequired)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var row host.Host
	err := s.db.WithContext(ctx).Model(&host.Host{}). // NOSONAR gosecurity:S3649 - tenant-scoped lookup through bound parameters
								Where("tenant_id = ?", tenantID).
								Scopes(database.WithDataScope(dataScope)).
								First(&row, hostID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errors.New(keyHostNotFound)
	}
	if err != nil {
		return nil, err
	}
	if strings.EqualFold(strings.TrimSpace(row.LifecycleState), host.HostLifecycleRetired) {
		return nil, errors.New(keyHostRetired)
	}
	return &row, nil
}

func (s *Service) validateBinding(ctx context.Context, tenantID, excludeID uint64, name string, hostID uint64, dataScope *common.DataScopeReq) (*host.Host, error) {
	hostRow, err := s.authorizeHost(ctx, tenantID, hostID, dataScope)
	if err != nil {
		return nil, err
	}
	var duplicate int64
	if err := s.db.WithContext(ctx).Model(&Agent{}).
		Where("tenant_id = ? AND name = ? AND id <> ?", tenantID, name, excludeID).
		Count(&duplicate).Error; err != nil {
		return nil, err
	}
	if duplicate > 0 {
		return nil, errors.New(keyNameExists)
	}
	if err := s.db.WithContext(ctx).Model(&Agent{}).
		Where("tenant_id = ? AND host_id = ? AND id <> ?", tenantID, hostID, excludeID).
		Count(&duplicate).Error; err != nil {
		return nil, err
	}
	if duplicate > 0 {
		return nil, errors.New(keyHostBound)
	}
	return hostRow, nil
}

// Create registers one tenant Agent, issues a one-time token and returns it once.
func (s *Service) Create(ctx context.Context, tenantID, userID uint64, req Request, dataScope *common.DataScopeReq) (*Response, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	name, err := normalizeAgentName(req.Name)
	if err != nil {
		return nil, err
	}
	if req.HostID == 0 {
		return nil, errors.New(keyHostRequired)
	}
	hostRow, err := s.validateBinding(ctx, tenantID, 0, name, req.HostID, dataScope)
	if err != nil {
		return nil, err
	}
	token, err := newAgentToken()
	if err != nil {
		return nil, errors.New(keyRequestFailed)
	}
	now := s.now().UTC()
	actor := strconv.FormatUint(userID, 10)
	row := Agent{
		TenantID:  tenantID,
		Name:      name,
		HostID:    req.HostID,
		TokenHash: hashAgentToken(token),
		TokenHint: agentTokenHint(token),
		Status:    StatusActive,
		CreatedBy: actor,
		UpdatedBy: actor,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.db.WithContext(ctx).Create(&row).Error; err != nil {
		if isDuplicateKeyError(err) {
			return nil, errors.New(keyHostBound)
		}
		return nil, err
	}
	info := hostInfo{ID: hostRow.ID, Hostname: hostRow.Hostname, IP: hostRow.IP, Status: hostRow.Status}
	return agentResponse(&row, info, token), nil
}

// Update renames or rebinds one tenant Agent without rotating its token.
func (s *Service) Update(ctx context.Context, tenantID, userID, id uint64, req Request, dataScope *common.DataScopeReq) (*Response, error) {
	existing, err := s.getRow(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	name, err := normalizeAgentName(req.Name)
	if err != nil {
		return nil, err
	}
	if req.HostID == 0 {
		return nil, errors.New(keyHostRequired)
	}
	if _, err := s.validateBinding(ctx, tenantID, id, name, req.HostID, dataScope); err != nil {
		return nil, err
	}
	now := s.now().UTC()
	updates := map[string]interface{}{
		"name":       name,
		"host_id":    req.HostID,
		"updated_by": strconv.FormatUint(userID, 10),
		"updated_at": now,
	}
	result := s.db.WithContext(ctx).Model(&Agent{}). // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
								Where(agentByIDAndTenantWhere, id, tenantID).
								Updates(updates)
	if result.Error != nil {
		if isDuplicateKeyError(result.Error) {
			return nil, errors.New(keyHostBound)
		}
		return nil, result.Error
	}
	existing.Name = name
	existing.HostID = req.HostID
	existing.UpdatedBy = strconv.FormatUint(userID, 10)
	existing.UpdatedAt = now
	return s.responseFor(ctx, tenantID, existing, "")
}

// SetState enables or disables one tenant Agent; disabled tokens stop reporting.
func (s *Service) SetState(ctx context.Context, tenantID, userID, id uint64, status string) (*Response, error) {
	if _, err := s.getRow(ctx, tenantID, id); err != nil {
		return nil, err
	}
	status = strings.ToLower(strings.TrimSpace(status))
	if status != StatusActive && status != StatusDisabled {
		return nil, errors.New(keyStatusInvalid)
	}
	now := s.now().UTC()
	result := s.db.WithContext(ctx).Model(&Agent{}).
		Where(agentByIDAndTenantWhere, id, tenantID).
		Updates(map[string]interface{}{
			"status":     status,
			"updated_by": strconv.FormatUint(userID, 10),
			"updated_at": now,
		})
	if result.Error != nil {
		return nil, result.Error
	}
	return s.Get(ctx, tenantID, id)
}

// Rotate replaces the Agent token and returns the new plaintext token once.
func (s *Service) Rotate(ctx context.Context, tenantID, userID, id uint64) (*Response, error) {
	if _, err := s.getRow(ctx, tenantID, id); err != nil {
		return nil, err
	}
	token, err := newAgentToken()
	if err != nil {
		return nil, errors.New(keyRequestFailed)
	}
	now := s.now().UTC()
	result := s.db.WithContext(ctx).Model(&Agent{}).
		Where(agentByIDAndTenantWhere, id, tenantID).
		Updates(map[string]interface{}{
			"token_hash": hashAgentToken(token),
			"token_hint": agentTokenHint(token),
			"updated_by": strconv.FormatUint(userID, 10),
			"updated_at": now,
		})
	if result.Error != nil {
		return nil, result.Error
	}
	row, err := s.getRow(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	return s.responseFor(ctx, tenantID, row, token)
}

// Delete removes one tenant Agent; its token is invalid immediately.
func (s *Service) Delete(ctx context.Context, tenantID, id uint64) error {
	if _, err := s.getRow(ctx, tenantID, id); err != nil {
		return err
	}
	result := s.db.WithContext(ctx).Where(agentByIDAndTenantWhere, id, tenantID).Delete(&Agent{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New(keyNotFound)
	}
	return nil
}

func validateReportTextFields(req ReportPayload) error {
	agentVersion := strings.TrimSpace(req.AgentVersion)
	hostname := strings.TrimSpace(req.Hostname)
	osName := strings.ToLower(strings.TrimSpace(req.OS))
	osVersion := strings.TrimSpace(req.OSVersion)
	if hasControlChars(agentVersion) || len(agentVersion) > maxAgentVersionBytes {
		return errors.New(keyReportInvalid)
	}
	if hostname != "" && (hasControlChars(hostname) || len(hostname) > maxAgentHostnameBytes) {
		return errors.New(keyReportInvalid)
	}
	if osName == "" || hasControlChars(osName) || len(osName) > maxAgentOSBytes {
		return errors.New(keyReportInvalid)
	}
	if hasControlChars(osVersion) || len(osVersion) > maxAgentOSVersionBytes {
		return errors.New(keyReportInvalid)
	}
	return nil
}

func validateReportMetricFields(req ReportPayload) error {
	if req.CPUCores < 0 {
		return errors.New(keyReportInvalid)
	}
	if math.IsNaN(req.MemoryGB) || math.IsInf(req.MemoryGB, 0) || req.MemoryGB < 0 ||
		math.IsNaN(req.DiskGB) || math.IsInf(req.DiskGB, 0) || req.DiskGB < 0 {
		return errors.New(keyReportInvalid)
	}
	return nil
}

func validateReportComponents(req ReportPayload) error {
	if len(req.InstalledComponents) > maxAgentReportComps {
		return errors.New(keyReportInvalid)
	}
	seen := make(map[string]struct{}, len(req.InstalledComponents))
	for _, component := range req.InstalledComponents {
		name := strings.TrimSpace(component.Name)
		version := strings.TrimSpace(component.Version)
		if name == "" || len(name) > 128 || len(version) > 64 || hasControlChars(name) || hasControlChars(version) {
			return errors.New(keyReportInvalid)
		}
		key := strings.ToLower(name)
		if _, duplicate := seen[key]; duplicate {
			return errors.New(keyReportInvalid)
		}
		seen[key] = struct{}{}
	}
	return nil
}

func validateReportPayload(req ReportPayload) error {
	if err := validateReportTextFields(req); err != nil {
		return err
	}
	if err := validateReportMetricFields(req); err != nil {
		return err
	}
	return validateReportComponents(req)
}

func reportComponents(req ReportPayload) *[]host.ComponentEntry {
	if req.InstalledComponents == nil {
		return nil
	}
	out := make([]host.ComponentEntry, 0, len(req.InstalledComponents))
	for _, component := range req.InstalledComponents {
		out = append(out, host.ComponentEntry{
			Name:    strings.TrimSpace(component.Name),
			Version: strings.TrimSpace(component.Version),
		})
	}
	return &out
}

// Report applies one token-authenticated, read-only Agent report inside a
// single transaction: lock the active Agent row, update the bound host through
// the host package, then bump report metadata.
func (s *Service) Report(ctx context.Context, token string, req ReportPayload, authenticatedTenant func(uint64)) (*ReportResponse, error) {
	if s == nil || s.db == nil {
		return nil, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	token = strings.TrimSpace(token)
	if token == "" {
		return nil, errors.New(keyUnauthorized)
	}
	tokenHash := hashAgentToken(token)
	var found Agent
	err := s.db.WithContext(ctx).Where("token_hash = ?", tokenHash).First(&found).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errors.New(keyUnauthorized)
	}
	if err != nil {
		return nil, err
	}
	if found.Status != StatusActive {
		return nil, errors.New(keyDisabled)
	}
	if authenticatedTenant != nil {
		authenticatedTenant(found.TenantID)
	}
	if err := validateReportPayload(req); err != nil {
		return nil, err
	}
	now := s.now().UTC()
	var ack *ReportResponse
	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var locked Agent
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("id = ? AND tenant_id = ? AND token_hash = ? AND status = ?", found.ID, found.TenantID, tokenHash, StatusActive).
			First(&locked).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New(keyUnauthorized)
		}
		if err != nil {
			return err
		}
		updatedHost, err := host.ApplyAgentReportTx(tx, locked.TenantID, locked.HostID, host.AgentReportUpdate{
			Hostname:            strings.TrimSpace(req.Hostname),
			OS:                  strings.ToLower(strings.TrimSpace(req.OS)),
			OSVersion:           strings.TrimSpace(req.OSVersion),
			CPUCores:            req.CPUCores,
			MemoryGB:            req.MemoryGB,
			DiskGB:              req.DiskGB,
			InstalledComponents: reportComponents(req),
			ObservedAt:          now,
			Actor:               fmt.Sprintf("agent:%d", locked.ID),
		})
		if err != nil {
			return err
		}
		reportCount := locked.ReportCount + 1
		if err := tx.Model(&Agent{}).
			Where(agentByIDAndTenantWhere, locked.ID, locked.TenantID).
			Updates(map[string]interface{}{
				"last_report_at":     now,
				"last_agent_version": strings.TrimSpace(req.AgentVersion),
				"report_count":       gorm.Expr("report_count + 1"),
			}).Error; err != nil {
			return err
		}
		ack = &ReportResponse{
			AgentID:           locked.ID,
			HostID:            updatedHost.ID,
			ReportCount:       reportCount,
			ConnectivityState: updatedHost.ConnectivityState,
			HostStatus:        updatedHost.Status,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return ack, nil
}
