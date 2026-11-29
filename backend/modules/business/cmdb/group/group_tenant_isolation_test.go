package group

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

func multiTenant(tenantID uint64) *tenant.Context {
	return &tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

func TestGroupTenantIsolationAcrossListGetUpdateDeleteAndImport(t *testing.T) {
	db := setupTestDB(t)
	tenantOne := NewGroupService(db).WithTenantContext(multiTenant(11))
	tenantTwo := NewGroupService(db).WithTenantContext(multiTenant(22))

	first, err := tenantOne.Create(CreateGroupRequest{Name: "shared-name", Conditions: ConditionExpression{Operator: "AND", Rules: []ConditionRule{{Key: "env", Op: "eq", Val: "production"}}}}, nil)
	if err != nil {
		t.Fatal(err)
	}
	second, err := tenantTwo.Create(CreateGroupRequest{Name: "shared-name", Conditions: ConditionExpression{Operator: "AND", Rules: []ConditionRule{{Key: "env", Op: "eq", Val: "production"}}}}, nil)
	if err != nil {
		t.Fatal(err)
	}
	firstRow, secondRow := fetchGroup(t, db, first.ID), fetchGroup(t, db, second.ID)
	if firstRow.TenantID != 11 || secondRow.TenantID != 22 {
		t.Fatalf("tenant ownership not stamped: %d %d", firstRow.TenantID, secondRow.TenantID)
	}

	oneItems, err := tenantOne.List(nil)
	if err != nil {
		t.Fatal(err)
	}
	twoItems, err := tenantTwo.List(nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(oneItems) != 1 || oneItems[0].ID != first.ID || len(twoItems) != 1 || twoItems[0].ID != second.ID {
		t.Fatalf("group lists leaked across tenants: %+v %+v", oneItems, twoItems)
	}

	if _, err := tenantOne.GetByID(second.ID, nil); err == nil {
		t.Fatal("cross-tenant group read was allowed")
	}
	name := "renamed"
	if _, err := tenantOne.Update(second.ID, UpdateGroupRequest{Name: &name}, nil); err == nil {
		t.Fatal("cross-tenant group update was allowed")
	}
	if err := tenantOne.Delete(second.ID); err == nil {
		t.Fatal("cross-tenant group delete was allowed")
	}
	if _, _, err := tenantOne.GetMembers(second.ID, nil); err == nil {
		t.Fatal("cross-tenant membership read was allowed")
	}

	// Import must only see and become the importing tenant's rows.
	result, err := tenantTwo.Import([][]string{
		{"name", "parentName", "conditions", "description"},
		{"imported", "shared-name", "[]", "two-owned"},
	}, "owner-22")
	if err != nil {
		t.Fatal(err)
	}
	if result.Created != 1 {
		t.Fatalf("import result: %+v", result)
	}
	var imported Group
	if err := db.Where("name = ?", "imported").First(&imported).Error; err != nil {
		t.Fatal(err)
	}
	if imported.TenantID != 22 || imported.ParentID != second.ID {
		t.Fatalf("import crossed tenant boundary: %+v", imported)
	}
	if imported.ParentID == first.ID {
		t.Fatal("import resolved the same-named group of another tenant")
	}
}

func fetchGroup(t *testing.T, db *gorm.DB, id uint64) Group {
	t.Helper()
	var row Group
	if err := db.Unscoped().First(&row, id).Error; err != nil {
		t.Fatal(err)
	}
	return row
}
