// Package install records Kubernetes cluster installation wizard intents.
// Rows describe an ongoing or finished k3s/k8s install on a target host.
package install

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"sync"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"k8s.io/client-go/kubernetes"
)

const (
	msgParamInvalid  = "common.param_invalid"
	msgListFailed    = "k8s.install.list_failed"
	msgNotFound      = "k8s.install.not_found"
	statusPending    = "pending"
	statusRunning    = "running"
	statusSucceeded  = "succeeded"
	statusFailed     = "failed"
	statusCancelled  = "cancelled"
	installOpTimeout = 5 * time.Minute
)

// InstallStep tracks one discrete phase of a cluster/component installation.
type InstallStep struct { //nolint:revive // domain-prefixed exported type matching InstallService convention
	Name       string `json:"name"`
	Status     string `json:"status"`
	Message    string `json:"message,omitempty"`
	StartedAt  string `json:"startedAt,omitempty"`
	FinishedAt string `json:"finishedAt,omitempty"`
}

// Install is a Kubernetes installation / component initialization task record.
type Install struct {
	ID           uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID     uint64     `gorm:"column:tenant_id;not null;default:0" json:"-"`
	ClusterID    uint64     `gorm:"column:cluster_id;index" json:"clusterId"`
	ClusterCode  string     `gorm:"column:cluster_code;size:128;not null;index" json:"clusterCode"`
	HostIP       string     `gorm:"column:host_ip;size:64;not null;index" json:"hostIP"`
	InstallType  string     `gorm:"column:install_type;size:32;not null;index" json:"installType"`
	Component    string     `gorm:"column:component;size:128" json:"component"`
	Namespace    string     `gorm:"column:namespace;size:128;default:kube-system" json:"namespace"`
	Version      string     `gorm:"size:64" json:"version"`
	ManifestYAML string     `gorm:"column:manifest_yaml;type:longtext" json:"manifestYaml,omitempty"`
	Status       string     `gorm:"size:32;default:pending;index" json:"status"`
	Progress     int        `gorm:"default:0" json:"progress"`
	StepsJSON    string     `gorm:"column:steps_json;type:text" json:"stepsJson,omitempty"`
	Logs         string     `gorm:"type:longtext" json:"logs,omitempty"`
	Message      string     `gorm:"type:text" json:"message"`
	StartedAt    *time.Time `gorm:"column:started_at" json:"startedAt,omitempty"`
	FinishedAt   *time.Time `gorm:"column:finished_at" json:"finishedAt,omitempty"`
	CreatedAt    time.Time  `json:"createdAt"`
	UpdatedAt    time.Time  `json:"updatedAt"`
}

// TableName returns the install record table name.
func (Install) TableName() string { return "biz_k8s_install" }

// ListQuery filters install records.
type ListQuery struct {
	ClusterCode string `form:"clusterCode"`
	HostIP      string `form:"hostIP"`
	InstallType string `form:"installType"`
	Status      string `form:"status"`
}

// ListResponse contains install records.
type ListResponse struct {
	Items []Install `json:"items"`
	Total int64     `json:"total"`
}

// CreateInstallRequest contains install wizard and component deployment fields.
type CreateInstallRequest struct {
	ClusterID    uint64 `json:"clusterId"`
	ClusterCode  string `json:"clusterCode" binding:"required"`
	HostIP       string `json:"hostIP" binding:"required"`
	InstallType  string `json:"installType" binding:"required"`
	Component    string `json:"component"`
	Namespace    string `json:"namespace"`
	Version      string `json:"version"`
	ManifestYAML string `json:"manifestYaml"`
	Execute      bool   `json:"execute"`
}

// InstallService manages Kubernetes installation tasks and async execution.
//
//nolint:revive // retained as the public service name for this package.
type InstallService struct {
	db                 *gorm.DB
	hostLookup         bizcap.HostLookupReader
	integrationEnabled func(string) bool
	clusterSvc         *cluster.ClusterService
	clientsetFactory   func(ctx context.Context, tenantCtx *tenant.Context, clusterID uint64, dataScope *common.DataScopeReq) (kubernetes.Interface, error)
	mu                 sync.Mutex
	cancels            map[uint64]context.CancelFunc
	wg                 sync.WaitGroup
}

