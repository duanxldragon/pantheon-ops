package applications

import (
	"context"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantfixture"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

// serviceTenantFixture builds the manager on the shared two-tenant database so
// every module proves isolation the same way.
func serviceTenantFixture(t *testing.T) (*Manager, tenantfixture.Fixture, *common.DataScopeReq) {
	t.Helper()
	fixture := tenantfixture.Open(t)
	manager := NewManager(fixture.DB, Dependencies{
		BizScopeReader: fakeBizScopeReader{ref: bizcap.BizScopeRef{ID: 10, Code: "scope-a", Name: "Scope A", Status: StatusActive, DeptID: 7}},
		CMDBReader:     fakeHostReader{ref: bizcap.HostRef{ID: 55, BusinessScopeID: 10, DeptID: 7}},
		K8sReader:      fakeK8sReader{ref: bizcap.K8sTargetRef{ClusterID: 99, Namespace: "prod", WorkloadKind: "Deployment", WorkloadName: "api", BusinessScopeID: 10, DeptID: 7}},
	})
	if err := manager.Migrate(); err != nil {
		t.Fatalf("migrate service schema: %v", err)
	}
	manager.SetDeploymentReferenceReader(emptyTestDeploymentReferences{})
	return manager, fixture, &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 7}
}

// seedTenantCatalog creates one application, service, and instance as the given
// tenant and returns their ids.
func seedTenantCatalog(t *testing.T, manager *Manager, tc *tenant.Context, scope *common.DataScopeReq, code string) (uint64, uint64, uint64) {
	t.Helper()
	owner := manager.WithTenantContext(tc)
	app, err := owner.CreateApplication(CreateApplicationRequest{Code: code, Name: code, BusinessScopeID: 10}, "1", scope)
	if err != nil {
		t.Fatalf("create application: %v", err)
	}
	svc, err := owner.CreateService(CreateServiceRequest{ApplicationID: app.ID, Code: code, Name: code, RuntimeType: RuntimeTypeHybrid}, "1", scope)
	if err != nil {
		t.Fatalf("create service: %v", err)
	}
	instance, err := owner.CreateInstance(context.Background(), CreateInstanceRequest{ServiceID: svc.ID, Environment: "prod", TargetType: TargetTypeVM, HostID: 55}, "1", scope)
	if err != nil {
		t.Fatalf("create instance: %v", err)
	}
	return app.ID, svc.ID, instance.ID
}

// TestServiceTenantCannotReadOrWriteAnotherTenant is the acceptance test for the
// module's tenant enforcement: everything the other tenant owns is invisible,
// and a guessed id is refused on read, update, and delete.
func TestServiceTenantCannotReadOrWriteAnotherTenant(t *testing.T) {
	manager, fixture, scope := serviceTenantFixture(t)
	appID, svcID, instanceID := seedTenantCatalog(t, manager, fixture.TenantA, scope, "owned-by-a")
	tenantB := manager.WithTenantContext(fixture.TenantB)

	apps, err := tenantB.ListApplications(ApplicationQuery{}, scope)
	if err != nil {
		t.Fatalf("list applications as B: %v", err)
	}
	if apps.Total != 0 || len(apps.Items) != 0 {
		t.Fatalf("tenant B listed %d applications owned by tenant A", apps.Total)
	}
	services, err := tenantB.ListServices(ServiceQuery{}, scope)
	if err != nil {
		t.Fatalf("list services as B: %v", err)
	}
	if services.Total != 0 {
		t.Fatalf("tenant B listed %d services owned by tenant A", services.Total)
	}
	instances, err := tenantB.ListInstances(InstanceQuery{}, scope)
	if err != nil {
		t.Fatalf("list instances as B: %v", err)
	}
	if instances.Total != 0 {
		t.Fatalf("tenant B listed %d instances owned by tenant A", instances.Total)
	}

	// A guessed id must fail exactly like a missing row: not found, no leak of
	// existence and no partial write.
	if _, err := tenantB.GetApplication(context.Background(), appID, scope); err == nil || err.Error() != errApplicationNotFound {
		t.Fatalf("tenant B read tenant A's application: %v", err)
	}
	if _, err := tenantB.GetService(context.Background(), svcID, scope); err == nil || err.Error() != errServiceNotFound {
		t.Fatalf("tenant B read tenant A's service: %v", err)
	}
	if _, err := tenantB.GetInstance(context.Background(), instanceID, scope); err == nil || err.Error() != errInstanceNotFound {
		t.Fatalf("tenant B read tenant A's instance: %v", err)
	}
	name := "hijacked"
	if _, err := tenantB.UpdateApplication(appID, UpdateApplicationRequest{Name: &name}, "2", scope); err == nil {
		t.Fatal("tenant B updated tenant A's application")
	}
	if _, err := tenantB.UpdateService(svcID, UpdateServiceRequest{Name: &name}, "2", scope); err == nil {
		t.Fatal("tenant B updated tenant A's service")
	}
	if err := tenantB.DeleteInstance(instanceID, scope); err == nil {
		t.Fatal("tenant B deleted tenant A's instance")
	}
	if err := tenantB.DeleteApplication(appID, scope); err == nil {
		t.Fatal("tenant B deleted tenant A's application")
	}

	// Nothing changed for the owner.
	owner := manager.WithTenantContext(fixture.TenantA)
	app, err := owner.GetApplication(context.Background(), appID, scope)
	if err != nil {
		t.Fatalf("tenant A lost its own application: %v", err)
	}
	if app.Name != "owned-by-a" {
		t.Fatalf("tenant A's application was mutated to %q", app.Name)
	}
}

