package host

import (
	"encoding/json"
	"strings"
	"testing"

	cmdbgroup "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/group"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/datatypes"
	"gorm.io/gorm"
)

func seedSearchFixture(t *testing.T, svc *HostService) []Host {
	t.Helper()
	labels := func(items ...LabelEntry) datatypes.JSON {
		payload, err := json.Marshal(items)
		if err != nil {
			t.Fatalf("marshal labels: %v", err)
		}
		return datatypes.JSON(payload)
	}
	rows := []Host{
		{
			Hostname: "alpha", IP: "10.50.0.1", OS: "linux", SSHPort: 22,
			Status: "assigned", LifecycleState: "assigned", ConnectivityState: "reachable",
			SourceType: HostSourceManual, BusinessScopeID: 7, BusinessScopeCode: "prod", BusinessScopeName: "Production",
			LabelValues: labels(LabelEntry{Key: "env", Val: "prod"}), StateVersion: 1,
		},
		{
			Hostname: "beta", IP: "10.50.0.2", OS: "windows", SSHPort: 2222,
			Status: "pending", LifecycleState: "pending", ConnectivityState: "unknown",
			SourceType: HostSourceImport, LabelValues: labels(LabelEntry{Key: "env", Val: "test"}), StateVersion: 1,
		},
		{
			Hostname: "alphabet", IP: "10.50.0.3", OS: "linux", SSHPort: 22,
			Status: "maintenance", LifecycleState: "maintenance", ConnectivityState: "unreachable",
			SourceType: HostSourceManual, BusinessScopeID: 7, BusinessScopeCode: "prod", BusinessScopeName: "Production",
			LabelValues: labels(LabelEntry{Key: "env", Val: "prod"}, LabelEntry{Key: "tier", Val: "web"}), StateVersion: 1,
		},
	}
	for i := range rows {
		if err := svc.db.Create(&rows[i]).Error; err != nil {
			t.Fatalf("seed host %d: %v", i, err)
		}
	}
	return rows
}

func TestHostListFiltersAndWhitelistedSorting(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	rows := seedSearchFixture(t, svc)

	list, err := svc.List(HostListQuery{Keyword: "alpha", SortBy: "hostname", SortOrder: "asc"}, nil)
	if err != nil {
		t.Fatalf("keyword list: %v", err)
	}
	if list.Total != 2 || list.Items[0].Hostname != "alpha" || list.Items[1].Hostname != "alphabet" {
		t.Fatalf("unexpected keyword result: %+v", list.Items)
	}

	escaped, err := svc.List(HostListQuery{Keyword: "%"}, nil)
	if err != nil {
		t.Fatalf("escaped keyword list: %v", err)
	}
	if escaped.Total != 0 {
		t.Fatalf("LIKE wildcard keyword must be escaped, got %d rows", escaped.Total)
	}

	cases := []struct {
		name  string
		query HostListQuery
		want  uint64
	}{
		{"lifecycle", HostListQuery{LifecycleState: "maintenance"}, rows[2].ID},
		{"connectivity", HostListQuery{ConnectivityState: "reachable"}, rows[0].ID},
		{"source", HostListQuery{SourceType: HostSourceImport}, rows[1].ID},
		{"label", HostListQuery{LabelKey: "env", LabelValue: "prod", SortBy: "hostname", SortOrder: "desc"}, rows[2].ID},
		{"business scope", HostListQuery{BusinessScopeID: 7, SortBy: "hostname", SortOrder: "asc"}, rows[0].ID},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resp, err := svc.List(tc.query, nil)
			if err != nil {
				t.Fatalf("list: %v", err)
			}
			if len(resp.Items) == 0 || resp.Items[0].ID != tc.want {
				t.Fatalf("expected first item %d, got %+v", tc.want, resp.Items)
			}
		})
	}

	if _, err := svc.List(HostListQuery{SortBy: "id; DROP TABLE biz_cmdb_host"}, nil); err == nil || err.Error() != "common.param_invalid" {
		t.Fatalf("expected invalid sort rejection, got %v", err)
	}
	if _, err := svc.List(HostListQuery{SortBy: "hostname", SortOrder: "sideways"}, nil); err == nil || err.Error() != "common.param_invalid" {
		t.Fatalf("expected invalid sort order rejection, got %v", err)
	}

	page, err := svc.List(HostListQuery{Page: 2, PageSize: 2, SortBy: "hostname", SortOrder: "asc"}, nil)
	if err != nil {
		t.Fatalf("paged list: %v", err)
	}
	if page.Total != 3 || len(page.Items) != 1 || page.Items[0].Hostname != "beta" {
		t.Fatalf("unexpected paged/sorted result: %+v", page)
	}
}

