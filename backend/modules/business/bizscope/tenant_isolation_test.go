package bizscope

import (
	"context"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantfixture"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

// emptyScopeHostReader stands in for CMDB in this test: the assertion is about
// tenant ownership of scope rows, not about host counts.
type emptyScopeHostReader struct{}

func (emptyScopeHostReader) GetByIDs(context.Context, bizcap.HostIDsQuery) (bizcap.HostPage, error) {
	return bizcap.HostPage{}, nil
}

func (emptyScopeHostReader) ListByBusinessScope(context.Context, bizcap.HostScopeQuery) (bizcap.HostPage, error) {
	return bizcap.HostPage{}, nil
}

func (emptyScopeHostReader) ListAvailable(context.Context, bizcap.AvailableHostQuery) (bizcap.HostPage, error) {
	return bizcap.HostPage{}, nil
}

func (emptyScopeHostReader) HasBusinessScopeReferences(context.Context, uint64) (bool, error) {
	return false, nil
}

// TestBizScopeTenantCannotReadOrWriteAnotherTenant is the acceptance test for
// this module's tenant enforcement: a scope created inside tenant A is invisible
// to tenant B, and every guessed-id read, update, and delete is refused. The
// same test pins the compat behaviour, because compat rows are the tenant_id=0
// population and must neither see nor be seen by multi-era rows.
// Environment definitions feed service-instance creation through
// ActiveEnvironmentCodes, so the same tenant wall must hold for that read:
// tenant B never sees tenant A's codes, even when it guesses the scope id.
func TestEnvironmentCodesStayInsideTenant(t *testing.T) {
	fixture := tenantfixture.Open(t)
	svc := NewService(fixture.DB, ServiceDependencies{
		HostReader:       emptyScopeHostReader{},
		OwnershipCommand: testCMDBOwnershipCommand{},
	})
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate bizscope schema: %v", err)
	}
	scope := &common.DataScopeReq{Mode: common.DataScopeModeAll}
	ownerA := svc.WithTenantContext(fixture.TenantA)
	createdA, err := ownerA.Create(&CreateBizScopeRequest{
		Code: "env-owned-by-a", Name: "Env Owned by A", Environment: "prod", Status: "active",
	}, scope)
	if err != nil {
		t.Fatalf("tenant A creates scope: %v", err)
	}
	if _, err := ownerA.CreateEnvironment(createdA.ID, &CreateEnvironmentRequest{
		Code: "staging", Name: "Staging", EnvType: "test", Status: "active",
	}); err != nil {
		t.Fatalf("tenant A creates environment: %v", err)
	}
	codes, defined, err := ownerA.EnvironmentCodes(context.Background(), createdA.ID)
	if err != nil {
		t.Fatalf("tenant A reads its codes: %v", err)
	}
	if !defined || len(codes) != 1 || codes[0] != "staging" {
		t.Fatalf("tenant A codes = %v defined=%v, want [staging] defined=true", codes, defined)
	}

	tenantB := svc.WithTenantContext(fixture.TenantB)
	codes, defined, err = tenantB.EnvironmentCodes(context.Background(), createdA.ID)
	if err != nil {
		t.Fatalf("tenant B reads A's scope codes: %v", err)
	}
	if defined || len(codes) != 0 {
		t.Fatalf("tenant B sees tenant A's environment codes: %v defined=%v", codes, defined)
	}
}

func TestBizScopeTenantCannotReadOrWriteAnotherTenant(t *testing.T) {
	fixture := tenantfixture.Open(t)
	svc := NewService(fixture.DB, ServiceDependencies{
		HostReader:       emptyScopeHostReader{},
		OwnershipCommand: testCMDBOwnershipCommand{},
	})
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate bizscope schema: %v", err)
	}
	scope := &common.DataScopeReq{Mode: common.DataScopeModeAll}

	ownerA := svc.WithTenantContext(fixture.TenantA)
	createdA, err := ownerA.Create(&CreateBizScopeRequest{
		Code: "owned-by-a", Name: "Owned by A", Environment: "prod", Status: "active",
	}, scope)
	if err != nil {
		t.Fatalf("tenant A creates scope: %v", err)
	}
	var row BizScope
	if err := fixture.DB.First(&row, createdA.ID).Error; err != nil {
		t.Fatalf("read row: %v", err)
	}
	if row.TenantID != fixture.TenantA.TenantID {
		t.Fatalf("row tenant_id = %d, want %d", row.TenantID, fixture.TenantA.TenantID)
	}

	tenantB := svc.WithTenantContext(fixture.TenantB)
	page, err := tenantB.List(&BizScopeListQuery{}, scope)
	if err != nil {
		t.Fatalf("tenant B lists scopes: %v", err)
	}
	if page.Total != 0 || len(page.Items) != 0 {
		t.Fatalf("tenant B sees %d scopes owned by tenant A", page.Total)
	}
	if _, err := tenantB.Get(createdA.ID, scope); err == nil {
		t.Fatal("tenant B read tenant A's scope by id")
	}
	newName := "hijacked-by-b"
	if _, err := tenantB.Update(createdA.ID, &UpdateBizScopeRequest{Name: &newName}, scope); err == nil {
		t.Fatal("tenant B updated tenant A's scope by id")
	}
	if err := tenantB.Delete(createdA.ID, scope); err == nil {
		t.Fatal("tenant B deleted tenant A's scope by id")
	}

	// No cross-tenant side effect: tenant A still owns an unchanged row.
	detail, err := ownerA.Get(createdA.ID, scope)
	if err != nil {
		t.Fatalf("tenant A reads its own scope after B's attempts: %v", err)
	}
	if detail.Name != "Owned by A" {
		t.Fatalf("tenant A scope name = %q after B's update attempt", detail.Name)
	}

	// The same code is free in another tenant because the natural key is
	// tenant-first, not global.
	if _, err := tenantB.Create(&CreateBizScopeRequest{
		Code: "owned-by-a", Name: "Owned by B", Environment: "prod", Status: "active",
	}, scope); err != nil {
		t.Fatalf("tenant B reuses the code in its own tenant: %v", err)
	}

	// Compat mode is unchanged: compat rows are tenant_id=0 and neither see nor
	// are seen by multi-era rows.
	compat := svc.WithTenantContext(fixture.Compat)
	legacy, err := compat.Create(&CreateBizScopeRequest{
		Code: "legacy-scope", Name: "Legacy", Environment: "dev", Status: "active",
	}, scope)
	if err != nil {
		t.Fatalf("compat creates scope: %v", err)
	}
	var legacyRow BizScope
	if err := fixture.DB.First(&legacyRow, legacy.ID).Error; err != nil {
		t.Fatalf("read compat row: %v", err)
	}
	if legacyRow.TenantID != 0 {
		t.Fatalf("compat row tenant_id = %d, want 0", legacyRow.TenantID)
	}
	compatPage, err := compat.List(&BizScopeListQuery{}, scope)
	if err != nil {
		t.Fatalf("compat lists scopes: %v", err)
	}
	if compatPage.Total != 1 {
		t.Fatalf("compat sees %d scopes, want only its own single row", compatPage.Total)
	}
	if _, err := ownerA.Get(legacy.ID, scope); err == nil {
		t.Fatal("tenant A read the compat (tenant 0) scope")
	}
}
