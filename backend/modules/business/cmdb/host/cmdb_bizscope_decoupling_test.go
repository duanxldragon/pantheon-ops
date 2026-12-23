package host

import (
	"strings"
	"testing"
)

const integrationDisabledKey = "business.module_governance.integration_disabled"

// Scenario 2/3: CMDB core works without BizScope; ownership writes return a
// stable integration_disabled error and historical scope values are preserved.
func TestHostCoreWorksWithoutBizScope(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)

	created, err := svc.Create(CreateHostRequest{Hostname: "core-host", IP: "10.10.0.1", OS: "linux", SSHPort: 22}, "1")
	if err != nil {
		t.Fatalf("create core host without BizScope: %v", err)
	}
	if created.Status != HostLifecyclePending || created.BusinessScopeID != 0 {
		t.Fatalf("unexpected unassigned host: %+v", created)
	}
	if _, err := svc.GetByID(created.ID, nil); err != nil {
		t.Fatalf("get host without BizScope: %v", err)
	}
	owner := "ops"
	updated, err := svc.Update(created.ID, UpdateHostRequest{Owner: &owner}, "2", nil)
	if err != nil || updated.Owner != "ops" {
		t.Fatalf("update host without BizScope: %+v err=%v", updated, err)
	}

	// Explicit ownership write requires the optional integration.
	scopeID := uint64(7)
	_, err = svc.Create(CreateHostRequest{Hostname: "scoped", IP: "10.10.0.2", OS: "linux", BusinessScopeID: scopeID}, "1")
	if err == nil || !strings.Contains(err.Error(), integrationDisabledKey) {
		t.Fatalf("create with business scope must return integration_disabled, got %v", err)
	}
	if _, err := svc.Update(created.ID, UpdateHostRequest{BusinessScopeID: &scopeID}, "2", nil); err == nil || err.Error() != "business.cmdb.host.ownershipCommandRequired" {
		t.Fatalf("update with business scope must stay rejected, got %v", err)
	}

	// Import without a business scope column still works.
	records := [][]string{
		hostImportExportHeaders(),
		{"imported-core", "10.10.0.3", "22", "linux", "", "", "", "", "", "", "", "", "", ""},
	}
	result, err := svc.Import(records, nil, "1")
	if err != nil || !result.Applied || result.Created != 1 {
		t.Fatalf("import without bizscope failed: result=%+v err=%v", result, err)
	}

	// Import with a business scope column fails closed with integration_disabled.
	records = [][]string{
		hostImportExportHeaders(),
		{"imported-scoped", "10.10.0.4", "22", "linux", "", "", "", "", "", "scope-prod", "", "", "", ""},
	}
	if _, err := svc.Import(records, nil, "1"); err == nil || !strings.Contains(err.Error(), integrationDisabledKey) {
		t.Fatalf("import with bizscope must return integration_disabled, got %v", err)
	}
}

func TestHostHistoricalScopePreservedWhenIntegrationDisabled(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	historical := Host{
		Hostname:          "legacy-host",
		IP:                "10.11.0.1",
		SSHPort:           22,
		OS:                "linux",
		Status:            HostLifecycleAssigned,
		LifecycleState:    HostLifecycleAssigned,
		BusinessScopeID:   9,
		BusinessScopeCode: "legacy-scope",
		BusinessScopeName: "Legacy Scope",
		ConnectivityState: HostConnectivityUnknown,
		SourceType:        HostSourceManual,
		StateVersion:      1,
	}
	if err := db.Create(&historical).Error; err != nil {
		t.Fatalf("seed historical host: %v", err)
	}
	list, err := svc.List(HostListQuery{}, nil)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if list.Total != 1 || list.Items[0].BusinessScopeID != 9 || list.Items[0].BusinessScopeName != "Legacy Scope" {
		t.Fatalf("historical scope value lost: %+v", list.Items)
	}
	// Read-only detail remains available; no write path clears the value.
	got, err := svc.GetByID(historical.ID, nil)
	if err != nil || got.BusinessScopeID != 9 || got.BusinessScopeCode != "legacy-scope" {
		t.Fatalf("historical detail changed: %+v err=%v", got, err)
	}
}

func TestHostIntegrationGateBlocksOwnershipWhenSwitchedOff(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db, testBizScopeReader{})
	svc.SetIntegrationEnabledChecker(func(id string) bool {
		return id != "cmdb.bizscope.ownership"
	})
	_, err := svc.Create(CreateHostRequest{Hostname: "gated", IP: "10.12.0.1", OS: "linux", BusinessScopeID: 7}, "1")
	if err == nil || !strings.Contains(err.Error(), integrationDisabledKey) {
		t.Fatalf("disabled integration gate must block ownership writes, got %v", err)
	}
	// Core create without ownership remains available.
	if _, err := svc.Create(CreateHostRequest{Hostname: "gated-core", IP: "10.12.0.2", OS: "linux"}, "1"); err != nil {
		t.Fatalf("core create must work with ownership integration off: %v", err)
	}
}

// Scenario 4: tenant isolation does not depend on BizScope.
func TestHostTenantIsolationWithoutBizScope(t *testing.T) {
	db := setupTestDB(t)
	tenantOne := NewHostService(db).WithTenantContext(multiTenantContext(11))
	tenantTwo := NewHostService(db).WithTenantContext(multiTenantContext(22))
	first, err := tenantOne.Create(CreateHostRequest{Hostname: "t1", IP: "10.13.0.1", OS: "linux"}, "1")
	if err != nil {
		t.Fatalf("tenant one create: %v", err)
	}
	second, err := tenantTwo.Create(CreateHostRequest{Hostname: "t2", IP: "10.13.0.2", OS: "linux"}, "2")
	if err != nil {
		t.Fatalf("tenant two create: %v", err)
	}
	oneList, err := tenantOne.List(HostListQuery{}, nil)
	if err != nil || oneList.Total != 1 || oneList.Items[0].ID != first.ID {
		t.Fatalf("tenant one list leaked: %+v err=%v", oneList, err)
	}
	twoList, err := tenantTwo.List(HostListQuery{}, nil)
	if err != nil || twoList.Total != 1 || twoList.Items[0].ID != second.ID {
		t.Fatalf("tenant two list leaked: %+v err=%v", twoList, err)
	}
}
