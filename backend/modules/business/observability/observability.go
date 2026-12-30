// Package observability provides monitoring targets, metrics data sources,
// alerting, log search, and trace search for the operations business domain.
package observability

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/maintenance"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// MonitoringTargetType enumerates the target kinds the module can track.
const (
	TargetTypeHost  = "host"
	TargetTypeK8s   = "k8s_cluster"
	TargetTypeOther = "other"
)

// msgParamInvalid is the i18n key returned for a malformed request. The key belongs to the
// frontend message catalogue, so it is declared once here.
const msgParamInvalid = "common.param_invalid"

// MonitoringTarget is a DB-recorded monitoring target bound to a business
// scope. It is the seed for file_sd generation in v1.1.
type MonitoringTarget struct {
	ID              uint64 `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64 `gorm:"column:tenant_id;not null;default:0" json:"-"`
	BusinessScopeID uint64 `gorm:"column:business_scope_id;index" json:"businessScopeId"`
	// HostID links the target to a CMDB host so the scrape endpoint is derived
	// from a real managed object instead of a hand-typed address. 0 = manual.
	HostID        uint64     `gorm:"column:host_id;index;default:0" json:"hostId"`
	HostName      string     `gorm:"-" json:"hostName,omitempty"`
	HostIP        string     `gorm:"-" json:"hostIp,omitempty"`
	DeptID        uint64     `gorm:"column:dept_id;index" json:"deptId"`
	TargetType    string     `gorm:"size:32;not null" json:"targetType"`
	TargetName    string     `gorm:"size:128;not null" json:"targetName"`
	Endpoint      string     `gorm:"size:255" json:"endpoint"`
	MetricsPath   string     `gorm:"size:255;default:/metrics" json:"metricsPath"`
	Enabled       bool       `gorm:"not null;default:true" json:"enabled"`
	Status        string     `gorm:"size:32;default:pending" json:"status"`
	HealthStatus  string     `gorm:"column:health_status;size:32;default:unknown" json:"healthStatus"`
	LastProbeAt   *time.Time `gorm:"column:last_probe_at" json:"lastProbeAt,omitempty"`
	LastError     string     `gorm:"column:last_error;type:text" json:"lastError,omitempty"`
	LastScrapedAt *time.Time `gorm:"column:last_scraped_at" json:"lastScrapedAt,omitempty"`
	Remark        string     `gorm:"size:512" json:"remark"`
	CreatedAt     time.Time  `json:"createdAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
	CreatedBy     string     `gorm:"size:64" json:"createdBy"`
}

// TableName returns the monitoring target table name.
func (MonitoringTarget) TableName() string { return "biz_observability_target" }

// TargetListQuery contains monitoring target list filters.
type TargetListQuery struct {
	BusinessScopeID uint64 `form:"businessScopeId"`
	HostID          uint64 `form:"hostId"`
	TargetType      string `form:"targetType"`
	Page            int    `form:"page"`
	PageSize        int    `form:"pageSize"`
}

// TargetListResponse is the paginated monitoring target list.
type TargetListResponse struct {
	Items    []MonitoringTarget `json:"items"`
	Total    int64              `json:"total"`
	Page     int                `json:"page"`
	PageSize int                `json:"pageSize"`
}

// CreateTargetRequest contains monitoring target creation fields.
type CreateTargetRequest struct {
	// BusinessScopeID may be omitted when HostID is set; the host's scope wins.
	BusinessScopeID uint64 `json:"businessScopeId"`
	HostID          uint64 `json:"hostId"`
	TargetType      string `json:"targetType"`
	TargetName      string `json:"targetName"`
	Endpoint        string `json:"endpoint"`
	MetricsPath     string `json:"metricsPath"`
	Remark          string `json:"remark"`
}

