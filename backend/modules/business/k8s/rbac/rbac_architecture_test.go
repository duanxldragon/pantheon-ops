package rbac

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	rbacv1 "k8s.io/api/rbac/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/fake"
)

type fakeClientProvider struct {
	mu      sync.RWMutex
	clients map[uint64]kubernetes.Interface
}

func newFakeClientProvider() *fakeClientProvider {
	return &fakeClientProvider{clients: make(map[uint64]kubernetes.Interface)}
}

func (p *fakeClientProvider) Set(clusterID uint64, client kubernetes.Interface) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.clients[clusterID] = client
}

func (p *fakeClientProvider) ClientForCluster(_ context.Context, _, clusterID uint64) (kubernetes.Interface, error) {
	p.mu.RLock()
	defer p.mu.RUnlock()
	cl, ok := p.clients[clusterID]
	if !ok {
		return nil, errors.New("cluster fake client not registered")
	}
	return cl, nil
}

type fakeOwnerLifecycle struct {
	tenantExists bool
	actorExists  bool
}

func (f fakeOwnerLifecycle) ReadOwnerLifecycle(_ context.Context, _, _ uint64) (businessauth.OwnerLifecycle, error) {
	return businessauth.OwnerLifecycle{TenantExists: f.tenantExists, ActorExists: f.actorExists}, nil
}

func TestFourRoleTemplatesNeverUseNativeClusterAdminAndPassCompliance(t *testing.T) {
	if err := ValidateRoleTemplate("cluster-admin"); !errors.Is(err, ErrNativeClusterAdminBlocked) {
		t.Fatalf("native cluster-admin must be blocked, got %v", err)
	}
	templates := ListRoleTemplates()
	if len(templates) != 4 {
		t.Fatalf("expected 4 predefined templates, got %d", len(templates))
	}
	for _, tpl := range templates {
		if IsNativeClusterAdmin(tpl.Name) || IsNativeClusterAdmin(tpl.ClusterRoleName) {
			t.Fatalf("template %q must never map to native cluster-admin", tpl.Name)
		}
		cr, err := BuildClusterRoleForTemplate(tpl.Name)
		if err != nil {
			t.Fatalf("BuildClusterRoleForTemplate(%q) failed: %v", tpl.Name, err)
		}
		if err := AuditClusterRoleCompliance(tpl.Name, cr); err != nil {
			t.Fatalf("AuditClusterRoleCompliance(%q) failed: %v", tpl.Name, err)
		}
	}

	// Scope constraints: namespace_admin cannot be cluster-scoped; cluster_admin cannot be namespace-scoped.
	if err := ValidateScopeForTemplate(TemplateNamespaceAdmin, ScopeCluster, ""); !errors.Is(err, ErrGrantScopeInvalid) {
		t.Fatalf("k8s_namespace_admin cluster scope must be rejected, got %v", err)
	}
	if err := ValidateScopeForTemplate(TemplateClusterAdmin, ScopeNamespace, "default"); !errors.Is(err, ErrGrantScopeInvalid) {
		t.Fatalf("k8s_cluster_admin namespace scope must be rejected, got %v", err)
	}
	if err := ValidateScopeForTemplate(TemplateViewer, ScopeNamespace, ""); !errors.Is(err, ErrGrantScopeInvalid) {
		t.Fatalf("namespace scope without namespace name must be rejected, got %v", err)
	}
}

