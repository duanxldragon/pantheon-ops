package host

import (
	"context"
	"strings"
	"testing"

	cmdbgroup "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/group"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

type activeServiceReferenceReader struct {
	active bool
}

func (r activeServiceReferenceReader) HasActiveHostReferences(context.Context, uint64, *common.DataScopeReq) (bool, error) {
	return r.active, nil
}

func setupTestDB(t *testing.T) *gorm.DB {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&Host{}, &CollectionRun{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	// Host read paths resolve matched groups from biz_cmdb_group, so the
	// table must exist for Create/List/GetByID/Update to succeed.
	if err := db.AutoMigrate(&cmdbgroup.Group{}); err != nil {
		t.Fatalf("migrate group table: %v", err)
	}
	return db
}

func TestCreateHost(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)

	resp, err := svc.Create(CreateHostRequest{
		Hostname: "test-host",
		IP:       "192.168.1.1",
		OS:       "linux",
		SSHPort:  22,
	}, "1")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}
	if resp.Hostname != "test-host" {
		t.Errorf("expected hostname test-host, got %s", resp.Hostname)
	}
	if resp.Status != "pending" {
		t.Errorf("expected status pending, got %s", resp.Status)
	}
	if resp.LifecycleState != HostLifecyclePending || resp.ConnectivityState != HostConnectivityUnknown {
		t.Fatalf("expected split initial state, got %+v", resp)
	}
	if resp.SourceType != HostSourceManual {
		t.Fatalf("manual create must record source manual, got %q", resp.SourceType)
	}
	if resp.StateVersion != 1 {
		t.Fatalf("expected initial state version 1, got %d", resp.StateVersion)
	}
}

func TestHostStateTransitionsUseCompatibilityProjectionAndCAS(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	created, err := svc.Create(CreateHostRequest{Hostname: "state-host", IP: "10.0.0.90", OS: "linux"}, "1")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}

	assigned, err := svc.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionAssign, ExpectedStateVersion: created.StateVersion,
	}, "1", nil)
	if err != nil {
		t.Fatalf("assign host: %v", err)
	}
	if assigned.LifecycleState != HostLifecycleAssigned || assigned.Status != HostLifecycleAssigned {
		t.Fatalf("unexpected assigned state: %+v", assigned)
	}

	_, err = svc.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionRetire, ExpectedStateVersion: created.StateVersion,
	}, "1", nil)
	if err == nil || err.Error() != errHostStateStale {
		t.Fatalf("expected stale retire rejection, got %v", err)
	}

	reachable, err := svc.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionConnectivity, ExpectedStateVersion: assigned.StateVersion,
		ConnectivityState: HostConnectivityReachable,
	}, "1", nil)
	if err != nil {
		t.Fatalf("set connectivity: %v", err)
	}
	if reachable.Status != hostStatusOnline || reachable.LifecycleState != HostLifecycleAssigned || reachable.ConnectivityState != HostConnectivityReachable {
		t.Fatalf("unexpected connectivity projection: %+v", reachable)
	}

	retired, err := svc.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionRetire, ExpectedStateVersion: reachable.StateVersion,
	}, "1", nil)
	if err != nil || retired.LifecycleState != HostLifecycleRetired || retired.Status != HostLifecycleRetired {
		t.Fatalf("assigned host should retire directly: %+v err=%v", retired, err)
	}

	restored, err := svc.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionRestore, ExpectedStateVersion: retired.StateVersion,
	}, "1", nil)
	if err != nil || restored.LifecycleState != HostLifecyclePending || restored.Status != HostLifecyclePending || restored.ConnectivityState != HostConnectivityUnknown {
		t.Fatalf("retired host should restore to pending with unknown connectivity: %+v err=%v", restored, err)
	}
}

func TestHostRetirementRejectsActiveServiceReferences(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	svc.SetServiceInstanceReferenceReader(activeServiceReferenceReader{active: true})
	created, err := svc.Create(CreateHostRequest{Hostname: "referenced-host", IP: "10.0.0.60", OS: "linux"}, "1")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}
	if _, err := svc.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionRetire, ExpectedStateVersion: created.StateVersion,
	}, "1", nil); err == nil || err.Error() != "business.cmdb.host.activeServiceReference" {
		t.Fatalf("expected active service reference rejection, got %v", err)
	}
}

