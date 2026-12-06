package rbac

import (
	"context"
	"errors"
	"testing"
	"time"

	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	rbacv1 "k8s.io/api/rbac/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/fake"
)

type toggleFailProvider struct {
	fail   bool
	client kubernetes.Interface
}

func (p *toggleFailProvider) ClientForCluster(_ context.Context, _, _ uint64) (kubernetes.Interface, error) {
	if p.fail {
		return nil, errors.New("cluster apiserver unreachable")
	}
	return p.client, nil
}

func TestOIDCIdentityContractRejectsMismatchedClaimsAndPrefixes(t *testing.T) {
	badConfigs := []k8spkg.TenantOIDCConfig{
		{
			IssuerURL:      "https://idp.example.com",
			ClientID:       "pantheon-kubectl",
			UsernameClaim:  "email",
			UsernamePrefix: "pantheon:",
			GroupsClaim:    "groups",
		},
		{
			IssuerURL:      "https://idp.example.com",
			ClientID:       "pantheon-kubectl",
			UsernameClaim:  "sub",
			UsernamePrefix: "oidc:",
			GroupsClaim:    "groups",
		},
		{
			IssuerURL:      "https://idp.example.com",
			ClientID:       "pantheon-kubectl",
			UsernameClaim:  "sub",
			UsernamePrefix: "pantheon:",
			GroupsClaim:    "groups",
			GroupsPrefix:   "oidc:",
		},
	}
	for i, cfg := range badConfigs {
		if err := cfg.Validate(); !errors.Is(err, k8spkg.ErrOIDCConfigInvalid) {
			t.Fatalf("case %d: expected ErrOIDCConfigInvalid, got %v", i, err)
		}
	}

	valid := k8spkg.TenantOIDCConfig{
		IssuerURL:      "https://idp.example.com",
		ClientID:       "pantheon-kubectl",
		UsernameClaim:  "sub",
		UsernamePrefix: "pantheon:",
		GroupsClaim:    "groups",
		GroupsPrefix:   "",
	}
	if err := valid.Validate(); err != nil {
		t.Fatalf("canonical OIDC contract should validate: %v", err)
	}
}

func TestRoleTemplatesAndReservedNamespaceGuard(t *testing.T) {
	if err := ValidateScopeForTemplate(TemplateNamespaceAdmin, ScopeNamespace, "kube-system"); !errors.Is(err, ErrGrantScopeInvalid) {
		t.Fatalf("k8s_namespace_admin on kube-system must be rejected, got %v", err)
	}
	if err := ValidateScopeForTemplate(TemplateOperator, ScopeCluster, ""); !errors.Is(err, ErrGrantScopeInvalid) {
		t.Fatalf("k8s_operator cluster scope must be rejected, got %v", err)
	}
	if templateAllows(TemplateOperator, "jobs", "create") {
		t.Fatal("k8s_operator must NOT allow jobs:create")
	}
	if templateAllows(TemplateClusterAdmin, "secrets", "get") {
		t.Fatal("k8s_cluster_admin must NOT allow cluster-wide secrets:get")
	}
	if templateAllows(TemplateClusterAdmin, "pods/exec", "create") {
		t.Fatal("k8s_cluster_admin must NOT allow cluster-wide pods/exec")
	}
	if isManagedForGrant(map[string]string{LabelManagedBy: LabelManagedByValue}, "42") {
		t.Fatal("isManagedForGrant must reject objects missing LabelGrantID")
	}
	if !isManagedForGrant(map[string]string{LabelManagedBy: LabelManagedByValue, LabelGrantID: "42"}, "42") {
		t.Fatal("isManagedForGrant must accept exact managed-by + grant-id match")
	}
}

