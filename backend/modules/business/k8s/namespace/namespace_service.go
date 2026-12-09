package namespace

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

const (
	syncTimeout              = 30 * time.Second
	whereClusterAndNamespace = "cluster_id = ? AND namespace = ?"
	msgBindingInvalid        = "k8s.namespace.binding_invalid"
)

// NamespaceService manages Kubernetes namespaces through client-go.
//
//nolint:revive // Service names retain the namespace domain prefix for module wiring clarity.
type NamespaceService struct {
	tenant.Scoper
	clusterSvc *cluster.ClusterService
	db         *gorm.DB
}

// NewNamespaceService creates a namespace service.
func NewNamespaceService(clusterSvc *cluster.ClusterService, db *gorm.DB) *NamespaceService {
	return &NamespaceService{clusterSvc: clusterSvc, db: db}
}

// WithTenantContext binds the request tenant and the cluster service it reads
// through to a shallow clone.
func (s *NamespaceService) WithTenantContext(ctx *tenant.Context) *NamespaceService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	if s.clusterSvc != nil {
		clone.clusterSvc = s.clusterSvc.WithTenantContext(ctx)
	}
	return &clone
}

func (s *NamespaceService) scoped(db *gorm.DB) *gorm.DB { return s.Scoped(db) }

// Migrate creates or updates namespace binding tables.
func (s *NamespaceService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&NamespaceBinding{})
}

func (s *NamespaceService) binding(clusterID uint64, name string) (*NamespaceBinding, error) {
	return s.bindingWithContext(context.Background(), clusterID, name)
}

func (s *NamespaceService) bindingWithContext(ctx context.Context, clusterID uint64, name string) (*NamespaceBinding, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var item NamespaceBinding
	if err := s.scoped(s.db.WithContext(ctx)).Where(whereClusterAndNamespace, clusterID, name).First(&item).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("k8s.namespace.binding_required")
		}
		return nil, err
	}
	return &item, nil
}

// RequireWrite verifies that a namespace has an explicit ownership binding and
// the requested mutation action. Empty action lists deliberately deny writes.
func (s *NamespaceService) RequireWrite(clusterID uint64, name, action string) error {
	return s.RequireWriteWithContext(context.Background(), clusterID, name, action)
}

// RequireWriteWithContext verifies namespace ownership with the caller's
// cancellation and database deadline.
func (s *NamespaceService) RequireWriteWithContext(ctx context.Context, clusterID uint64, name, action string) error {
	binding, err := s.bindingWithContext(ctx, clusterID, name)
	if err != nil {
		return err
	}
	return requireBindingAction(binding, action)
}

// RequireWriteForClusterWithContext validates namespace ownership against the
// scoped Cluster owner projection before checking the requested action. It
// does not change older callers' admission contract or add a cross-owner lock.
func (s *NamespaceService) RequireWriteForClusterWithContext(ctx context.Context, clusterID uint64, name, action string, dataScope *common.DataScopeReq) error {
	if s.clusterSvc == nil {
		return common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	cluster, err := s.clusterSvc.GetByIDWithContext(ctx, clusterID, dataScope)
	if err != nil {
		return err
	}
	binding, err := s.bindingWithContext(ctx, clusterID, name)
	if err != nil {
		return err
	}
	if cluster.BusinessScopeID == 0 || binding.BusinessScopeID != cluster.BusinessScopeID || strings.TrimSpace(cluster.Environment) == "" || binding.Environment != cluster.Environment {
		return common.NewForbidden(msgBindingInvalid)
	}
	return requireBindingAction(binding, action)
}

// WithWriteForClusterWithContext keeps Cluster and Binding ownership stable
// through a bounded caller operation. The lock order is Cluster then Binding;
// authorization is checked against those locked rows before provider dispatch.
func (s *NamespaceService) WithWriteForClusterWithContext(ctx context.Context, clusterID uint64, name, action string, dataScope *common.DataScopeReq, write func(kubernetes.Interface) error) error {
	if s.db == nil || s.clusterSvc == nil {
		return common.ErrDatabaseNotInitialized
	}
	if write == nil {
		return common.NewBadRequest("common.param_invalid")
	}
	return s.clusterSvc.WithClientsetLockWithContext(ctx, clusterID, dataScope, func(tx *gorm.DB, item *cluster.Cluster, clientset kubernetes.Interface) error {
		var binding NamespaceBinding
		err := s.scoped(tx).Clauses(clause.Locking{Strength: "UPDATE"}).Where(whereClusterAndNamespace, clusterID, name).First(&binding).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("k8s.namespace.binding_required")
		}
		if err != nil {
			return err
		}
		if item.BusinessScopeID == 0 || binding.BusinessScopeID != item.BusinessScopeID || strings.TrimSpace(item.Environment) == "" || binding.Environment != item.Environment {
			return common.NewForbidden(msgBindingInvalid)
		}
		if err := requireBindingAction(&binding, action); err != nil {
			return err
		}
		return write(clientset)
	})
}

