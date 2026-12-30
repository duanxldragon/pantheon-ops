package rbac

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"
	"github.com/duanxldragon/pantheon-base/backend/pkg/logging"

	"go.uber.org/zap"
	"gorm.io/gorm"
	rbacv1 "k8s.io/api/rbac/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

const (
	bindingKindClusterRoleBinding = "ClusterRoleBinding"
	bindingKindRoleBinding        = "RoleBinding"
)

var (
	// ErrRefusedUnmanagedMutation is returned whenever the reconciler encounters
	// a RoleBinding or ClusterRoleBinding that does not carry Pantheon Ops's
	// managed-by label. Unmanaged bindings are NEVER modified or deleted.
	ErrRefusedUnmanagedMutation = errors.New("k8s.rbac.refused_unmanaged_binding_mutation")
)

// K8sClientProvider resolves a Kubernetes clientset for a (tenant, cluster) pair.
type K8sClientProvider interface {
	ClientForCluster(ctx context.Context, tenantID, clusterID uint64) (kubernetes.Interface, error)
}

// UserActiveChecker optionally checks whether a user or tenant has been
// disabled/suspended (complementing businessauth.OwnerLifecycleReader which
// checks existence).
type UserActiveChecker interface {
	IsOwnerActive(ctx context.Context, tenantID, userID uint64) (tenantActive bool, userActive bool, err error)
}

// DriftAlertHandler is invoked whenever high-risk RBAC drift or revocation
// failure occurs.
type DriftAlertHandler func(ctx context.Context, event RBACDriftEvent)

type clusterServiceClientProvider struct {
	clusterSvc *cluster.ClusterService
}

func (p clusterServiceClientProvider) ClientForCluster(ctx context.Context, tenantID, clusterID uint64) (kubernetes.Interface, error) {
	if p.clusterSvc == nil {
		return nil, errors.New("k8s.cluster.service_not_configured")
	}
	ctrlCtx := k8spkg.WithoutImpersonationIdentity(ctx)
	return p.clusterSvc.WithTenantContext(tenantContextForID(tenantID)).GetClientsetWithContext(ctrlCtx, clusterID, nil)
}

// ControllerOptions tunes the declarative RBAC sync controller intervals.
type ControllerOptions struct {
	ReconcileInterval    time.Duration
	DriftScanInterval    time.Duration
	OwnerScanInterval    time.Duration
	MaxRetries           int
	ClientProvider       K8sClientProvider
	OwnerLifecycleReader businessauth.OwnerLifecycleReader
	UserActiveChecker    UserActiveChecker
	AlertHandler         DriftAlertHandler
}

// RBACSyncController reconciles desired biz_k8s_rbac_grant records against
// Kubernetes RoleBindings/ClusterRoleBindings, detects external high-risk RBAC
// drift, and automatically revokes grants for disabled/removed users/tenants.
type RBACSyncController struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	db                *gorm.DB
	svc               *K8sRBACService
	clientProvider    K8sClientProvider
	ownerReader       businessauth.OwnerLifecycleReader
	userActiveChecker UserActiveChecker
	alertHandler      DriftAlertHandler
	reconcileInterval time.Duration
	driftScanInterval time.Duration
	ownerScanInterval time.Duration
	maxRetries        int

	mu       sync.Mutex
	started  bool
	cancel   context.CancelFunc
	wg       sync.WaitGroup
	stopOnce sync.Once
}

// NewRBACSyncController creates a declarative RBAC sync controller.
func NewRBACSyncController(db *gorm.DB, svc *K8sRBACService, opts ControllerOptions) *RBACSyncController {
	if opts.ReconcileInterval <= 0 {
		opts.ReconcileInterval = 15 * time.Second
	}
	if opts.DriftScanInterval <= 0 {
		opts.DriftScanInterval = 2 * time.Minute
	}
	if opts.OwnerScanInterval <= 0 {
		opts.OwnerScanInterval = time.Minute
	}
	if opts.MaxRetries <= 0 {
		opts.MaxRetries = 5
	}
	provider := opts.ClientProvider
	if provider == nil && svc != nil && svc.clusterSvc != nil {
		provider = clusterServiceClientProvider{clusterSvc: svc.clusterSvc}
	}
	return &RBACSyncController{
		db:                db,
		svc:               svc,
		clientProvider:    provider,
		ownerReader:       opts.OwnerLifecycleReader,
		userActiveChecker: opts.UserActiveChecker,
		alertHandler:      opts.AlertHandler,
		reconcileInterval: opts.ReconcileInterval,
		driftScanInterval: opts.DriftScanInterval,
		ownerScanInterval: opts.OwnerScanInterval,
		maxRetries:        opts.MaxRetries,
	}
}

// SetOwnerLifecycleReader wires Base's OwnerLifecycleReader for orphan/deleted
// owner revocation scans.
func (c *RBACSyncController) SetOwnerLifecycleReader(reader businessauth.OwnerLifecycleReader) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.ownerReader = reader
}

// SetUserActiveChecker wires an optional active-status reader for disabled
// users or suspended tenants.
func (c *RBACSyncController) SetUserActiveChecker(checker UserActiveChecker) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.userActiveChecker = checker
}

// SetAlertHandler registers a callback invoked on high-risk drift or revoke failure.
func (c *RBACSyncController) SetAlertHandler(handler DriftAlertHandler) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.alertHandler = handler
}

// SetClientProvider overrides the K8s clientset resolver (useful in tests).
func (c *RBACSyncController) SetClientProvider(provider K8sClientProvider) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.clientProvider = provider
}