// TestServiceTenantWritesOwnRowsAndKeepsCodesPerTenant checks the write path: a
// new row belongs to the acting tenant (never the request body), and the code
// uniqueness check is per tenant rather than global.
func TestServiceTenantWritesOwnRowsAndKeepsCodesPerTenant(t *testing.T) {
	manager, fixture, scope := serviceTenantFixture(t)
	seedTenantCatalog(t, manager, fixture.TenantA, scope, "same-code")

	tenantA, tenantB := manager.WithTenantContext(fixture.TenantA), manager.WithTenantContext(fixture.TenantB)
	if _, err := tenantB.CreateApplication(CreateApplicationRequest{Code: "same-code", Name: "B", BusinessScopeID: 10}, "2", scope); err != nil {
		t.Fatalf("tenant B could not reuse a code its tenant does not own: %v", err)
	}

	var rows []Application
	if err := manager.db.Order("code").Find(&rows).Error; err != nil {
		t.Fatalf("read applications: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("expected one application per tenant, got %d", len(rows))
	}
	owners := map[uint64]bool{}
	for _, row := range rows {
		owners[row.TenantID] = true
	}
	if !owners[fixture.TenantA.TenantID] || !owners[fixture.TenantB.TenantID] {
		t.Fatalf("rows were not stamped with the acting tenant: %+v", rows)
	}

	// Each tenant still sees exactly its own row.
	for name, scoped := range map[string]*Manager{"A": tenantA, "B": tenantB} {
		list, err := scoped.ListApplications(ApplicationQuery{}, scope)
		if err != nil {
			t.Fatalf("list as %s: %v", name, err)
		}
		if list.Total != 1 {
			t.Fatalf("tenant %s sees %d applications, want 1", name, list.Total)
		}
	}
}

// TestServiceCompatModeIsUnchanged pins the compat contract: compat reads and
// writes tenant_id = 0, a multi-tenant subject never sees those rows, and the
// unfiltered platform caller still sees everything.
func TestServiceCompatModeIsUnchanged(t *testing.T) {
	manager, fixture, scope := serviceTenantFixture(t)
	compat := manager.WithTenantContext(fixture.Compat)
	if _, err := compat.CreateApplication(CreateApplicationRequest{Code: "legacy", Name: "Legacy", BusinessScopeID: 10}, "1", scope); err != nil {
		t.Fatalf("create compat application: %v", err)
	}
	var row Application
	if err := manager.db.Where("code = ?", "legacy").First(&row).Error; err != nil {
		t.Fatalf("read compat application: %v", err)
	}
	if row.TenantID != 0 {
		t.Fatalf("compat write stamped tenant %d instead of platform 0", row.TenantID)
	}

	list, err := compat.ListApplications(ApplicationQuery{}, scope)
	if err != nil {
		t.Fatalf("list as compat: %v", err)
	}
	if list.Total != 1 {
		t.Fatalf("compat sees %d applications, want its own 1", list.Total)
	}
	multi, err := manager.WithTenantContext(fixture.TenantA).ListApplications(ApplicationQuery{}, scope)
	if err != nil {
		t.Fatalf("list as tenant A: %v", err)
	}
	if multi.Total != 0 {
		t.Fatalf("a multi-tenant subject saw %d compat rows", multi.Total)
	}
	// Platform-internal callers keep the unfiltered service they had before.
	unfiltered, err := manager.ListApplications(ApplicationQuery{}, scope)
	if err != nil {
		t.Fatalf("list unfiltered: %v", err)
	}
	if unfiltered.Total != 1 {
		t.Fatalf("unfiltered caller sees %d applications, want 1", unfiltered.Total)
	}
}

// TestServiceInstanceSummaryStaysInsideTenant guards the counting path, which
// walks application -> service -> instance through subqueries.
func TestServiceInstanceSummaryStaysInsideTenant(t *testing.T) {
	manager, fixture, scope := serviceTenantFixture(t)
	seedTenantCatalog(t, manager, fixture.TenantA, scope, "counted")

	tenantB, err := manager.WithTenantContext(fixture.TenantB).ScopeSummary(context.Background(), 10, scope)
	if err != nil {
		t.Fatalf("summary as B: %v", err)
	}
	if tenantB.Applications != 0 || tenantB.Services != 0 || tenantB.Instances != 0 {
		t.Fatalf("tenant B counted tenant A's catalog: %+v", tenantB)
	}
	tenantA, err := manager.WithTenantContext(fixture.TenantA).ScopeSummary(context.Background(), 10, scope)
	if err != nil {
		t.Fatalf("summary as A: %v", err)
	}
	if tenantA.Applications != 1 || tenantA.Services != 1 || tenantA.Instances != 1 {
		t.Fatalf("tenant A lost its own counts: %+v", tenantA)
	}
}
