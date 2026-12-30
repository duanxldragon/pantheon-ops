package bizscope

import (
	"context"
	"strings"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantfixture"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

func TestActiveEnvironmentReaderAndSelectionBoundaries(t *testing.T) {
	fixture := tenantfixture.Open(t)
	svc := NewService(fixture.DB)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate bizscope schema: %v", err)
	}
	ctx := context.Background()
	allScope := &common.DataScopeReq{Mode: common.DataScopeModeAll, IsAdmin: true}

	ownerA := svc.WithTenantContext(fixture.TenantA)
	ownerB := svc.WithTenantContext(fixture.TenantB)

	mustScope := func(s *Service, code string, dataScope *common.DataScopeReq) *BizScopeListResp {
		row, err := s.Create(&CreateBizScopeRequest{Code: code, Name: code, Environment: "prod", Status: "active"}, dataScope)
		if err != nil {
			t.Fatalf("create scope %s: %v", code, err)
		}
		return row
	}
	mustEnv := func(s *Service, scopeID uint64, code, status string) *EnvironmentListResp {
		row, err := s.CreateEnvironment(scopeID, &CreateEnvironmentRequest{Code: code, Name: code, EnvType: "test", Status: status})
		if err != nil {
			t.Fatalf("create env %s: %v", code, err)
		}
		return row
	}

	scopeA1 := mustScope(ownerA, "reader-scope-a1", allScope)
	scopeA2 := mustScope(ownerA, "reader-scope-a2", allScope)
	scopeB1 := mustScope(ownerB, "reader-scope-b1", allScope)
	envActive := mustEnv(ownerA, scopeA1.ID, "stg01", activeStatus)
	envInactive := mustEnv(ownerA, scopeA1.ID, "off01", "inactive")
	envOfOtherScope := mustEnv(ownerA, scopeA2.ID, "stg02", activeStatus)
	envOfTenantB := mustEnv(ownerB, scopeB1.ID, "stg01", activeStatus)

	// Explicitly assign parent depts to verify data scope on parent applies to environment reads.
	if err := fixture.DB.Model(&BizScope{}).Where("id = ?", scopeA1.ID).Update("dept_id", 101).Error; err != nil {
		t.Fatal(err)
	}
	if err := fixture.DB.Model(&BizScope{}).Where("id = ?", scopeA2.ID).Update("dept_id", 202).Error; err != nil {
		t.Fatal(err)
	}
	dept101Scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 101}

	// 1. Authorized active environment is readable and listed with stable IDs.
	ref, err := ownerA.GetActiveEnvironment(ctx, scopeA1.ID, envActive.ID, dept101Scope)
	if err != nil || ref.ID != envActive.ID || ref.BusinessScopeID != scopeA1.ID || ref.Status != activeStatus {
		t.Fatalf("authorized active env read failed: ref=%+v err=%v", ref, err)
	}
	list, err := ownerA.ListActiveEnvironments(ctx, scopeA1.ID, dept101Scope)
	if err != nil || len(list) != 1 || list[0].ID != envActive.ID {
		t.Fatalf("ListActiveEnvironments must return only active envs: list=%+v err=%v", list, err)
	}

	// 2. Negative cases: inactive env, mismatched project, cross-tenant env, data-scope-denied parent.
	if _, err := ownerA.GetActiveEnvironment(ctx, scopeA1.ID, envInactive.ID, dept101Scope); err == nil {
		t.Fatal("inactive environment must be rejected")
	}
	if _, err := ownerA.GetActiveEnvironment(ctx, scopeA1.ID, envOfOtherScope.ID, dept101Scope); err == nil {
		t.Fatal("environment belonging to another project must be rejected under mismatched businessScopeId")
	}
	// Even with full data scope, cross-tenant guessed IDs must fail.
	if _, err := ownerA.GetActiveEnvironment(ctx, scopeB1.ID, envOfTenantB.ID, allScope); err == nil {
		t.Fatal("cross-tenant scope+env must be rejected")
	}
	// Foreign scope ID from another project while env belongs to caller scope (reverse mismatch).
	if _, err := ownerA.GetActiveEnvironment(ctx, scopeA2.ID, envActive.ID, allScope); err == nil {
		t.Fatal("reverse project mismatch must be rejected")
	}
	if _, err := ownerA.GetActiveEnvironment(ctx, scopeA1.ID, envActive.ID, &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 202}); err == nil {
		t.Fatal("parent project outside caller data scope must be rejected")
	}
	// Disabled parent scope rejects even an otherwise active environment.
	disabledParent := mustScope(ownerA, "reader-scope-disabled", allScope)
	envUnderDisabled := mustEnv(ownerA, disabledParent.ID, "stg03", activeStatus)
	if err := fixture.DB.Model(&BizScope{}).Where("id = ?", disabledParent.ID).Update("status", "inactive").Error; err != nil {
		t.Fatal(err)
	}
	if _, err := ownerA.GetActiveEnvironment(ctx, disabledParent.ID, envUnderDisabled.ID, allScope); err == nil {
		t.Fatal("inactive parent project must cause environment rejection")
	}
	if _, err := ownerA.ListActiveEnvironments(ctx, disabledParent.ID, allScope); err == nil {
		t.Fatal("ListActiveEnvironments on inactive parent project must be rejected")
	}

	// 3. Ambiguous code across two visible active scopes is refused; narrowing data scope resolves it unambiguously.
	sharedEnvA1 := mustEnv(ownerA, scopeA1.ID, "sharedcode", activeStatus)
	sharedEnvA2 := mustEnv(ownerA, scopeA2.ID, "sharedcode", activeStatus)
	if _, err := ownerA.ResolveActiveEnvironmentByCode(ctx, "sharedcode", allScope); err == nil || !strings.Contains(err.Error(), envAmbiguousKey) {
		t.Fatalf("ambiguous cross-project code must return %s, got %v", envAmbiguousKey, err)
	}
	uniqueByDept, err := ownerA.ResolveActiveEnvironmentByCode(ctx, "sharedcode", &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 202})
	if err != nil || uniqueByDept.ID != sharedEnvA2.ID {
		t.Fatalf("data-scope narrowed code lookup should uniquely resolve scopeA2 env: ref=%+v err=%v (other=%d)", uniqueByDept, err, sharedEnvA1.ID)
	}
	// Tenant A never resolves Tenant B's same code; code only present in Tenant B is notFound.
	if _, err := ownerA.ResolveActiveEnvironmentByCode(ctx, "tenantbonly", allScope); err == nil {
		t.Fatal("nonexistent code must return notFound")
	}
	if _, err := ownerB.ResolveActiveEnvironmentByCode(ctx, "sharedcode", allScope); err == nil || !strings.Contains(err.Error(), envAmbiguousKey) && !strings.Contains(err.Error(), envNotFoundKey) {
		t.Fatalf("tenant B sharedcode lookup must not return tenant A env: %v", err)
	}

	// 4. Selection helper returns stable environmentId fields and enforces exact environmentId + code match.
	items, err := ownerA.SelectEnvironments(ctx, scopeA1.ID, 0, "", dept101Scope)
	if err != nil || len(items) != 2 {
		t.Fatalf("SelectEnvironments expected 2 active items for scopeA1: items=%+v err=%v", items, err)
	}
	for _, it := range items {
		if it.EnvironmentID == 0 || it.BusinessScopeID != scopeA1.ID || it.Status != activeStatus {
			t.Fatalf("invalid selection item: %+v", it)
		}
	}
	one, err := ownerA.SelectEnvironments(ctx, scopeA1.ID, envActive.ID, "stg01", dept101Scope)
	if err != nil || len(one) != 1 || one[0].EnvironmentID != envActive.ID {
		t.Fatalf("SelectEnvironments exact envId+code failed: %+v err=%v", one, err)
	}
	if _, err := ownerA.SelectEnvironments(ctx, scopeA1.ID, envActive.ID, "wrongcode", dept101Scope); err == nil {
		t.Fatal("environmentId + mismatched code pair must be rejected")
	}
	if _, err := ownerA.SelectEnvironments(ctx, scopeA1.ID, envInactive.ID, "", dept101Scope); err == nil {
		t.Fatal("SelectEnvironments with inactive environmentId must be rejected")
	}

	var _ bizcap.EnvironmentReader = ownerA
}