// Start launches the asynchronous reconcile, drift scan, and owner lifecycle
// loops. Safe to call once; subsequent calls are no-ops.
func (c *RBACSyncController) Start(ctx context.Context) {
	c.mu.Lock()
	if c.started {
		c.mu.Unlock()
		return
	}
	runCtx, cancel := context.WithCancel(ctx)
	c.cancel = cancel
	c.started = true
	c.wg.Add(1)
	c.mu.Unlock()

	go func() {
		defer c.wg.Done()
		reconcileTicker := time.NewTicker(c.reconcileInterval)
		driftTicker := time.NewTicker(c.driftScanInterval)
		ownerTicker := time.NewTicker(c.ownerScanInterval)
		defer reconcileTicker.Stop()
		defer driftTicker.Stop()
		defer ownerTicker.Stop()

		for {
			select {
			case <-runCtx.Done():
				return
			case <-reconcileTicker.C:
				if err := c.ReconcileOnce(runCtx); err != nil {
					logging.Error("k8s rbac reconcile cycle failed", zap.Error(err))
				}
			case <-driftTicker.C:
				if err := c.DetectAllClustersDriftOnce(runCtx); err != nil {
					logging.Error("k8s rbac drift scan failed", zap.Error(err))
				}
			case <-ownerTicker.C:
				if err := c.ScanOwnerLifecycleOnce(runCtx); err != nil {
					logging.Error("k8s rbac owner lifecycle scan failed", zap.Error(err))
				}
			}
		}
	}()
}

// Stop gracefully shuts down the background controller, waiting for any active
// reconcile cycle to finish until ctx expires. Ready for contracts.RegisterShutdownHook.
func (c *RBACSyncController) Stop(ctx context.Context) error {
	c.stopOnce.Do(func() {
		c.mu.Lock()
		cancel := c.cancel
		c.mu.Unlock()
		if cancel != nil {
			cancel()
		}
	})
	done := make(chan struct{})
	go func() {
		c.wg.Wait()
		close(done)
	}()
	if ctx == nil {
		<-done
		return nil
	}
	select {
	case <-done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// ReconcileOnce executes a single declarative reconciliation pass across all tenants.
func (c *RBACSyncController) ReconcileOnce(ctx context.Context) error {
	return c.reconcileScope(ctx, nil, 0)
}

// ReconcileOnceForTenant executes a single declarative reconciliation pass
// scoped strictly to one tenant (and optional clusterId).
func (c *RBACSyncController) ReconcileOnceForTenant(ctx context.Context, tenantID, clusterID uint64) error {
	return c.reconcileScope(ctx, &tenantID, clusterID)
}

func (c *RBACSyncController) reconcileScope(ctx context.Context, tenantID *uint64, clusterID uint64) error {
	if c == nil || c.db == nil {
		return nil
	}
	now := time.Now().UTC()

	// Step 1: Expire Active/Drifted/Updating grants whose expires_at has passed.
	expireQ := c.db.WithContext(ctx).Model(&RBACGrant{}).
		Where("status IN ? AND expires_at IS NOT NULL AND expires_at <= ?",
			[]string{GrantStatusActive, GrantStatusDrifted, GrantStatusUpdating}, now)
	if tenantID != nil {
		expireQ = expireQ.Where(rbacWhereTenantID, *tenantID)
	}
	if clusterID > 0 {
		expireQ = expireQ.Where(rbacWhereClusterID, clusterID)
	}
	if err := expireQ.Updates(map[string]any{
		"status":        GrantStatusRevoking,
		"revoked_by":    "system:expiry",
		"revoke_reason": "grant_expired",
		"updated_at":    now,
	}).Error; err != nil {
		return err
	}

	// Step 2 (HIGHEST PRIORITY): Revoke grants immediately.
	var revoking []RBACGrant
	revQ := c.db.WithContext(ctx).Where("status = ?", GrantStatusRevoking)
	if tenantID != nil {
		revQ = revQ.Where(rbacWhereTenantID, *tenantID)
	}
	if clusterID > 0 {
		revQ = revQ.Where(rbacWhereClusterID, clusterID)
	}
	if err := revQ.Order("updated_at ASC, id ASC").Find(&revoking).Error; err != nil {
		return err
	}
	for i := range revoking {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		c.reconcileRevoking(ctx, &revoking[i])
	}

	// Step 2.5: Detect external drift/deletion for Active grants in scope so
	// manual and periodic reconciliation immediately catches out-of-band
	// RoleBinding/ClusterRole tampering and self-heals in Step 3.
	if err := c.detectDriftForScope(ctx, tenantID, clusterID); err != nil {
		logging.Warn("k8s rbac scoped drift detection failed during reconcile", zap.Error(err))
	}

	// Step 3: Converge approved Pending / Updating / Drifted grants.
	var desired []RBACGrant
	desQ := c.db.WithContext(ctx).
		Where("status IN ? AND approval_status = ?", []string{GrantStatusPending, GrantStatusUpdating, GrantStatusDrifted}, ApprovalStatusApproved)
	if tenantID != nil {
		desQ = desQ.Where(rbacWhereTenantID, *tenantID)
	}
	if clusterID > 0 {
		desQ = desQ.Where(rbacWhereClusterID, clusterID)
	}
	if err := desQ.Order("id ASC").Find(&desired).Error; err != nil {
		return err
	}
	for i := range desired {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		c.reconcileDesired(ctx, &desired[i])
	}
	return nil
}

func (c *RBACSyncController) clientFor(ctx context.Context, tenantID, clusterID uint64) (kubernetes.Interface, error) {
	c.mu.Lock()
	provider := c.clientProvider
	c.mu.Unlock()
	if provider == nil {
		return nil, errors.New("k8s.rbac.client_provider_not_configured")
	}
	return provider.ClientForCluster(ctx, tenantID, clusterID)
}

func (c *RBACSyncController) reconcileRevoking(ctx context.Context, grant *RBACGrant) {
	clientset, err := c.clientFor(ctx, grant.TenantID, grant.ClusterID)
	if err != nil {
		c.recordRevokeFailure(ctx, grant, err)
		return
	}
	if err := c.deleteManagedBinding(ctx, clientset, grant); err != nil {
		c.recordRevokeFailure(ctx, grant, err)
		return
	}
	now := time.Now().UTC()
	_ = c.db.WithContext(ctx).Model(&RBACGrant{}).
		Where(rbacWhereID, grant.ID).
		Updates(map[string]any{
			"status":         GrantStatusRevoked,
			"revoked_at":     &now,
			"last_synced_at": &now,
			"last_error":     "",
			"updated_at":     now,
		}).Error
}

func (c *RBACSyncController) deleteManagedBinding(ctx context.Context, clientset kubernetes.Interface, grant *RBACGrant) error {
	bindingName := strings.TrimSpace(grant.K8sBindingName)
	if bindingName == "" {
		bindingName = FormatManagedBindingName(grant.ID)
	}
	expectedGrantID := strconv.FormatUint(grant.ID, 10)
	if grant.ScopeType == ScopeCluster {
		return c.deleteManagedClusterRoleBinding(ctx, clientset, grant, bindingName, expectedGrantID)
	}
	return c.deleteManagedRoleBinding(ctx, clientset, grant, bindingName, expectedGrantID)
}

func (c *RBACSyncController) deleteManagedClusterRoleBinding(ctx context.Context, clientset kubernetes.Interface, grant *RBACGrant, bindingName, expectedGrantID string) error {
	existing, err := clientset.RbacV1().ClusterRoleBindings().Get(ctx, bindingName, metav1.GetOptions{})
	if err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return err
	}
	if !isManagedForGrant(existing.Labels, expectedGrantID) {
		c.emitDrift(ctx, RBACDriftEvent{
			TenantID:    grant.TenantID,
			ClusterID:   grant.ClusterID,
			GrantID:     grant.ID,
			DriftType:   DriftUnmanagedConflict,
			Severity:    DriftSeverityCritical,
			BindingKind: bindingKindClusterRoleBinding,
			BindingName: bindingName,
			SubjectName: grant.K8sSubjectName,
			RoleRefName: existing.RoleRef.Name,
			Details:     "refused to delete unmanaged ClusterRoleBinding without pantheon-ops.io/managed-by label",
			Status:      DriftStatusOpen,
			DetectedAt:  time.Now().UTC(),
		})
		return fmt.Errorf("%w: ClusterRoleBinding %q lacks managed label", ErrRefusedUnmanagedMutation, bindingName)
	}
	err = clientset.RbacV1().ClusterRoleBindings().Delete(ctx, bindingName, metav1.DeleteOptions{})
	if apierrors.IsNotFound(err) {
		return nil
	}
	return err
}

func (c *RBACSyncController) deleteManagedRoleBinding(ctx context.Context, clientset kubernetes.Interface, grant *RBACGrant, bindingName, expectedGrantID string) error {
	existing, err := clientset.RbacV1().RoleBindings(grant.Namespace).Get(ctx, bindingName, metav1.GetOptions{})
	if err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return err
	}
	if !isManagedForGrant(existing.Labels, expectedGrantID) {
		c.emitDrift(ctx, RBACDriftEvent{
			TenantID:    grant.TenantID,
			ClusterID:   grant.ClusterID,
			GrantID:     grant.ID,
			DriftType:   DriftUnmanagedConflict,
			Severity:    DriftSeverityCritical,
			BindingKind: bindingKindRoleBinding,
			Namespace:   grant.Namespace,
			BindingName: bindingName,
			SubjectName: grant.K8sSubjectName,
			RoleRefName: existing.RoleRef.Name,
			Details:     "refused to delete unmanaged RoleBinding without pantheon-ops.io/managed-by label",
			Status:      DriftStatusOpen,
			DetectedAt:  time.Now().UTC(),
		})
		return fmt.Errorf("%w: RoleBinding %s/%s lacks managed label", ErrRefusedUnmanagedMutation, grant.Namespace, bindingName)
	}
	err = clientset.RbacV1().RoleBindings(grant.Namespace).Delete(ctx, bindingName, metav1.DeleteOptions{})
	if apierrors.IsNotFound(err) {
		return nil
	}
	return err
}

