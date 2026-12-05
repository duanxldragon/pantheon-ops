// Package helm provides DB-snapshot records of Helm releases. Kubernetes
// remains the runtime source of truth; these rows track releases registered
// through the platform. A row is a registration snapshot only: it never
// proves that a Helm Chart was installed, upgraded or rolled back in a
// cluster.
package helm

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"k8s.io/client-go/kubernetes"
)

const (
	msgParamInvalid = "common.param_invalid"
	msgHelmNotFound = "k8s.helm.not_found"
	msgHelmConflict = "k8s.helm.conflict"
	codeConflict    = 409
	opTimeout       = 60 * time.Second
)

// registeredStatus is used only for unexecuted legacy registration rows that
// have never been reconciled or executed against a real Kubernetes cluster.
const registeredStatus = "registered"

// HelmRelease is the DB record of a Helm release.
//
//nolint:revive // the exported type name keeps the Helm domain prefix for API clarity.
type HelmRelease struct {
	ID              uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64    `gorm:"column:tenant_id;not null;default:0" json:"-"`
	Name            string    `gorm:"size:255;not null;index" json:"name"`
	ClusterID       uint64    `gorm:"column:cluster_id;index" json:"clusterId"`
	Namespace       string    `gorm:"size:255;not null;index" json:"namespace"`
	Chart           string    `gorm:"size:255" json:"chart"`
	Version         string    `gorm:"size:128" json:"version"`
	AppVersion      string    `gorm:"column:app_version;size:128" json:"appVersion"`
	Revision        int       `gorm:"default:0" json:"revision"`
	ExecutionMode   string    `gorm:"column:execution_mode;size:32" json:"executionMode"`
	ValuesYAML      string    `gorm:"column:values_yaml;type:longtext" json:"valuesYaml,omitempty"`
	Manifest        string    `gorm:"type:longtext" json:"manifest,omitempty"`
	Notes           string    `gorm:"type:text" json:"notes,omitempty"`
	Status          string    `gorm:"size:64;default:deployed;index" json:"status"`
	StoredStatus    string    `gorm:"-" json:"storedStatus"`
	EffectiveStatus string    `gorm:"-" json:"effectiveStatus"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

// TableName returns the Helm release table name.
func (HelmRelease) TableName() string { return "biz_k8s_helm_release" }

// CreateHelmReleaseRequest contains Helm release install/registration fields.
type CreateHelmReleaseRequest struct {
	Name          string `json:"name" binding:"required"`
	ClusterID     uint64 `json:"clusterId" binding:"required"`
	Namespace     string `json:"namespace" binding:"required"`
	Chart         string `json:"chart"`
	Version       string `json:"version"`
	AppVersion    string `json:"appVersion"`
	ValuesYAML    string `json:"valuesYaml"`
	ManifestsYAML string `json:"manifestsYaml"`
	Execute       bool   `json:"execute"`
	Status        string `json:"status"`
}

// ListQuery filters Helm release records.
type ListQuery struct {
	ClusterID uint64 `form:"clusterId"`
	Namespace string `form:"namespace"`
	Name      string `form:"name"`
}

// ListResponse contains Helm release records.
type ListResponse struct {
	Items []HelmRelease `json:"items"`
	Total int64         `json:"total"`
}

// HelmService manages Helm releases with real K8s/Helm execution and DB tracking.
//
//nolint:revive // retained as the public service name for this package.
type HelmService struct {
	db               *gorm.DB
	tenantCtx        *tenant.Context
	clusterSvc       *cluster.ClusterService
	namespaceSvc     *namespace.NamespaceService
	clientsetFactory func(ctx context.Context, clusterID uint64, dataScope *common.DataScopeReq) (kubernetes.Interface, error)
	cliRunner        CLIRunner
}

// WithTenantContext binds the request tenant to a shallow service clone.
func (s *HelmService) WithTenantContext(ctx *tenant.Context) *HelmService {
	clone := *s
	clone.tenantCtx = ctx
	if s.clusterSvc != nil {
		clone.clusterSvc = s.clusterSvc.WithTenantContext(ctx)
	}
	if s.namespaceSvc != nil {
		clone.namespaceSvc = s.namespaceSvc.WithTenantContext(ctx)
	}
	return &clone
}

// SetK8sServices wires cluster and namespace services for real cluster execution.
func (s *HelmService) SetK8sServices(clusterSvc *cluster.ClusterService, namespaceSvc *namespace.NamespaceService) {
	s.clusterSvc = clusterSvc
	s.namespaceSvc = namespaceSvc
}

func (s *HelmService) tenantScoped(db *gorm.DB) *gorm.DB {
	if s.tenantCtx == nil {
		return db
	}
	return db.Scopes(tenant.WithTenantScope(s.tenantCtx))
}

// NewHelmService creates a Helm release service.
func NewHelmService(db *gorm.DB) *HelmService {
	return &HelmService{db: db}
}

// Migrate creates the Helm release table.
func (s *HelmService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&HelmRelease{})
}

// scopedClusterIDs resolves cluster IDs visible under dataScope because
// biz_k8s_helm_release does not carry a dept_id column directly.
func (s *HelmService) scopedClusterIDs(dataScope *common.DataScopeReq) ([]uint64, error) {
	if dataScope == nil || dataScope.IsAdmin || strings.TrimSpace(dataScope.Mode) == common.DataScopeModeAll {
		return nil, nil
	}
	var ids []uint64
	if err := s.tenantScoped(s.db.Table("biz_k8s_cluster")).Scopes(database.WithDataScope(dataScope)).Pluck("id", &ids).Error; err != nil {
		return nil, err
	}
	return ids, nil
}

// List returns Helm release records.
//
// Response status fields report registration only. StoredStatus preserves
// legacy database provenance without changing the persisted row.
func (s *HelmService) List(query ListQuery, dataScope *common.DataScopeReq) (*ListResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	clusterIDs, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	if clusterIDs != nil && len(clusterIDs) == 0 {
		return &ListResponse{Items: []HelmRelease{}, Total: 0}, nil
	}
	db := s.tenantScoped(s.db.Model(&HelmRelease{}))
	if clusterIDs != nil {
		db = db.Where("cluster_id IN ?", clusterIDs)
	}
	if query.ClusterID > 0 {
		db = db.Where("cluster_id = ?", query.ClusterID)
	}
	if query.Namespace != "" {
		db = db.Where("namespace = ?", query.Namespace)
	}
	if query.Name != "" {
		db = db.Where("name = ?", query.Name)
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var items []HelmRelease
	if err := db.Order("id DESC").Find(&items).Error; err != nil {
		return nil, err
	}
	for i := range items {
		projectReleaseStatus(&items[i])
	}
	return &ListResponse{Items: items, Total: total}, nil
}

func projectReleaseStatus(item *HelmRelease) {
	item.StoredStatus = item.Status
	if item.Revision > 0 || item.ExecutionMode != "" {
		item.EffectiveStatus = item.Status
		return
	}
	item.Status = registeredStatus
	item.EffectiveStatus = registeredStatus
}

// Create records a Helm release registration.
//
// The returned and persisted Status is always registeredStatus; a submitted
// request Status is ignored, so a caller cannot make a registration row claim
// a Helm runtime state.
func (s *HelmService) Create(req CreateHelmReleaseRequest, createdBy string) (*HelmRelease, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if strings.TrimSpace(req.Name) == "" || req.ClusterID == 0 || strings.TrimSpace(req.Namespace) == "" {
		return nil, errors.New("common.param_invalid")
	}
	record := HelmRelease{
		TenantID:        tenant.OwnerTenantID(s.tenantCtx),
		Name:            strings.TrimSpace(req.Name),
		ClusterID:       req.ClusterID,
		Namespace:       strings.TrimSpace(req.Namespace),
		Chart:           req.Chart,
		Version:         req.Version,
		Status:          registeredStatus,
		StoredStatus:    registeredStatus,
		EffectiveStatus: registeredStatus,
	}
	_ = createdBy // retained for audit symmetry with other k8s modules
	if err := s.db.Create(&record).Error; err != nil {
		return nil, err
	}
	return &record, nil
}

// Delete removes a Helm release record.
func (s *HelmService) Delete(id uint64, dataScope *common.DataScopeReq) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	clusterIDs, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return err
	}
	db := s.tenantScoped(s.db)
	if clusterIDs != nil {
		if len(clusterIDs) == 0 {
			return nil
		}
		db = db.Where("cluster_id IN ?", clusterIDs)
	}
	return db.Delete(&HelmRelease{}, id).Error
}

// HelmHandler exposes Helm release endpoints.
//
//nolint:revive // retained as the public handler name for this package.
type HelmHandler struct {
	svc *HelmService
}

// NewHelmHandler creates the Helm HTTP handler.
func NewHelmHandler(svc *HelmService) *HelmHandler {
	return &HelmHandler{svc: svc}
}

// serviceFor binds the request tenant to the Helm service.
func (h *HelmHandler) serviceFor(c *gin.Context) *HelmService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers Helm release endpoints.
func (h *HelmHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/helm/releases", h.List)
	r.POST("/helm/releases", h.Create)
	r.POST("/helm/releases/dry-run", h.DryRun)
	r.POST("/helm/releases/upgrade", h.Upgrade)
	r.POST("/helm/releases/sync", h.SyncFromCluster)
	r.GET("/helm/releases/:id/history", h.History)
	r.PUT("/helm/releases/:id/upgrade", h.UpgradeByID)
	r.POST("/helm/releases/:id/rollback", h.Rollback)
	r.POST("/helm/releases/:id/uninstall", h.Uninstall)
	r.DELETE("/helm/releases/:id", h.Delete)
}

// List handles Helm release listing.
func (h *HelmHandler) List(c *gin.Context) {
	var query ListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.serviceFor(c).List(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.list_failed")
		return
	}
	common.Success(c, resp)
}

// Create handles Helm release creation (executing against cluster when execute=true or manifests/values provided).
func (h *HelmHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.helm.audit.create", common.BusinessInsert)

	var req CreateHelmReleaseRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	if req.Execute || strings.TrimSpace(req.ManifestsYAML) != "" {
		record, err := h.serviceFor(c).Upgrade(UpgradeHelmReleaseRequest{
			ClusterID:     req.ClusterID,
			Namespace:     req.Namespace,
			Name:          req.Name,
			Chart:         req.Chart,
			Version:       req.Version,
			AppVersion:    req.AppVersion,
			ValuesYAML:    req.ValuesYAML,
			ManifestsYAML: req.ManifestsYAML,
		}, common.GetDataScope(c))
		if err != nil {
			common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.create_failed")
			return
		}
		common.Success(c, record)
		return
	}
	record, err := h.serviceFor(c).Create(req, createdBy)
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.create_failed")
		return
	}
	common.Success(c, record)
}

// Delete handles Helm release deletion.
func (h *HelmHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.helm.audit.delete", common.BusinessDelete)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.serviceFor(c).Delete(id, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.delete_failed")
		return
	}
	common.Success(c, nil)
}
