package pkg

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func TestImpersonationRejectsSpoofedHeaders(t *testing.T) {
	spoofCases := []http.Header{
		{"Impersonate-User": []string{"system:admin"}},
		{"Impersonate-Group": []string{"system:masters"}},
		{"Impersonate-Uid": []string{"0"}},
		{"Impersonate-Extra-Role": []string{"cluster-admin"}},
		{"X-Impersonate-User": []string{"pantheon:t1:u1"}},
	}
	for _, hdr := range spoofCases {
		_, err := DeriveImpersonationIdentity(10, 42, "alice", hdr)
		if !errors.Is(err, ErrImpersonationHeaderSpoofed) {
			t.Fatalf("expected ErrImpersonationHeaderSpoofed for headers %v, got %v", hdr, err)
		}
	}

	// Clean request headers succeed and derive canonical subject server-side.
	cleanHeaders := http.Header{"Authorization": []string{"Bearer token"}}
	id, err := DeriveImpersonationIdentity(10, 42, "alice", cleanHeaders)
	if err != nil {
		t.Fatalf("clean headers unexpectedly failed: %v", err)
	}
	subject, groups, err := id.Canonical()
	if err != nil {
		t.Fatalf("Canonical failed: %v", err)
	}
	if subject != "pantheon:t10:u42" {
		t.Fatalf("subject = %q, want pantheon:t10:u42", subject)
	}
	if len(groups) != 1 || groups[0] != "pantheon:t10" {
		t.Fatalf("groups = %v, want [pantheon:t10]", groups)
	}
}

func TestImpersonationRejectsPrivilegedGroupsAndZeroUser(t *testing.T) {
	if _, _, err := (ImpersonationIdentity{TenantID: 1, UserID: 0}).Canonical(); !errors.Is(err, ErrImpersonationIdentityInvalid) {
		t.Fatalf("zero userID must be rejected, got %v", err)
	}
	for _, badGroup := range []string{"system:masters", "system:nodes", "kubeadm:cluster-admins", "cluster-admin"} {
		_, _, err := (ImpersonationIdentity{
			TenantID: 1,
			UserID:   7,
			Groups:   []string{badGroup},
		}).Canonical()
		if !errors.Is(err, ErrImpersonationGroupForbidden) {
			t.Fatalf("group %q must be rejected, got %v", badGroup, err)
		}
	}
}

func TestKubeconfigRejectsEmbeddedImpersonation(t *testing.T) {
	kc := factoryKubeconfig("    token: proxy-token\n    as: system:admin\n    as-groups:\n      - system:masters\n")
	if _, err := RESTConfigFromKubeconfig(kc); !errors.Is(err, errKubeconfigInvalid) {
		t.Fatalf("embedded impersonation in kubeconfig must be rejected, got %v", err)
	}
}

func TestClientForIdentitySendsServerDerivedImpersonationHeadersAndIsolatesPool(t *testing.T) {
	var observedUser string
	var observedGroups []string
	var observedTenantExtra string
	var observedUserExtra string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		observedUser = r.Header.Get("Impersonate-User")
		observedGroups = r.Header.Values("Impersonate-Group")
		observedTenantExtra = r.Header.Get("Impersonate-Extra-Pantheon.tenant")
		observedUserExtra = r.Header.Get("Impersonate-Extra-Pantheon.user")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"kind":"NamespaceList","apiVersion":"v1","items":[]}`))
	}))
	defer srv.Close()

	kc := poolTestKubeconfig("proxy-sa-token")
	pool := NewClientPool(time.Minute)
	pool.SetDialOverride(func(ctx context.Context, network, _ string) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, network, srv.Listener.Addr().String())
	})
	pool.SetKubeconfigLoader(func(_ context.Context, clusterID uint64) (string, error) {
		if clusterID != 101 {
			return "", errors.New("cluster not found")
		}
		return kc, nil
	})

	idA := ImpersonationIdentity{TenantID: 5, UserID: 88, Username: "alice", Groups: []string{"pantheon:team-ops"}}
	idB := ImpersonationIdentity{TenantID: 5, UserID: 99, Username: "bob"}

	clientA, err := pool.ClientForIdentity(context.Background(), 101, idA)
	if err != nil {
		t.Fatalf("ClientForIdentity A: %v", err)
	}
	clientB, err := pool.ClientForIdentity(context.Background(), 101, idB)
	if err != nil {
		t.Fatalf("ClientForIdentity B: %v", err)
	}
	if clientA == clientB {
		t.Fatal("distinct users must never share a pooled impersonated clientset")
	}

	if _, err := clientA.CoreV1().Namespaces().List(context.Background(), metav1.ListOptions{}); err != nil {
		t.Fatalf("Namespaces().List via impersonated client failed: %v", err)
	}
	if observedUser != "pantheon:t5:u88" {
		t.Fatalf("Impersonate-User = %q, want pantheon:t5:u88", observedUser)
	}
	if len(observedGroups) != 2 || observedGroups[0] != "pantheon:t5" || observedGroups[1] != "pantheon:team-ops" {
		t.Fatalf("Impersonate-Group = %v, want [pantheon:t5 pantheon:team-ops]", observedGroups)
	}
	if observedTenantExtra != "5" || observedUserExtra != "88" {
		t.Fatalf("Impersonate-Extra tenant=%q user=%q, want 5/88", observedTenantExtra, observedUserExtra)
	}

	_, audit, err := pool.GetOrCreateForIdentity(101, kc, idA)
	if err != nil {
		t.Fatalf("GetOrCreateForIdentity: %v", err)
	}
	if audit.ProxyIdentity != "test" || audit.ImpersonatedSubject != "pantheon:t5:u88" || !strings.Contains(audit.ToAuditJSON(), "pantheon:t5:u88") {
		t.Fatalf("unexpected dual-identity audit: %+v", audit)
	}

	// Evict removes all impersonated clients for cluster 101.
	pool.Evict(101)
	if len(pool.clients) != 0 {
		t.Fatalf("expected pool empty after Evict, got %d", len(pool.clients))
	}
}