// ObservabilityModule is the module facade exposed to the overlay registry.
//
//nolint:revive // the exported module name keeps the observability domain prefix for API clarity.
type ObservabilityModule struct {
	db                  *gorm.DB
	hostReader          capability.CMDBHostReader
	bizScopeReader      capability.BizScopeReader
	datasourceService   *DatasourceService
	alertRuleService    *AlertRuleService
	notificationService *NotificationService
	alertEvaluator      *AlertEvaluator
	handler             *ObservabilityHandler
	integrationEnabled  func(string) bool
}

// SetHostReader injects the CMDB host read capability used by the optional
// observability.cmdb.host_target integration. Nil fails closed when enabled.
func (m *ObservabilityModule) SetHostReader(reader capability.CMDBHostReader) {
	if m == nil {
		return
	}
	m.hostReader = reader
}

// SetBizScopeReader injects the business scope read capability used by the
// optional observability.bizscope.filter integration. Nil fails closed when enabled.
func (m *ObservabilityModule) SetBizScopeReader(reader capability.BizScopeReader) {
	if m == nil {
		return
	}
	m.bizScopeReader = reader
}

// CountFiringAlerts exposes the dashboard's aggregate through the
// Observability owner instead of allowing OpsInit to read alert tables.
func (m *ObservabilityModule) CountFiringAlerts(ctx context.Context, tc *tenant.Context) (int64, error) {
	if m == nil || m.db == nil {
		return 0, nil
	}
	query := m.db.WithContext(ctx).Model(&AlertEvent{}).Where("status = ?", "firing")
	if tc != nil && tc.IsMulti() {
		query = query.Where("tenant_id = ?", tc.TenantID)
	}
	var count int64
	err := query.Count(&count).Error
	return count, err
}

// SetIntegrationEnabledChecker installs the composition-root integration gate.
func (m *ObservabilityModule) SetIntegrationEnabledChecker(checker func(string) bool) {
	if m == nil {
		return
	}
	m.integrationEnabled = checker
}

func (m *ObservabilityModule) integrationOn(integrationID string) bool {
	if m == nil || m.integrationEnabled == nil {
		return true
	}
	return m.integrationEnabled(integrationID)
}

// InitObservabilityModule creates the observability module.
func InitObservabilityModule(r *gin.RouterGroup, db *gorm.DB) *ObservabilityModule {
	lifecycle, err := QueryWorkspaceMaintenanceReady(db)
	if err != nil {
		panic(err)
	}
	if err := QueryWorkspaceReady(db); err != nil {
		panic(err)
	}
	datasourceService := NewDatasourceService(db)
	alertRuleService := NewAlertRuleService(db)
	notificationService := NewNotificationService(db)
	alertEvaluator := NewAlertEvaluator(db, datasourceService, alertRuleService, notificationService)
	// Align the backend menu tree with the frontend routes and grant admin the
	// list permission (also removes stale plural-path menu rows).
	if err := SeedMenus(db); err != nil {
		panic(err)
	}
	registerQueryWorkspaceMaintenance(db, lifecycle, maintenance.Default())
	return &ObservabilityModule{
		db:                  db,
		datasourceService:   datasourceService,
		alertRuleService:    alertRuleService,
		notificationService: notificationService,
		alertEvaluator:      alertEvaluator,
		handler:             NewObservabilityHandler(datasourceService, alertRuleService, notificationService, alertEvaluator),
	}
}

// Migrate creates the monitoring target table.
func (m *ObservabilityModule) Migrate(db *gorm.DB) error {
	for _, table := range []string{"obs_alert_rule", "obs_alert_event", "obs_notification_channel", "obs_notification_log"} {
		if db.Migrator().HasTable(table) {
			return fmt.Errorf("observability legacy table %s requires migration 000045 before startup", table)
		}
	}
	if err := db.AutoMigrate(&MonitoringTarget{}); err != nil {
		return err
	}
	if err := m.alertRuleService.Migrate(); err != nil {
		return err
	}
	return m.notificationService.Migrate()
}