func TestHostListGroupFilterUsesDynamicGroupConditions(t *testing.T) {
	db := setupTestDB(t)
	if err := db.AutoMigrate(&cmdbgroup.Group{}); err != nil {
		t.Fatalf("migrate group: %v", err)
	}
	svc := NewHostService(db)
	seedSearchFixture(t, svc)
	groupSvc := cmdbgroup.NewGroupService(db)
	group, err := groupSvc.Create(cmdbgroup.CreateGroupRequest{
		Name: "prod",
		Conditions: cmdbgroup.ConditionExpression{
			Operator: "AND",
			Rules:    []cmdbgroup.ConditionRule{{Key: "env", Op: "eq", Val: "prod"}},
		},
	}, nil)
	if err != nil {
		t.Fatalf("create group: %v", err)
	}

	resp, err := svc.List(HostListQuery{GroupID: group.ID, SortBy: "hostname", SortOrder: "asc"}, nil)
	if err != nil {
		t.Fatalf("list by group: %v", err)
	}
	if resp.Total != 2 || resp.Items[0].Hostname != "alpha" || resp.Items[1].Hostname != "alphabet" {
		t.Fatalf("unexpected group-filtered hosts: %+v", resp.Items)
	}

	emptyGroup, err := groupSvc.Create(cmdbgroup.CreateGroupRequest{
		Name: "empty",
		Conditions: cmdbgroup.ConditionExpression{
			Operator: "AND",
			Rules:    []cmdbgroup.ConditionRule{{Key: "env", Op: "eq", Val: "missing"}},
		},
	}, nil)
	if err != nil {
		t.Fatalf("create empty group: %v", err)
	}
	empty, err := svc.List(HostListQuery{GroupID: emptyGroup.ID}, nil)
	if err != nil {
		t.Fatalf("list empty group: %v", err)
	}
	if empty.Total != 0 || len(empty.Items) != 0 {
		t.Fatalf("expected empty group result, got %+v", empty)
	}

	if _, err := svc.List(HostListQuery{GroupID: 999999}, nil); err == nil || err.Error() != "business.cmdb.group.notFound" {
		t.Fatalf("expected missing group error, got %v", err)
	}
}

func TestHostListFiltersStayInsideTenantAndDataScope(t *testing.T) {
	db := setupTestDB(t)
	tenantOne := NewHostService(db).WithTenantContext(multiTenantContext(11))
	tenantTwo := NewHostService(db).WithTenantContext(multiTenantContext(22))
	seedSearchFixture(t, tenantTwo)

	if _, err := tenantOne.Create(CreateHostRequest{
		Hostname: "alpha", IP: "10.60.0.1", OS: "linux", DeptID: 10,
	}, "1", &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}); err != nil {
		t.Fatalf("create tenant one host: %v", err)
	}

	resp, err := tenantOne.List(HostListQuery{Keyword: "alpha", SortBy: "hostname", SortOrder: "asc"}, &common.DataScopeReq{
		Mode: common.DataScopeModeDept, DeptID: 10,
	})
	if err != nil {
		t.Fatalf("scoped list: %v", err)
	}
	if resp.Total != 1 || resp.Items[0].Hostname != "alpha" {
		t.Fatalf("tenant/filter leak: %+v", resp.Items)
	}
	if _, err := tenantOne.List(HostListQuery{SortBy: "hostname", SortOrder: "asc"}, nil); err != nil {
		t.Fatalf("tenant list sort: %v", err)
	}

	// Cross-tenant group IDs must not resolve or leak hosts through the filter.
	otherSvc := cmdbgroup.NewGroupService(db).WithTenantContext(multiTenantContext(22))
	otherGroup, err := otherSvc.Create(cmdbgroup.CreateGroupRequest{
		Name: "other",
		Conditions: cmdbgroup.ConditionExpression{
			Operator: "AND",
			Rules:    []cmdbgroup.ConditionRule{{Key: "env", Op: "eq", Val: "prod"}},
		},
	}, nil)
	if err != nil {
		t.Fatalf("create other tenant group: %v", err)
	}
	if _, err := tenantOne.List(HostListQuery{GroupID: otherGroup.ID}, nil); err == nil || err.Error() != "business.cmdb.group.notFound" {
		t.Fatalf("cross-tenant group filter must fail closed, got %v", err)
	}
}

