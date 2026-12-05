package ingress

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/rbac"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	networkingv1 "k8s.io/api/networking/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// IngressDetail returns a full parsed Ingress view including rules, TLS, annotations, and RV.
//
//nolint:revive // retained as the public Ingress detail DTO name.
type IngressDetail struct {
	ID              uint64            `json:"id"`
	Name            string            `json:"name"`
	Namespace       string            `json:"namespace"`
	ClusterID       uint64            `json:"clusterId"`
	IngressClass    string            `json:"ingressClass"`
	Rules           []IngressRule     `json:"rules"`
	TLS             []IngressTLS      `json:"tls"`
	Annotations     map[string]string `json:"annotations"`
	Status          string            `json:"status"`
	LoadBalancerIP  string            `json:"loadBalancerIp"`
	Hosts           []string          `json:"hosts"`
	ResourceVersion string            `json:"resourceVersion"`
	CreatedBy       string            `json:"createdBy"`
}

// CreateIngressRequest contains fields required to create an Ingress in a live cluster.
type CreateIngressRequest struct {
	ClusterID    uint64            `json:"clusterId" binding:"required"`
	Namespace    string            `json:"namespace" binding:"required"`
	Name         string            `json:"name" binding:"required"`
	IngressClass string            `json:"ingressClass"`
	Rules        []IngressRule     `json:"rules" binding:"required"`
	TLS          []IngressTLS      `json:"tls"`
	Annotations  map[string]string `json:"annotations"`
}

// UpdateIngressRequest contains editable Ingress fields and optimistic lock version.
type UpdateIngressRequest struct {
	IngressClass    string            `json:"ingressClass"`
	Rules           []IngressRule     `json:"rules" binding:"required"`
	TLS             []IngressTLS      `json:"tls"`
	Annotations     map[string]string `json:"annotations"`
	ResourceVersion string            `json:"resourceVersion"`
}

// Get returns full Ingress rules/TLS details after verifying tenant, DataScope, and namespace read access.
func (s *IngressService) Get(id uint64, dataScope *common.DataScopeReq) (*IngressDetail, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var record Ingress
	if err := s.scoped(s.db).Scopes(database.WithDataScope(dataScope)).First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewNotFound(msgIngressNotFound)
		}
		return nil, err
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireReadForClusterWithContext(context.Background(), record.ClusterID, record.Namespace, dataScope); err != nil {
		return nil, err
	}
	if s.clusterSvc != nil {
		if clientset, err := s.clusterSvc.GetClientset(record.ClusterID, dataScope); err == nil {
			ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
			defer cancel()
			if live, err := clientset.NetworkingV1().Ingresses(record.Namespace).Get(ctx, record.Name, metav1.GetOptions{}); err == nil {
				updated := fromK8s(live, record.TenantID, record.ClusterID, record.BusinessScopeID, record.DeptID)
				updated.ID = record.ID
				updated.CreatedAt = record.CreatedAt
				updated.CreatedBy = record.CreatedBy
				return toIngressDetail(&updated), nil
			}
		}
	}
	return toIngressDetail(&record), nil
}