// RegisterRoutes registers observability endpoints on the given router group.
// All routes are mounted under DataScopedGroup so token + Casbin + data-scope
// middleware apply.
func (m *ObservabilityModule) RegisterRoutes(r *gin.RouterGroup) {
	if err := QueryWorkspaceReady(m.db); err != nil {
		panic(err)
	}
	if err := RegisterQueryPolicies(); err != nil {
		panic(err)
	}
	tenantCanonical, err := contracts.TenantScopedBusinessGroup(r, "/business/observability", contracts.BusinessTenantGroupOptions{DB: m.db, RDB: database.RDB, DataScope: true, PlatformScope: true})
	if err != nil {
		panic(err)
	}
	tenantAlias, err := contracts.TenantScopedBusinessGroup(r, "/observability", contracts.BusinessTenantGroupOptions{DB: m.db, RDB: database.RDB, DataScope: true, PlatformScope: true})
	if err != nil {
		panic(err)
	}
	m.handler.RegisterLegacyRoutes(tenantCanonical)
	m.handler.RegisterLegacyRoutes(tenantAlias)
	m.handler.RegisterDatasourceRoutes(tenantCanonical)
	m.handler.RegisterDatasourceRoutes(tenantAlias)
	m.handler.RegisterWorkspaceRoutes(tenantCanonical)
	m.registerTargetRoutes(tenantCanonical)
	m.registerTargetRoutes(tenantAlias)
}

// StartBackground starts the alert evaluator bound to the supplied lifecycle
// context. The composition root owns when background loops run.
func (m *ObservabilityModule) StartBackground(ctx context.Context) {
	if m == nil || m.alertEvaluator == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	m.alertEvaluator.Start(ctx)
}

// StopBackground stops the alert evaluator. It is safe to call repeatedly.
func (m *ObservabilityModule) StopBackground() {
	if m == nil || m.alertEvaluator == nil {
		return
	}
	m.alertEvaluator.Stop()
}

// registerTargetRoutes wires the monitoring target endpoints onto obs.
func (m *ObservabilityModule) registerTargetRoutes(obs gin.IRoutes) {
	obs.GET("/targets", m.ListTargets)
	obs.POST("/targets", m.CreateTarget)
	obs.DELETE("/targets/:id", m.DeleteTarget)
	obs.GET("/targets/http-sd", m.HTTPServiceDiscovery)
	obs.POST("/targets/:id/probe", m.ProbeTarget)
	obs.GET("/monitoring-targets/http-sd", m.HTTPServiceDiscovery)
	obs.POST("/monitoring-targets/:id/probe", m.ProbeTarget)
}

// cmdbHostForTarget loads the CMDB host referenced by a monitoring target in
// the caller's tenant and data scope. A host outside scope is indistinguishable
// from a missing host so the endpoint cannot be probed by id.
func (m *ObservabilityModule) cmdbHostForTarget(c *gin.Context, hostID uint64) (capability.HostRef, error) {
	if !m.integrationOn("observability.cmdb.host_target") {
		return capability.HostRef{}, errors.New("business.module_governance.integration_disabled")
	}
	tc, err := m.requestTenant(c)
	if err != nil {
		return capability.HostRef{}, err
	}
	if m.hostReader == nil {
		return capability.HostRef{}, errors.New("business.module_governance.integration_disabled")
	}
	page, err := m.hostReader.GetByIDs(tenantcontext.With(c.Request.Context(), tc), capability.HostIDsQuery{
		HostIDs:   []uint64{hostID},
		DataScope: common.GetDataScope(c),
	})
	if err != nil || len(page.Items) == 0 {
		return capability.HostRef{}, ErrWorkspaceDenied
	}
	return page.Items[0], nil
}