func TestPlatformAdminDoesNotAutomaticallyReceiveK8sAccess(t *testing.T) {
	db := testmysql.Open(t)
	svc := NewK8sRBACService(db, nil)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}

	// Even with platform "admin" role key, without an Active RBACGrant the user
	// has ZERO K8s resource permissions.
	allowed, _, err := svc.EvaluateEffectiveK8sAccess(context.Background(), EffectiveK8sAccessQuery{
		TenantID:         10,
		UserID:           1,
		ClusterID:        100,
		Namespace:        "prod",
		Resource:         "deployments",
		Verb:             "get",
		PlatformRoleKeys: []string{"admin"},
	})
	if err != nil {
		t.Fatalf("EvaluateEffectiveK8sAccess: %v", err)
	}
	if allowed {
		t.Fatal("platform admin must NOT automatically gain K8s cluster-admin or resource permissions")
	}

	// Granting k8s_viewer on namespace "prod" allows viewing deployments, never reading secrets.
	tenantSvc := svc.WithTenantContext(&tenant.Context{TenantID: 10, Mode: tenant.ModeMulti})
	_, err = tenantSvc.UpsertTenantClusterGrant(context.Background(), UpsertTenantClusterGrantRequest{
		ClusterID:         100,
		AllowedNamespaces: []string{"prod"},
		MaxRoleTemplate:   TemplateOperator,
	}, "platform-admin")
	if err != nil {
		t.Fatalf("UpsertTenantClusterGrant: %v", err)
	}

	// Exceeding max_role_template is rejected.
	if _, err := tenantSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    100,
		UserID:       1,
		Username:     "admin",
		ScopeType:    ScopeCluster,
		RoleTemplate: TemplateClusterAdmin,
		AutoApprove:  true,
	}, "platform-admin"); !errors.Is(err, ErrTenantClusterCeilingExceed) {
		t.Fatalf("expected ErrTenantClusterCeilingExceed, got %v", err)
	}

	// Creating and syncing a viewer grant allows deployments:get but still denies secrets:get.
	grant, err := tenantSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    100,
		UserID:       1,
		Username:     "admin",
		ScopeType:    ScopeNamespace,
		Namespace:    "prod",
		RoleTemplate: TemplateViewer,
		AutoApprove:  true,
	}, "platform-admin")
	if err != nil {
		t.Fatalf("CreateGrant: %v", err)
	}
	provider := newFakeClientProvider()
	provider.Set(100, fake.NewSimpleClientset())
	svc.Controller().SetClientProvider(provider)
	if err := svc.Controller().ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("ReconcileOnce: %v", err)
	}

	allowed, tpl, err := svc.EvaluateEffectiveK8sAccess(context.Background(), EffectiveK8sAccessQuery{
		TenantID:         10,
		UserID:           1,
		ClusterID:        100,
		Namespace:        "prod",
		Resource:         "deployments",
		Verb:             "get",
		PlatformRoleKeys: []string{"admin"},
	})
	if err != nil || !allowed || tpl != TemplateViewer {
		t.Fatalf("expected viewer grant to allow deployments:get, got allowed=%v tpl=%q err=%v", allowed, tpl, err)
	}
	secretAllowed, _, err := svc.EvaluateEffectiveK8sAccess(context.Background(), EffectiveK8sAccessQuery{
		TenantID:         10,
		UserID:           1,
		ClusterID:        100,
		Namespace:        "prod",
		Resource:         "secrets",
		Verb:             "get",
		PlatformRoleKeys: []string{"admin"},
	})
	if err != nil || secretAllowed {
		t.Fatalf("k8s_viewer must NEVER allow reading secrets, got allowed=%v err=%v", secretAllowed, err)
	}
	_ = grant
}

func TestSyncControllerNeverDeletesUnmanagedExternalRBAC(t *testing.T) {
	db := testmysql.Open(t)
	svc := NewK8sRBACService(db, nil)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}

	k8sClient := fake.NewSimpleClientset(
		&rbacv1.RoleBinding{
			ObjectMeta: metav1.ObjectMeta{
				Name:      "external-handcrafted-rb",
				Namespace: "payments",
				Labels:    map[string]string{"app": "legacy-ops"}, // NO pantheon-ops.io/managed-by!
			},
			Subjects: []rbacv1.Subject{{Kind: rbacv1.UserKind, Name: "legacy-user"}},
			RoleRef:  rbacv1.RoleRef{APIGroup: rbacv1.GroupName, Kind: "ClusterRole", Name: "edit"},
		},
	)
	provider := newFakeClientProvider()
	provider.Set(201, k8sClient)
	ctrl := svc.Controller()
	ctrl.SetClientProvider(provider)

	// Simulate a DB grant pointing at the unmanaged binding name in Revoking state.
	grant := RBACGrant{
		TenantID:       2,
		ClusterID:      201,
		UserID:         77,
		Username:       "bob",
		ScopeType:      ScopeNamespace,
		Namespace:      "payments",
		RoleTemplate:   TemplateViewer,
		Status:         GrantStatusRevoking,
		ApprovalStatus: ApprovalStatusApproved,
		K8sBindingName: "external-handcrafted-rb",
		K8sSubjectName: "pantheon:t2:u77",
	}
	if err := db.Create(&grant).Error; err != nil {
		t.Fatalf("create grant: %v", err)
	}

	if err := ctrl.ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("ReconcileOnce: %v", err)
	}

	// Unmanaged RoleBinding MUST still exist untouched in K8s!
	rb, err := k8sClient.RbacV1().RoleBindings("payments").Get(context.Background(), "external-handcrafted-rb", metav1.GetOptions{})
	if err != nil || rb == nil {
		t.Fatalf("CRITICAL: reconciler deleted unmanaged RoleBinding! err=%v", err)
	}

	var refreshed RBACGrant
	if err := db.First(&refreshed, grant.ID).Error; err != nil {
		t.Fatalf("reload grant: %v", err)
	}
	if refreshed.Status != GrantStatusFailed {
		t.Fatalf("expected grant status Failed when unmanaged conflict encountered, got %q", refreshed.Status)
	}
}

