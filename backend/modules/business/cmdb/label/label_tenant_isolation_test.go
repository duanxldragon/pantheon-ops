package label

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

func multiTenantContext(tenantID uint64) *tenant.Context {
	return &tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

func compatTenantContext() *tenant.Context {
	return &tenant.Context{TenantID: tenant.PlatformGlobalTenantID, Mode: tenant.ModeCompat, ResolvedBy: tenant.ResolvedByCompatFallback}
}

func fetchLabelRow(t *testing.T, db *gorm.DB, id uint64) LabelSchema {
	t.Helper()
	var row LabelSchema
	if err := db.First(&row, id).Error; err != nil {
		t.Fatalf("load label schema %d: %v", id, err)
	}
	return row
}

func TestLabelSchemaTenantIsolationAcrossListGetUpdateDeleteExportAndImport(t *testing.T) {
	db := setupTestDB(t)
	tenantOne := NewLabelService(db).WithTenantContext(multiTenantContext(11))
	tenantTwo := NewLabelService(db).WithTenantContext(multiTenantContext(22))

	// Label keys are tenant-local: the same key may exist once per tenant, and
	// one tenant must not read or mutate the other's schema.
	first, err := tenantOne.Create(CreateLabelSchemaRequest{Key: "env", Name: "Environment", Category: "base", ValueMode: "free"})
	if err != nil {
		t.Fatalf("tenant one create: %v", err)
	}
	second, err := tenantTwo.Create(CreateLabelSchemaRequest{Key: "env", Name: "Environment", Category: "base", ValueMode: "free"})
	if err != nil {
		t.Fatalf("tenant two create with the same key: %v", err)
	}
	if row := fetchLabelRow(t, db, first.ID); row.TenantID != 11 {
		t.Fatalf("tenant one ownership not stamped: %d", row.TenantID)
	}
	if row := fetchLabelRow(t, db, second.ID); row.TenantID != 22 {
		t.Fatalf("tenant two ownership not stamped: %d", row.TenantID)
	}

	oneList, err := tenantOne.List(LabelSchemaQuery{})
	if err != nil {
		t.Fatalf("tenant one list: %v", err)
	}
	twoList, err := tenantTwo.List(LabelSchemaQuery{})
	if err != nil {
		t.Fatalf("tenant two list: %v", err)
	}
	if oneList.Total != 1 || oneList.Items[0].ID != first.ID || twoList.Total != 1 || twoList.Items[0].ID != second.ID {
		t.Fatalf("label lists leaked across tenants: %+v %+v", oneList.Items, twoList.Items)
	}

	oneOptions, err := tenantOne.ListOptions(LabelSchemaQuery{})
	if err != nil {
		t.Fatalf("tenant one options: %v", err)
	}
	if len(oneOptions) != 1 || oneOptions[0].ID != first.ID {
		t.Fatalf("label options leaked across tenants: %+v", oneOptions)
	}

	name := "renamed"
	if _, err := tenantOne.Update(second.ID, UpdateLabelSchemaRequest{Name: &name}); err == nil {
		t.Fatal("cross-tenant label update was allowed")
	}
	if err := tenantOne.Delete(second.ID); err == nil {
		t.Fatal("cross-tenant label delete was allowed")
	}
	if row := fetchLabelRow(t, db, second.ID); row.Name != "Environment" {
		t.Fatalf("tenant two label changed after cross-tenant writes: %q", row.Name)
	}

	file, err := tenantTwo.Export(LabelSchemaQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant two export: %v", err)
	}
	if len(file.Rows) != 1 {
		t.Fatalf("label export leaked across tenants: %+v", file.Rows)
	}

	// Import creates rows for the importing tenant, without seeing the other's
	// same-key row (otherwise it would update a foreign schema).
	result, err := tenantTwo.Import([][]string{
		{"key", "name", "category", "valueMode"},
		{"region", "Region", "base", "free"},
	}, "2")
	if err != nil {
		t.Fatalf("tenant two import: %v", err)
	}
	if !result.Applied || result.Created != 1 {
		t.Fatalf("unexpected import result: %+v", result)
	}
	var imported LabelSchema
	if err := db.Where("`key` = ? AND tenant_id = ?", "region", 22).First(&imported).Error; err != nil {
		t.Fatalf("load imported label: %v", err)
	}
	if imported.TenantID != 22 {
		t.Fatalf("imported label ownership: %d", imported.TenantID)
	}

	// Importing the other tenant's existing key adds a row for this tenant
	// instead of updating the foreign one.
	crossResult, err := tenantTwo.Import([][]string{
		{"key", "name", "category", "valueMode"},
		{"env", "Environment 2", "base", "free"},
	}, "2")
	if err != nil {
		t.Fatalf("tenant two cross-key import: %v", err)
	}
	if !crossResult.Applied || crossResult.Updated != 1 || crossResult.Created != 0 {
		t.Fatalf("unexpected cross-key import result: %+v", crossResult)
	}
	if row := fetchLabelRow(t, db, first.ID); row.Name != "Environment" {
		t.Fatalf("foreign label schema was updated by import: %q", row.Name)
	}
}

func TestLabelSchemaCompatModeKeepsTenantZeroPopulation(t *testing.T) {
	db := setupTestDB(t)
	compat := NewLabelService(db).WithTenantContext(compatTenantContext())
	multi := NewLabelService(db).WithTenantContext(multiTenantContext(33))

	compatLabel, err := compat.Create(CreateLabelSchemaRequest{Key: "env", Name: "Environment", Category: "base", ValueMode: "free"})
	if err != nil {
		t.Fatalf("compat create: %v", err)
	}
	if row := fetchLabelRow(t, db, compatLabel.ID); row.TenantID != 0 {
		t.Fatalf("compat ownership must stay 0: %d", row.TenantID)
	}
	if _, err := multi.Create(CreateLabelSchemaRequest{Key: "env", Name: "Environment", Category: "base", ValueMode: "free"}); err != nil {
		t.Fatalf("multi create: %v", err)
	}

	list, err := compat.List(LabelSchemaQuery{})
	if err != nil {
		t.Fatalf("compat list: %v", err)
	}
	if list.Total != 1 || list.Items[0].ID != compatLabel.ID {
		t.Fatalf("compat list leaked multi rows: %+v", list.Items)
	}
	file, err := compat.Export(LabelSchemaQuery{}, nil)
	if err != nil {
		t.Fatalf("compat export: %v", err)
	}
	if len(file.Rows) != 1 {
		t.Fatalf("compat export leaked multi rows: %+v", file.Rows)
	}
}