func (m *ObservabilityModule) requestTenant(c *gin.Context) (*tenant.Context, error) {
	tc := tenant.FromGin(c)
	if tc == nil || (tc.Mode != tenant.ModeCompat && tc.Mode != tenant.ModeMulti) || (tc.Mode == tenant.ModeCompat && tc.TenantID != 0) {
		return nil, ErrWorkspaceDenied
	}
	return tc, nil
}

// tenantTargetDB pins target rows to the request tenant; a request without a
// resolved tenant fails closed.
func (m *ObservabilityModule) tenantTargetDB(c *gin.Context) (*gorm.DB, uint64, error) {
	tc := tenant.FromGin(c)
	if tc == nil || (tc.Mode != tenant.ModeCompat && tc.Mode != tenant.ModeMulti) || (tc.Mode == tenant.ModeCompat && tc.TenantID != 0) {
		return nil, 0, ErrWorkspaceDenied
	}
	return m.db.Where("tenant_id = ?", tc.TenantID), tc.TenantID, nil
}

// ListTargets returns monitoring targets visible in the caller's data scope.
func (m *ObservabilityModule) ListTargets(c *gin.Context) {
	var query TargetListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	page := query.Page
	if page <= 0 {
		page = 1
	}
	pageSize := query.PageSize
	if pageSize <= 0 {
		pageSize = 20
	}
	if pageSize > 100 {
		pageSize = 100
	}
	base, _, bindErr := m.tenantTargetDB(c)
	if bindErr != nil {
		queryFailure(c, bindErr)
		return
	}
	db := base.Model(&MonitoringTarget{}).Scopes(database.WithDataScope(common.GetDataScope(c)))
	if query.BusinessScopeID > 0 {
		db = db.Where("business_scope_id = ?", query.BusinessScopeID)
	}
	if query.HostID > 0 {
		db = db.Where("host_id = ?", query.HostID)
	}
	if strings.TrimSpace(query.TargetType) != "" {
		db = db.Where("target_type = ?", strings.TrimSpace(query.TargetType))
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, "observability.list_failed")
		return
	}
	var items []MonitoringTarget
	if err := db.Order("id DESC").Offset((page - 1) * pageSize).Limit(pageSize).Find(&items).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, "observability.list_failed")
		return
	}
	m.attachHostIdentity(c, items)
	common.Success(c, TargetListResponse{Items: items, Total: total, Page: page, PageSize: pageSize})
}

// attachHostIdentity fills the linked CMDB host name/IP for list rendering
// without a per-row query.
func (m *ObservabilityModule) attachHostIdentity(c *gin.Context, items []MonitoringTarget) {
	ids := make([]uint64, 0, len(items))
	for i := range items {
		if items[i].HostID > 0 {
			ids = append(ids, items[i].HostID)
		}
	}
	if len(ids) == 0 || m.hostReader == nil {
		return
	}
	tc, tenantErr := m.requestTenant(c)
	if tenantErr != nil {
		return
	}
	page, err := m.hostReader.GetByIDs(tenantcontext.With(c.Request.Context(), tc), capability.HostIDsQuery{
		HostIDs:   ids,
		DataScope: common.GetDataScope(c),
	})
	if err != nil {
		return
	}
	byID := make(map[uint64]capability.HostRef, len(page.Items))
	for _, item := range page.Items {
		byID[item.ID] = item
	}
	for i := range items {
		if record, ok := byID[items[i].HostID]; ok {
			items[i].HostName = record.Hostname
			items[i].HostIP = record.IP
		}
	}
}