// RequireReadForClusterWithContext proves a namespace is bound to the scoped
// cluster owner. Reads carry no action allow-list entry, so ownership is the
// only check here and the platform permission still gates the route.
func (s *NamespaceService) RequireReadForClusterWithContext(ctx context.Context, clusterID uint64, name string, dataScope *common.DataScopeReq) error {
	if s.clusterSvc == nil {
		return common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	cluster, err := s.clusterSvc.GetByIDWithContext(ctx, clusterID, dataScope)
	if err != nil {
		return err
	}
	binding, err := s.bindingWithContext(ctx, clusterID, name)
	if err != nil {
		return err
	}
	if cluster.BusinessScopeID == 0 || binding.BusinessScopeID != cluster.BusinessScopeID || strings.TrimSpace(cluster.Environment) == "" || binding.Environment != cluster.Environment {
		return common.NewForbidden(msgBindingInvalid)
	}
	return nil
}

// ReadableNamespaces returns the namespace names bound to the scoped cluster
// owner. Cluster-wide reads must intersect provider results with this set so an
// unbound namespace never leaks metadata or Pod logs.
func (s *NamespaceService) ReadableNamespaces(ctx context.Context, clusterID uint64, dataScope *common.DataScopeReq) (map[string]struct{}, error) {
	if s.clusterSvc == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	cluster, err := s.clusterSvc.GetByIDWithContext(ctx, clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	if cluster.BusinessScopeID == 0 || strings.TrimSpace(cluster.Environment) == "" {
		return map[string]struct{}{}, nil
	}
	var names []string
	if err := s.scoped(s.db.WithContext(ctx)).Model(&NamespaceBinding{}).
		Where("cluster_id = ? AND business_scope_id = ? AND environment = ?", clusterID, cluster.BusinessScopeID, cluster.Environment).
		Pluck("namespace", &names).Error; err != nil {
		return nil, err
	}
	readable := make(map[string]struct{}, len(names))
	for _, name := range names {
		readable[name] = struct{}{}
	}
	return readable, nil
}

func requireBindingAction(binding *NamespaceBinding, action string) error {
	var actions []string
	if err := json.Unmarshal([]byte(binding.AllowedActions), &actions); err != nil {
		return errors.New(msgBindingInvalid)
	}
	for _, allowed := range actions {
		if strings.TrimSpace(allowed) == action {
			return nil
		}
	}
	return errors.New("k8s.namespace.action_forbidden")
}

// List returns namespaces visible through a Kubernetes cluster.
func (s *NamespaceService) List(clusterID uint64, dataScope *common.DataScopeReq) (*NamespaceListResponse, error) {
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	nsList, err := clientset.CoreV1().Namespaces().List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, errors.New("k8s.namespace.list_failed")
	}

	readable, err := s.ReadableNamespaces(ctx, clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	items := make([]NamespaceItem, 0, len(nsList.Items))
	for _, ns := range nsList.Items {
		if _, ok := readable[ns.Name]; !ok {
			continue
		}
		items = append(items, toNamespaceItem(&ns))
	}
	return &NamespaceListResponse{Items: items, Total: len(items)}, nil
}

// Create creates a Kubernetes namespace after verifying cluster permissions,
// scope consistency, and that neither the binding nor the K8s namespace exists.
func (s *NamespaceService) Create(clusterID uint64, req CreateNamespaceRequest, dataScope *common.DataScopeReq) (*NamespaceItem, error) {
	if req.BusinessScopeID == 0 || strings.TrimSpace(req.Environment) == "" {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if s.db == nil || s.clusterSvc == nil {
		return nil, errors.New("database.not_initialized")
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	cl, err := s.clusterSvc.GetByIDWithContext(ctx, clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	if cl.BusinessScopeID == 0 || cl.BusinessScopeID != req.BusinessScopeID || strings.TrimSpace(cl.Environment) == "" || cl.Environment != req.Environment {
		return nil, common.NewForbidden(msgBindingInvalid)
	}

	var existingCount int64
	if err := s.scoped(s.db.WithContext(ctx).Model(&NamespaceBinding{})).Where(whereClusterAndNamespace, clusterID, req.Name).Count(&existingCount).Error; err != nil {
		return nil, err
	}
	if existingCount > 0 {
		return nil, errors.New("k8s.namespace.already_exists")
	}

	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	// Ensure the namespace does not already exist on the cluster before creating
	// any binding, so a conflict can never touch or delete an existing binding.
	if _, err := clientset.CoreV1().Namespaces().Get(ctx, req.Name, metav1.GetOptions{}); err == nil {
		return nil, errors.New("k8s.namespace.already_exists")
	} else if !apierrors.IsNotFound(err) {
		return nil, errors.New("k8s.namespace.create_failed")
	}

	ns := &corev1.Namespace{
		ObjectMeta: metav1.ObjectMeta{
			Name:   req.Name,
			Labels: req.Labels,
		},
	}
	created, err := clientset.CoreV1().Namespaces().Create(ctx, ns, metav1.CreateOptions{})
	if err != nil {
		if apierrors.IsAlreadyExists(err) {
			return nil, errors.New("k8s.namespace.already_exists")
		}
		return nil, errors.New("k8s.namespace.create_failed")
	}

	actions, _ := json.Marshal(req.AllowedActions)
	binding := NamespaceBinding{TenantID: s.TenantOwnerID(), ClusterID: clusterID, Namespace: req.Name, BusinessScopeID: req.BusinessScopeID, Environment: req.Environment, AllowedActions: string(actions)}
	if err := s.db.WithContext(ctx).Create(&binding).Error; err != nil {
		_ = clientset.CoreV1().Namespaces().Delete(ctx, req.Name, metav1.DeleteOptions{})
		return nil, err
	}
	item := toNamespaceItem(created)
	return &item, nil
}

// Delete removes a Kubernetes namespace after verifying cluster scope and AllowedActions.
func (s *NamespaceService) Delete(clusterID uint64, name, resourceVersion string, dataScope *common.DataScopeReq) error {
	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	if err := s.RequireWriteForClusterWithContext(ctx, clusterID, name, "namespace:delete", dataScope); err != nil {
		return err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return err
	}

	options := metav1.DeleteOptions{}
	if strings.TrimSpace(resourceVersion) != "" {
		options.Preconditions = &metav1.Preconditions{ResourceVersion: &resourceVersion}
	}
	if err := clientset.CoreV1().Namespaces().Delete(ctx, name, options); err != nil {
		if strings.Contains(err.Error(), "precondition") || strings.Contains(err.Error(), "conflict") {
			return errors.New("k8s.namespace.resource_version_conflict")
		}
		return errors.New("k8s.namespace.delete_failed")
	}
	return s.scoped(s.db).Where(whereClusterAndNamespace, clusterID, name).Delete(&NamespaceBinding{}).Error
}

func toNamespaceItem(ns *corev1.Namespace) NamespaceItem {
	created := ""
	if !ns.CreationTimestamp.IsZero() {
		created = ns.CreationTimestamp.Format(time.RFC3339)
	}
	return NamespaceItem{
		Name:              ns.Name,
		Status:            string(ns.Status.Phase),
		Labels:            ns.Labels,
		CreationTimestamp: created,
	}
}