func (c *RBACSyncController) reconcileDesired(ctx context.Context, grant *RBACGrant) {
	if err := ValidateScopeForTemplate(grant.RoleTemplate, grant.ScopeType, grant.Namespace); err != nil {
		c.recordSyncFailure(ctx, grant, err)
		return
	}
	clientset, err := c.clientFor(ctx, grant.TenantID, grant.ClusterID)
	if err != nil {
		c.recordSyncFailure(ctx, grant, err)
		return
	}
	if err := c.ensurePredefinedClusterRole(ctx, clientset, grant.RoleTemplate); err != nil {
		c.recordSyncFailure(ctx, grant, err)
		return
	}
	if err := c.upsertManagedBinding(ctx, clientset, grant); err != nil {
		c.recordSyncFailure(ctx, grant, err)
		return
	}
	now := time.Now().UTC()
	_ = c.db.WithContext(ctx).Model(&RBACGrant{}).
		Where(rbacWhereID, grant.ID).
		Updates(map[string]any{
			"status":         GrantStatusActive,
			"last_synced_at": &now,
			"last_error":     "",
			"retry_count":    0,
			"updated_at":     now,
		}).Error
	// Auto-resolve any open drift alerts belonging to this grant once converged.
	_ = c.db.WithContext(ctx).Model(&RBACDriftEvent{}).
		Where("tenant_id = ? AND cluster_id = ? AND grant_id = ? AND status = ?",
			grant.TenantID, grant.ClusterID, grant.ID, DriftStatusOpen).
		Updates(map[string]any{
			"status":     DriftStatusResolved,
			"updated_at": now,
		}).Error
}

func (c *RBACSyncController) ensurePredefinedClusterRole(ctx context.Context, clientset kubernetes.Interface, template string) error {
	desired, err := BuildClusterRoleForTemplate(template)
	if err != nil {
		return err
	}
	existing, err := clientset.RbacV1().ClusterRoles().Get(ctx, desired.Name, metav1.GetOptions{})
	if err != nil {
		if apierrors.IsNotFound(err) {
			_, createErr := clientset.RbacV1().ClusterRoles().Create(ctx, desired, metav1.CreateOptions{})
			return createErr
		}
		return err
	}
	if existing.Labels[LabelManagedBy] != LabelManagedByValue {
		return fmt.Errorf("%w: ClusterRole %q is not managed by pantheon-ops", ErrRefusedUnmanagedMutation, desired.Name)
	}
	if !reflect.DeepEqual(existing.Rules, desired.Rules) {
		updated := existing.DeepCopy()
		updated.Rules = desired.Rules
		updated.Labels = desired.Labels
		_, updateErr := clientset.RbacV1().ClusterRoles().Update(ctx, updated, metav1.UpdateOptions{})
		return updateErr
	}
	return nil
}