func TestHostCreateUpdateValidationAndOptimisticLock(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)

	invalid := []CreateHostRequest{
		{Hostname: "", IP: "10.0.0.1", OS: "linux"},
		{Hostname: "h", IP: "not-an-ip", OS: "linux"},
		{Hostname: "h", IP: "10.0.0.1", OS: ""},
		{Hostname: "h", IP: "10.0.0.1", OS: "linux", SSHPort: 70000},
		{Hostname: strings.Repeat("h", 129), IP: "10.0.0.1", OS: "linux"},
		{Hostname: "h", IP: "10.0.0.1", OS: "linux", Labels: []LabelEntry{{Key: "env", Val: "prod"}, {Key: "env", Val: "test"}}},
		{Hostname: "h", IP: "10.0.0.1", OS: "linux", CPUCores: -1},
	}
	for i, req := range invalid {
		if _, err := svc.Create(req, "1"); err == nil {
			t.Fatalf("invalid create #%d was accepted: %+v", i, req)
		}
	}

	created, err := svc.Create(CreateHostRequest{Hostname: " locked-host ", IP: "10.0.0.2", OS: "LINUX"}, "1")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}
	if created.Hostname != "locked-host" || created.OS != "linux" || created.SSHPort != 22 {
		t.Fatalf("create did not normalize fields: %+v", created)
	}

	name := "renamed"
	updated, err := svc.Update(created.ID, UpdateHostRequest{Hostname: &name, ExpectedStateVersion: created.StateVersion}, "2", nil)
	if err != nil {
		t.Fatalf("update host: %v", err)
	}
	if updated.StateVersion != created.StateVersion+1 {
		t.Fatalf("expected state version increment, got %d", updated.StateVersion)
	}
	if _, err := svc.Update(created.ID, UpdateHostRequest{Hostname: &name, ExpectedStateVersion: created.StateVersion}, "3", nil); err == nil || err.Error() != errHostStateStale {
		t.Fatalf("expected stale update rejection, got %v", err)
	}

	badIP := "999.1.1.1"
	if _, err := svc.Update(created.ID, UpdateHostRequest{IP: &badIP}, "3", nil); err == nil {
		t.Fatal("expected invalid update IP rejection")
	}
	badPort := 0
	if _, err := svc.Update(created.ID, UpdateHostRequest{SSHPort: &badPort}, "3", nil); err == nil {
		t.Fatal("expected invalid update port rejection")
	}
}

func TestHostImportPreviewAndValidation(t *testing.T) {
	db := setupHostImportExportTestDB(t)
	svc := NewHostService(db, testBizScopeReader{})
	existing := Host{Hostname: "existing", IP: "10.70.0.1", SSHPort: 22, OS: "linux", Status: "online", LifecycleState: "assigned", ConnectivityState: "reachable", StateVersion: 1}
	if err := db.Create(&existing).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}

	header := hostImportExportHeaders()
	records := [][]string{
		header,
		{"new-valid", "10.70.0.2", "2222", "LINUX", "Ubuntu 24.04", "4", "8", "100", "env=prod", "scope-prod", "", "ops", "", ""},
		{"existing", "10.70.0.1", "22", "linux", "", "", "", "", "", "", "", "", "online", ""},
		{"bad-ip", "300.1.1.1", "22", "linux", "", "", "", "", "", "", "", "", "", ""},
		{"bad-port", "10.70.0.4", "70000", "linux", "", "", "", "", "", "", "", "", "", ""},
		{"bad-label", "10.70.0.5", "22", "linux", "", "", "", "", "env", "", "", "", "", ""},
		{"bad-multi", "300.1.1.2", "70000", "linux", "", "", "", "", "", "", "", "", "", ""},
	}

	verifyHostImportPreview(t, svc, db, records)
	verifyHostImportApplied(t, svc, db, header)
	verifyHostImportExportAndDial(t, svc)
}

