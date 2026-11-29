package host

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

func fetchHostRow(t *testing.T, db *gorm.DB, id uint64) Host {
	t.Helper()
	var row Host
	if err := db.First(&row, id).Error; err != nil {
		t.Fatalf("load host %d: %v", id, err)
	}
	return row
}

func TestHostTenantIsolationAcrossListGetUpdateDeleteExportAndImport(t *testing.T) {
	db := setupTestDB(t)
	tenantOne := NewHostService(db).WithTenantContext(multiTenantContext(11))
	tenantTwo := NewHostService(db).WithTenantContext(multiTenantContext(22))

	// The same address is a per-tenant asset: two tenants may both own it and
	// neither lookup may see the other's row.
	first, err := tenantOne.Create(CreateHostRequest{Hostname: "shared-host", IP: "192.0.2.11", OS: "linux", SSHPort: 22}, "1")
	if err != nil {
		t.Fatalf("tenant one create: %v", err)
	}
	second, err := tenantTwo.Create(CreateHostRequest{Hostname: "shared-host", IP: "192.0.2.11", OS: "linux", SSHPort: 22}, "2")
	if err != nil {
		t.Fatalf("tenant two create with the same ip: %v", err)
	}
	if row := fetchHostRow(t, db, first.ID); row.TenantID != 11 {
		t.Fatalf("tenant one ownership not stamped: %d", row.TenantID)
	}
	if row := fetchHostRow(t, db, second.ID); row.TenantID != 22 {
		t.Fatalf("tenant two ownership not stamped: %d", row.TenantID)
	}

	oneList, err := tenantOne.List(HostListQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant one list: %v", err)
	}
	twoList, err := tenantTwo.List(HostListQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant two list: %v", err)
	}
	if oneList.Total != 1 || oneList.Items[0].ID != first.ID || twoList.Total != 1 || twoList.Items[0].ID != second.ID {
		t.Fatalf("host lists leaked across tenants: %+v %+v", oneList.Items, twoList.Items)
	}

	if _, err := tenantOne.GetByID(second.ID, nil); err == nil {
		t.Fatal("cross-tenant host read was allowed")
	}
	hostname := "renamed"
	if _, err := tenantOne.Update(second.ID, UpdateHostRequest{Hostname: &hostname}, "1", nil); err == nil {
		t.Fatal("cross-tenant host update was allowed")
	}
	if err := tenantOne.UpdateStatus(second.ID, hostStatusOffline, nil); err == nil {
		t.Fatal("cross-tenant host status update was allowed")
	}
	if _, err := tenantOne.TransitionState(second.ID, HostStateTransitionRequest{Action: HostTransitionMaintenance}, "1", nil); err == nil {
		t.Fatal("cross-tenant host state transition was allowed")
	}
	if err := tenantOne.Delete(second.ID, nil); err == nil {
		t.Fatal("cross-tenant host delete was allowed")
	}
	if row := fetchHostRow(t, db, second.ID); row.Hostname != "shared-host" {
		t.Fatalf("tenant two host changed after cross-tenant writes: %q", row.Hostname)
	}

	// Export must not leak the other tenant's rows.
	file, err := tenantTwo.Export(HostListQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant two export: %v", err)
	}
	if len(file.Rows) != 1 || file.Rows[0][0] != "shared-host" {
		t.Fatalf("host export leaked across tenants: %+v", file.Rows)
	}

	// Import creates rows for the importing tenant, without seeing the other's.
	result, err := tenantTwo.Import([][]string{
		{"hostname", "ip", "os"},
		{"imported-host", "192.0.2.22", "linux"},
	}, nil, "2")
	if err != nil {
		t.Fatalf("tenant two import: %v", err)
	}
	if !result.Applied || result.Created != 1 {
		t.Fatalf("unexpected import result: %+v", result)
	}
	var imported Host
	if err := db.Where("ip = ?", "192.0.2.22").First(&imported).Error; err != nil {
		t.Fatalf("load imported host: %v", err)
	}
	if imported.TenantID != 22 {
		t.Fatalf("imported host ownership: %d", imported.TenantID)
	}
}

func TestHostCompatModeKeepsTenantZeroPopulation(t *testing.T) {
	db := setupTestDB(t)
	compat := NewHostService(db).WithTenantContext(compatTenantContext())
	multi := NewHostService(db).WithTenantContext(multiTenantContext(33))

	compatHost, err := compat.Create(CreateHostRequest{Hostname: "compat-host", IP: "192.0.2.31", OS: "linux", SSHPort: 22}, "1")
	if err != nil {
		t.Fatalf("compat create: %v", err)
	}
	if row := fetchHostRow(t, db, compatHost.ID); row.TenantID != 0 {
		t.Fatalf("compat ownership must stay 0: %d", row.TenantID)
	}
	if _, err := multi.Create(CreateHostRequest{Hostname: "tenant-host", IP: "192.0.2.32", OS: "linux", SSHPort: 22}, "2"); err != nil {
		t.Fatalf("multi create: %v", err)
	}

	list, err := compat.List(HostListQuery{}, nil)
	if err != nil {
		t.Fatalf("compat list: %v", err)
	}
	if list.Total != 1 || list.Items[0].ID != compatHost.ID {
		t.Fatalf("compat list leaked multi rows: %+v", list.Items)
	}
	file, err := compat.Export(HostListQuery{}, nil)
	if err != nil {
		t.Fatalf("compat export: %v", err)
	}
	if len(file.Rows) != 1 {
		t.Fatalf("compat export leaked multi rows: %+v", file.Rows)
	}
	if len(file.Headers) == 0 {
		t.Fatalf("unexpected empty export headers")
	}
}