func TestDetectExternalClusterAdminDriftAndTamperedManagedBinding(t *testing.T) {
	db := testmysql.Open(t)
	svc := NewK8sRBACService(db, nil)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	tenantSvc := svc.WithTenantContext(&tenant.Context{TenantID: 8, Mode: tenant.ModeMulti})
	if _, err := tenantSvc.UpsertTenantClusterGrant(context.Background(), UpsertTenantClusterGrantRequest{
		ClusterID:         301,
		AllowedNamespaces: []string{"app-ns"},
		MaxRoleTemplate:   TemplateNamespaceAdmin,
	}, "ops-admin"); err != nil {
		t.Fatalf("UpsertTenantClusterGrant: %v", err)
	}
	grant, err := tenantSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    301,
		UserID:       55,
		Username:     "dev",
		ScopeType:    ScopeNamespace,
		Namespace:    "app-ns",
		RoleTemplate: TemplateViewer,
		AutoApprove:  true,
	}, "ops-admin")
	if err != nil {
		t.Fatalf("CreateGrant: %v", err)
	}

	k8sClient := fake.NewSimpleClientset(
		// Standard K8s system:masters bootstrap binding (should NOT trigger false positive)
		&rbacv1.ClusterRoleBinding{
			ObjectMeta: metav1.ObjectMeta{Name: "cluster-admin"},
			Subjects:   []rbacv1.Subject{{Kind: rbacv1.GroupKind, Name: "system:masters"}},
			RoleRef:    rbacv1.RoleRef{APIGroup: rbacv1.GroupName, Kind: "ClusterRole", Name: "cluster-admin"},
		},
		// Rogue unmanaged external cluster-admin binding!
		&rbacv1.ClusterRoleBinding{
			ObjectMeta: metav1.ObjectMeta{Name: "rogue-backdoor-admin"},
			Subjects:   []rbacv1.Subject{{Kind: rbacv1.UserKind, Name: "pantheon:t8:u55"}},
			RoleRef:    rbacv1.RoleRef{APIGroup: rbacv1.GroupName, Kind: "ClusterRole", Name: "cluster-admin"},
		},
	)
	provider := newFakeClientProvider()
	provider.Set(301, k8sClient)
	ctrl := svc.Controller()
	ctrl.SetClientProvider(provider)

	var alertsMu sync.Mutex
	var alerts []RBACDriftEvent
	ctrl.SetAlertHandler(func(_ context.Context, ev RBACDriftEvent) {
		alertsMu.Lock()
		alerts = append(alerts, ev)
		alertsMu.Unlock()
	})

	// First reconcile creates the managed RoleBinding cleanly.
	if err := ctrl.ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("ReconcileOnce: %v", err)
	}

	// Out-of-band attacker tampers with the managed RoleBinding subjects!
	managedRB, err := k8sClient.RbacV1().RoleBindings("app-ns").Get(context.Background(), grant.K8sBindingName, metav1.GetOptions{})
	if err != nil {
		t.Fatalf("get managed RoleBinding: %v", err)
	}
	managedRB.Subjects = append(managedRB.Subjects, rbacv1.Subject{Kind: rbacv1.UserKind, Name: "evil-extra-user"})
	if _, err := k8sClient.RbacV1().RoleBindings("app-ns").Update(context.Background(), managedRB, metav1.UpdateOptions{}); err != nil {
		t.Fatalf("tamper RoleBinding: %v", err)
	}

	events, err := ctrl.DetectDriftOnce(context.Background(), 8, 301)
	if err != nil {
		t.Fatalf("DetectDriftOnce: %v", err)
	}
	if len(events) < 2 {
		t.Fatalf("expected at least 2 drift events (external cluster-admin + tampered managed binding), got %d: %+v", len(events), events)
	}
	var sawClusterAdmin, sawTampered bool
	for _, ev := range events {
		if ev.DriftType == DriftExternalClusterAdmin && ev.BindingName == "rogue-backdoor-admin" && ev.Severity == DriftSeverityCritical {
			sawClusterAdmin = true
		}
		if ev.DriftType == DriftManagedTampered && ev.GrantID == grant.ID {
			sawTampered = true
		}
	}
	if !sawClusterAdmin || !sawTampered {
		t.Fatalf("missing expected drift events: sawClusterAdmin=%v sawTampered=%v events=%+v", sawClusterAdmin, sawTampered, events)
	}

	var refreshed RBACGrant
	if err := db.First(&refreshed, grant.ID).Error; err != nil {
		t.Fatalf("reload grant: %v", err)
	}
	if refreshed.Status != GrantStatusDrifted {
		t.Fatalf("expected grant status Drifted after tampering, got %q", refreshed.Status)
	}
	alertsMu.Lock()
	alertCount := len(alerts)
	alertsMu.Unlock()
	if alertCount < 2 {
		t.Fatalf("expected alert handler called for both drift events, got %d", alertCount)
	}
}

