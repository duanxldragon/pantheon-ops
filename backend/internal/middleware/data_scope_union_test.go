package middleware

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

func TestResolveCombinedCustomDeptIDsUnionsCustomAndDeptRoles(t *testing.T) {
	policies := []SystemRoleDataScope{
		{RoleKey: "custom_role", Mode: common.DataScopeModeCustom, DeptIDs: "10,20"},
		{RoleKey: "dept_role", Mode: common.DataScopeModeDept},
	}

	got := resolveCombinedCustomDeptIDs(nil, 15, policies)
	if len(got) != 3 || got[0] != 10 || got[1] != 15 || got[2] != 20 {
		t.Fatalf("expected union [10 15 20], got %v", got)
	}
}

func TestApplyRoleDataScopePolicyEmptyRolesFailsClosedToSelf(t *testing.T) {
	scope := &common.DataScopeReq{
		UserID:   99,
		RoleKeys: nil,
		Mode:     common.DataScopeModeAll,
	}
	failed := applyRoleDataScopePolicy(nil, scope, 0)
	if failed {
		t.Fatalf("empty role list should fail-closed to self, not 500 error")
	}
	if scope.Mode != common.DataScopeModeSelf {
		t.Fatalf("expected DataScopeModeSelf, got %q", scope.Mode)
	}
}

func TestAllTenantLocalRolesDoesNotBypassMixedRoles(t *testing.T) {
	if !allTenantLocalRoles([]string{"tenant_member"}) {
		t.Fatalf("pure tenant_member should be recognized as all tenant local")
	}
	if allTenantLocalRoles([]string{"tenant_member", "dept_limited"}) {
		t.Fatalf("mixed tenant_member + custom role must not bypass DataScope")
	}
	if allTenantLocalRoles(nil) {
		t.Fatalf("empty roles must not bypass DataScope")
	}
}
