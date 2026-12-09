// Package ingress provides DB-snapshot management of Kubernetes Ingress
// resources. Rows mirror the cluster state at the last sync.
package ingress

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/rbac"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/datatypes"
	"gorm.io/gorm"
	networkingv1 "k8s.io/api/networking/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

const (
	msgParamInvalid     = "common.param_invalid"
	msgIngressConflict  = "k8s.ingress.resource_version_conflict"
	msgIngressNotFound  = "k8s.ingress.not_found"
	msgPermissionDenied = "k8s.rbac.permission_denied"
	codeConflict        = 409
	opTimeout           = 30 * time.Second
	ingressStatusActive = "active"
)

// Ingress is the DB snapshot of a Kubernetes Ingress.
type Ingress struct {
	ID              uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64         `gorm:"column:tenant_id;not null;default:0" json:"-"`
	Name            string         `gorm:"size:255;not null;index" json:"name"`
	Namespace       string         `gorm:"size:255;not null;index" json:"namespace"`
	ClusterID       uint64         `gorm:"column:cluster_id;index" json:"clusterId"`
	BusinessScopeID uint64         `gorm:"column:business_scope_id;index" json:"-"`
	DeptID          uint64         `gorm:"column:dept_id;index" json:"-"`
	IngressClass    string         `gorm:"column:ingress_class;size:128" json:"ingressClass"`
	Rules           datatypes.JSON `gorm:"type:json" json:"rules"`
	TLS             datatypes.JSON `gorm:"type:json" json:"tls"`
	Annotations     datatypes.JSON `gorm:"type:json" json:"annotations"`
	Status          string         `gorm:"size:50;default:active" json:"status"`
	LoadBalancerIP  string         `gorm:"column:load_balancer_ip;size:255" json:"loadBalancerIp"`
	Hosts           datatypes.JSON `gorm:"type:json" json:"hosts"`
	ResourceVersion string         `gorm:"column:resource_version;size:64" json:"resourceVersion"`
	CreatedBy       string         `gorm:"size:64" json:"createdBy"`
	CreatedAt       time.Time      `json:"createdAt"`
	UpdatedAt       time.Time      `json:"updatedAt"`
}

// TableName returns the ingress snapshot table name.
func (Ingress) TableName() string {
	return "biz_k8s_ingress"
}

// IngressRule mirrors the frontend K8sIngressRule contract.
//
//nolint:revive // the exported type name keeps the Ingress domain prefix for API clarity.
type IngressRule struct {
	Host  string            `json:"host"`
	Paths []IngressRulePath `json:"paths"`
}

// IngressRulePath mirrors the frontend K8sIngressRulePath contract.
//
//nolint:revive // the exported type name keeps the Ingress domain prefix for API clarity.
type IngressRulePath struct {
	Path        string `json:"path"`
	PathType    string `json:"pathType"`
	ServiceName string `json:"serviceName"`
	ServicePort int32  `json:"servicePort"`
}

// IngressTLS mirrors the frontend K8sIngressTLS contract.
//
//nolint:revive // the exported type name keeps the Ingress domain prefix for API clarity.
type IngressTLS struct {
	Hosts      []string `json:"hosts"`
	SecretName string   `json:"secretName"`
}

// IngressListQuery filters ingress snapshots.
//
//nolint:revive // the exported type name keeps the Ingress domain prefix for API clarity.
type IngressListQuery struct {
	ClusterID uint64 `form:"clusterId"`
	Namespace string `form:"namespace"`
	Name      string `form:"name"`
	Host      string `form:"host"`
}

// SyncRequest asks for a batch snapshot refresh of one cluster. An empty
// namespace collects every namespace the caller can read.
type SyncRequest struct {
	ClusterID uint64 `json:"clusterId"`
	Namespace string `json:"namespace"`
}

// SyncResult reports the collected snapshot count and scope.
type SyncResult struct {
	Synced     int      `json:"synced"`
	Namespaces []string `json:"namespaces"`
}

// IngressListResponse contains ingress snapshots.
//
//nolint:revive // the exported type name keeps the Ingress domain prefix for API clarity.
type IngressListResponse struct {
	Items []Ingress `json:"items"`
	Total int64     `json:"total"`
}

