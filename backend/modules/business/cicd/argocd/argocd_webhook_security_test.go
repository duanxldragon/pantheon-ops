package argocd

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func webhookTestAuthentication(source, secret, body string) (string, string) {
	switch source {
	case sourceGitLab:
		return "X-Gitlab-Token", secret
	case sourceArgoCD:
		return "Authorization", "Bearer " + secret
	default:
		mac := hmac.New(sha256.New, []byte(secret))
		_, _ = mac.Write([]byte(body))
		digest := hex.EncodeToString(mac.Sum(nil))
		if source == sourceGitea {
			return "X-Gitea-Signature", digest
		}
		return "X-Hub-Signature-256", "sha256=" + digest
	}
}

func verifyProviderWebhookAuthentication(t *testing.T, source, envName, body string) {
	t.Helper()
	handler := &WebhookHandler{}
	t.Setenv(envName, "current-test-secret")
	for _, tc := range []struct {
		name   string
		secret string
		valid  bool
	}{
		{"valid", "current-test-secret", true},
		{"wrong", "wrong-test-secret", false},
		{"rotated", "previous-test-secret", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/webhook", strings.NewReader(body))
			header, value := webhookTestAuthentication(source, tc.secret, body)
			req.Header.Set(header, value)
			err := handler.verifySignature(req, []byte(body), source)
			if (err == nil) != tc.valid {
				t.Fatalf("accepted=%v, want %v", err == nil, tc.valid)
			}
		})
	}
	assertProviderWebhookEdgeRejections(t, handler, source, envName, body)
}

func assertProviderWebhookEdgeRejections(t *testing.T, handler *WebhookHandler, source, envName, body string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/webhook", strings.NewReader(body))
	if err := handler.verifySignature(req, []byte(body), source); err == nil {
		t.Fatal("missing authentication accepted")
	}
	header, value := webhookTestAuthentication(source, "current-test-secret", body)
	req.Header.Set(header, value)
	if source == sourceGitHub || source == sourceGitea {
		if err := handler.verifySignature(req, []byte(body+" "), source); err == nil {
			t.Fatal("modified signed body accepted")
		}
	}
	t.Setenv(envName, "")
	if err := handler.verifySignature(req, []byte(body), source); err == nil {
		t.Fatal("unconfigured verification accepted")
	}
}

func TestWebhookAuthenticationFailsClosed(t *testing.T) {
	const body = `{"ref":"refs/heads/main"}`
	for _, provider := range []struct {
		source string
		env    string
	}{
		{sourceGitHub, githubSignEnv},
		{sourceGitLab, gitlabSignEnv},
		{sourceGitea, giteaSignEnv},
		{sourceArgoCD, argocdSignEnv},
	} {
		t.Run(provider.source, func(t *testing.T) {
			verifyProviderWebhookAuthentication(t, provider.source, provider.env, body)
		})
	}
	req := httptest.NewRequest(http.MethodPost, "/webhook", nil)
	if err := (&WebhookHandler{}).verifySignature(req, nil, "unknown"); err == nil {
		t.Fatal("unsupported provider accepted")
	}
}

type webhookProviderRejectSetup struct {
	name, env, source, header string
	handle                    http.HandlerFunc
}

type webhookRejectTestCase struct {
	name, method, body, auth string
	status                   int
}

func TestWebhookHandlersRejectBeforeDatabaseAccess(t *testing.T) {
	// The legacy-receipt gate in front of these handlers is covered by
	// TestArgoCDTenantWebhookProcessing; admit compat here so the request
	// reaches the signature and body layers this test is about. No database is
	// attached on purpose: every case below must be refused before one is needed.
	handler := &WebhookHandler{modeReader: argoCDTestMode{mode: tenant.ModeCompat}}
	cases := []webhookRejectTestCase{
		{"method", http.MethodGet, `{}`, "", http.StatusMethodNotAllowed},
		{"unsigned", http.MethodPost, `{}`, "", http.StatusUnauthorized},
		{"wrong", http.MethodPost, `{}`, "wrong-test-secret", http.StatusUnauthorized},
		{"old-token", http.MethodPost, `{}`, "previous-test-secret", http.StatusUnauthorized},
		{"oversized", http.MethodPost, strings.Repeat("x", maxWebhookBodyBytes+1), "handler-test-secret", http.StatusRequestEntityTooLarge},
		{"malformed", http.MethodPost, `{`, "handler-test-secret", http.StatusBadRequest},
	}
	for _, provider := range []webhookProviderRejectSetup{
		{"github", githubSignEnv, sourceGitHub, "X-GitHub-Event", handler.HandleGitWebhook},
		{"gitlab", gitlabSignEnv, sourceGitLab, "X-Gitlab-Event", handler.HandleGitWebhook},
		{"gitea", giteaSignEnv, sourceGitea, "X-Gitea-Event", handler.HandleGitWebhook},
		{"argocd", argocdSignEnv, sourceArgoCD, "", handler.HandleArgoCDWebhook},
	} {
		t.Run(provider.name, func(t *testing.T) {
			assertWebhookProviderRejections(t, provider, cases)
		})
	}
}