type desiredManagedBinding struct {
	name            string
	expectedGrantID string
	labels          map[string]string
	subjects        []rbacv1.Subject
	roleRef         rbacv1.RoleRef
}

func (c *RBACSyncController) upsertManagedBinding(ctx context.Context, clientset kubernetes.Interface, grant *RBACGrant) error {
	bindingName := strings.TrimSpace(grant.K8sBindingName)
	if bindingName == "" {
		bindingName = FormatManagedBindingName(grant.ID)
	}
	roleName := ClusterRoleNameForTemplate(grant.RoleTemplate)
	if IsNativeClusterAdmin(roleName) {
		return ErrNativeClusterAdminBlocked
	}
	grantIDStr := strconv.FormatUint(grant.ID, 10)
	desired := desiredManagedBinding{
		name:            bindingName,
		expectedGrantID: grantIDStr,
		labels: map[string]string{
			LabelManagedBy:    LabelManagedByValue,
			LabelGrantID:      grantIDStr,
			LabelTenantID:     strconv.FormatUint(grant.TenantID, 10),
			LabelRoleTemplate: grant.RoleTemplate,
		},
		subjects: []rbacv1.Subject{
			{
				Kind:     rbacv1.UserKind,
				APIGroup: rbacv1.GroupName,
				Name:     k8spkg.FormatImpersonationSubject(grant.TenantID, grant.UserID),
			},
		},
		roleRef: rbacv1.RoleRef{
			APIGroup: rbacv1.GroupName,
			Kind:     "ClusterRole",
			Name:     roleName,
		},
	}

	if grant.ScopeType == ScopeCluster {
		return upsertManagedClusterRoleBinding(ctx, clientset, desired)
	}
	return upsertManagedRoleBinding(ctx, clientset, grant.Namespace, desired)
}

func upsertManagedClusterRoleBinding(ctx context.Context, clientset kubernetes.Interface, desired desiredManagedBinding) error {
	crb := &rbacv1.ClusterRoleBinding{
		ObjectMeta: metav1.ObjectMeta{Name: desired.name, Labels: desired.labels},
		Subjects:   desired.subjects,
		RoleRef:    desired.roleRef,
	}
	existing, err := clientset.RbacV1().ClusterRoleBindings().Get(ctx, desired.name, metav1.GetOptions{})
	if err != nil {
		if apierrors.IsNotFound(err) {
			_, createErr := clientset.RbacV1().ClusterRoleBindings().Create(ctx, crb, metav1.CreateOptions{})
			return createErr
		}
		return err
	}
	if !isManagedForGrant(existing.Labels, desired.expectedGrantID) {
		return fmt.Errorf("%w: ClusterRoleBinding %q is unmanaged", ErrRefusedUnmanagedMutation, desired.name)
	}
	// RoleRef is immutable in K8s; recreate managed binding if roleRef changed.
	if existing.RoleRef != desired.roleRef {
		if err := clientset.RbacV1().ClusterRoleBindings().Delete(ctx, desired.name, metav1.DeleteOptions{}); err != nil && !apierrors.IsNotFound(err) {
			return err
		}
		_, createErr := clientset.RbacV1().ClusterRoleBindings().Create(ctx, crb, metav1.CreateOptions{})
		return createErr
	}
	updated := existing.DeepCopy()
	updated.Labels = desired.labels
	updated.Subjects = desired.subjects
	_, updateErr := clientset.RbacV1().ClusterRoleBindings().Update(ctx, updated, metav1.UpdateOptions{})
	return updateErr
}

func upsertManagedRoleBinding(ctx context.Context, clientset kubernetes.Interface, namespace string, desired desiredManagedBinding) error {
	rb := &rbacv1.RoleBinding{
		ObjectMeta: metav1.ObjectMeta{Name: desired.name, Namespace: namespace, Labels: desired.labels},
		Subjects:   desired.subjects,
		RoleRef:    desired.roleRef,
	}
	existing, err := clientset.RbacV1().RoleBindings(namespace).Get(ctx, desired.name, metav1.GetOptions{})
	if err != nil {
		if apierrors.IsNotFound(err) {
			_, createErr := clientset.RbacV1().RoleBindings(namespace).Create(ctx, rb, metav1.CreateOptions{})
			return createErr
		}
		return err
	}
	if !isManagedForGrant(existing.Labels, desired.expectedGrantID) {
		return fmt.Errorf("%w: RoleBinding %s/%s is unmanaged", ErrRefusedUnmanagedMutation, namespace, desired.name)
	}
	if existing.RoleRef != desired.roleRef {
		if err := clientset.RbacV1().RoleBindings(namespace).Delete(ctx, desired.name, metav1.DeleteOptions{}); err != nil && !apierrors.IsNotFound(err) {
			return err
		}
		_, createErr := clientset.RbacV1().RoleBindings(namespace).Create(ctx, rb, metav1.CreateOptions{})
		return createErr
	}
	updated := existing.DeepCopy()
	updated.Labels = desired.labels
	updated.Subjects = desired.subjects
	_, updateErr := clientset.RbacV1().RoleBindings(namespace).Update(ctx, updated, metav1.UpdateOptions{})
	return updateErr
}

func (c *RBACSyncController) detectDriftForScope(ctx context.Context, tenantID *uint64, clusterID uint64) error {
	if c == nil || c.db == nil {
		return nil
	}
	type pair struct {
		TenantID  uint64
		ClusterID uint64
	}
	q := c.db.WithContext(ctx).Model(&RBACGrant{}).
		Select("DISTINCT tenant_id, cluster_id").
		Where("status = ?", GrantStatusActive)
	if tenantID != nil {
		q = q.Where(rbacWhereTenantID, *tenantID)
	}
	if clusterID > 0 {
		q = q.Where(rbacWhereClusterID, clusterID)
	}
	var pairs []pair
	if err := q.Find(&pairs).Error; err != nil {
		return err
	}
	for _, p := range pairs {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if _, err := c.DetectDriftOnce(ctx, p.TenantID, p.ClusterID); err != nil {
			logging.Warn("k8s rbac drift detection failed for cluster",
				zap.Uint64("tenantId", p.TenantID),
				zap.Uint64("clusterId", p.ClusterID),
				zap.Error(err))
		}
	}
	return nil
}