func TestCreateHostDuplicateIP(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)

	svc.Create(CreateHostRequest{Hostname: "h1", IP: "10.0.0.1", OS: "linux"}, "1")
	_, err := svc.Create(CreateHostRequest{Hostname: "h2", IP: "10.0.0.1", OS: "linux"}, "1")
	if err == nil {
		t.Error("expected duplicate IP error")
	}
}

func TestListHosts(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	svc.Create(CreateHostRequest{Hostname: "h1", IP: "10.0.0.10", OS: "linux"}, "1")
	svc.Create(CreateHostRequest{Hostname: "h2", IP: "10.0.0.20", OS: "windows"}, "1")

	resp, err := svc.List(HostListQuery{Page: 1, PageSize: 10}, nil)
	if err != nil {
		t.Fatalf("list hosts: %v", err)
	}
	if resp.Total < 2 {
		t.Errorf("expected at least 2 hosts, got %d", resp.Total)
	}
}

func TestListHostsAppliesDeptAndChildrenDataScope(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)

	dept10 := uint64(10)
	dept11 := uint64(11)
	dept20 := uint64(20)
	if _, err := svc.Create(CreateHostRequest{Hostname: "dept-10", IP: "10.10.0.10", OS: "linux", DeptID: dept10}, "1"); err != nil {
		t.Fatalf("seed dept 10 host: %v", err)
	}
	if _, err := svc.Create(CreateHostRequest{Hostname: "dept-11", IP: "10.10.0.11", OS: "linux", DeptID: dept11}, "1"); err != nil {
		t.Fatalf("seed dept 11 host: %v", err)
	}
	if _, err := svc.Create(CreateHostRequest{Hostname: "dept-20", IP: "10.10.0.20", OS: "linux", DeptID: dept20}, "1"); err != nil {
		t.Fatalf("seed dept 20 host: %v", err)
	}

	resp, err := svc.List(HostListQuery{Page: 1, PageSize: 10}, &common.DataScopeReq{
		Mode:    common.DataScopeModeDeptAndChildren,
		DeptID:  dept10,
		DeptIDs: []uint64{dept10, dept11},
	})
	if err != nil {
		t.Fatalf("list scoped hosts: %v", err)
	}
	if resp.Total != 2 {
		t.Fatalf("expected 2 scoped hosts, got %d", resp.Total)
	}
	for _, item := range resp.Items {
		if item.DeptID != dept10 && item.DeptID != dept11 {
			t.Fatalf("unexpected host outside scope: %+v", item)
		}
	}
}

func TestUpdateHost(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	created, _ := svc.Create(CreateHostRequest{Hostname: "h1", IP: "10.0.0.30", OS: "linux"}, "1")

	newHostname := "h1-updated"
	_, err := svc.Update(created.ID, UpdateHostRequest{Hostname: &newHostname}, "1", nil)
	if err != nil {
		t.Fatalf("update host: %v", err)
	}
	resp, _ := svc.GetByID(created.ID, nil)
	if resp.Hostname != "h1-updated" {
		t.Errorf("expected h1-updated, got %s", resp.Hostname)
	}
}

func TestUpdateHostRejectsBusinessScopeOwnership(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	created, err := svc.Create(CreateHostRequest{Hostname: "ownership", IP: "10.0.0.31", OS: "linux"}, "1")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}
	scopeID := uint64(7)
	if _, err := svc.Update(created.ID, UpdateHostRequest{BusinessScopeID: &scopeID}, "1", nil); err == nil || err.Error() != "business.cmdb.host.ownershipCommandRequired" {
		t.Fatalf("expected ownership command error, got %v", err)
	}
}

func TestDeleteHost(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	created, _ := svc.Create(CreateHostRequest{Hostname: "h1-del", IP: "10.0.0.40", OS: "linux"}, "1")

	if err := svc.Delete(created.ID, nil); err != nil {
		t.Fatalf("delete host: %v", err)
	}
	_, err := svc.GetByID(created.ID, nil)
	if err == nil {
		t.Error("expected not_found error after delete")
	}
}

