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

const testDeepeningRepoURL = "https://git.example.com/org/repo.git"

type deepeningRemoteMock struct {
	server       *httptest.Server
	repoCreates  atomic.Int32
	repoUpdates  atomic.Int32
	repoDeletes  atomic.Int32
	appUpdates   atomic.Int32
	refreshes    atomic.Int32
	lastSyncBody map[string]interface{}
}

func newDeepeningRemoteMock(t *testing.T) *deepeningRemoteMock {
	t.Helper()
	mock := &deepeningRemoteMock{}
	mock.server = httptest.NewServer(http.HandlerFunc(mock.handle))
	t.Cleanup(mock.server.Close)
	return mock
}

func (m *deepeningRemoteMock) handle(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	if strings.HasPrefix(r.URL.Path, "/api/v1/repositories") {
		m.handleRepository(w, r)
		return
	}
	m.handleApplication(w, r)
}

func (m *deepeningRemoteMock) handleRepository(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodPost:
		m.repoCreates.Add(1)
		w.WriteHeader(http.StatusOK)
	case http.MethodPut:
		m.repoUpdates.Add(1)
		w.WriteHeader(http.StatusOK)
	case http.MethodDelete:
		m.repoDeletes.Add(1)
		w.WriteHeader(http.StatusOK)
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func (m *deepeningRemoteMock) handleApplication(w http.ResponseWriter, r *http.Request) {
	switch r.Method + " " + r.URL.Path {
	case "POST /api/v1/applications":
		w.WriteHeader(http.StatusOK)
	case "PUT /api/v1/applications/demo-app":
		m.appUpdates.Add(1)
		w.WriteHeader(http.StatusOK)
	case "POST /api/v1/applications/demo-app/sync":
		_ = json.NewDecoder(r.Body).Decode(&m.lastSyncBody)
		w.WriteHeader(http.StatusOK)
	case "GET /api/v1/applications/demo-app/resource-tree":
		_, _ = w.Write([]byte(`{"nodes":[{"kind":"Deployment","name":"web","health":{"status":"Healthy"}}]}`))
	case "GET /api/v1/applications/demo-app/managed-resources":
		_, _ = w.Write([]byte(`{"items":[{"group":"apps","version":"v1","kind":"Deployment","namespace":"prod","name":"web","liveState":"{\"spec\":{\"replicas\":1}}","targetState":"{\"spec\":{\"replicas\":2}}"}]}`))
	case "GET /api/v1/applications/demo-app":
		if r.URL.Query().Get("refresh") != "" {
			m.refreshes.Add(1)
		}
		_, _ = w.Write([]byte(`{"status":{"sync":{"status":"Synced","revision":"abc123"},"health":{"status":"Healthy"}}}`))
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func TestArgoCDDeepeningTreeDiffSyncOptionsRepoAndWebhook(t *testing.T) {
	t.Setenv(encryptionKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv(argocdSignEnv, "super-secret-hmac")

	mock := newDeepeningRemoteMock(t)

	db := testmysql.Open(t)
	svc := NewArgoCDService(db).WithTenantContext(context.Background(), &tenant.Context{TenantID: 5, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	svc.newClient = func(string, string, string) (*ArgoCDClient, error) {
		return &ArgoCDClient{endpoint: mock.server.URL, httpClient: mock.server.Client()}, nil
	}

	srv, err := svc.AddServer(AddServerRequest{Name: "argocd-1", Endpoint: mock.server.URL, AuthToken: "tok"}, "admin")
	if err != nil {
		t.Fatalf("add server: %v", err)
	}

	assertDeepeningRepoCRUD(t, svc, srv.ID, mock)
	appID := createAndVerifyDeepeningApp(t, svc, srv.ID, mock)
	assertDeepeningSyncAndWebhook(t, svc, appID, mock)
}

func assertDeepeningRepoCRUD(t *testing.T, svc *ArgoCDService, serverID uint64, mock *deepeningRemoteMock) {
	t.Helper()
	repo, err := svc.AddRepository(AddRepositoryRequest{
		ServerID: serverID, RepoURL: testDeepeningRepoURL, Name: "repo", Type: "git",
	}, "admin")
	if err != nil || mock.repoCreates.Load() != 1 {
		t.Fatalf("add repo failed: %v (count=%d)", err, mock.repoCreates.Load())
	}
	if err := svc.UpdateRepository(repo.ID, AddRepositoryRequest{
		ServerID: serverID, RepoURL: testDeepeningRepoURL, Name: "repo-v2", Type: "git",
	}); err != nil || mock.repoUpdates.Load() != 1 {
		t.Fatalf("update repo failed: %v (count=%d)", err, mock.repoUpdates.Load())
	}
	if err := svc.DeleteRepository(repo.ID); err != nil || mock.repoDeletes.Load() != 1 {
		t.Fatalf("delete repo failed: %v (count=%d)", err, mock.repoDeletes.Load())
	}
}

func createAndVerifyDeepeningApp(t *testing.T, svc *ArgoCDService, serverID uint64, mock *deepeningRemoteMock) uint64 {
	t.Helper()
	app, err := svc.CreateApplication(CreateApplicationRequest{
		ServerID: serverID, Name: "demo-app", SourceRepoURL: testDeepeningRepoURL, SourceTargetRev: "main", DestinationNS: "prod",
	}, "admin")
	if err != nil {
		t.Fatalf("create app: %v", err)
	}
	if err := svc.UpdateApplication(app.ID, UpdateApplicationRequest{SourceTargetRev: "release-1"}); err != nil || mock.appUpdates.Load() != 1 {
		t.Fatalf("update app failed: %v (count=%d)", err, mock.appUpdates.Load())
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
	return app.ID
}

func assertDeepeningSyncAndWebhook(t *testing.T, svc *ArgoCDService, appID uint64, mock *deepeningRemoteMock) {
	t.Helper()
	if _, err := svc.SyncApplicationWithOptions(appID, SyncOptions{Revision: "v1.2.3", Prune: true, DryRun: true}); err != nil {
		t.Fatalf("sync with options: %v", err)
	}
	if mock.lastSyncBody["prune"] != true || mock.lastSyncBody["dryRun"] != true || mock.lastSyncBody["revision"] != "v1.2.3" {
		t.Fatalf("sync options not forwarded: %+v", mock.lastSyncBody)
	}

	status, err := svc.GetSyncStatus(appID)
	if err != nil || status.SyncStatus != "Synced" || status.HealthStatus != "Healthy" {
		t.Fatalf("sync status: %+v, err=%v", status, err)
	}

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
	if err != nil || refreshed != 1 || mock.refreshes.Load() != 1 {
		t.Fatalf("webhook refresh failed: refreshed=%d count=%d err=%v", refreshed, mock.refreshes.Load(), err)
	}
}
