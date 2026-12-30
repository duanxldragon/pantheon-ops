package applications

import (
	"testing"
)

// seedCatalogScope inserts one application/service/instance triple for a scope
// directly, so a test can own two scopes without the single-scope fake reader.
func seedCatalogScope(t *testing.T, manager *Manager, tenantID, scopeID uint64, code string) {
	t.Helper()
	app := Application{
		TenantID: tenantID, Code: code + "-app", Name: code + "-app",
		BusinessScopeID: scopeID, BusinessScopeName: code, DeptID: 7, Status: StatusActive,
	}
	if err := manager.db.Create(&app).Error; err != nil {
		t.Fatalf("seed application: %v", err)
	}
	svc := Service{
		TenantID: tenantID, ApplicationID: app.ID, Code: code + "-svc", Name: code + "-svc",
		RuntimeType: RuntimeTypeVM, Status: StatusActive,
	}
	if err := manager.db.Create(&svc).Error; err != nil {
		t.Fatalf("seed service: %v", err)
	}
	inst := ServiceInstance{
		TenantID: tenantID, ServiceID: svc.ID, Environment: "prod",
		TargetType: TargetTypeVM, HostID: 55, Status: InstanceStatusActive,
	}
	if err := manager.db.Create(&inst).Error; err != nil {
		t.Fatalf("seed instance: %v", err)
	}
}

// TestCatalogListsFilterByBusinessScope is the cross-module consistency anchor:
// the three catalog lists accept the same businessScopeId and return exactly
// the rows the scope detail counts, while tenant isolation still applies.
func TestCatalogListsFilterByBusinessScope(t *testing.T) {
	manager, fixture, scope := serviceTenantFixture(t)
	seedCatalogScope(t, manager, fixture.TenantA.TenantID, 10, "scope-a")
	seedCatalogScope(t, manager, fixture.TenantA.TenantID, 20, "scope-b")

	tenantA := manager.WithTenantContext(fixture.TenantA)
	assertCatalogScope := func(t *testing.T, owner *Manager, scopeID, want int64) {
		t.Helper()
		apps, err := owner.ListApplications(ApplicationQuery{BusinessScopeID: uint64(scopeID)}, scope)
		if err != nil {
			t.Fatalf("list applications for scope %d: %v", scopeID, err)
		}
		if apps.Total != want {
			t.Fatalf("scope %d applications = %d, want %d", scopeID, apps.Total, want)
		}
		services, err := owner.ListServices(ServiceQuery{BusinessScopeID: uint64(scopeID)}, scope)
		if err != nil {
			t.Fatalf("list services for scope %d: %v", scopeID, err)
		}
		if services.Total != want {
			t.Fatalf("scope %d services = %d, want %d", scopeID, services.Total, want)
		}
		instances, err := owner.ListInstances(InstanceQuery{BusinessScopeID: uint64(scopeID)}, scope)
		if err != nil {
			t.Fatalf("list instances for scope %d: %v", scopeID, err)
		}
		if instances.Total != want {
			t.Fatalf("scope %d instances = %d, want %d", scopeID, instances.Total, want)
		}
	}

	assertCatalogScope(t, tenantA, 10, 1)
	assertCatalogScope(t, tenantA, 20, 1)

	all, err := tenantA.ListApplications(ApplicationQuery{}, scope)
	if err != nil {
		t.Fatalf("list unfiltered applications: %v", err)
	}
	if all.Total != 2 {
		t.Fatalf("unfiltered applications = %d, want 2", all.Total)
	}

	// The filter narrows; it never widens. Tenant B asking for the same scope
	// ids must still see nothing.
	tenantB := manager.WithTenantContext(fixture.TenantB)
	assertCatalogScope(t, tenantB, 10, 0)
	assertCatalogScope(t, tenantB, 20, 0)
}

// TestCatalogScopeFilterKeepsEnvironmentNarrowing proves the environment filter
// is still applied together with the scope filter.
func TestCatalogScopeFilterKeepsEnvironmentNarrowing(t *testing.T) {
	manager, fixture, scope := serviceTenantFixture(t)
	seedCatalogScope(t, manager, fixture.TenantA.TenantID, 10, "scope-a")
	other := ServiceInstance{
		TenantID: fixture.TenantA.TenantID, ServiceID: 1, Environment: "dev",
		TargetType: TargetTypeVM, HostID: 55, Status: InstanceStatusActive,
	}
	if err := manager.db.Create(&other).Error; err != nil {
		t.Fatalf("seed dev instance: %v", err)
	}
	tenantA := manager.WithTenantContext(fixture.TenantA)
	prod, err := tenantA.ListInstances(InstanceQuery{BusinessScopeID: 10, Environment: "prod"}, scope)
	if err != nil {
		t.Fatalf("list scope+environment instances: %v", err)
	}
	if prod.Total != 1 {
		t.Fatalf("scope 10 prod instances = %d, want 1", prod.Total)
	}
	dev, err := tenantA.ListInstances(InstanceQuery{BusinessScopeID: 10, Environment: "dev"}, scope)
	if err != nil {
		t.Fatalf("list scope+dev instances: %v", err)
	}
	if dev.Total != 1 {
		t.Fatalf("scope 10 dev instances = %d, want 1", dev.Total)
	}
}
