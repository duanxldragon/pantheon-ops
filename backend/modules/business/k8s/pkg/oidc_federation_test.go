package pkg

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOIDCSubjectMatchesImpersonationSubject100Percent(t *testing.T) {
	if got, want := OIDCSubject(7, 123), FormatImpersonationSubject(7, 123); got != want || got != "pantheon:t7:u123" {
		t.Fatalf("OIDCSubject mismatch: got %q, want %q", got, want)
	}
	groups := OIDCGroups(7)
	if len(groups) != 1 || groups[0] != FormatImpersonationTenantGroup(7) || groups[0] != "pantheon:t7" {
		t.Fatalf("OIDCGroups mismatch: %v", groups)
	}
	if sub := OIDCSubClaimForAPIServer(7, 123, DefaultOIDCUsernamePrefix); sub != "t7:u123" {
		t.Fatalf("OIDCSubClaimForAPIServer = %q, want t7:u123", sub)
	}
}

func TestProbeOIDCCompatibility(t *testing.T) {
	var srvURL string
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/.well-known/openid-configuration" {
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"issuer":                 srvURL,
			"authorization_endpoint": srvURL + "/authorize",
			"token_endpoint":         srvURL + "/oauth/token",
			"jwks_uri":               srvURL + "/.well-known/jwks.json",
			"revocation_endpoint":    srvURL + "/oauth/revoke",
			"scopes_supported":       []string{"openid", "profile", "groups"},
		})
	}))
	defer srv.Close()
	srvURL = srv.URL

	cfg := TenantOIDCConfig{
		TenantID:        3,
		ClusterID:       12,
		IssuerURL:       srvURL,
		ClientID:        "pantheon-k8s-kubectl",
		UsernamePrefix:  DefaultOIDCUsernamePrefix,
		GroupsClaim:     DefaultOIDCGroupsClaim,
		TokenTTLSeconds: 3600,
		Enabled:         true,
	}

	res, err := ProbeOIDCCompatibility(context.Background(), cfg, "https://k8s.internal:6443", &OIDCProbeOptions{
		HTTPClient: srv.Client(),
	})
	if err != nil {
		t.Fatalf("ProbeOIDCCompatibility failed: %v", err)
	}
	if !res.Reachable || !res.APIServerCompatible {
		t.Fatalf("expected reachable and compatible OIDC probe, got %+v", res)
	}
	if res.JWKSURI != srvURL+"/.well-known/jwks.json" {
		t.Fatalf("unexpected jwks_uri: %q", res.JWKSURI)
	}

	// Non-HTTPS API server produces compatibility warning.
	resHTTP, err := ProbeOIDCCompatibility(context.Background(), cfg, "http://insecure.local:6443", &OIDCProbeOptions{
		HTTPClient: srv.Client(),
	})
	if err != nil {
		t.Fatalf("ProbeOIDCCompatibility with http apiserver error: %v", err)
	}
	if resHTTP.APIServerCompatible || len(resHTTP.Warnings) == 0 {
		t.Fatalf("expected non-HTTPS apiserver to be marked incompatible, got %+v", resHTTP)
	}
}

func TestGenerateOIDCKubeconfigContainsNoProxyCredentials(t *testing.T) {
	caData := base64.StdEncoding.EncodeToString([]byte("-----BEGIN CERTIFICATE-----\nFAKE\n-----END CERTIFICATE-----"))
	yamlOut, summary, err := GenerateOIDCKubeconfig(KubeconfigOIDCRequest{
		ClusterName:  "prod-cn-east",
		APIServerURL: "https://k8s.prod.internal:6443",
		CADataBase64: caData,
		Namespace:    "payments",
		TenantID:     11,
		UserID:       205,
		Username:     "zhangsan",
		Config: TenantOIDCConfig{
			TenantID:        11,
			ClusterID:       4,
			IssuerURL:       "https://idp.corp.internal",
			ClientID:        "pantheon-kubectl",
			UsernamePrefix:  DefaultOIDCUsernamePrefix,
			GroupsClaim:     DefaultOIDCGroupsClaim,
			TokenTTLSeconds: 1800,
			Enabled:         true,
		},
	})
	if err != nil {
		t.Fatalf("GenerateOIDCKubeconfig failed: %v", err)
	}
	if summary.ExpectedK8sUser != "pantheon:t11:u205" || summary.ExpectedSubClaim != "t11:u205" {
		t.Fatalf("unexpected OIDC summary: %+v", summary)
	}
	if !strings.Contains(yamlOut, "oidc-login") || !strings.Contains(yamlOut, "--oidc-issuer-url=https://idp.corp.internal") {
		t.Fatalf("generated kubeconfig missing oidc-login exec config:\n%s", yamlOut)
	}
	// Must NEVER contain static proxy tokens or private keys!
	for _, forbidden := range []string{"token:", "client-certificate-data:", "client-key-data:", "password:", "pantheon-ops-proxy"} {
		if strings.Contains(yamlOut, forbidden) {
			t.Fatalf("OIDC kubeconfig leaked forbidden credential material %q:\n%s", forbidden, yamlOut)
		}
	}

	// Rejects non-HTTPS issuer or out-of-range TTL.
	_, _, err = GenerateOIDCKubeconfig(KubeconfigOIDCRequest{
		ClusterName:  "prod",
		APIServerURL: "https://k8s.prod.internal:6443",
		TenantID:     1,
		UserID:       1,
		Config: TenantOIDCConfig{
			IssuerURL:       "http://insecure-idp.local",
			ClientID:        "cli",
			TokenTTLSeconds: 3600,
		},
	})
	if !errors.Is(err, ErrOIDCConfigInvalid) {
		t.Fatalf("expected ErrOIDCConfigInvalid for http issuer, got %v", err)
	}
}

func TestRevokeOIDCToken(t *testing.T) {
	var revokedToken string
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseForm(); err == nil {
			revokedToken = r.FormValue("token")
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	cfg := TenantOIDCConfig{
		IssuerURL:          srv.URL,
		ClientID:           "pantheon-kubectl",
		RevocationEndpoint: srv.URL + "/revoke",
		TokenTTLSeconds:    3600,
	}
	if err := RevokeOIDCToken(context.Background(), cfg, "refresh-token-xyz", &OIDCProbeOptions{HTTPClient: srv.Client()}); err != nil {
		t.Fatalf("RevokeOIDCToken failed: %v", err)
	}
	if revokedToken != "refresh-token-xyz" {
		t.Fatalf("revokedToken = %q, want refresh-token-xyz", revokedToken)
	}
}
