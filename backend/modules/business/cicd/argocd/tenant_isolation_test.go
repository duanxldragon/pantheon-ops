package argocd

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func multiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader}
}

// TestArgoCDTenantIsolation covers T14's dual-tenant contract for the CICD
// extension: servers may reuse a natural name per tenant, list/get/update stay
// inside the caller's tenant, and the sync history inherits the application's
// owning tenant even when a webhook-style caller has no request tenant.
func TestArgoCDTenantIsolation(t *testing.T) {
	t.Setenv(encryptionKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&ArgoCDServer{}, &ArgoCDRepository{}, &ArgoCDApplication{}, &ArgoCDSyncHistory{}); err != nil {
		t.Fatal(err)
	}

	svcA := NewArgoCDService(db).WithTenantContext(context.Background(), multiTenant(11))
	svcB := NewArgoCDService(db).WithTenantContext(context.Background(), multiTenant(22))

	serverA, err := svcA.AddServer(AddServerRequest{Name: "shared", Endpoint: "https://argocd.a.test", AuthToken: "token-a"}, "a")
	if err != nil {
		t.Fatalf("tenant 11 server: %v", err)
	}
	serverB, err := svcB.AddServer(AddServerRequest{Name: "shared", Endpoint: "https://argocd.b.test", AuthToken: "token-b"}, "b")
	if err != nil {
		t.Fatalf("tenant 22 reusing the same server name: %v", err)
	}
	if _, err := svcB.GetServer(serverA.ID); err == nil {
		t.Fatal("tenant 22 read tenant 11 server")
	}

	// A cross-tenant application create is refused before any remote call: the
	// scoped server lookup cannot see tenant 11's endpoint.
	if _, err := svcB.CreateApplication(CreateApplicationRequest{
		ServerID: serverA.ID, Name: "cross", SourceRepoURL: "https://git.test/app", SourceTargetRev: "main",
	}, "b"); err == nil {
		t.Fatal("tenant 22 created an application on tenant 11 server")
	}
	appA := ArgoCDApplication{
		TenantID: 11, ServerID: serverA.ID, Name: "app", SourceRepoURL: "https://git.test/app",
		SourceTargetRev: "main", Status: AppStatusUnknown, SyncStatus: AppStatusUnknown, HealthStatus: HealthUnknown,
	}
	if err := db.Create(&appA).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := svcB.GetApplication(appA.ID); err == nil {
		t.Fatal("tenant 22 read tenant 11 application")
	}
	if apps, err := svcB.ListApplications(serverB.ID); err != nil || len(apps.Items) != 0 {
		t.Fatalf("tenant 22 application list = %+v, %v", apps, err)
	}

	var storedServer ArgoCDServer
	if err := db.First(&storedServer, serverB.ID).Error; err != nil {
		t.Fatal(err)
	}
	if storedServer.TenantID != 22 {
		t.Fatalf("server tenant_id = %d, want 22", storedServer.TenantID)
	}
	var storedApp ArgoCDApplication
	if err := db.First(&storedApp, appA.ID).Error; err != nil {
		t.Fatal(err)
	}
	if storedApp.TenantID != 11 {
		t.Fatalf("application tenant_id = %d, want 11", storedApp.TenantID)
	}

	// Simulate the webhook path: the receiver has no request tenant, so it
	// passes the owner it resolved for the delivery. The service must act on
	// that owner's application and the history row must carry the app tenant.
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer remote.Close()
	webhookSync := NewArgoCDService(db)
	webhookSync.newClient = func(string, string, string) (*ArgoCDClient, error) {
		return &ArgoCDClient{endpoint: remote.URL, httpClient: remote.Client()}, nil
	}
	// The same call without an owner must not reach a tenant-owned row.
	if _, err := webhookSync.SyncApplication(appA.ID, "main"); err == nil {
		t.Fatal("unowned webhook sync reached a tenant-owned application")
	}
	history, err := webhookSync.syncApplicationForOwner(appA.TenantID, appA.ID, "main")
	if err != nil {
		t.Fatalf("webhook sync: %v", err)
	}
	var storedHistory ArgoCDSyncHistory
	if err := db.First(&storedHistory, history.ID).Error; err != nil {
		t.Fatal(err)
	}
	if storedHistory.TenantID != 11 || storedHistory.ApplicationID != appA.ID {
		t.Fatalf("sync history tenant/app = %d/%d, want 11/%d", storedHistory.TenantID, storedHistory.ApplicationID, appA.ID)
	}
}