// DetectAllClustersDriftOnce runs external high-risk RBAC drift detection for
// every (tenant_id, cluster_id) present in biz_k8s_tenant_cluster_grant or
// biz_k8s_rbac_grant.
func (c *RBACSyncController) DetectAllClustersDriftOnce(ctx context.Context) error {
	if c == nil || c.db == nil {
		return nil
	}
	type pair struct {
		TenantID  uint64
		ClusterID uint64
	}
	var pairs []pair
	if err := c.db.WithContext(ctx).Model(&RBACGrant{}).
		Select("DISTINCT tenant_id, cluster_id").
		Find(&pairs).Error; err != nil {
		return err
	}
	for _, p := range pairs {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if _, err := c.DetectDriftOnce(ctx, p.TenantID, p.ClusterID); err != nil {
			logging.Warn("k8s rbac drift detection failed for cluster",
				zap.Uint64("tenantId", p.TenantID),
				zap.Uint64("clusterId", p.ClusterID),
				zap.Error(err))
		}
	}
	return nil
}

type clusterDriftScanContext struct {
	tenantID   uint64
	clusterID  uint64
	grantByID  map[uint64]RBACGrant
	seenGrants map[uint64]bool
	now        time.Time
}

type grantDriftMark struct {
	kind       string
	namespace  string
	name       string
	roleRef    string
	reason     string
	detectedAt time.Time
}

// DetectDriftOnce inspects a cluster for:
//  1. Unmanaged bindings referencing native `cluster-admin` (critical alert).
//  2. Out-of-band tampering of Pantheon-managed RoleBindings/ClusterRoleBindings.
//  3. Active DB grants whose managed K8s binding was deleted externally.
func (c *RBACSyncController) DetectDriftOnce(ctx context.Context, tenantID, clusterID uint64) ([]RBACDriftEvent, error) {
	if c == nil || c.db == nil {
		return nil, nil
	}
	clientset, err := c.clientFor(ctx, tenantID, clusterID)
	if err != nil {
		return nil, err
	}
	var activeGrants []RBACGrant
	if err := c.db.WithContext(ctx).
		Where("tenant_id = ? AND cluster_id = ? AND status = ?", tenantID, clusterID, GrantStatusActive).
		Find(&activeGrants).Error; err != nil {
		return nil, err
	}
	scan := &clusterDriftScanContext{
		tenantID:   tenantID,
		clusterID:  clusterID,
		grantByID:  make(map[uint64]RBACGrant, len(activeGrants)),
		seenGrants: make(map[uint64]bool, len(activeGrants)),
		now:        time.Now().UTC(),
	}
	for _, g := range activeGrants {
		scan.grantByID[g.ID] = g
	}

	crbDrifts, err := c.inspectClusterRoleBindingsDrift(ctx, clientset, scan)
	if err != nil {
		return nil, err
	}
	rbDrifts, err := c.inspectRoleBindingsDrift(ctx, clientset, scan)
	if err != nil {
		return nil, err
	}
	crDrifts := c.inspectManagedClusterRolesDrift(ctx, clientset, scan)
	missingDrifts := c.detectMissingGrantBindings(ctx, activeGrants, scan)

	detected := make([]RBACDriftEvent, 0, len(crbDrifts)+len(rbDrifts)+len(crDrifts)+len(missingDrifts))
	detected = append(detected, crbDrifts...)
	detected = append(detected, rbDrifts...)
	detected = append(detected, crDrifts...)
	detected = append(detected, missingDrifts...)
	return detected, nil
}

func (c *RBACSyncController) inspectClusterRoleBindingsDrift(ctx context.Context, clientset kubernetes.Interface, scan *clusterDriftScanContext) ([]RBACDriftEvent, error) {
	crbs, err := clientset.RbacV1().ClusterRoleBindings().List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, err
	}
	var detected []RBACDriftEvent
	for i := range crbs.Items {
		if ev, ok := c.inspectSingleClusterRoleBinding(ctx, &crbs.Items[i], scan); ok {
			detected = append(detected, ev)
		}
	}
	return detected, nil
}

func (c *RBACSyncController) inspectSingleClusterRoleBinding(ctx context.Context, crb *rbacv1.ClusterRoleBinding, scan *clusterDriftScanContext) (RBACDriftEvent, bool) {
	if isManagedObject(crb.Labels) {
		return c.inspectManagedClusterRoleBinding(ctx, crb, scan)
	}
	if !IsNativeClusterAdmin(crb.RoleRef.Name) || isDefaultSystemMastersBinding(crb) {
		return RBACDriftEvent{}, false
	}
	ev := RBACDriftEvent{
		TenantID:    scan.tenantID,
		ClusterID:   scan.clusterID,
		DriftType:   DriftExternalClusterAdmin,
		Severity:    DriftSeverityCritical,
		BindingKind: bindingKindClusterRoleBinding,
		BindingName: crb.Name,
		SubjectName: formatSubjectsSummary(crb.Subjects),
		RoleRefName: crb.RoleRef.Name,
		Details:     fmt.Sprintf("unmanaged ClusterRoleBinding %q grants native cluster-admin to %s", crb.Name, formatSubjectsSummary(crb.Subjects)),
		Status:      DriftStatusOpen,
		DetectedAt:  scan.now,
	}
	c.emitDrift(ctx, ev)
	return ev, true
}

