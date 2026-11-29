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

	"github.com/duanxldragon/pantheon-base/backend/modules/business/bizscope"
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
	ID              uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64     `gorm:"column:tenant_id;not null;default:0" json:"-"`
	BusinessScopeID uint64     `gorm:"column:business_scope_id;index" json:"businessScopeId"`
	DeptID          uint64     `gorm:"column:dept_id;index" json:"deptId"`
	TargetType      string     `gorm:"size:32;not null" json:"targetType"`
	TargetName      string     `gorm:"size:128;not null" json:"targetName"`
	Endpoint        string     `gorm:"size:255" json:"endpoint"`
	MetricsPath     string     `gorm:"size:255;default:/metrics" json:"metricsPath"`
	Enabled         bool       `gorm:"not null;default:true" json:"enabled"`
	Status          string     `gorm:"size:32;default:pending" json:"status"`
	LastScrapedAt   *time.Time `gorm:"column:last_scraped_at" json:"lastScrapedAt,omitempty"`
	Remark          string     `gorm:"size:512" json:"remark"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt"`
	CreatedBy       string     `gorm:"size:64" json:"createdBy"`
}

// TableName returns the monitoring target table name.
func (MonitoringTarget) TableName() string { return "biz_observability_target" }

// TargetListQuery contains monitoring target list filters.
type TargetListQuery struct {
	BusinessScopeID uint64 `form:"businessScopeId"`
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
	BusinessScopeID uint64 `json:"businessScopeId" binding:"required"`
	TargetType      string `json:"targetType" binding:"required"`
	TargetName      string `json:"targetName" binding:"required"`
	Endpoint        string `json:"endpoint"`
	MetricsPath     string `json:"metricsPath"`
	Remark          string `json:"remark"`
}

// ObservabilityModule is the module facade exposed to the overlay registry.
//
//nolint:revive // the exported module name keeps the observability domain prefix for API clarity.
type ObservabilityModule struct {
	db                  *gorm.DB
	bizScopeSvc         *bizscope.Service
	datasourceService   *DatasourceService
	alertRuleService    *AlertRuleService
	notificationService *NotificationService
	alertEvaluator      *AlertEvaluator
	handler             *ObservabilityHandler
}

// InitObservabilityModule creates the observability module.
func InitObservabilityModule(r *gin.RouterGroup, db *gorm.DB, bizScopeSvc *bizscope.Service) *ObservabilityModule {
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
		bizScopeSvc:         bizScopeSvc,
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
	m.alertEvaluator.Start(context.Background())
}

// registerTargetRoutes wires the monitoring target endpoints onto obs.
func (m *ObservabilityModule) registerTargetRoutes(obs gin.IRoutes) {
	obs.GET("/targets", m.ListTargets)
	obs.POST("/targets", m.CreateTarget)
	obs.DELETE("/targets/:id", m.DeleteTarget)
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
	common.Success(c, TargetListResponse{Items: items, Total: total, Page: page, PageSize: pageSize})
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
	base, tenantID, bindErr := m.tenantTargetDB(c)
	if bindErr != nil {
		queryFailure(c, bindErr)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	var businessScope bizscope.BizScope
	if err := base.Model(&bizscope.BizScope{}).
		Scopes(database.WithDataScope(common.GetDataScope(c))).
		Where("id = ? AND status = ?", req.BusinessScopeID, "active").
		First(&businessScope).Error; err != nil {
		common.FailWithError(c, common.CodeForbidden, err, "observability.business_scope_forbidden")
		return
	}
	target := MonitoringTarget{
		TenantID:        tenantID,
		BusinessScopeID: req.BusinessScopeID,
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
