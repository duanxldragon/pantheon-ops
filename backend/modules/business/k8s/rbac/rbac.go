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
// action on the given resource type within the namespace of the cluster.
//
// Enforcement order:
//  1. If UserActiveChecker is configured and marks the caller or tenant inactive,
//     deny immediately (real-time guard before periodic revocation runs).
//  2. If the cluster has RBAC governance configured (TenantClusterGrant or
//     RBACGrant rows for the tenant+cluster), enforce EvaluateEffectiveK8sAccess
//     strictly — even platform `admin` requires an Active, approved RBACGrant.
//  3. Otherwise (clusters without RBAC governance rows yet), preserve legacy
//     namespace-binding allowlist checks.
func (s *K8sRBACService) CheckHandlerPermission(c *gin.Context, clusterID uint64, namespaceName, resourceType, action string) bool {
	if s == nil {
		return true
	}
	ctx, userID := extractHandlerRequestIdentity(c)
	tenantCtx := tenant.FromGin(c)
	tenantID := s.WithTenantContext(tenantCtx).TenantOwnerID()

	// Real-time disabled user / suspended tenant guard.
	if !s.isCallerOwnerActive(ctx, tenantID, userID) {
		return false
	}

	roleKeys := common.GetRoleKeys(c)

	// When RBAC governance is enabled for this tenant+cluster, EvaluateEffectiveK8sAccess
	// is authoritative (no automatic platform admin cluster-admin bypass).
	if s.shouldEnforceClusterGovernance(ctx, tenantID, clusterID, userID) {
		allowed, _, err := s.EvaluateEffectiveK8sAccess(ctx, EffectiveK8sAccessQuery{
			TenantID:         tenantID,
			UserID:           userID,
			ClusterID:        clusterID,
			Namespace:        namespaceName,
			Resource:         mapResourceTypeToK8sResource(resourceType),
			Verb:             mapActionToK8sVerb(action),
			PlatformRoleKeys: roleKeys,
		})
		return err == nil && allowed
	}

	if hasAdminPlatformRole(roleKeys) {
		return true
	}
	// Platform-level permission is enforced by the Casbin middleware; here we
	// verify the namespace-scoped allow list for legacy ungoverned clusters.
	return s.namespaceAllowsWithTenantContext(ctx, tenantCtx, clusterID, namespaceName, resourceType, action)
}

func extractHandlerRequestIdentity(c *gin.Context) (context.Context, uint64) {
	if c == nil {
		return context.Background(), 0
	}
	ctx := context.Background()
	if c.Request != nil {
		ctx = c.Request.Context()
	}
	return ctx, common.GetUserID(c)
}

func (s *K8sRBACService) isCallerOwnerActive(ctx context.Context, tenantID, userID uint64) bool {
	if s.controller == nil || userID == 0 {
		return true
	}
	s.controller.mu.Lock()
	activeChecker := s.controller.userActiveChecker
	s.controller.mu.Unlock()
	if activeChecker == nil {
		return true
	}
	tenantActive, userActive, err := activeChecker.IsOwnerActive(ctx, tenantID, userID)
	if err != nil {
		return true
	}
	return tenantActive && userActive
}

func (s *K8sRBACService) shouldEnforceClusterGovernance(ctx context.Context, tenantID, clusterID, userID uint64) bool {
	return s.db != nil && clusterID > 0 && userID > 0 && s.hasClusterRBACGovernance(ctx, tenantID, clusterID)
}

func hasAdminPlatformRole(roleKeys []string) bool {
	for _, role := range roleKeys {
		if strings.EqualFold(strings.TrimSpace(role), "admin") {
			return true
		}
	}
	return false
}

func (s *K8sRBACService) hasClusterRBACGovernance(ctx context.Context, tenantID, clusterID uint64) bool {
	if s == nil || s.db == nil || clusterID == 0 {
		return false
	}
	var count int64
	if err := s.db.WithContext(ctx).Model(&TenantClusterGrant{}).
		Where(rbacWhereTenantAndCluster, tenantID, clusterID).
		Count(&count).Error; err == nil && count > 0 {
		return true
	}
	if err := s.db.WithContext(ctx).Model(&RBACGrant{}).
		Where(rbacWhereTenantAndCluster, tenantID, clusterID).
		Count(&count).Error; err == nil && count > 0 {
		return true
	}
	return false
}

func mapResourceTypeToK8sResource(resourceType string) string {
	switch strings.ToLower(strings.TrimSpace(resourceType)) {
	case ResourceTypeDeployment:
		return "deployments"
	case ResourceTypeStatefulSet:
		return "statefulsets"
	case ResourceTypeDaemonSet:
		return "daemonsets"
	case ResourceTypeConfigMap:
		return "configmaps"
	case ResourceTypeSecret:
		return "secrets"
	case ResourceTypeService:
		return "services"
	case ResourceTypeIngress:
		return "ingresses"
	case ResourceTypeStorage, "pvc":
		return "persistentvolumeclaims"
	case "pod":
		return "pods"
	default:
		return strings.ToLower(strings.TrimSpace(resourceType))
	}
}

func mapActionToK8sVerb(action string) string {
	switch strings.ToLower(strings.TrimSpace(action)) {
	case ActionRead, "read", "list":
		return "get"
	case ActionCreate:
		return "create"
	case ActionUpdate, "scale", "restart":
		return "patch"
	case ActionDelete:
		return "delete"
	default:
		return strings.ToLower(strings.TrimSpace(action))
	}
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
