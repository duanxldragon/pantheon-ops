// Package configmap provides live ConfigMap management for a k8s cluster.
package configmap

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/rbac"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

const (
	msgParamInvalid     = "common.param_invalid"
	msgConflict         = "k8s.configmap.resource_version_conflict"
	msgNotFound         = "k8s.configmap.not_found"
	msgUpdateFailed     = "k8s.configmap.update_failed"
	msgPermissionDenied = "k8s.rbac.permission_denied"
	codeConflict        = 409
	opTimeout           = 30 * time.Second
)

// ConfigMapItem summarizes a Kubernetes ConfigMap.
//
//nolint:revive // retained as the public ConfigMap DTO name.
type ConfigMapItem struct {
	Name            string `json:"name"`
	Namespace       string `json:"namespace"`
	KeyCount        int    `json:"keyCount"`
	ResourceVersion string `json:"resourceVersion"`
}

// ConfigMapListResponse contains ConfigMap summaries.
//
//nolint:revive // retained as the public ConfigMap DTO name.
type ConfigMapListResponse struct {
	Items         []ConfigMapItem `json:"items"`
	Total         int             `json:"total"`
	ContinueToken string          `json:"continueToken"`
}

// ConfigMapDetail contains a Kubernetes ConfigMap payload.
//
//nolint:revive // retained as the public ConfigMap DTO name.
type ConfigMapDetail struct {
	Name            string            `json:"name"`
	Namespace       string            `json:"namespace"`
	Data            map[string]string `json:"data"`
	ResourceVersion string            `json:"resourceVersion"`
}

// ConfigMapListQuery contains pagination and namespace filters.
//
//nolint:revive // Public DTO name is retained for compatibility.
type ConfigMapListQuery struct {
	Namespace     string `form:"namespace"`
	Limit         int64  `form:"limit"`
	ContinueToken string `form:"continue"`
}

// CreateConfigMapRequest contains ConfigMap creation fields.
type CreateConfigMapRequest struct {
	Name string            `json:"name" binding:"required"`
	Data map[string]string `json:"data"`
}

// UpdateConfigMapRequest contains ConfigMap update fields and optimistic lock version.
type UpdateConfigMapRequest struct {
	Data            map[string]string `json:"data"`
	ResourceVersion string            `json:"resourceVersion"`
}

// ConfigMapService manages Kubernetes ConfigMaps through client-go.
//
//nolint:revive // retained as the public service name for this package.
type ConfigMapService struct {
	clusterSvc   *cluster.ClusterService
	namespaceSvc *namespace.NamespaceService
}

// NewConfigMapService creates a ConfigMap service.
func NewConfigMapService(clusterSvc *cluster.ClusterService, namespaceSvc *namespace.NamespaceService) *ConfigMapService {
	return &ConfigMapService{clusterSvc: clusterSvc, namespaceSvc: namespaceSvc}
}

// WithTenantContext rebinds the cluster and namespace services to the request tenant.
func (s *ConfigMapService) WithTenantContext(ctx *tenant.Context) *ConfigMapService {
	clone := *s
	if s.clusterSvc != nil {
		clone.clusterSvc = s.clusterSvc.WithTenantContext(ctx)
	}
	if s.namespaceSvc != nil {
		clone.namespaceSvc = s.namespaceSvc.WithTenantContext(ctx)
	}
	return &clone
}

