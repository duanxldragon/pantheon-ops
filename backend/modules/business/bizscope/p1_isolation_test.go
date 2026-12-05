package bizscope

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

func TestBizScopeImportDataScopeHelpers(t *testing.T) {
	deptScope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}
	if !bizScopeVisibleInDataScope(&BizScope{DeptID: 10}, deptScope) {
		t.Fatal("same department scope should be visible")
	}
	if bizScopeVisibleInDataScope(&BizScope{DeptID: 20}, deptScope) {
		t.Fatal("foreign department scope must not be visible")
	}
	deptID, err := resolveImportDeptID(deptScope)
	if err != nil || deptID != 10 {
		t.Fatalf("resolveImportDeptID(dept 10) = %d, %v", deptID, err)
	}

	selfScope := &common.DataScopeReq{Mode: common.DataScopeModeSelf, UserID: 5}
	if bizScopeVisibleInDataScope(&BizScope{DeptID: 10}, selfScope) {
		t.Fatal("self-only scope must not overwrite department scope")
	}
	if _, err := resolveImportDeptID(selfScope); err == nil {
		t.Fatal("self-only scope with no dept must be denied for import create")
	}
}