func (m *ObservabilityModule) applyHostTargetFields(c *gin.Context, req *CreateTargetRequest) bool {
	if req.HostID <= 0 {
		return true
	}
	// A linked CMDB host is the source of truth for name, address and scope.
	if !m.integrationOn("observability.cmdb.host_target") {
		common.Fail(c, common.CodeForbidden, "business.module_governance.integration_disabled")
		return false
	}
	record, hostErr := m.cmdbHostForTarget(c, req.HostID)
	if hostErr != nil {
		common.FailWithError(c, common.CodeForbidden, hostErr, "observability.cmdb_host_forbidden")
		return false
	}
	if req.BusinessScopeID == 0 {
		req.BusinessScopeID = record.BusinessScopeID
	}
	if req.BusinessScopeID != 0 && req.BusinessScopeID != record.BusinessScopeID {
		common.FailWithCode(c, common.CodeParamInvalid, "observability.cmdb_host_scope_mismatch")
		return false
	}
	if strings.TrimSpace(req.TargetName) == "" {
		req.TargetName = record.Hostname
	}
	if strings.TrimSpace(req.Endpoint) == "" {
		req.Endpoint = "http://" + record.IP + ":9100" // NOSONAR gosecurity:S5332 - node_exporter listens on HTTP inside the management network; operators can override the endpoint.
	}
	req.TargetType = TargetTypeHost
	return true
}

// CreateTarget creates a monitoring target bound to a business scope.
func (m *ObservabilityModule) CreateTarget(c *gin.Context) {
	common.SetAuditMetadata(c, "observability.target.create", common.BusinessInsert)
	var req CreateTargetRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	req.TargetType = strings.TrimSpace(req.TargetType)
	if req.TargetType != TargetTypeHost && req.TargetType != TargetTypeK8s {
		req.TargetType = TargetTypeOther
	}
	req.MetricsPath = strings.TrimSpace(req.MetricsPath)
	if req.MetricsPath == "" {
		req.MetricsPath = "/metrics"
	}
	_, tenantID, bindErr := m.tenantTargetDB(c)
	if bindErr != nil {
		queryFailure(c, bindErr)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)

	if !m.applyHostTargetFields(c, &req) {
		return
	}
	if strings.TrimSpace(req.TargetName) == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}

	var businessScope capability.BizScopeRef
	if m.integrationOn("observability.bizscope.filter") {
		tc, tenantErr := m.requestTenant(c)
		if tenantErr != nil || m.bizScopeReader == nil {
			common.FailWithCode(c, common.CodeForbidden, "business.module_governance.integration_disabled")
			return
		}
		ref, scopeErr := m.bizScopeReader.GetActive(tenantcontext.With(c.Request.Context(), tc), req.BusinessScopeID, common.GetDataScope(c))
		if scopeErr != nil {
			common.FailWithError(c, common.CodeForbidden, scopeErr, "observability.business_scope_forbidden")
			return
		}
		businessScope = ref
	}
	target := MonitoringTarget{
		TenantID:        tenantID,
		BusinessScopeID: req.BusinessScopeID,
		HostID:          req.HostID,
		DeptID:          businessScope.DeptID,
		TargetType:      req.TargetType,
		TargetName:      strings.TrimSpace(req.TargetName),
		Endpoint:        strings.TrimSpace(req.Endpoint),
		MetricsPath:     req.MetricsPath,
		Enabled:         true,
		Status:          "pending",
		Remark:          req.Remark,
		CreatedBy:       createdBy,
	}
	if err := m.db.Create(&target).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, "observability.create_failed")
		return
	}
	common.Success(c, target)
}

// DeleteTarget deletes a monitoring target.
func (m *ObservabilityModule) DeleteTarget(c *gin.Context) {
	common.SetAuditMetadata(c, "observability.target.delete", common.BusinessDelete)
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	base, _, bindErr := m.tenantTargetDB(c)
	if bindErr != nil {
		queryFailure(c, bindErr)
		return
	}
	result := base.Scopes(database.WithDataScope(common.GetDataScope(c))).Where(idWhereClause, id).Delete(&MonitoringTarget{})
	if result.Error != nil {
		common.FailWithError(c, common.CodeError, result.Error, "observability.delete_failed")
		return
	}
	if result.RowsAffected == 0 {
		common.FailWithError(c, common.CodeError, errors.New("observability.target_not_found"), "observability.target_not_found")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}