// List returns ConfigMaps in a namespace.
func (s *ConfigMapService) List(clusterID uint64, query ConfigMapListQuery, dataScope *common.DataScopeReq) (*ConfigMapListResponse, error) {
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	var readable map[string]struct{}
	if query.Namespace == "" {
		var err error
		readable, err = s.namespaceSvc.ReadableNamespaces(ctx, clusterID, dataScope)
		if err != nil {
			return nil, err
		}
		if len(readable) == 0 {
			return &ConfigMapListResponse{Items: []ConfigMapItem{}, Total: 0}, nil
		}
	} else if err := s.namespaceSvc.RequireReadForClusterWithContext(ctx, clusterID, query.Namespace, dataScope); err != nil {
		return nil, err
	}

	list, err := clientset.CoreV1().ConfigMaps(query.Namespace).List(ctx, metav1.ListOptions{Limit: pkg.NormalizeListLimit(query.Limit), Continue: query.ContinueToken})
	if err != nil {
		return nil, classifyK8sError(err, "k8s.configmap.list_failed")
	}
	items := make([]ConfigMapItem, 0, len(list.Items))
	for i := range list.Items {
		cm := &list.Items[i]
		if readable != nil {
			if _, ok := readable[cm.Namespace]; !ok {
				continue
			}
		}
		items = append(items, ConfigMapItem{Name: cm.Name, Namespace: cm.Namespace, KeyCount: len(cm.Data), ResourceVersion: cm.ResourceVersion})
	}
	return &ConfigMapListResponse{Items: items, Total: len(items), ContinueToken: list.Continue}, nil
}

// Get returns one ConfigMap.
func (s *ConfigMapService) Get(clusterID uint64, namespace, name string, dataScope *common.DataScopeReq) (*ConfigMapDetail, error) {
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireReadForClusterWithContext(context.Background(), clusterID, namespace, dataScope); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	cm, err := clientset.CoreV1().ConfigMaps(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyK8sError(err, msgNotFound)
	}
	return &ConfigMapDetail{Name: cm.Name, Namespace: cm.Namespace, Data: cm.Data, ResourceVersion: cm.ResourceVersion}, nil
}

// Create creates a ConfigMap.
func (s *ConfigMapService) Create(clusterID uint64, namespace string, req CreateConfigMapRequest, dataScope *common.DataScopeReq) (*ConfigMapDetail, error) {
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "configmap:create"); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	cm := &corev1.ConfigMap{
		ObjectMeta: metav1.ObjectMeta{Name: req.Name, Namespace: namespace},
		Data:       req.Data,
	}
	created, err := clientset.CoreV1().ConfigMaps(namespace).Create(ctx, cm, metav1.CreateOptions{})
	if err != nil {
		return nil, classifyK8sError(err, "k8s.configmap.create_failed")
	}
	return &ConfigMapDetail{Name: created.Name, Namespace: created.Namespace, Data: created.Data, ResourceVersion: created.ResourceVersion}, nil
}

// Update replaces ConfigMap data in the live cluster with optimistic locking.
func (s *ConfigMapService) Update(clusterID uint64, namespace, name string, req UpdateConfigMapRequest, dataScope *common.DataScopeReq) (*ConfigMapDetail, error) {
	if strings.TrimSpace(namespace) == "" || strings.TrimSpace(name) == "" {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "configmap:update"); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	return updateConfigMapWithClientset(ctx, clientset, namespace, name, req)
}

func updateConfigMapWithClientset(ctx context.Context, clientset kubernetes.Interface, namespace, name string, req UpdateConfigMapRequest) (*ConfigMapDetail, error) {
	current, err := clientset.CoreV1().ConfigMaps(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyK8sError(err, msgNotFound)
	}
	if req.ResourceVersion != "" && current.ResourceVersion != req.ResourceVersion {
		return nil, common.NewConflict(msgConflict)
	}
	updated := current.DeepCopy()
	updated.Data = req.Data
	result, err := clientset.CoreV1().ConfigMaps(namespace).Update(ctx, updated, metav1.UpdateOptions{})
	if err != nil {
		return nil, classifyK8sError(err, msgUpdateFailed)
	}
	return &ConfigMapDetail{Name: result.Name, Namespace: result.Namespace, Data: result.Data, ResourceVersion: result.ResourceVersion}, nil
}

// Delete removes a ConfigMap.
func (s *ConfigMapService) Delete(clusterID uint64, namespace, name string, dataScope *common.DataScopeReq) error {
	return s.DeleteWithResourceVersion(clusterID, namespace, name, "", dataScope)
}