func verifyHostImportPreview(t *testing.T, svc *HostService, db *gorm.DB, records [][]string) {
	t.Helper()
	preview, err := svc.Preview(records, nil)
	if err != nil {
		t.Fatalf("preview: %v", err)
	}
	if preview.Applied || preview.Total != 6 || preview.Create != 1 || preview.Update != 1 || preview.Failed != 4 {
		t.Fatalf("unexpected preview: %+v", preview)
	}
	assertHostImportPreviewErrors(t, preview)
	var count int64
	if err := db.Model(&Host{}).Count(&count).Error; err != nil {
		t.Fatalf("count hosts: %v", err)
	}
	if count != 1 {
		t.Fatalf("preview must not write rows, got %d hosts", count)
	}
}

func assertHostImportPreviewErrors(t *testing.T, preview *ImportPreview) {
	t.Helper()
	if len(preview.Errors) <= preview.Failed {
		t.Fatalf("expected multiple errors on one row to exceed failed row count: %+v", preview)
	}
	fields := map[string]bool{}
	for _, item := range preview.Errors {
		fields[item.Field] = true
	}
	for _, want := range []string{"ip", "sshPort", "labels"} {
		if !fields[want] {
			t.Fatalf("preview missing %q error: %+v", want, preview.Errors)
		}
	}
}

func verifyHostImportApplied(t *testing.T, svc *HostService, db *gorm.DB, header []string) {
	t.Helper()
	validOnly := [][]string{
		header,
		{"new-valid", "10.70.0.2", "2222", "LINUX", "Ubuntu 24.04", "4", "8", "100", "env=prod", "scope-prod", "", "ops", "assigned", ""},
		{"existing", "10.70.0.1", "22", "linux", "", "", "", "", "", "", "", "", "offline", ""},
	}
	result, err := svc.Import(validOnly, nil, "9")
	if err != nil {
		t.Fatalf("import: %v", err)
	}
	if !result.Applied || result.Created != 1 || result.Updated != 1 || result.Failed != 0 {
		t.Fatalf("unexpected import result: %+v", result)
	}
	var created Host
	if err := db.Where("ip = ?", "10.70.0.2").First(&created).Error; err != nil {
		t.Fatalf("load imported host: %v", err)
	}
	if created.OS != "linux" || created.SourceType != HostSourceImport || created.LifecycleState != HostLifecycleAssigned || created.ConnectivityState != HostConnectivityUnknown {
		t.Fatalf("unexpected imported host state: %+v", created)
	}
	var updated Host
	if err := db.Where("ip = ?", "10.70.0.1").First(&updated).Error; err != nil {
		t.Fatalf("load updated host: %v", err)
	}
	if updated.Status != "offline" || updated.LifecycleState != HostLifecycleAssigned || updated.ConnectivityState != HostConnectivityUnreachable || updated.StateVersion != 2 {
		t.Fatalf("unexpected updated host state: %+v", updated)
	}
}

func verifyHostImportExportAndDial(t *testing.T, svc *HostService) {
	t.Helper()
	exported, err := svc.Export(HostListQuery{LabelKey: "env", LabelValue: "prod"}, nil)
	if err != nil {
		t.Fatalf("export filtered: %v", err)
	}
	if len(exported.Rows) != 1 || exported.Rows[0][0] != "new-valid" {
		t.Fatalf("export ignored filters: %+v", exported.Rows)
	}
	if collectDialAddress("2001:db8::1", 22) != "[2001:db8::1]:22" {
		t.Fatalf("IPv6 dial address must use bracketed host:port: %q", collectDialAddress("2001:db8::1", 22))
	}
	if collectDialAddress("10.0.0.1", 2222) != "10.0.0.1:2222" {
		t.Fatalf("IPv4 dial address changed: %q", collectDialAddress("10.0.0.1", 2222))
	}
}