// NewInstallService creates an install record service.
func NewInstallService(db *gorm.DB, hostLookup bizcap.HostLookupReader) *InstallService {
	return &InstallService{
		db:         db,
		hostLookup: hostLookup,
		cancels:    make(map[uint64]context.CancelFunc),
	}
}

// SetClusterService attaches a ClusterService for live K8s component installation.
func (s *InstallService) SetClusterService(clusterSvc *cluster.ClusterService) {
	s.clusterSvc = clusterSvc
}

// SetIntegrationEnabledChecker installs the composition-root integration gate.
func (s *InstallService) SetIntegrationEnabledChecker(checker func(string) bool) {
	s.integrationEnabled = checker
}

func (s *InstallService) hostIntegrationEnabled() bool {
	if s.integrationEnabled == nil {
		return true
	}
	return s.integrationEnabled("k8s.cmdb.remote_install")
}

// RegisterRoutes registers canonical /installs routes under the K8s business router group.
func (s *InstallService) RegisterRoutes(r gin.IRoutes) {
	r.GET("/installs", s.List)
	r.POST("/installs", s.Create)
	r.GET("/installs/:id", s.Get)
	r.GET("/installs/:id/logs", s.GetLogs)
	r.POST("/installs/:id/retry", s.Retry)
	r.POST("/installs/:id/cancel", s.Cancel)
}

// InitInstallModule initialises the install module and registers legacy /install routes.
func InitInstallModule(r gin.IRoutes, db *gorm.DB, hostLookup bizcap.HostLookupReader) *InstallService {
	svc := NewInstallService(db, hostLookup)
	r.GET("/install", svc.List)
	r.POST("/install", svc.Create)
	r.GET("/install/:id", svc.Get)
	r.GET("/install/:id/logs", svc.GetLogs)
	r.POST("/install/:id/retry", svc.Retry)
	r.POST("/install/:id/cancel", svc.Cancel)
	return svc
}

// Migrate creates the install record table.
func (s *InstallService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&Install{})
}

// List returns install records matching the filters.
func (s *InstallService) List(c *gin.Context) {
	var query ListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if s.db == nil {
		common.FailWithError(c, common.CodeError, errors.New("database.not_initialized"), msgListFailed)
		return
	}
	db := s.db.Model(&Install{})
	if tenantCtx := tenant.FromGin(c); tenantCtx != nil {
		db = db.Scopes(tenant.WithTenantScope(tenantCtx))
	}
	if query.ClusterCode != "" {
		db = db.Where("cluster_code = ?", query.ClusterCode)
	}
	if query.HostIP != "" {
		db = db.Where("host_ip = ?", query.HostIP)
	}
	if query.InstallType != "" {
		db = db.Where("install_type = ?", query.InstallType)
	}
	if query.Status != "" {
		db = db.Where("status = ?", query.Status)
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, msgListFailed)
		return
	}
	var items []Install
	if err := db.Order("id DESC").Find(&items).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, msgListFailed)
		return
	}
	common.Success(c, ListResponse{Items: items, Total: total})
}