// IngressService manages Kubernetes Ingress snapshots.
//
//nolint:revive // retained as the public service name for this package.
type IngressService struct {
	tenant.Scoper
	db           *gorm.DB
	clusterSvc   *cluster.ClusterService
	namespaceSvc *namespace.NamespaceService
}

// NewIngressService creates an Ingress service.
func NewIngressService(db *gorm.DB, clusterSvc *cluster.ClusterService, namespaceSvc *namespace.NamespaceService) *IngressService {
	return &IngressService{db: db, clusterSvc: clusterSvc, namespaceSvc: namespaceSvc}
}

// WithTenantContext binds the request tenant and its derived cluster and
// namespace services to a shallow clone.
func (s *IngressService) WithTenantContext(ctx *tenant.Context) *IngressService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	if s.clusterSvc != nil {
		clone.clusterSvc = s.clusterSvc.WithTenantContext(ctx)
	}
	if s.namespaceSvc != nil {
		clone.namespaceSvc = s.namespaceSvc.WithTenantContext(ctx)
	}
	return &clone
}

func (s *IngressService) scoped(db *gorm.DB) *gorm.DB { return s.Scoped(db) }

// Migrate creates the ingress snapshot table.
func (s *IngressService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&Ingress{})
}

// List returns ingress snapshots matching the filters.
func (s *IngressService) List(query IngressListQuery, dataScope *common.DataScopeReq) (*IngressListResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if query.ClusterID == 0 {
		return nil, errors.New("k8s.ingress.cluster_required")
	}
	db := s.scoped(s.db.Model(&Ingress{})).Scopes(database.WithDataScope(dataScope))
	db = db.Where("cluster_id = ?", query.ClusterID)
	if query.Namespace != "" {
		if err := s.namespaceSvc.RequireReadForClusterWithContext(context.Background(), query.ClusterID, query.Namespace, dataScope); err != nil {
			return nil, err
		}
		db = db.Where("namespace = ?", query.Namespace)
	} else {
		readable, err := s.namespaceSvc.ReadableNamespaces(context.Background(), query.ClusterID, dataScope)
		if err != nil {
			return nil, err
		}
		if len(readable) == 0 {
			return &IngressListResponse{Items: []Ingress{}, Total: 0}, nil
		}
		names := make([]string, 0, len(readable))
		for name := range readable {
			names = append(names, name)
		}
		db = db.Where("namespace IN ?", names)
	}
	if query.Name != "" {
		db = db.Where("name = ?", query.Name)
	}
	if query.Host != "" {
		db = db.Where("hosts LIKE ?", "%"+strings.TrimSpace(query.Host)+"%")
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var items []Ingress
	if err := db.Order("id DESC").Find(&items).Error; err != nil {
		return nil, err
	}
	return &IngressListResponse{Items: items, Total: total}, nil
}

// SyncIngresses collects Ingress resources from the live cluster and replaces
// the snapshot rows inside the caller's readable namespace scope.
//
// The refresh is scoped on purpose: a batch sync must never delete rows that
// belong to namespaces the caller cannot read, so both the delete and the
// insert are pinned to the same namespace set.
func (s *IngressService) SyncIngresses(clusterID uint64, namespace string, dataScope *common.DataScopeReq) (*SyncResult, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if clusterID == 0 {
		return nil, errors.New("k8s.ingress.cluster_required")
	}
	if s.clusterSvc == nil {
		return nil, errors.New("k8s.cluster.provider_required")
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	scope, err := s.syncNamespaces(ctx, clusterID, namespace, dataScope)
	if err != nil {
		return nil, err
	}
	result := &SyncResult{Synced: 0, Namespaces: sortedNamespaceNames(scope)}
	if len(scope) == 0 {
		return result, nil
	}

	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	list, err := clientset.NetworkingV1().Ingresses("").List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, errors.New("k8s.ingress.sync_failed")
	}
	businessScopeID, deptID := s.clusterOwnership(clusterID)
	rows := make([]Ingress, 0, len(list.Items))
	for i := range list.Items {
		item := &list.Items[i]
		if _, ok := scope[item.Namespace]; !ok {
			continue
		}
		rows = append(rows, fromK8s(item, s.TenantOwnerID(), clusterID, businessScopeID, deptID))
	}
	result.Synced, err = s.replaceScopedRows(clusterID, scope, rows)
	if err != nil {
		return nil, err
	}
	return result, nil
}

// syncNamespaces resolves the namespace set for a refresh: an explicit
// namespace must pass the read binding, otherwise every readable namespace is
// collected.
func (s *IngressService) syncNamespaces(ctx context.Context, clusterID uint64, namespace string, dataScope *common.DataScopeReq) (map[string]struct{}, error) {
	namespace = strings.TrimSpace(namespace)
	if namespace != "" {
		if err := s.namespaceSvc.RequireReadForClusterWithContext(ctx, clusterID, namespace, dataScope); err != nil {
			return nil, err
		}
		return map[string]struct{}{namespace: {}}, nil
	}
	return s.namespaceSvc.ReadableNamespaces(ctx, clusterID, dataScope)
}

// clusterOwnership returns the ownership columns stamped on snapshot rows.
func (s *IngressService) clusterOwnership(clusterID uint64) (uint64, uint64) {
	if s.db == nil {
		return 0, 0
	}
	var row struct {
		BusinessScopeID uint64
		DeptID          uint64
	}
	if err := s.scoped(s.db.Table("biz_k8s_cluster")).Select("business_scope_id, dept_id").Where("id = ?", clusterID).Scan(&row).Error; err != nil {
		return 0, 0
	}
	return row.BusinessScopeID, row.DeptID
}

// replaceScopedRows swaps the snapshot rows of the given namespaces inside one
// transaction, keeping the original created_at/created_by for rows that still
// exist so a refresh does not reset audit metadata.
func (s *IngressService) replaceScopedRows(clusterID uint64, scope map[string]struct{}, rows []Ingress) (int, error) {
	names := sortedNamespaceNames(scope)
	err := s.db.Transaction(func(tx *gorm.DB) error {
		var existing []Ingress
		if err := s.scoped(tx).Select("namespace", "name", "created_at", "created_by").
			Where("cluster_id = ? AND namespace IN ?", clusterID, names).
			Find(&existing).Error; err != nil {
			return err
		}
		type audit struct {
			createdAt time.Time
			createdBy string
		}
		audits := make(map[string]audit, len(existing))
		for i := range existing {
			audits[existing[i].Namespace+"/"+existing[i].Name] = audit{
				createdAt: existing[i].CreatedAt,
				createdBy: existing[i].CreatedBy,
			}
		}
		if err := s.scoped(tx).Where("cluster_id = ? AND namespace IN ?", clusterID, names).Delete(&Ingress{}).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}
		for i := range rows {
			if prev, ok := audits[rows[i].Namespace+"/"+rows[i].Name]; ok {
				rows[i].CreatedAt = prev.createdAt
				rows[i].CreatedBy = prev.createdBy
			}
		}
		return tx.Create(rows).Error
	})
	if err != nil {
		return 0, err
	}
	return len(rows), nil
}

