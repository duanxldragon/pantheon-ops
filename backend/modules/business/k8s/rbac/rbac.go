// Package rbac provides namespace-scoped permission checks for Kubernetes
// resource operations. It verifies that the acting user holds the platform
// permission for the resource type AND that the namespace binding allows the
// requested action, closing the "resource visible but not writable" gap.
package rbac

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Resource types understood by the RBAC layer.
const (
	ResourceTypeConfigMap   = "configmap"
	ResourceTypeSecret      = "secret"
	ResourceTypeService     = "service"
	ResourceTypeIngress     = "ingress"
	ResourceTypeStorage     = "storage"
	ResourceTypeWorkload    = "workload"
	ResourceTypeNamespace   = "namespace"
	ResourceTypeHelm        = "helm"
	ResourceTypeDeployment  = "deployment"
	ResourceTypeDaemonSet   = "daemonset"
	ResourceTypeStatefulSet = "statefulset"
	ResourceTypePod         = "pod"
)

// Actions recognised by the RBAC layer.
const (
	ActionCreate = "create"
	ActionUpdate = "update"
	ActionDelete = "delete"
	ActionRead   = "view"
)

// ResourceTypeForKind maps a Kubernetes resource kind to an RBAC resource
// type. Unknown kinds fall back to the generic workload type.
func ResourceTypeForKind(kind string) string {
	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "deployment":
		return ResourceTypeDeployment
	case "daemonset":
		return ResourceTypeDaemonSet
	case "statefulset":
		return ResourceTypeStatefulSet
	case "pod":
		return ResourceTypePod
	case "service":
		return ResourceTypeService
	case "configmap":
		return ResourceTypeConfigMap
	case "secret":
		return ResourceTypeSecret
	case "ingress":
		return ResourceTypeIngress
	case "persistentvolumeclaim", "storageclass", "persistentvolume":
		return ResourceTypeStorage
	default:
		return ResourceTypeWorkload
	}
}

// K8sRBACService provides multi-cluster K8s RBAC grant management,
// declarative reconciliation, and namespace-scoped permission checks for K8s
// resource handlers.
type K8sRBACService struct {
	tenant.Scoper
	db         *gorm.DB
	clusterSvc *cluster.ClusterService
	controller *RBACSyncController
}

// WithTenantContext binds the request tenant to a shallow service clone.
func (s *K8sRBACService) WithTenantContext(ctx *tenant.Context) *K8sRBACService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	return &clone
}

// NewK8sRBACService creates a K8s RBAC service with its declarative sync controller.
func NewK8sRBACService(db *gorm.DB, clusterSvc *cluster.ClusterService) *K8sRBACService {
	svc := &K8sRBACService{db: db, clusterSvc: clusterSvc}
	svc.controller = NewRBACSyncController(db, svc, ControllerOptions{})
	return svc
}

// InitK8sRBACModule initialises the RBAC module. The returned service is used
// by resource handlers for namespace-scoped permission checks, grant APIs,
// and controller lifecycle wiring.
func InitK8sRBACModule(r *gin.RouterGroup, db *gorm.DB, clusterSvc *cluster.ClusterService) *K8sRBACService {
	svc := NewK8sRBACService(db, clusterSvc)
	_ = svc.Migrate()
	return svc
}

// RegisterRoutes exposes the K8s RBAC grant, drift, and OIDC endpoints on a
// tenant-scoped router group.
func (s *K8sRBACService) RegisterRoutes(r gin.IRoutes) {
	if s == nil || r == nil {
		return
	}
	NewRBACHandler(s).RegisterRoutes(r)
}

// Controller returns the declarative async RBAC sync controller.
func (s *K8sRBACService) Controller() *RBACSyncController {
	if s == nil {
		return nil
	}
	return s.controller
}

// Start begins asynchronous RBAC reconciliation, drift scanning, and owner
// lifecycle revocation loops.
func (s *K8sRBACService) Start(ctx context.Context) {
	if s == nil || s.controller == nil {
		return
	}
	s.controller.Start(ctx)
}

