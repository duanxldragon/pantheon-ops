// Package secret provides live Secret management for a k8s cluster. Secret
// values are never returned to the client; only key names are exposed, so
// sensitive data stays in the cluster.
package secret

import (
	"context"
	"errors"
	"sort"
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
	msgConflict         = "k8s.secret.resource_version_conflict"
	msgNotFound         = "k8s.secret.not_found"
	msgUpdateFailed     = "k8s.secret.update_failed"
	msgPermissionDenied = "k8s.rbac.permission_denied"
	codeConflict        = 409
	opTimeout           = 30 * time.Second
)

// SecretItem summarizes a Kubernetes Secret without exposing values.
//
//nolint:revive // DTO names retain the secret domain prefix for generated API clarity.
type SecretItem struct {
	Name            string `json:"name"`
	Namespace       string `json:"namespace"`
	Type            string `json:"type"`
	KeyCount        int    `json:"keyCount"`
	ResourceVersion string `json:"resourceVersion"`
}

// SecretListResponse contains Kubernetes Secret summaries.
//
//nolint:revive // DTO names retain the secret domain prefix for generated API clarity.
type SecretListResponse struct {
	Items         []SecretItem `json:"items"`
	Total         int          `json:"total"`
	ContinueToken string       `json:"continueToken"`
}

// SecretDetail contains Secret metadata and key names, never values.
//
//nolint:revive // DTO names retain the secret domain prefix for generated API clarity.
type SecretDetail struct {
	Name            string   `json:"name"`
	Namespace       string   `json:"namespace"`
	Type            string   `json:"type"`
	Keys            []string `json:"keys"`
	ResourceVersion string   `json:"resourceVersion"`
}

// SecretListQuery contains pagination and namespace filters.
//
//nolint:revive // Public DTO name is retained for compatibility.
type SecretListQuery struct {
	Namespace     string `form:"namespace"`
	Limit         int64  `form:"limit"`
	ContinueToken string `form:"continue"`
}

// CreateSecretRequest contains fields accepted when creating a Secret.
type CreateSecretRequest struct {
	Name string            `json:"name" binding:"required"`
	Type string            `json:"type"`
	Data map[string]string `json:"data"`
}

// UpdateSecretRequest contains fields accepted when updating a Secret.
type UpdateSecretRequest struct {
	Type            string            `json:"type"`
	Data            map[string]string `json:"data"`
	ResourceVersion string            `json:"resourceVersion"`
}

// SecretService manages live Kubernetes Secrets through client-go.
//
//nolint:revive // Service names retain the secret domain prefix for module wiring clarity.
type SecretService struct {
	clusterSvc   *cluster.ClusterService
	namespaceSvc *namespace.NamespaceService
}

// NewSecretService creates a Kubernetes Secret service.
func NewSecretService(clusterSvc *cluster.ClusterService, namespaceSvc *namespace.NamespaceService) *SecretService {
	return &SecretService{clusterSvc: clusterSvc, namespaceSvc: namespaceSvc}
}

// WithTenantContext rebinds the cluster and namespace services to the request tenant.
func (s *SecretService) WithTenantContext(ctx *tenant.Context) *SecretService {
	clone := *s
	if s.clusterSvc != nil {
		clone.clusterSvc = s.clusterSvc.WithTenantContext(ctx)
	}
	if s.namespaceSvc != nil {
		clone.namespaceSvc = s.namespaceSvc.WithTenantContext(ctx)
	}
	return &clone
}

// List returns Secret metadata visible in a namespace.
func (s *SecretService) List(clusterID uint64, query SecretListQuery, dataScope *common.DataScopeReq) (*SecretListResponse, error) {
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
			return &SecretListResponse{Items: []SecretItem{}, Total: 0}, nil
		}
	} else if err := s.namespaceSvc.RequireReadForClusterWithContext(ctx, clusterID, query.Namespace, dataScope); err != nil {
		return nil, err
	}

	list, err := clientset.CoreV1().Secrets(query.Namespace).List(ctx, metav1.ListOptions{Limit: pkg.NormalizeListLimit(query.Limit), Continue: query.ContinueToken})
	if err != nil {
		return nil, classifyK8sError(err, "k8s.secret.list_failed")
	}
	items := make([]SecretItem, 0, len(list.Items))
	for i := range list.Items {
		sc := &list.Items[i]
		if readable != nil {
			if _, ok := readable[sc.Namespace]; !ok {
				continue
			}
		}
		items = append(items, SecretItem{Name: sc.Name, Namespace: sc.Namespace, Type: string(sc.Type), KeyCount: len(sc.Data), ResourceVersion: sc.ResourceVersion})
	}
	return &SecretListResponse{Items: items, Total: len(items), ContinueToken: list.Continue}, nil
}

// Get returns Secret metadata and key names without values.
func (s *SecretService) Get(clusterID uint64, namespace, name string, dataScope *common.DataScopeReq) (*SecretDetail, error) {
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

	sc, err := clientset.CoreV1().Secrets(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyK8sError(err, msgNotFound)
	}
	return toSecretDetail(sc), nil
}

// Create creates a Secret and returns metadata plus key names.
func (s *SecretService) Create(clusterID uint64, namespace string, req CreateSecretRequest, dataScope *common.DataScopeReq) (*SecretDetail, error) {
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "secret:create"); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	secretType := corev1.SecretType(req.Type)
	if secretType == "" {
		secretType = corev1.SecretTypeOpaque
	}
	data := make(map[string][]byte, len(req.Data))
	for k, v := range req.Data {
		data[k] = []byte(v)
	}

	sc := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{Name: req.Name, Namespace: namespace},
		Type:       secretType,
		Data:       data,
	}
	created, err := clientset.CoreV1().Secrets(namespace).Create(ctx, sc, metav1.CreateOptions{})
	if err != nil {
		return nil, classifyK8sError(err, "k8s.secret.create_failed")
	}
	return toSecretDetail(created), nil
}