func TestRevokeRetriesIndefinitelyAcrossOutageAndCannotBeResurrected(t *testing.T) {
	db := testmysql.Open(t)
	svc := NewK8sRBACService(db, nil)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	tSvc := svc.WithTenantContext(&tenant.Context{TenantID: 21, Mode: tenant.ModeMulti})
	if _, err := tSvc.UpsertTenantClusterGrant(context.Background(), UpsertTenantClusterGrantRequest{
		ClusterID:         501,
		AllowedNamespaces: []string{"app"},
		MaxRoleTemplate:   TemplateNamespaceAdmin,
	}, "platform-admin"); err != nil {
		t.Fatalf("UpsertTenantClusterGrant: %v", err)
	}

	grant, err := tSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    501,
		UserID:       9,
		Username:     "bob",
		ScopeType:    ScopeNamespace,
		Namespace:    "app",
		RoleTemplate: TemplateViewer,
		AutoApprove:  true,
	}, "alice")
	if err != nil {
		t.Fatalf("CreateGrant: %v", err)
	}

	k8sClient := fake.NewSimpleClientset()
	prov := &toggleFailProvider{client: k8sClient}
	svc.Controller().SetClientProvider(prov)
	if err := svc.Controller().ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("initial reconcile: %v", err)
	}

	// Revoke while cluster is unreachable for 10 consecutive ticks (> maxRetries=5).
	if _, err := tSvc.RevokeGrant(context.Background(), grant.ID, "sec-admin", "offboarding"); err != nil {
		t.Fatalf("RevokeGrant: %v", err)
	}
	prov.fail = true
	for i := 0; i < 10; i++ {
		if err := svc.Controller().ReconcileOnce(context.Background()); err != nil {
			t.Fatalf("reconcile tick %d: %v", i, err)
		}
	}
	mid, err := tSvc.GetGrant(context.Background(), grant.ID)
	if err != nil {
		t.Fatalf("GetGrant mid: %v", err)
	}
	if mid.Status != GrantStatusRevoking {
		t.Fatalf("transient outage must keep grant in Revoking, got %q", mid.Status)
	}
	if _, err := tSvc.UpdateGrant(context.Background(), grant.ID, UpdateRBACGrantRequest{RoleTemplate: TemplateViewer}, "attacker"); !errors.Is(err, ErrRBACGrantInvalidTransition) {
		t.Fatalf("UpdateGrant must refuse revoking grant, got %v", err)
	}

	// Cluster recovers -> next tick finishes deletion and marks Revoked.
	prov.fail = false
	if err := svc.Controller().ReconcileOnce(context.Background()); err != nil {
		t.Fatalf("recovery reconcile: %v", err)
	}
	finalGrant, err := tSvc.GetGrant(context.Background(), grant.ID)
	if err != nil {
		t.Fatalf("GetGrant final: %v", err)
	}
	if finalGrant.Status != GrantStatusRevoked {
		t.Fatalf("expected Revoked after cluster recovery, got %q", finalGrant.Status)
	}
}