func TestDisabledUserAutoRevocationAndHookAndGracefulStop(t *testing.T) {
	db := testmysql.Open(t)
	svc := NewK8sRBACService(db, nil)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	tenantSvc := svc.WithTenantContext(&tenant.Context{TenantID: 15, Mode: tenant.ModeMulti})
	if _, err := tenantSvc.UpsertTenantClusterGrant(context.Background(), UpsertTenantClusterGrantRequest{
		ClusterID:         401,
		AllowedNamespaces: []string{"ns-a"},
		MaxRoleTemplate:   TemplateOperator,
	}, "ops"); err != nil {
		t.Fatalf("UpsertTenantClusterGrant: %v", err)
	}
	grant, err := tenantSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    401,
		UserID:       900,
		Username:     "charlie",
		ScopeType:    ScopeNamespace,
		Namespace:    "ns-a",
		RoleTemplate: TemplateOperator,
		AutoApprove:  true,
	}, "ops")
	if err != nil {
		t.Fatalf("CreateGrant: %v", err)
	}

	k8sClient := fake.NewSimpleClientset()
	provider := newFakeClientProvider()
	provider.Set(401, k8sClient)
	ctrl := svc.Controller()
	ctrl.SetClientProvider(provider)

	// Reconcile to Active and verify managed RoleBinding exists.
	if err := ctrl.ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("ReconcileOnce create: %v", err)
	}
	if _, err := k8sClient.RbacV1().RoleBindings("ns-a").Get(context.Background(), grant.K8sBindingName, metav1.GetOptions{}); err != nil {
		t.Fatalf("expected managed RoleBinding to exist: %v", err)
	}

	// Trigger UserStatusChangeHook as Base does when user is disabled.
	hook := svc.UserStatusChangeHook()
	if err := hook(context.Background(), 15, 900, "disabled"); err != nil {
		t.Fatalf("UserStatusChangeHook: %v", err)
	}
	if err := ctrl.ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("ReconcileOnce revoke: %v", err)
	}

	// Managed RoleBinding must now be deleted and grant status Revoked!
	if _, err := k8sClient.RbacV1().RoleBindings("ns-a").Get(context.Background(), grant.K8sBindingName, metav1.GetOptions{}); !apierrors.IsNotFound(err) {
		t.Fatalf("expected managed RoleBinding deleted after user disabled, got err=%v", err)
	}
	var refreshed RBACGrant
	if err := db.First(&refreshed, grant.ID).Error; err != nil {
		t.Fatalf("reload grant: %v", err)
	}
	if refreshed.Status != GrantStatusRevoked {
		t.Fatalf("expected status Revoked, got %q", refreshed.Status)
	}

	// Also verify OwnerLifecycleReader scan revokes grants for deleted users.
	grant2, err := tenantSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    401,
		UserID:       901,
		Username:     "departed",
		ScopeType:    ScopeNamespace,
		Namespace:    "ns-a",
		RoleTemplate: TemplateViewer,
		AutoApprove:  true,
	}, "ops")
	if err != nil {
		t.Fatalf("CreateGrant2: %v", err)
	}
	if err := ctrl.ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("ReconcileOnce grant2: %v", err)
	}
	ctrl.SetOwnerLifecycleReader(fakeOwnerLifecycle{tenantExists: true, actorExists: false})
	if err := ctrl.ScanOwnerLifecycleOnce(context.Background()); err != nil {
		t.Fatalf("ScanOwnerLifecycleOnce: %v", err)
	}
	if err := ctrl.ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("ReconcileOnce grant2 revoke: %v", err)
	}
	var refreshed2 RBACGrant
	if err := db.First(&refreshed2, grant2.ID).Error; err != nil {
		t.Fatalf("reload grant2: %v", err)
	}
	if refreshed2.Status != GrantStatusRevoked {
		t.Fatalf("expected grant2 Revoked after OwnerLifecycleReader reported actor missing, got %q", refreshed2.Status)
	}

	// Verify Start/Stop lifecycle cleanly terminates without leaks.
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	svc.Start(ctx)
	stopCtx, stopCancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer stopCancel()
	if err := svc.Stop(stopCtx); err != nil {
		t.Fatalf("Stop failed: %v", err)
	}
}