func (c *RBACSyncController) inspectManagedClusterRoleBinding(ctx context.Context, crb *rbacv1.ClusterRoleBinding, scan *clusterDriftScanContext) (RBACDriftEvent, bool) {
	gid, _ := strconv.ParseUint(crb.Labels[LabelGrantID], 10, 64)
	if grant, ok := scan.grantByID[gid]; ok {
		scan.seenGrants[gid] = true
		driftReason := compareManagedBinding(grant, crb.RoleRef, crb.Subjects)
		if driftReason == "" {
			return RBACDriftEvent{}, false
		}
		ev := c.markGrantDrifted(ctx, grant, grantDriftMark{
			kind:       bindingKindClusterRoleBinding,
			name:       crb.Name,
			roleRef:    crb.RoleRef.Name,
			reason:     driftReason,
			detectedAt: scan.now,
		})
		return ev, true
	}
	if gid == 0 {
		return RBACDriftEvent{}, false
	}
	ev := RBACDriftEvent{
		TenantID:    scan.tenantID,
		ClusterID:   scan.clusterID,
		GrantID:     gid,
		DriftType:   DriftManagedTampered,
		Severity:    DriftSeverityHigh,
		BindingKind: bindingKindClusterRoleBinding,
		BindingName: crb.Name,
		SubjectName: formatSubjectsSummary(crb.Subjects),
		RoleRefName: crb.RoleRef.Name,
		Details:     fmt.Sprintf("orphaned managed ClusterRoleBinding %q remains in cluster without an Active grant %d", crb.Name, gid),
		Status:      DriftStatusOpen,
		DetectedAt:  scan.now,
	}
	c.emitDrift(ctx, ev)
	return ev, true
}

func (c *RBACSyncController) inspectRoleBindingsDrift(ctx context.Context, clientset kubernetes.Interface, scan *clusterDriftScanContext) ([]RBACDriftEvent, error) {
	rbs, err := clientset.RbacV1().RoleBindings(metav1.NamespaceAll).List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, err
	}
	var detected []RBACDriftEvent
	for i := range rbs.Items {
		if ev, ok := c.inspectSingleRoleBinding(ctx, &rbs.Items[i], scan); ok {
			detected = append(detected, ev)
		}
	}
	return detected, nil
}

func (c *RBACSyncController) inspectSingleRoleBinding(ctx context.Context, rb *rbacv1.RoleBinding, scan *clusterDriftScanContext) (RBACDriftEvent, bool) {
	if isManagedObject(rb.Labels) {
		return c.inspectManagedRoleBinding(ctx, rb, scan)
	}
	if !IsNativeClusterAdmin(rb.RoleRef.Name) {
		return RBACDriftEvent{}, false
	}
	ev := RBACDriftEvent{
		TenantID:    scan.tenantID,
		ClusterID:   scan.clusterID,
		DriftType:   DriftExternalClusterAdmin,
		Severity:    DriftSeverityCritical,
		BindingKind: bindingKindRoleBinding,
		Namespace:   rb.Namespace,
		BindingName: rb.Name,
		SubjectName: formatSubjectsSummary(rb.Subjects),
		RoleRefName: rb.RoleRef.Name,
		Details:     fmt.Sprintf("unmanaged RoleBinding %s/%s binds native cluster-admin to %s", rb.Namespace, rb.Name, formatSubjectsSummary(rb.Subjects)),
		Status:      DriftStatusOpen,
		DetectedAt:  scan.now,
	}
	c.emitDrift(ctx, ev)
	return ev, true
}

func (c *RBACSyncController) inspectManagedRoleBinding(ctx context.Context, rb *rbacv1.RoleBinding, scan *clusterDriftScanContext) (RBACDriftEvent, bool) {
	gid, _ := strconv.ParseUint(rb.Labels[LabelGrantID], 10, 64)
	if grant, ok := scan.grantByID[gid]; ok {
		if rb.Namespace != grant.Namespace {
			ev := c.markGrantDrifted(ctx, grant, grantDriftMark{
				kind:       bindingKindRoleBinding,
				namespace:  rb.Namespace,
				name:       rb.Name,
				roleRef:    rb.RoleRef.Name,
				reason:     fmt.Sprintf("namespace drifted: expected %q, observed %q", grant.Namespace, rb.Namespace),
				detectedAt: scan.now,
			})
			return ev, true
		}
		scan.seenGrants[gid] = true
		driftReason := compareManagedBinding(grant, rb.RoleRef, rb.Subjects)
		if driftReason == "" {
			return RBACDriftEvent{}, false
		}
		ev := c.markGrantDrifted(ctx, grant, grantDriftMark{
			kind:       bindingKindRoleBinding,
			namespace:  rb.Namespace,
			name:       rb.Name,
			roleRef:    rb.RoleRef.Name,
			reason:     driftReason,
			detectedAt: scan.now,
		})
		return ev, true
	}
	if gid == 0 {
		return RBACDriftEvent{}, false
	}
	ev := RBACDriftEvent{
		TenantID:    scan.tenantID,
		ClusterID:   scan.clusterID,
		GrantID:     gid,
		DriftType:   DriftManagedTampered,
		Severity:    DriftSeverityHigh,
		BindingKind: bindingKindRoleBinding,
		Namespace:   rb.Namespace,
		BindingName: rb.Name,
		SubjectName: formatSubjectsSummary(rb.Subjects),
		RoleRefName: rb.RoleRef.Name,
		Details:     fmt.Sprintf("orphaned managed RoleBinding %s/%s remains in cluster without an Active grant %d", rb.Namespace, rb.Name, gid),
		Status:      DriftStatusOpen,
		DetectedAt:  scan.now,
	}
	c.emitDrift(ctx, ev)
	return ev, true
}

func (c *RBACSyncController) inspectManagedClusterRolesDrift(ctx context.Context, clientset kubernetes.Interface, scan *clusterDriftScanContext) []RBACDriftEvent {
	crs, err := clientset.RbacV1().ClusterRoles().List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil
	}
	var detected []RBACDriftEvent
	for i := range crs.Items {
		cr := &crs.Items[i]
		tpl := strings.TrimSpace(cr.Labels[LabelRoleTemplate])
		if !isManagedObject(cr.Labels) || tpl == "" {
			continue
		}
		if compErr := AuditClusterRoleCompliance(tpl, cr); compErr != nil {
			ev := RBACDriftEvent{
				TenantID:    scan.tenantID,
				ClusterID:   scan.clusterID,
				DriftType:   DriftManagedTampered,
				Severity:    DriftSeverityCritical,
				BindingKind: "ClusterRole",
				BindingName: cr.Name,
				RoleRefName: cr.Name,
				Details:     fmt.Sprintf("managed ClusterRole %q tampered: %v", cr.Name, compErr),
				Status:      DriftStatusOpen,
				DetectedAt:  scan.now,
			}
			c.emitDrift(ctx, ev)
			detected = append(detected, ev)
		}
	}
	return detected
}