// sortedNamespaceNames returns a stable, sorted namespace list.
func sortedNamespaceNames(scope map[string]struct{}) []string {
	names := make([]string, 0, len(scope))
	for name := range scope {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}

// Sync refreshes one ingress snapshot from the live cluster.
func (s *IngressService) Sync(id uint64, dataScope *common.DataScopeReq) (*Ingress, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var record Ingress
	if err := s.scoped(s.db).Scopes(database.WithDataScope(dataScope)).First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("k8s.ingress.not_found")
		}
		return nil, err
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireReadForClusterWithContext(context.Background(), record.ClusterID, record.Namespace, dataScope); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(record.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	item, err := clientset.NetworkingV1().Ingresses(record.Namespace).Get(ctx, record.Name, metav1.GetOptions{})
	if err != nil {
		return nil, errors.New("k8s.ingress.sync_failed")
	}
	updated := fromK8s(item, record.TenantID, record.ClusterID, record.BusinessScopeID, record.DeptID)
	updated.ID = record.ID
	updated.CreatedAt = record.CreatedAt
	updated.CreatedBy = record.CreatedBy
	if err := s.scoped(s.db).Save(&updated).Error; err != nil {
		return nil, err
	}
	return &updated, nil
}

// Delete removes an ingress from the live cluster (when configured) and its DB snapshot.
func (s *IngressService) Delete(id uint64, dataScope *common.DataScopeReq) error {
	return s.DeleteWithResourceVersion(id, "", dataScope)
}

// DeleteWithResourceVersion removes an ingress from the live cluster with RV optimistic locking and deletes the DB snapshot.
func (s *IngressService) DeleteWithResourceVersion(id uint64, expectedResourceVersion string, dataScope *common.DataScopeReq) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	var record Ingress
	if err := s.scoped(s.db).Scopes(database.WithDataScope(dataScope)).First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return common.NewNotFound(msgIngressNotFound)
		}
		return err
	}
	if s.namespaceSvc == nil {
		return errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(record.ClusterID, record.Namespace, "delete"); err != nil {
		return err
	}
	if s.clusterSvc != nil {
		clientset, err := s.clusterSvc.GetClientset(record.ClusterID, dataScope)
		if err != nil {
			return err
		}
		ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
		defer cancel()
		if err := deleteIngressWithClientset(ctx, clientset, record.Namespace, record.Name, expectedResourceVersion); err != nil {
			return err
		}
	}
	return s.scoped(s.db).Delete(&Ingress{}, id).Error
}