func TestDeleteHostRejectsActiveServiceReferences(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	svc.SetServiceInstanceReferenceReader(activeServiceReferenceReader{active: true})
	created, err := svc.Create(CreateHostRequest{Hostname: "del-referenced", IP: "10.0.0.41", OS: "linux"}, "1")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}
	// Deleting an in-use host must be rejected to avoid orphaning service
	// instances, mirroring the retire path reference check.
	if err := svc.Delete(created.ID, nil); err == nil || err.Error() != "business.cmdb.host.activeServiceReference" {
		t.Fatalf("expected active service reference rejection on delete, got %v", err)
	}
}

func TestUpdateStatus(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	created, _ := svc.Create(CreateHostRequest{Hostname: "h1-status", IP: "10.0.0.50", OS: "linux"}, "1")

	if err := svc.UpdateStatus(created.ID, "online", nil); err != nil {
		t.Fatalf("update status: %v", err)
	}
	resp, _ := svc.GetByID(created.ID, nil)
	if resp.Status != "online" {
		t.Errorf("expected online, got %s", resp.Status)
	}
}

func TestUpdateStatusRejectsRetired(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	created, _ := svc.Create(CreateHostRequest{Hostname: "h1-retire-bypass", IP: "10.0.0.51", OS: "linux"}, "1")

	// Direct status writes must not bypass the lifecycle state machine: the
	// retired transition is only reachable through TransitionState, which
	// enforces the active service-instance reference check.
	if err := svc.UpdateStatus(created.ID, "retired", nil); err == nil {
		t.Fatal("expected UpdateStatus(retired) to be rejected")
	}
	resp, err := svc.GetByID(created.ID, nil)
	if err != nil {
		t.Fatalf("get host: %v", err)
	}
	if resp.LifecycleState == "retired" || resp.Status == "retired" {
		t.Fatalf("host must not be retired via UpdateStatus, got lifecycle=%s status=%s", resp.LifecycleState, resp.Status)
	}
	// The legitimate path still works when there are no active references.
	if _, err := svc.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionRetire, ExpectedStateVersion: resp.StateVersion,
	}, "1", nil); err != nil {
		t.Fatalf("expected retire via TransitionState to succeed, got %v", err)
	}
}

func TestParseSystemInfoOutput(t *testing.T) {
	output := strings.Join([]string{
		"os=linux",
		"os_version=Ubuntu 24.04.2 LTS",
		"cpu_cores=4",
		"memory_gb=7.8",
		"disk_gb=40",
	}, "\n")

	info, err := parseSystemInfoOutput([]byte(output))
	if err != nil {
		t.Fatalf("parse system info: %v", err)
	}
	if info.OS != "linux" {
		t.Fatalf("expected linux, got %s", info.OS)
	}
	if info.OSVersion != "Ubuntu 24.04.2 LTS" {
		t.Fatalf("expected kernel version, got %s", info.OSVersion)
	}
	if info.CPUCores != 4 {
		t.Fatalf("expected 4 CPU cores, got %d", info.CPUCores)
	}
	if info.MemoryGB != 7.8 {
		t.Fatalf("expected 7.8 GB memory, got %.1f", info.MemoryGB)
	}
	if info.DiskGB != 40 {
		t.Fatalf("expected 40 GB disk, got %.1f", info.DiskGB)
	}
}

func TestParseSystemInfoOutputRejectsIncompleteCollection(t *testing.T) {
	if _, err := parseSystemInfoOutput([]byte("Linux\n6.8.0\n4\n7.8")); err == nil {
		t.Fatal("expected incomplete collection output to fail")
	}
}