// Update replaces Secret data in the live cluster with optimistic locking,
// returning only metadata and key names so sensitive values are never exposed.
func (s *SecretService) Update(clusterID uint64, namespace, name string, req UpdateSecretRequest, dataScope *common.DataScopeReq) (*SecretDetail, error) {
	if strings.TrimSpace(namespace) == "" || strings.TrimSpace(name) == "" {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "secret:update"); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	return updateSecretWithClientset(ctx, clientset, namespace, name, req)
}

func updateSecretWithClientset(ctx context.Context, clientset kubernetes.Interface, namespace, name string, req UpdateSecretRequest) (*SecretDetail, error) {
	current, err := clientset.CoreV1().Secrets(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyK8sError(err, msgNotFound)
	}
	if req.ResourceVersion != "" && current.ResourceVersion != req.ResourceVersion {
		return nil, common.NewConflict(msgConflict)
	}
	updated := current.DeepCopy()
	if strings.TrimSpace(req.Type) != "" {
		updated.Type = corev1.SecretType(req.Type)
	}
	data := make(map[string][]byte, len(req.Data))
	for k, v := range req.Data {
		data[k] = []byte(v)
	}
	updated.Data = data
	result, err := clientset.CoreV1().Secrets(namespace).Update(ctx, updated, metav1.UpdateOptions{})
	if err != nil {
		return nil, classifyK8sError(err, msgUpdateFailed)
	}
	return toSecretDetail(result), nil
}

func toSecretDetail(sc *corev1.Secret) *SecretDetail {
	keys := make([]string, 0, len(sc.Data))
	for k := range sc.Data {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return &SecretDetail{Name: sc.Name, Namespace: sc.Namespace, Type: string(sc.Type), Keys: keys, ResourceVersion: sc.ResourceVersion}
}

// Delete removes a Secret from a namespace.
func (s *SecretService) Delete(clusterID uint64, namespace, name string, dataScope *common.DataScopeReq) error {
	return s.DeleteWithResourceVersion(clusterID, namespace, name, "", dataScope)
}

// DeleteWithResourceVersion deletes a Secret when its resource version matches.
func (s *SecretService) DeleteWithResourceVersion(clusterID uint64, namespace, name, expectedResourceVersion string, dataScope *common.DataScopeReq) error {
	if s.namespaceSvc == nil {
		return errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "secret:delete"); err != nil {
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
	if err := clientset.CoreV1().Secrets(namespace).Delete(ctx, name, options); err != nil {
		return classifyK8sError(err, "k8s.secret.delete_failed")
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

func secretErrorCode(err error) int {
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

// SecretHandler exposes Kubernetes Secret routes.
//
//nolint:revive // Handler names retain the secret domain prefix for module wiring clarity.
type SecretHandler struct {
	svc     *SecretService
	rbacSvc *rbac.K8sRBACService
}

// NewSecretHandler creates a Secret route handler.
func NewSecretHandler(svc *SecretService, rbacSvc *rbac.K8sRBACService) *SecretHandler {
	return &SecretHandler{svc: svc, rbacSvc: rbacSvc}
}

func (h *SecretHandler) service(c *gin.Context) *SecretService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers Secret endpoints.
func (h *SecretHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/clusters/:id/secrets", h.List)
	r.POST("/clusters/:id/secrets", h.Create)
	r.GET("/clusters/:id/secrets/:name", h.Get)
	r.PUT("/clusters/:id/secrets/:name", h.Update)
	r.DELETE("/clusters/:id/secrets/:name", h.Delete)
}

// List handles Secret metadata listing.
func (h *SecretHandler) List(c *gin.Context) {
	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var query SecretListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).List(clusterID, query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, secretErrorCode(err), err, "k8s.secret.list_failed")
		return
	}
	common.Success(c, resp)
}

// Get handles Secret metadata lookup.
func (h *SecretHandler) Get(c *gin.Context) {
	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).Get(clusterID, c.Query("namespace"), c.Param("name"), common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, secretErrorCode(err), err, msgNotFound)
		return
	}
	common.Success(c, resp)
}

// Create handles Secret creation.
func (h *SecretHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.secret.audit.create", common.BusinessInsert)

	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req CreateSecretRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	namespace := c.Query("namespace")
	if namespace == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeSecret, rbac.ActionCreate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	resp, err := h.service(c).Create(clusterID, namespace, req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, secretErrorCode(err), err, "k8s.secret.create_failed")
		return
	}
	common.Success(c, resp)
}

// Update handles Secret updates.
func (h *SecretHandler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.secret.audit.update", common.BusinessUpdate)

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
	var req UpdateSecretRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeSecret, rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	resp, err := h.service(c).Update(clusterID, namespace, c.Param("name"), req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, secretErrorCode(err), err, msgUpdateFailed)
		return
	}
	common.Success(c, resp)
}

// Delete handles Secret deletion.
func (h *SecretHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.secret.audit.delete", common.BusinessDelete)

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
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeSecret, rbac.ActionDelete) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	if err := h.service(c).DeleteWithResourceVersion(clusterID, namespace, c.Param("name"), c.Query("resourceVersion"), common.GetDataScope(c)); err != nil {
		common.FailWithError(c, secretErrorCode(err), err, "k8s.secret.delete_failed")
		return
	}
	common.Success(c, nil)
}
