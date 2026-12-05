package argocd

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestArgoCDDeepeningTreeDiffSyncOptionsRepoAndWebhook(t *testing.T) {
	t.Setenv(encryptionKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv(argocdSignEnv, "super-secret-hmac")

	var repoCreateCount, repoUpdateCount, repoDeleteCount, appUpdateCount, refreshCount atomic.Int32
	var lastSyncBody map[string]interface{}

	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/repositories":
			repoCreateCount.Add(1)
			w.WriteHeader(http.StatusOK)
		case r.Method == http.MethodPut && strings.HasPrefix(r.URL.Path, "/api/v1/repositories/"):
			repoUpdateCount.Add(1)
			w.WriteHeader(http.StatusOK)
		case r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/api/v1/repositories/"):
			repoDeleteCount.Add(1)
			w.WriteHeader(http.StatusOK)
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/applications":
			w.WriteHeader(http.StatusOK)
		case r.Method == http.MethodPut && r.URL.Path == "/api/v1/applications/demo-app":
			appUpdateCount.Add(1)
			w.WriteHeader(http.StatusOK)
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/applications/demo-app/sync":
			_ = json.NewDecoder(r.Body).Decode(&lastSyncBody)
			w.WriteHeader(http.StatusOK)
		case r.Method == http.MethodGet && r.URL.Path == "/api/v1/applications/demo-app/resource-tree":
			_, _ = w.Write([]byte(`{"nodes":[{"kind":"Deployment","name":"web","health":{"status":"Healthy"}}]}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/v1/applications/demo-app/managed-resources":
			_, _ = w.Write([]byte(`{"items":[{"group":"apps","version":"v1","kind":"Deployment","namespace":"prod","name":"web","liveState":"{\"spec\":{\"replicas\":1}}","targetState":"{\"spec\":{\"replicas\":2}}"}]}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/v1/applications/demo-app":
			if r.URL.Query().Get("refresh") != "" {
				refreshCount.Add(1)
			}
			_, _ = w.Write([]byte(`{"status":{"sync":{"status":"Synced","revision":"abc123"},"health":{"status":"Healthy"}}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer remote.Close()

	db := testmysql.Open(t)
	svc := NewArgoCDService(db).WithTenantContext(context.Background(), &tenant.Context{TenantID: 5, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	svc.newClient = func(string, string, string) (*ArgoCDClient, error) {
		return &ArgoCDClient{endpoint: remote.URL, httpClient: remote.Client()}, nil
	}

	srv, err := svc.AddServer(AddServerRequest{Name: "argocd-1", Endpoint: remote.URL, AuthToken: "tok"}, "admin")
	if err != nil {
		t.Fatalf("add server: %v", err)
	}

	// Real Repository CRUD calls ArgoCD REST API.
	repo, err := svc.AddRepository(AddRepositoryRequest{
		ServerID: srv.ID, RepoURL: "https://git.example.com/org/repo.git", Name: "repo", Type: "git",
	}, "admin")
	if err != nil || repoCreateCount.Load() != 1 {
		t.Fatalf("add repo failed: %v (count=%d)", err, repoCreateCount.Load())
	}
	if err := svc.UpdateRepository(repo.ID, AddRepositoryRequest{
		ServerID: srv.ID, RepoURL: "https://git.example.com/org/repo.git", Name: "repo-v2", Type: "git",
	}); err != nil || repoUpdateCount.Load() != 1 {
		t.Fatalf("update repo failed: %v (count=%d)", err, repoUpdateCount.Load())
	}
	if err := svc.DeleteRepository(repo.ID); err != nil || repoDeleteCount.Load() != 1 {
		t.Fatalf("delete repo failed: %v (count=%d)", err, repoDeleteCount.Load())
	}

	// Real Application create, update, resource-tree, diff, sync options, sync status.
	app, err := svc.CreateApplication(CreateApplicationRequest{
		ServerID: srv.ID, Name: "demo-app", SourceRepoURL: "https://git.example.com/org/repo.git", SourceTargetRev: "main", DestinationNS: "prod",
	}, "admin")
	if err != nil {
		t.Fatalf("create app: %v", err)
	}
	if err := svc.UpdateApplication(app.ID, UpdateApplicationRequest{SourceTargetRev: "release-1"}); err != nil || appUpdateCount.Load() != 1 {
		t.Fatalf("update app failed: %v (count=%d)", err, appUpdateCount.Load())
	}

	tree, err := svc.GetResourceTree(app.ID)
	if err != nil {
		t.Fatalf("resource tree: %v", err)
	}
	if nodes, ok := tree["nodes"].([]interface{}); !ok || len(nodes) != 1 {
		t.Fatalf("unexpected tree: %+v", tree)
	}

	diff, err := svc.GetApplicationDiff(app.ID)
	if err != nil || len(diff.Items) != 1 || !diff.Items[0].Diffed {
		t.Fatalf("unexpected diff: %+v, err=%v", diff, err)
	}

	if _, err := svc.SyncApplicationWithOptions(app.ID, SyncOptions{Revision: "v1.2.3", Prune: true, DryRun: true}); err != nil {
		t.Fatalf("sync with options: %v", err)
	}
	if lastSyncBody["prune"] != true || lastSyncBody["dryRun"] != true || lastSyncBody["revision"] != "v1.2.3" {
		t.Fatalf("sync options not forwarded: %+v", lastSyncBody)
	}

	status, err := svc.GetSyncStatus(app.ID)
	if err != nil || status.SyncStatus != "Synced" || status.HealthStatus != "Healthy" {
		t.Fatalf("sync status: %+v, err=%v", status, err)
	}

	// Webhook HMAC verification and incremental refresh.
	payload := []byte(`{"application":{"metadata":{"name":"demo-app"}}}`)
	badHeaders := http.Header{}
	badHeaders.Set("X-ArgoCD-Signature-256", "sha256=deadbeef")
	if _, err := svc.ProcessWebhookAndRefresh(sourceArgoCD, badHeaders, payload); err == nil {
		t.Fatal("invalid HMAC signature should be rejected")
	}

	mac := hmac.New(sha256.New, []byte("super-secret-hmac"))
	_, _ = mac.Write(payload)
	goodHeaders := http.Header{}
	goodHeaders.Set("X-ArgoCD-Signature-256", "sha256="+hex.EncodeToString(mac.Sum(nil)))
	refreshed, err := svc.ProcessWebhookAndRefresh(sourceArgoCD, goodHeaders, payload)
	if err != nil || refreshed != 1 || refreshCount.Load() != 1 {
		t.Fatalf("webhook refresh failed: refreshed=%d count=%d err=%v", refreshed, refreshCount.Load(), err)
	}
}