// DeleteWithResourceVersion deletes a ConfigMap when its resource version matches.
func (s *ConfigMapService) DeleteWithResourceVersion(clusterID uint64, namespace, name, expectedResourceVersion string, dataScope *common.DataScopeReq) error {
	if s.namespaceSvc == nil {
		return errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "configmap:delete"); err != nil {
		return err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	options := metav1.DeleteOptions{}
	if expectedResourceVersion != "" {
		options.Preconditions = &metav1.Preconditions{ResourceVersion: &expectedResourceVersion}
	}
	if err := clientset.CoreV1().ConfigMaps(namespace).Delete(ctx, name, options); err != nil {
		return classifyK8sError(err, "k8s.configmap.delete_failed")
	}
	return nil
}

func classifyK8sError(err error, fallbackKey string) error {
	switch {
	case apierrors.IsConflict(err) || apierrors.IsAlreadyExists(err):
		return common.NewConflict(msgConflict)
	case apierrors.IsNotFound(err):
		return common.NewNotFound(msgNotFound)
	case apierrors.IsForbidden(err):
		return common.NewForbidden(msgPermissionDenied)
	case apierrors.IsInvalid(err) || apierrors.IsBadRequest(err):
		return common.NewBadRequest(msgParamInvalid)
	default:
		return errors.New(fallbackKey)
	}
}

func configMapErrorCode(err error) int {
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

// ConfigMapHandler exposes ConfigMap HTTP endpoints.
//
//nolint:revive // retained as the public handler name for this package.
type ConfigMapHandler struct {
	svc     *ConfigMapService
	rbacSvc *rbac.K8sRBACService
}

// NewConfigMapHandler creates the ConfigMap HTTP handler.
func NewConfigMapHandler(svc *ConfigMapService, rbacSvc *rbac.K8sRBACService) *ConfigMapHandler {
	return &ConfigMapHandler{svc: svc, rbacSvc: rbacSvc}
}

func (h *ConfigMapHandler) service(c *gin.Context) *ConfigMapService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers ConfigMap endpoints.
func (h *ConfigMapHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/clusters/:id/configmaps", h.List)
	r.POST("/clusters/:id/configmaps", h.Create)
	r.GET("/clusters/:id/configmaps/:name", h.Get)
	r.PUT("/clusters/:id/configmaps/:name", h.Update)
	r.DELETE("/clusters/:id/configmaps/:name", h.Delete)
}

// List handles ConfigMap listing.
func (h *ConfigMapHandler) List(c *gin.Context) {
	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var query ConfigMapListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).List(clusterID, query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, configMapErrorCode(err), err, "k8s.configmap.list_failed")
		return
	}
	common.Success(c, resp)
}

// Get handles ConfigMap retrieval.
func (h *ConfigMapHandler) Get(c *gin.Context) {
	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).Get(clusterID, c.Query("namespace"), c.Param("name"), common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, configMapErrorCode(err), err, msgNotFound)
		return
	}
	common.Success(c, resp)
}

// Create handles ConfigMap creation.
func (h *ConfigMapHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.configmap.audit.create", common.BusinessInsert)

	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req CreateConfigMapRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	namespace := c.Query("namespace")
	if namespace == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeConfigMap, rbac.ActionCreate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	resp, err := h.service(c).Create(clusterID, namespace, req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, configMapErrorCode(err), err, "k8s.configmap.create_failed")
		return
	}
	common.Success(c, resp)
}

// Update handles ConfigMap updates.
func (h *ConfigMapHandler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.configmap.audit.update", common.BusinessUpdate)

	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	namespace := c.Query("namespace")
	if namespace == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req UpdateConfigMapRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeConfigMap, rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	resp, err := h.service(c).Update(clusterID, namespace, c.Param("name"), req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, configMapErrorCode(err), err, msgUpdateFailed)
		return
	}
	common.Success(c, resp)
}

// Delete handles ConfigMap deletion.
func (h *ConfigMapHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.configmap.audit.delete", common.BusinessDelete)

	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	namespace := c.Query("namespace")
	if namespace == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeConfigMap, rbac.ActionDelete) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	if err := h.service(c).DeleteWithResourceVersion(clusterID, namespace, c.Param("name"), c.Query("resourceVersion"), common.GetDataScope(c)); err != nil {
		common.FailWithError(c, configMapErrorCode(err), err, "k8s.configmap.delete_failed")
		return
	}
	common.Success(c, nil)
}