// Create creates an Ingress in the live Kubernetes cluster and saves its DB snapshot.
func (s *IngressService) Create(req CreateIngressRequest, createdBy string, dataScope *common.DataScopeReq) (*IngressDetail, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if req.ClusterID == 0 || strings.TrimSpace(req.Namespace) == "" || strings.TrimSpace(req.Name) == "" {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(req.ClusterID, req.Namespace, "ingress:create"); err != nil {
		return nil, err
	}
	if s.clusterSvc == nil {
		return nil, errors.New("k8s.cluster.provider_required")
	}
	clientset, err := s.clusterSvc.GetClientset(req.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	created, err := createIngressWithClientset(ctx, clientset, req)
	if err != nil {
		return nil, err
	}
	businessScopeID, deptID := s.clusterOwnership(req.ClusterID)
	row := fromK8s(created, s.TenantOwnerID(), req.ClusterID, businessScopeID, deptID)
	row.CreatedBy = createdBy
	if err := s.db.Create(&row).Error; err != nil {
		return nil, err
	}
	return toIngressDetail(&row), nil
}

// Update modifies an existing Ingress in the live cluster with RV optimistic locking and updates its snapshot.
func (s *IngressService) Update(id uint64, req UpdateIngressRequest, dataScope *common.DataScopeReq) (*IngressDetail, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var record Ingress
	if err := s.scoped(s.db).Scopes(database.WithDataScope(dataScope)).First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewNotFound(msgIngressNotFound)
		}
		return nil, err
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(record.ClusterID, record.Namespace, "ingress:update"); err != nil {
		return nil, err
	}
	if s.clusterSvc == nil {
		return nil, errors.New("k8s.cluster.provider_required")
	}
	clientset, err := s.clusterSvc.GetClientset(record.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	updatedObj, err := updateIngressWithClientset(ctx, clientset, record.Namespace, record.Name, req)
	if err != nil {
		return nil, err
	}
	updated := fromK8s(updatedObj, record.TenantID, record.ClusterID, record.BusinessScopeID, record.DeptID)
	updated.ID = record.ID
	updated.CreatedAt = record.CreatedAt
	updated.CreatedBy = record.CreatedBy
	if err := s.scoped(s.db).Save(&updated).Error; err != nil {
		return nil, err
	}
	return toIngressDetail(&updated), nil
}

func createIngressWithClientset(ctx context.Context, clientset kubernetes.Interface, req CreateIngressRequest) (*networkingv1.Ingress, error) {
	spec := buildIngressSpec(req.IngressClass, req.Rules, req.TLS)
	obj := &networkingv1.Ingress{
		ObjectMeta: metav1.ObjectMeta{
			Name:        strings.TrimSpace(req.Name),
			Namespace:   strings.TrimSpace(req.Namespace),
			Annotations: req.Annotations,
		},
		Spec: spec,
	}
	created, err := clientset.NetworkingV1().Ingresses(obj.Namespace).Create(ctx, obj, metav1.CreateOptions{})
	if err != nil {
		return nil, classifyIngressK8sError(err, "k8s.ingress.create_failed")
	}
	return created, nil
}

func updateIngressWithClientset(ctx context.Context, clientset kubernetes.Interface, namespace, name string, req UpdateIngressRequest) (*networkingv1.Ingress, error) {
	current, err := clientset.NetworkingV1().Ingresses(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyIngressK8sError(err, msgIngressNotFound)
	}
	if strings.TrimSpace(req.ResourceVersion) != "" && current.ResourceVersion != strings.TrimSpace(req.ResourceVersion) {
		return nil, common.NewConflict(msgIngressConflict)
	}
	updated := current.DeepCopy()
	updated.Spec = buildIngressSpec(req.IngressClass, req.Rules, req.TLS)
	if req.Annotations != nil {
		updated.Annotations = req.Annotations
	}
	result, err := clientset.NetworkingV1().Ingresses(namespace).Update(ctx, updated, metav1.UpdateOptions{})
	if err != nil {
		return nil, classifyIngressK8sError(err, "k8s.ingress.update_failed")
	}
	return result, nil
}

func buildIngressSpec(ingressClass string, rules []IngressRule, tls []IngressTLS) networkingv1.IngressSpec {
	spec := networkingv1.IngressSpec{}
	if cls := strings.TrimSpace(ingressClass); cls != "" {
		spec.IngressClassName = &cls
	}
	for _, r := range rules {
		paths := make([]networkingv1.HTTPIngressPath, 0, len(r.Paths))
		for _, p := range r.Paths {
			pt := networkingv1.PathTypePrefix
			switch p.PathType {
			case string(networkingv1.PathTypeExact):
				pt = networkingv1.PathTypeExact
			case string(networkingv1.PathTypeImplementationSpecific):
				pt = networkingv1.PathTypeImplementationSpecific
			}
			pathVal := p.Path
			if pathVal == "" {
				pathVal = "/"
			}
			paths = append(paths, networkingv1.HTTPIngressPath{
				Path:     pathVal,
				PathType: &pt,
				Backend: networkingv1.IngressBackend{
					Service: &networkingv1.IngressServiceBackend{
						Name: p.ServiceName,
						Port: networkingv1.ServiceBackendPort{Number: p.ServicePort},
					},
				},
			})
		}
		spec.Rules = append(spec.Rules, networkingv1.IngressRule{
			Host: r.Host,
			IngressRuleValue: networkingv1.IngressRuleValue{
				HTTP: &networkingv1.HTTPIngressRuleValue{Paths: paths},
			},
		})
	}
	for _, t := range tls {
		spec.TLS = append(spec.TLS, networkingv1.IngressTLS{
			Hosts:      t.Hosts,
			SecretName: t.SecretName,
		})
	}
	return spec
}

func toIngressDetail(row *Ingress) *IngressDetail {
	detail := &IngressDetail{
		ID:              row.ID,
		Name:            row.Name,
		Namespace:       row.Namespace,
		ClusterID:       row.ClusterID,
		IngressClass:    row.IngressClass,
		Rules:           []IngressRule{},
		TLS:             []IngressTLS{},
		Annotations:     map[string]string{},
		Status:          row.Status,
		LoadBalancerIP:  row.LoadBalancerIP,
		Hosts:           []string{},
		ResourceVersion: row.ResourceVersion,
		CreatedBy:       row.CreatedBy,
	}
	if len(row.Rules) > 0 {
		_ = json.Unmarshal(row.Rules, &detail.Rules)
	}
	if len(row.TLS) > 0 {
		_ = json.Unmarshal(row.TLS, &detail.TLS)
	}
	if len(row.Annotations) > 0 {
		_ = json.Unmarshal(row.Annotations, &detail.Annotations)
	}
	if len(row.Hosts) > 0 {
		_ = json.Unmarshal(row.Hosts, &detail.Hosts)
	}
	return detail
}

func classifyIngressK8sError(err error, fallbackKey string) error {
	switch {
	case apierrors.IsConflict(err) || apierrors.IsAlreadyExists(err):
		return common.NewConflict(msgIngressConflict)
	case apierrors.IsNotFound(err):
		return common.NewNotFound(msgIngressNotFound)
	case apierrors.IsForbidden(err):
		return common.NewForbidden("k8s.rbac.permission_denied")
	case apierrors.IsInvalid(err) || apierrors.IsBadRequest(err):
		return common.NewBadRequest(msgParamInvalid)
	default:
		return errors.New(fallbackKey)
	}
}

// Get handles single Ingress detail retrieval.
func (h *IngressHandler) Get(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	detail, err := h.service(c).Get(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, ingressErrorCode(err), err, msgIngressNotFound)
		return
	}
	common.Success(c, detail)
}

// Create handles Ingress creation in the live cluster.
func (h *IngressHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.ingress.audit.create", common.BusinessInsert)

	var req CreateIngressRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, req.ClusterID, req.Namespace, rbac.ResourceTypeIngress, rbac.ActionCreate) {
		common.Fail(c, common.CodeForbidden, "k8s.rbac.permission_denied")
		return
	}
	createdBy := c.GetString("username")
	detail, err := h.service(c).Create(req, createdBy, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, ingressErrorCode(err), err, "k8s.ingress.create_failed")
		return
	}
	common.Success(c, detail)
}

// Update handles Ingress updates in the live cluster with optimistic locking.
func (h *IngressHandler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.ingress.audit.update", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req UpdateIngressRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, 0, "", rbac.ResourceTypeIngress, rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, "k8s.rbac.permission_denied")
		return
	}
	detail, err := h.service(c).Update(id, req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, ingressErrorCode(err), err, "k8s.ingress.update_failed")
		return
	}
	common.Success(c, detail)
}