func deleteIngressWithClientset(ctx context.Context, clientset kubernetes.Interface, namespace, name, expectedRV string) error {
	opts := metav1.DeleteOptions{}
	if strings.TrimSpace(expectedRV) != "" {
		rv := strings.TrimSpace(expectedRV)
		opts.Preconditions = &metav1.Preconditions{ResourceVersion: &rv}
	}
	if err := clientset.NetworkingV1().Ingresses(namespace).Delete(ctx, name, opts); err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return classifyIngressK8sError(err, "k8s.ingress.delete_failed")
	}
	return nil
}

// IngressHandler exposes ingress snapshot endpoints.
//
//nolint:revive // retained as the public handler name for this package.
type IngressHandler struct {
	svc     *IngressService
	rbacSvc *rbac.K8sRBACService
}

// NewIngressHandler creates the Ingress HTTP handler.
func NewIngressHandler(svc *IngressService, rbacSvc *rbac.K8sRBACService) *IngressHandler {
	return &IngressHandler{svc: svc, rbacSvc: rbacSvc}
}

// service binds the request tenant to the ingress service.
func (h *IngressHandler) service(c *gin.Context) *IngressService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers ingress endpoints.
func (h *IngressHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/ingresses", h.List)
	r.GET("/ingresses/:id", h.Get)
	r.POST("/ingresses", h.Create)
	r.PUT("/ingresses/:id", h.Update)
	r.POST("/ingresses/sync", h.SyncCluster)
	r.POST("/ingresses/:id/sync", h.Sync)
	r.DELETE("/ingresses/:id", h.Delete)
}

// ingressErrorCode classifies service failures so the envelope carries the
// failure class instead of a blanket 500: an unbound or foreign namespace is a
// 403 the caller cannot retry away, not an internal fault. Namespace ownership
// keys predate common's typed sentinels, so only their exact contracts are
// mapped and every other failure keeps CodeError — the same contract
// PlatformHandler.failServiceError applies for the service package.
func ingressErrorCode(err error) int {
	if errors.Is(err, common.ErrConflict) {
		return codeConflict
	}
	code := common.CodeForError(err)
	if code != common.CodeError || err == nil {
		return code
	}
	switch err.Error() {
	case "k8s.namespace.binding_required", "k8s.namespace.binding_invalid", "k8s.namespace.action_forbidden":
		return common.CodeForbidden
	}
	return common.CodeError
}

// SyncCluster handles batch ingress snapshot collection for one cluster.
func (h *IngressHandler) SyncCluster(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.ingress.audit.sync", common.BusinessUpdate)

	var req SyncRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.ClusterID == 0 {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	namespace := strings.TrimSpace(req.Namespace)
	if h.rbacSvc != nil && namespace != "" &&
		!h.rbacSvc.CheckHandlerPermission(c, req.ClusterID, namespace, rbac.ResourceTypeIngress, rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	result, err := h.service(c).SyncIngresses(req.ClusterID, req.Namespace, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, ingressErrorCode(err), err, "k8s.ingress.sync_failed")
		return
	}
	common.Success(c, result)
}

// List handles ingress listing.
func (h *IngressHandler) List(c *gin.Context) {
	var query IngressListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).List(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, ingressErrorCode(err), err, "k8s.ingress.list_failed")
		return
	}
	common.Success(c, resp)
}