func (c *RBACSyncController) detectMissingGrantBindings(ctx context.Context, activeGrants []RBACGrant, scan *clusterDriftScanContext) []RBACDriftEvent {
	detected := make([]RBACDriftEvent, 0, len(activeGrants))
	for _, g := range activeGrants {
		if scan.seenGrants[g.ID] {
			continue
		}
		_ = c.db.WithContext(ctx).Model(&RBACGrant{}).
			Where(rbacWhereID, g.ID).
			Updates(map[string]any{
				"status":     GrantStatusDrifted,
				"last_error": "managed Kubernetes binding missing in cluster",
				"updated_at": scan.now,
			}).Error
		ev := RBACDriftEvent{
			TenantID:    g.TenantID,
			ClusterID:   g.ClusterID,
			GrantID:     g.ID,
			DriftType:   DriftManagedMissing,
			Severity:    DriftSeverityHigh,
			BindingKind: bindingKindForScope(g.ScopeType),
			Namespace:   g.Namespace,
			BindingName: g.K8sBindingName,
			SubjectName: g.K8sSubjectName,
			RoleRefName: ClusterRoleNameForTemplate(g.RoleTemplate),
			Details:     fmt.Sprintf("active grant %d binding %q is missing in cluster", g.ID, g.K8sBindingName),
			Status:      DriftStatusOpen,
			DetectedAt:  scan.now,
		}
		c.emitDrift(ctx, ev)
		detected = append(detected, ev)
	}
	return detected
}

// ScanOwnerLifecycleOnce scans all users holding non-revoked grants against
// Base's OwnerLifecycleReader (and optional UserActiveChecker) and transitions
// grants of deleted/disabled users or suspended/deleted tenants into Revoking.
func (c *RBACSyncController) ScanOwnerLifecycleOnce(ctx context.Context) error {
	if c == nil || c.db == nil {
		return nil
	}
	c.mu.Lock()
	ownerReader := c.ownerReader
	activeChecker := c.userActiveChecker
	c.mu.Unlock()
	if ownerReader == nil && activeChecker == nil {
		return nil
	}

	type ownerPair struct {
		TenantID uint64
		UserID   uint64
	}
	var owners []ownerPair
	if err := c.db.WithContext(ctx).Model(&RBACGrant{}).
		Select("DISTINCT tenant_id, user_id").
		Where("status NOT IN ?", []string{GrantStatusRevoking, GrantStatusRevoked}).
		Find(&owners).Error; err != nil {
		return err
	}

	for _, owner := range owners {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if c.revokeIfOwnerDeleted(ctx, owner.TenantID, owner.UserID, ownerReader) {
			continue
		}
		c.revokeIfOwnerInactive(ctx, owner.TenantID, owner.UserID, activeChecker)
	}
	return nil
}

func (c *RBACSyncController) revokeIfOwnerDeleted(ctx context.Context, tenantID, userID uint64, ownerReader businessauth.OwnerLifecycleReader) bool {
	if ownerReader == nil {
		return false
	}
	lifecycle, err := ownerReader.ReadOwnerLifecycle(ctx, tenantID, userID)
	if err != nil {
		return false
	}
	if !lifecycle.TenantExists {
		_ = c.svc.RevokeTenantGrants(ctx, tenantID, "tenant_deleted")
		return true
	}
	if !lifecycle.ActorExists {
		_ = c.svc.RevokeUserGrants(ctx, tenantID, userID, "user_deleted")
		return true
	}
	return false
}

func (c *RBACSyncController) revokeIfOwnerInactive(ctx context.Context, tenantID, userID uint64, activeChecker UserActiveChecker) {
	if activeChecker == nil {
		return
	}
	tenantActive, userActive, err := activeChecker.IsOwnerActive(ctx, tenantID, userID)
	if err != nil {
		return
	}
	if !tenantActive {
		_ = c.svc.RevokeTenantGrants(ctx, tenantID, "tenant_suspended")
		return
	}
	if !userActive {
		_ = c.svc.RevokeUserGrants(ctx, tenantID, userID, "user_disabled")
	}
}

// RevokeUserGrants delegates to K8sRBACService.RevokeUserGrants so callers
// holding the controller can trigger immediate revocation.
func (c *RBACSyncController) RevokeUserGrants(ctx context.Context, tenantID, userID uint64, reason string) error {
	if c == nil || c.svc == nil {
		return nil
	}
	return c.svc.RevokeUserGrants(ctx, tenantID, userID, reason)
}

// UserStatusChangeHook returns a callback compatible with Base
// `contracts.RegisterUserStatusChangeHook` that immediately marks a disabled
// or locked user's K8s grants as Revoking.
func (c *RBACSyncController) UserStatusChangeHook() func(ctx context.Context, tenantID, userID uint64, status string) error {
	return func(ctx context.Context, tenantID, userID uint64, status string) error {
		normalized := strings.ToLower(strings.TrimSpace(status))
		switch normalized {
		case "disabled", "inactive", "locked", "suspended", "deleted", "0":
			return c.RevokeUserGrants(ctx, tenantID, userID, "user_status_changed:"+normalized)
		default:
			return nil
		}
	}
}

func (c *RBACSyncController) markGrantDrifted(ctx context.Context, grant RBACGrant, mark grantDriftMark) RBACDriftEvent {
	_ = c.db.WithContext(ctx).Model(&RBACGrant{}).
		Where(rbacWhereID, grant.ID).
		Updates(map[string]any{
			"status":     GrantStatusDrifted,
			"last_error": mark.reason,
			"updated_at": mark.detectedAt,
		}).Error
	ev := RBACDriftEvent{
		TenantID:    grant.TenantID,
		ClusterID:   grant.ClusterID,
		GrantID:     grant.ID,
		DriftType:   DriftManagedTampered,
		Severity:    DriftSeverityHigh,
		BindingKind: mark.kind,
		Namespace:   mark.namespace,
		BindingName: mark.name,
		SubjectName: grant.K8sSubjectName,
		RoleRefName: mark.roleRef,
		Details:     mark.reason,
		Status:      DriftStatusOpen,
		DetectedAt:  mark.detectedAt,
	}
	c.emitDrift(ctx, ev)
	return ev
}