func assertWebhookProviderRejections(t *testing.T, provider webhookProviderRejectSetup, cases []webhookRejectTestCase) {
	t.Helper()
	t.Setenv(provider.env, "handler-test-secret")
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assertSingleWebhookRejection(t, provider, tc)
		})
	}
}

func assertSingleWebhookRejection(t *testing.T, provider webhookProviderRejectSetup, tc webhookRejectTestCase) {
	t.Helper()
	req := httptest.NewRequest(tc.method, "/webhook", strings.NewReader(tc.body))
	req.ContentLength = -1
	if provider.header != "" {
		req.Header.Set(provider.header, "push")
	}
	if tc.auth != "" {
		header, value := webhookTestAuthentication(provider.source, tc.auth, tc.body)
		req.Header.Set(header, value)
	}
	response := httptest.NewRecorder()
	provider.handle(response, req)
	if response.Code != tc.status {
		t.Fatalf("status=%d, want %d", response.Code, tc.status)
	}
}

type failingWebhookBody struct{ closed bool }

func (*failingWebhookBody) Read([]byte) (int, error) { return 0, errors.New("read failure") }
func (b *failingWebhookBody) Close() error           { b.closed = true; return nil }

func TestReadWebhookBodyLimitAndReadFailure(t *testing.T) {
	t.Run("at-limit", func(t *testing.T) {
		body := strings.Repeat("x", maxWebhookBodyBytes)
		req := httptest.NewRequest(http.MethodPost, "/webhook", strings.NewReader(body))
		got, ok := readWebhookBody(httptest.NewRecorder(), req)
		if !ok || string(got) != body {
			t.Fatal("body at size limit was rejected or changed")
		}
	})
	t.Run("read-failure", func(t *testing.T) {
		body := &failingWebhookBody{}
		req := httptest.NewRequest(http.MethodPost, "/webhook", nil)
		req.Body = body
		response := httptest.NewRecorder()
		if _, ok := readWebhookBody(response, req); ok || response.Code != http.StatusBadRequest || !body.closed {
			t.Fatalf("read failure: status=%d closed=%v", response.Code, body.closed)
		}
	})
	t.Run("oversized-close", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/webhook", io.NopCloser(strings.NewReader(strings.Repeat("x", maxWebhookBodyBytes+1))))
		response := httptest.NewRecorder()
		if _, ok := readWebhookBody(response, req); ok || response.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("oversized body status=%d", response.Code)
		}
	})
}

func TestProcessArgoCDEventRefusesSameTenantCrossServerName(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&ArgoCDApplication{}, &WebhookEvent{}); err != nil {
		t.Fatal(err)
	}
	apps := []ArgoCDApplication{
		{Name: "same-name", TenantID: 11, ServerID: 1, SyncStatus: AppStatusUnknown, HealthStatus: HealthUnknown},
		{Name: "same-name", TenantID: 11, ServerID: 2, SyncStatus: AppStatusUnknown, HealthStatus: HealthUnknown},
	}
	if err := db.Create(&apps).Error; err != nil {
		t.Fatal(err)
	}
	event := WebhookEvent{Source: sourceArgoCD, Repository: "same-name", EventType: "app-sync",
		Payload: `{"status":{"sync":{"status":"Synced"},"health":{"status":"Healthy"}}}`}
	if err := db.Create(&event).Error; err != nil {
		t.Fatal(err)
	}
	(&WebhookHandler{db: db}).processArgoCDEvent(&event)
	for _, app := range apps {
		var stored ArgoCDApplication
		if err := db.First(&stored, app.ID).Error; err != nil {
			t.Fatal(err)
		}
		if stored.SyncStatus != AppStatusUnknown || stored.HealthStatus != HealthUnknown {
			t.Fatalf("ambiguous event changed application %d", app.ID)
		}
	}
	var stored WebhookEvent
	if err := db.First(&stored, event.ID).Error; err != nil {
		t.Fatal(err)
	}
	if stored.Processed || stored.TenantID != 0 {
		t.Fatal("ambiguous event was marked processed or assigned a tenant")
	}
}