// Sync handles single ingress refresh.
func (h *IngressHandler) Sync(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.ingress.audit.sync", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, 0, "", rbac.ResourceTypeIngress, rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	record, err := h.service(c).Sync(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, ingressErrorCode(err), err, "k8s.ingress.sync_failed")
		return
	}
	common.Success(c, gin.H{"synced": true, "item": record})
}

// Delete handles ingress deletion from cluster and snapshot DB.
func (h *IngressHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.ingress.audit.delete", common.BusinessDelete)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, 0, "", rbac.ResourceTypeIngress, rbac.ActionDelete) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	if err := h.service(c).DeleteWithResourceVersion(id, c.Query("resourceVersion"), common.GetDataScope(c)); err != nil {
		common.FailWithError(c, ingressErrorCode(err), err, "k8s.ingress.delete_failed")
		return
	}
	common.Success(c, nil)
}

func fromK8s(item *networkingv1.Ingress, tenantID, clusterID, businessScopeID, deptID uint64) Ingress {
	ingressClass := ""
	if item.Spec.IngressClassName != nil {
		ingressClass = *item.Spec.IngressClassName
	}
	rules := make([]IngressRule, 0, len(item.Spec.Rules))
	hosts := make([]string, 0, len(item.Spec.Rules))
	for _, rule := range item.Spec.Rules {
		if rule.Host != "" {
			hosts = append(hosts, rule.Host)
		}
		rules = append(rules, IngressRule{Host: rule.Host, Paths: fromK8sRulePaths(rule)})
	}
	tls := make([]IngressTLS, 0, len(item.Spec.TLS))
	for _, t := range item.Spec.TLS {
		tls = append(tls, IngressTLS{Hosts: t.Hosts, SecretName: t.SecretName})
	}
	annotations := item.Annotations
	if annotations == nil {
		annotations = map[string]string{}
	}
	lbIP := ""
	if len(item.Status.LoadBalancer.Ingress) > 0 {
		lbIP = item.Status.LoadBalancer.Ingress[0].IP
	}
	return Ingress{
		TenantID:        tenantID,
		Name:            item.Name,
		Namespace:       item.Namespace,
		ClusterID:       clusterID,
		BusinessScopeID: businessScopeID,
		DeptID:          deptID,
		IngressClass:    ingressClass,
		Rules:           jsonBytes(rules),
		TLS:             jsonBytes(tls),
		Annotations:     jsonBytes(annotations),
		Status:          ingressStatusActive,
		LoadBalancerIP:  lbIP,
		Hosts:           jsonBytes(hosts),
		ResourceVersion: item.ResourceVersion,
	}
}

// fromK8sRulePaths maps one ingress rule's HTTP paths onto the snapshot shape.
func fromK8sRulePaths(rule networkingv1.IngressRule) []IngressRulePath {
	if rule.HTTP == nil {
		return []IngressRulePath{}
	}
	paths := make([]IngressRulePath, 0, len(rule.HTTP.Paths))
	for _, p := range rule.HTTP.Paths {
		paths = append(paths, fromK8sRulePath(p))
	}
	return paths
}

// fromK8sRulePath maps one HTTP path; a path without a service backend keeps the
// zero service name and port.
func fromK8sRulePath(p networkingv1.HTTPIngressPath) IngressRulePath {
	pathType := ""
	if p.PathType != nil {
		pathType = string(*p.PathType)
	}
	serviceName := ""
	var port int32
	if p.Backend.Service != nil {
		port = p.Backend.Service.Port.Number
		serviceName = p.Backend.Service.Name
	}
	return IngressRulePath{
		Path:        p.Path,
		PathType:    pathType,
		ServiceName: serviceName,
		ServicePort: port,
	}
}

func jsonBytes(v interface{}) datatypes.JSON {
	b, _ := json.Marshal(v)
	return datatypes.JSON(b)
}