// Stop gracefully stops the RBAC sync controller (ready for shutdown hooks).
func (s *K8sRBACService) Stop(ctx context.Context) error {
	if s == nil || s.controller == nil {
		return nil
	}
	return s.controller.Stop(ctx)
}

// UserStatusChangeHook returns the revocation hook ready to be registered with
// Base `contracts.RegisterUserStatusChangeHook`.
func (s *K8sRBACService) UserStatusChangeHook() func(ctx context.Context, tenantID, userID uint64, status string) error {
	if s == nil || s.controller == nil {
		return func(context.Context, uint64, uint64, string) error { return nil }
	}
	return s.controller.UserStatusChangeHook()
}

// Migrate creates or upgrades the RBAC backing tables.
func (s *K8sRBACService) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.AutoMigrate(
		&TenantClusterGrant{},
		&RBACGrant{},
		&RBACDriftEvent{},
		&OIDCConfigModel{},
	)
}

// CheckHandlerPermission verifies that the current user may perform the given
// action on the given resource type within the namespace of the cluster. A nil
// service short-circuits to allow (backwards compatible with handlers that do
// not wire RBAC).
func (s *K8sRBACService) CheckHandlerPermission(c *gin.Context, clusterID uint64, namespaceName, resourceType, action string) bool {
	if s == nil {
		return true
	}
	roleKeys := common.GetRoleKeys(c)
	for _, role := range roleKeys {
		if strings.EqualFold(strings.TrimSpace(role), "admin") {
			return true
		}
	}
	// Platform-level permission is enforced by the Casbin middleware; here we
	// only verify the namespace-scoped allow list.
	ctx := context.Background()
	if c != nil && c.Request != nil {
		ctx = c.Request.Context()
	}
	return s.namespaceAllowsWithTenantContext(ctx, tenant.FromGin(c), clusterID, namespaceName, resourceType, action)
}

// namespaceAllows checks the namespace binding allow list for a resource:action
// entry (e.g. "configmap:create"). Missing bindings deny.
func (s *K8sRBACService) namespaceAllows(clusterID uint64, namespaceName, resourceType, action string) bool {
	return s.namespaceAllowsWithContext(context.Background(), clusterID, namespaceName, resourceType, action)
}

// namespaceAllowsWithContext retains the caller's cancellation at admission.
// SQL errors continue to deny through the existing boolean permission contract.
func (s *K8sRBACService) namespaceAllowsWithContext(ctx context.Context, clusterID uint64, namespaceName, resourceType, action string) bool {
	return s.namespaceAllowsWithTenantContext(ctx, nil, clusterID, namespaceName, resourceType, action)
}

func (s *K8sRBACService) namespaceAllowsWithTenantContext(ctx context.Context, tenantCtx *tenant.Context, clusterID uint64, namespaceName, resourceType, action string) bool {
	if s == nil || s.db == nil {
		return true
	}
	key := strings.TrimSpace(resourceType) + ":" + strings.TrimSpace(action)
	query := s.db.WithContext(ctx).Table("biz_k8s_namespace_binding").
		Select("allowed_actions").
		Where("cluster_id = ? AND namespace = ?", clusterID, namespaceName)
	if tenantCtx != nil {
		query = query.Scopes(tenant.WithTenantScope(tenantCtx))
	}
	var rawLists []string
	if err := query.Pluck("allowed_actions", &rawLists).Error; err != nil {
		return false
	}
	for _, raw := range rawLists {
		if allowedActionsContainExact(raw, key) {
			return true
		}
	}
	return false
}

func allowedActionsContainExact(raw, key string) bool {
	if strings.TrimSpace(raw) == "" || key == "" {
		return false
	}
	var actions []string
	if err := json.Unmarshal([]byte(raw), &actions); err != nil {
		return false
	}
	for _, entry := range actions {
		if strings.TrimSpace(entry) == key {
			return true
		}
	}
	return false
}