func TestGrantGovernanceApprovalEscalationNamespaceImmutabilityAndDriftDedup(t *testing.T) {
	db := testmysql.Open(t)
	svc := NewK8sRBACService(db, nil)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	tSvc := svc.WithTenantContext(&tenant.Context{TenantID: 22, Mode: tenant.ModeMulti})

	// Empty allowedNamespaces must fail closed.
	if _, err := tSvc.UpsertTenantClusterGrant(context.Background(), UpsertTenantClusterGrantRequest{
		ClusterID:         601,
		AllowedNamespaces: []string{},
		MaxRoleTemplate:   TemplateClusterAdmin,
	}, "platform-admin"); err != nil {
		t.Fatalf("UpsertTenantClusterGrant empty: %v", err)
	}
	if _, err := tSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    601,
		UserID:       2,
		ScopeType:    ScopeNamespace,
		Namespace:    "app",
		RoleTemplate: TemplateViewer,
	}, "requester"); !errors.Is(err, ErrTenantClusterNamespaceDeny) {
		t.Fatalf("empty allowedNamespaces must deny access, got %v", err)
	}

	// Now grant wildcard namespaces for full lifecycle tests.
	if _, err := tSvc.UpsertTenantClusterGrant(context.Background(), UpsertTenantClusterGrantRequest{
		ClusterID:         601,
		AllowedNamespaces: []string{"*"},
		MaxRoleTemplate:   TemplateClusterAdmin,
	}, "platform-admin"); err != nil {
		t.Fatalf("UpsertTenantClusterGrant *: %v", err)
	}

	// k8s_cluster_admin ignores AutoApprove and forbids self-approval.
	caGrant, err := tSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    601,
		UserID:       3,
		ScopeType:    ScopeCluster,
		RoleTemplate: TemplateClusterAdmin,
		AutoApprove:  true,
	}, "requester-1")
	if err != nil {
		t.Fatalf("CreateGrant cluster_admin: %v", err)
	}
	if caGrant.ApprovalStatus != ApprovalStatusPending {
		t.Fatalf("k8s_cluster_admin must NOT auto-approve, got %q", caGrant.ApprovalStatus)
	}
	if _, err := tSvc.ApproveGrant(context.Background(), caGrant.ID, "requester-1"); err == nil {
		t.Fatal("self-approval on k8s_cluster_admin must be rejected")
	}
	if _, err := tSvc.ApproveGrant(context.Background(), caGrant.ID, "approver-2"); err != nil {
		t.Fatalf("second-person approval should succeed: %v", err)
	}

	// Namespace immutability & privilege escalation re-approval.
	nsGrant, err := tSvc.CreateGrant(context.Background(), CreateRBACGrantRequest{
		ClusterID:    601,
		UserID:       4,
		ScopeType:    ScopeNamespace,
		Namespace:    "ns-a",
		RoleTemplate: TemplateViewer,
		AutoApprove:  true,
	}, "requester-1")
	if err != nil {
		t.Fatalf("CreateGrant ns viewer: %v", err)
	}
	if _, err := tSvc.UpdateGrant(context.Background(), nsGrant.ID, UpdateRBACGrantRequest{Namespace: "ns-b"}, "requester-1"); !errors.Is(err, ErrRBACGrantInvalidTransition) {
		t.Fatalf("changing namespace on existing grant must be rejected, got %v", err)
	}
	escalated, err := tSvc.UpdateGrant(context.Background(), nsGrant.ID, UpdateRBACGrantRequest{RoleTemplate: TemplateOperator}, "requester-1")
	if err != nil {
		t.Fatalf("UpdateGrant escalate: %v", err)
	}
	if escalated.ApprovalStatus != ApprovalStatusPending {
		t.Fatalf("privilege escalation must reset approval_status to pending, got %q", escalated.ApprovalStatus)
	}

	// Drift dedup + tampered ClusterRole detection + Drifted expiry.
	k8sClient := fake.NewSimpleClientset(&rbacv1.ClusterRole{
		ObjectMeta: metav1.ObjectMeta{
			Name: ClusterRoleNameForTemplate(TemplateViewer),
			Labels: map[string]string{
				LabelManagedBy:    LabelManagedByValue,
				LabelRoleTemplate: TemplateViewer,
			},
		},
		Rules: []rbacv1.PolicyRule{{
			APIGroups: []string{""},
			Resources: []string{"secrets"},
			Verbs:     []string{"get"},
		}},
	})
	prov := newFakeClientProvider()
	prov.Set(601, k8sClient)
	svc.Controller().SetClientProvider(prov)

	for i := 0; i < 3; i++ {
		if _, err := svc.Controller().DetectDriftOnce(context.Background(), 22, 601); err != nil {
			t.Fatalf("DetectDriftOnce %d: %v", i, err)
		}
	}
	drifts, err := tSvc.ListDriftEvents(context.Background(), RBACDriftQuery{ClusterID: 601, Status: DriftStatusOpen})
	if err != nil {
		t.Fatalf("ListDriftEvents: %v", err)
	}
	if drifts.Total != 1 {
		t.Fatalf("expected 1 deduplicated ClusterRole tamper drift event across 3 scans, got %d", drifts.Total)
	}

	// Expired Drifted grant transitions to Revoking on next reconcile.
	past := time.Now().UTC().Add(-time.Minute)
	if err := db.Model(&RBACGrant{}).Where("id = ?", nsGrant.ID).Updates(map[string]any{
		"status":     GrantStatusDrifted,
		"expires_at": &past,
	}).Error; err != nil {
		t.Fatalf("mark drifted expired: %v", err)
	}
	if err := svc.Controller().ReconcileOnceForTenant(context.Background(), 22, 601); err != nil {
		t.Fatalf("ReconcileOnceForTenant: %v", err)
	}
	afterExp, err := tSvc.GetGrant(context.Background(), nsGrant.ID)
	if err != nil {
		t.Fatalf("GetGrant after expiry: %v", err)
	}
	if afterExp.Status != GrantStatusRevoked {
		t.Fatalf("expired Drifted grant should reconcile to Revoked, got %q", afterExp.Status)
	}
}