func (c *RBACSyncController) recordSyncFailure(ctx context.Context, grant *RBACGrant, err error) {
	now := time.Now().UTC()
	nextRetries := grant.RetryCount + 1
	nextStatus := grant.Status
	if nextRetries >= c.maxRetries || errors.Is(err, ErrRefusedUnmanagedMutation) || errors.Is(err, ErrNativeClusterAdminBlocked) {
		nextStatus = GrantStatusFailed
	}
	_ = c.db.WithContext(ctx).Model(&RBACGrant{}).
		Where(rbacWhereID, grant.ID).
		Updates(map[string]any{
			"status":      nextStatus,
			"retry_count": nextRetries,
			"last_error":  err.Error(),
			"updated_at":  now,
		}).Error
}

func (c *RBACSyncController) recordRevokeFailure(ctx context.Context, grant *RBACGrant, err error) {
	now := time.Now().UTC()
	nextRetries := grant.RetryCount + 1
	// Security invariant: transient cluster/network errors MUST remain in
	// GrantStatusRevoking so recovery automatically finishes revocation instead
	// of leaving permanent K8s permission residue. Only unmanaged-object
	// protection blocks automatic deletion.
	nextStatus := GrantStatusRevoking
	if errors.Is(err, ErrRefusedUnmanagedMutation) {
		nextStatus = GrantStatusFailed
	}
	_ = c.db.WithContext(ctx).Model(&RBACGrant{}).
		Where(rbacWhereID, grant.ID).
		Updates(map[string]any{
			"status":      nextStatus,
			"retry_count": nextRetries,
			"last_error":  err.Error(),
			"updated_at":  now,
		}).Error
	c.emitDrift(ctx, RBACDriftEvent{
		TenantID:    grant.TenantID,
		ClusterID:   grant.ClusterID,
		GrantID:     grant.ID,
		DriftType:   DriftRevokeFailed,
		Severity:    DriftSeverityCritical,
		BindingKind: bindingKindForScope(grant.ScopeType),
		Namespace:   grant.Namespace,
		BindingName: grant.K8sBindingName,
		SubjectName: grant.K8sSubjectName,
		RoleRefName: ClusterRoleNameForTemplate(grant.RoleTemplate),
		Details:     fmt.Sprintf("high-priority grant revocation failed (retry=%d): %v", nextRetries, err),
		Status:      DriftStatusOpen,
		DetectedAt:  now,
	})
}

func (c *RBACSyncController) emitDrift(ctx context.Context, event RBACDriftEvent) {
	if c.db != nil {
		// Deduplicate open drift events for the exact same cluster object so
		// periodic drift scans refresh timestamps instead of flooding rows.
		var existing RBACDriftEvent
		err := c.db.WithContext(ctx).
			Where("tenant_id = ? AND cluster_id = ? AND drift_type = ? AND binding_kind = ? AND namespace = ? AND binding_name = ? AND status = ?",
				event.TenantID, event.ClusterID, event.DriftType, event.BindingKind, event.Namespace, event.BindingName, DriftStatusOpen).
			First(&existing).Error
		if err == nil {
			_ = c.db.WithContext(ctx).Model(&RBACDriftEvent{}).
				Where(rbacWhereID, existing.ID).
				Updates(map[string]any{
					"details":       event.Details,
					"subject_name":  event.SubjectName,
					"role_ref_name": event.RoleRefName,
					"detected_at":   event.DetectedAt,
					"updated_at":    time.Now().UTC(),
				}).Error
		} else {
			_ = c.db.WithContext(ctx).Create(&event).Error
		}
	}
	c.mu.Lock()
	handler := c.alertHandler
	c.mu.Unlock()
	if handler != nil {
		handler(ctx, event)
	}
}

func isManagedObject(labels map[string]string) bool {
	return labels != nil && labels[LabelManagedBy] == LabelManagedByValue
}

func isManagedForGrant(labels map[string]string, grantID string) bool {
	if !isManagedObject(labels) {
		return false
	}
	tagged := strings.TrimSpace(labels[LabelGrantID])
	return tagged != "" && tagged == strings.TrimSpace(grantID)
}

func isDefaultSystemMastersBinding(crb *rbacv1.ClusterRoleBinding) bool {
	if crb == nil || crb.Name != NativeClusterAdminName {
		return false
	}
	if len(crb.Subjects) != 1 {
		return false
	}
	return crb.Subjects[0].Kind == rbacv1.GroupKind && crb.Subjects[0].Name == "system:masters"
}

func compareManagedBinding(grant RBACGrant, roleRef rbacv1.RoleRef, subjects []rbacv1.Subject) string {
	expectedRole := ClusterRoleNameForTemplate(grant.RoleTemplate)
	if roleRef.Name != expectedRole || roleRef.Kind != "ClusterRole" {
		return fmt.Sprintf("roleRef drifted: expected ClusterRole/%s, observed %s/%s", expectedRole, roleRef.Kind, roleRef.Name)
	}
	expectedSub := k8spkg.FormatImpersonationSubject(grant.TenantID, grant.UserID)
	if len(subjects) != 1 || subjects[0].Kind != rbacv1.UserKind || subjects[0].Name != expectedSub {
		return fmt.Sprintf("subjects drifted: expected [User:%s], observed [%s]", expectedSub, formatSubjectsSummary(subjects))
	}
	return ""
}

func formatSubjectsSummary(subjects []rbacv1.Subject) string {
	parts := make([]string, 0, len(subjects))
	for _, s := range subjects {
		if s.Namespace != "" {
			parts = append(parts, fmt.Sprintf("%s:%s/%s", s.Kind, s.Namespace, s.Name))
		} else {
			parts = append(parts, fmt.Sprintf("%s:%s", s.Kind, s.Name))
		}
	}
	return strings.Join(parts, ",")
}

func bindingKindForScope(scope string) string {
	if scope == ScopeCluster {
		return bindingKindClusterRoleBinding
	}
	return bindingKindRoleBinding
}