func TestListHostsFiltersByLabel(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)

	seeds := []CreateHostRequest{
		{Hostname: "label-prod", IP: "10.20.0.1", OS: "linux", Labels: []LabelEntry{{Key: "env", Val: "prod"}, {Key: "tier", Val: "web"}}},
		{Hostname: "label-dev", IP: "10.20.0.2", OS: "linux", Labels: []LabelEntry{{Key: "env", Val: "dev"}}},
		{Hostname: "label-none", IP: "10.20.0.3", OS: "linux"},
	}
	for _, seed := range seeds {
		if _, err := svc.Create(seed, "1"); err != nil {
			t.Fatalf("seed %s: %v", seed.Hostname, err)
		}
	}

	byKey, err := svc.List(HostListQuery{Page: 1, PageSize: 10, LabelKey: "env"}, nil)
	if err != nil {
		t.Fatalf("list by label key: %v", err)
	}
	if byKey.Total != 2 {
		t.Fatalf("expected 2 hosts with env label, got %d", byKey.Total)
	}

	byKeyValue, err := svc.List(HostListQuery{Page: 1, PageSize: 10, LabelKey: "env", LabelValue: "prod"}, nil)
	if err != nil {
		t.Fatalf("list by label key/value: %v", err)
	}
	if byKeyValue.Total != 1 || byKeyValue.Items[0].Hostname != "label-prod" {
		t.Fatalf("expected only label-prod, got %+v", byKeyValue.Items)
	}

	missing, err := svc.List(HostListQuery{Page: 1, PageSize: 10, LabelKey: "zone"}, nil)
	if err != nil {
		t.Fatalf("list by missing label key: %v", err)
	}
	if missing.Total != 0 {
		t.Fatalf("expected 0 hosts for missing label key, got %d", missing.Total)
	}

	// Value without key has no meaning and must not narrow the list.
	valueOnly, err := svc.List(HostListQuery{Page: 1, PageSize: 10, LabelValue: "prod"}, nil)
	if err != nil {
		t.Fatalf("list by label value only: %v", err)
	}
	if valueOnly.Total != 3 {
		t.Fatalf("expected label value alone to be ignored, got %d rows", valueOnly.Total)
	}
}

func TestHostMatchedGroupsAndLabelFilterStayTenantScoped(t *testing.T) {
	db := setupTestDB(t)
	svc := NewHostService(db)
	groups := cmdbgroup.NewGroupService(db)

	tenantA := &tenant.Context{TenantID: 101, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
	tenantB := &tenant.Context{TenantID: 202, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
	condition := cmdbgroup.ConditionExpression{
		Operator: "AND",
		Rules:    []cmdbgroup.ConditionRule{{Key: "env", Op: "eq", Val: "prod"}},
	}

	groupA, err := groups.WithTenantContext(tenantA).Create(cmdbgroup.CreateGroupRequest{Name: "prod-a", Conditions: condition}, nil)
	if err != nil {
		t.Fatalf("create group A: %v", err)
	}
	groupB, err := groups.WithTenantContext(tenantB).Create(cmdbgroup.CreateGroupRequest{Name: "prod-b", Conditions: condition}, nil)
	if err != nil {
		t.Fatalf("create group B: %v", err)
	}

	hostA, err := svc.WithTenantContext(tenantA).Create(CreateHostRequest{
		Hostname: "tenant-a-host", IP: "10.21.0.1", OS: "linux",
		Labels: []LabelEntry{{Key: "env", Val: "prod"}},
	}, "1")
	if err != nil {
		t.Fatalf("create host A: %v", err)
	}
	if _, err := svc.WithTenantContext(tenantB).Create(CreateHostRequest{
		Hostname: "tenant-b-host", IP: "10.21.0.2", OS: "linux",
		Labels: []LabelEntry{{Key: "env", Val: "prod"}},
	}, "1"); err != nil {
		t.Fatalf("create host B: %v", err)
	}

	for _, tc := range []struct {
		name     string
		ctx      *tenant.Context
		hostname string
		groupID  uint64
		otherID  uint64
	}{
		{name: "tenant A", ctx: tenantA, hostname: hostA.Hostname, groupID: groupA.ID, otherID: groupB.ID},
		{name: "tenant B", ctx: tenantB, hostname: "tenant-b-host", groupID: groupB.ID, otherID: groupA.ID},
	} {
		resp, err := svc.WithTenantContext(tc.ctx).List(HostListQuery{Page: 1, PageSize: 10, LabelKey: "env", LabelValue: "prod"}, nil)
		if err != nil {
			t.Fatalf("%s list: %v", tc.name, err)
		}
		if resp.Total != 1 || resp.Items[0].Hostname != tc.hostname {
			t.Fatalf("%s expected only own host, got %+v", tc.name, resp.Items)
		}
		matched := resp.Items[0].MatchedGroups
		if len(matched) != 1 || matched[0].ID != tc.groupID {
			t.Fatalf("%s expected matched group %d, got %+v", tc.name, tc.groupID, matched)
		}
		for _, entry := range matched {
			if entry.ID == tc.otherID {
				t.Fatalf("%s leaked other tenant group %d", tc.name, tc.otherID)
			}
		}
	}
}