// Create records an install wizard task and launches async execution when targeting a cluster or requested.
func (s *InstallService) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.install.audit.create", common.BusinessInsert)

	var req CreateInstallRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	installType := strings.ToLower(strings.TrimSpace(req.InstallType))
	if installType != "k3s" && installType != "k8s" && installType != "addon" && installType != "component" {
		common.Fail(c, common.CodeParamInvalid, "k8s.install.invalid_type")
		return
	}
	if s.db == nil {
		common.FailWithError(c, common.CodeError, errors.New("database.not_initialized"), "k8s.install.create_failed")
		return
	}
	if s.hostLookup == nil || !s.hostIntegrationEnabled() {
		common.Fail(c, common.CodeForbidden, "business.module_governance.integration_disabled")
		return
	}
	hostList, err := s.hostLookup.LookupHosts(c.Request.Context(), bizcap.HostLookupQuery{TenantCtx: tenant.FromGin(c), Keyword: strings.TrimSpace(req.HostIP), DataScope: common.GetDataScope(c), Page: 1, PageSize: 1})
	if err != nil || hostList.Total == 0 {
		common.Fail(c, common.CodeParamInvalid, "k8s.install.host_not_found")
		return
	}
	ns := strings.TrimSpace(req.Namespace)
	if ns == "" {
		ns = "kube-system"
	}
	record := Install{
		TenantID:     tenant.OwnerTenantID(tenant.FromGin(c)),
		ClusterID:    req.ClusterID,
		ClusterCode:  strings.TrimSpace(req.ClusterCode),
		HostIP:       strings.TrimSpace(req.HostIP),
		InstallType:  installType,
		Component:    strings.TrimSpace(req.Component),
		Namespace:    ns,
		Version:      strings.TrimSpace(req.Version),
		ManifestYAML: req.ManifestYAML,
		Status:       statusPending,
		Progress:     0,
		StepsJSON:    encodeSteps(initialSteps()),
	}
	if err := s.db.Create(&record).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.install.create_failed")
		return
	}
	if req.Execute || req.ClusterID > 0 || strings.TrimSpace(req.Component) != "" || strings.TrimSpace(req.ManifestYAML) != "" {
		s.launchAsync(record.ID, tenant.FromGin(c), common.GetDataScope(c))
	}
	common.Success(c, record)
}

// Get returns one install task detail scoped to the caller's tenant.
func (s *InstallService) Get(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	rec, err := s.findByID(id, tenant.FromGin(c))
	if err != nil {
		common.FailWithError(c, installErrorCode(err), err, msgNotFound)
		return
	}
	common.Success(c, rec)
}

// GetLogs returns live step progress and execution logs for an install task.
func (s *InstallService) GetLogs(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	rec, err := s.findByID(id, tenant.FromGin(c))
	if err != nil {
		common.FailWithError(c, installErrorCode(err), err, msgNotFound)
		return
	}
	common.Success(c, gin.H{
		"id":       rec.ID,
		"status":   rec.Status,
		"progress": rec.Progress,
		"steps":    decodeSteps(rec.StepsJSON),
		"logs":     rec.Logs,
		"message":  rec.Message,
	})
}

// Retry resets a failed/cancelled/pending task and launches async execution.
func (s *InstallService) Retry(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.install.audit.retry", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	rec, err := s.findByID(id, tenant.FromGin(c))
	if err != nil {
		common.FailWithError(c, installErrorCode(err), err, msgNotFound)
		return
	}
	if rec.Status == statusRunning {
		common.Fail(c, 409, "k8s.install.already_running")
		return
	}
	if s.hostLookup == nil || !s.hostIntegrationEnabled() {
		common.Fail(c, common.CodeForbidden, "business.module_governance.integration_disabled")
		return
	}
	hostList, err := s.hostLookup.LookupHosts(c.Request.Context(), bizcap.HostLookupQuery{TenantCtx: tenant.FromGin(c), Keyword: strings.TrimSpace(rec.HostIP), DataScope: common.GetDataScope(c), Page: 1, PageSize: 1})
	if err != nil || hostList.Total == 0 {
		common.Fail(c, common.CodeParamInvalid, "k8s.install.host_not_found")
		return
	}
	rec.Status = statusPending
	rec.Progress = 0
	rec.Message = ""
	rec.StepsJSON = encodeSteps(initialSteps())
	if err := s.tenantDB(tenant.FromGin(c)).Save(rec).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.install.retry_failed")
		return
	}
	s.launchAsync(rec.ID, tenant.FromGin(c), common.GetDataScope(c))
	common.Success(c, rec)
}

// Cancel cancels an in-flight install execution and marks the task cancelled.
func (s *InstallService) Cancel(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.install.audit.cancel", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	rec, err := s.findByID(id, tenant.FromGin(c))
	if err != nil {
		common.FailWithError(c, installErrorCode(err), err, msgNotFound)
		return
	}
	s.cancelExecution(id)
	now := time.Now().UTC()
	rec.Status = statusCancelled
	rec.Message = "cancelled by operator"
	rec.FinishedAt = &now
	if err := s.tenantDB(tenant.FromGin(c)).Save(rec).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.install.cancel_failed")
		return
	}
	common.Success(c, rec)
}
