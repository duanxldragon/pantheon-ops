package host

import (
	"errors"
	"math"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
)

func TestApplyAgentReportTxUpdatesOnlyReportedConfigAndConnectivity(t *testing.T) {
	db := setupTestDB(t)
	service := NewHostService(db).WithTenantContext(multiTenantContext(101))
	created, err := service.Create(CreateHostRequest{
		Hostname:  "agent-target",
		IP:        "10.60.0.11",
		OS:        "linux",
		OSVersion: "Ubuntu 22.04",
		Labels:    []LabelEntry{{Key: "env", Val: "prod"}},
		Owner:     "ops-owner",
		Remark:    "keep-me",
	}, "7")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}
	assigned, err := service.TransitionState(created.ID, HostStateTransitionRequest{
		Action: HostTransitionAssign, ExpectedStateVersion: created.StateVersion,
	}, "7", nil)
	if err != nil {
		t.Fatalf("assign host: %v", err)
	}
	observedAt := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)
	components := []ComponentEntry{{Name: "nginx", Version: "1.25.3"}, {Name: "node", Version: "22"}}
	updated, err := ApplyAgentReportTx(db, 101, created.ID, AgentReportUpdate{
		OS:                  "Linux",
		OSVersion:           "Ubuntu 24.04",
		CPUCores:            8,
		MemoryGB:            16,
		DiskGB:              240,
		InstalledComponents: &components,
		ObservedAt:          observedAt,
		Actor:               "agent:9",
	})
	if err != nil {
		t.Fatalf("apply agent report: %v", err)
	}
	if updated.OS != "linux" || updated.OSVersion != "Ubuntu 24.04" || updated.CPUCores != 8 ||
		updated.MemoryGB != 16 || updated.DiskGB != 240 {
		t.Fatalf("reported config not applied: %+v", updated)
	}
	if updated.Hostname != "agent-target" {
		t.Fatalf("empty reported hostname must keep existing hostname, got %q", updated.Hostname)
	}
	if updated.LifecycleState != HostLifecycleAssigned || updated.ConnectivityState != HostConnectivityReachable ||
		updated.Status != hostStatusOnline || updated.ConnectivityObservedAt == nil ||
		!updated.ConnectivityObservedAt.Equal(observedAt) {
		t.Fatalf("unexpected state after report: %+v", updated)
	}
	if updated.StateVersion != assigned.StateVersion+1 || updated.UpdatedBy != "agent:9" {
		t.Fatalf("state version/actor mismatch: version=%d actor=%q", updated.StateVersion, updated.UpdatedBy)
	}

	row := fetchHostRow(t, db, created.ID)
	if row.IP != created.IP || row.SSHPort != created.SSHPort || row.Owner != "ops-owner" ||
		row.Remark != "keep-me" || normalizedHostSource(row.SourceType) != HostSourceManual {
		t.Fatalf("report modified non-reported host fields: %+v", row)
	}
	if !strings.Contains(string(row.LabelValues), "prod") || row.InstalledComponents == nil ||
		!strings.Contains(string(row.InstalledComponents), "nginx") {
		t.Fatalf("labels/components projection mismatch: labels=%s components=%s", row.LabelValues, row.InstalledComponents)
	}

	// Omitting components keeps the previous snapshot; an explicit empty list clears it.
	if _, err := ApplyAgentReportTx(db, 101, created.ID, AgentReportUpdate{
		Hostname: "renamed-by-report", OS: "linux", OSVersion: "Ubuntu 24.04",
		CPUCores: 8, MemoryGB: 16, DiskGB: 240, ObservedAt: observedAt.Add(time.Minute), Actor: "agent:9",
	}); err != nil {
		t.Fatalf("second report: %v", err)
	}
	row = fetchHostRow(t, db, created.ID)
	if row.Hostname != "renamed-by-report" || !strings.Contains(string(row.InstalledComponents), "nginx") {
		t.Fatalf("optional hostname/kept components mismatch: %+v components=%s", row, row.InstalledComponents)
	}
	empty := []ComponentEntry{}
	if _, err := ApplyAgentReportTx(db, 101, created.ID, AgentReportUpdate{
		OS: "linux", OSVersion: "Ubuntu 24.04", CPUCores: 4, MemoryGB: 8, DiskGB: 120,
		InstalledComponents: &empty, ObservedAt: observedAt.Add(2 * time.Minute), Actor: "agent:9",
	}); err != nil {
		t.Fatalf("third report: %v", err)
	}
	row = fetchHostRow(t, db, created.ID)
	if string(row.InstalledComponents) != "[]" {
		t.Fatalf("explicit empty components must replace snapshot, got %s", row.InstalledComponents)
	}
}

func assertAgentReportRetiredRejected(t *testing.T, db *gorm.DB, tenantService *HostService) {
	t.Helper()
	retiring, err := tenantService.Create(CreateHostRequest{Hostname: "retired-agent", IP: "10.60.0.22", OS: "linux"}, "7")
	if err != nil {
		t.Fatalf("create retired host: %v", err)
	}
	if _, err := tenantService.TransitionState(retiring.ID, HostStateTransitionRequest{
		Action: HostTransitionRetire, ExpectedStateVersion: retiring.StateVersion,
	}, "7", nil); err != nil {
		t.Fatalf("retire host: %v", err)
	}
	beforeRetired := fetchHostRow(t, db, retiring.ID)
	if _, err := ApplyAgentReportTx(db, 101, retiring.ID, AgentReportUpdate{
		OS: "linux", OSVersion: "changed", CPUCores: 99, MemoryGB: 99, DiskGB: 99, Actor: "agent:1",
	}); err == nil || err.Error() != "business.cmdb.agent.hostRetired" {
		t.Fatalf("retired report error = %v", err)
	}
	afterRetired := fetchHostRow(t, db, retiring.ID)
	if afterRetired.StateVersion != beforeRetired.StateVersion || afterRetired.OSVersion == "changed" {
		t.Fatalf("retired report must not modify host: before=%+v after=%+v", beforeRetired, afterRetired)
	}
}

func assertAgentReportInvalidPayloads(t *testing.T, db *gorm.DB, pending *HostResponse) Host {
	t.Helper()
	beforeInvalid := fetchHostRow(t, db, pending.ID)
	tooMany := make([]ComponentEntry, 101)
	for i := range tooMany {
		tooMany[i] = ComponentEntry{Name: "driver"}
	}
	for name, tc := range map[string]struct {
		update AgentReportUpdate
		want   string
	}{
		"negative-cpu": {AgentReportUpdate{OS: "linux", CPUCores: -1, Actor: "agent:1"}, "common.param_invalid"},
		"nan-memory":   {AgentReportUpdate{OS: "linux", MemoryGB: math.NaN(), Actor: "agent:1"}, "common.param_invalid"},
		"empty-os":     {AgentReportUpdate{OS: " ", CPUCores: 1, Actor: "agent:1"}, "business.cmdb.host.osRequired"},
		"too-many":     {AgentReportUpdate{OS: "linux", CPUCores: 1, InstalledComponents: &tooMany, Actor: "agent:1"}, "common.param_invalid"},
	} {
		if _, err := ApplyAgentReportTx(db, 101, pending.ID, tc.update); err == nil || err.Error() != tc.want {
			t.Fatalf("%s error = %v", name, err)
		}
	}
	afterInvalid := fetchHostRow(t, db, pending.ID)
	if afterInvalid.StateVersion != beforeInvalid.StateVersion || afterInvalid.CPUCores != beforeInvalid.CPUCores {
		t.Fatalf("invalid report must not modify host: before=%+v after=%+v", beforeInvalid, afterInvalid)
	}
	return beforeInvalid
}

func assertAgentReportRollback(t *testing.T, db *gorm.DB, pending *HostResponse, beforeInvalid Host) {
	t.Helper()
	sentinel := errors.New("rollback-sentinel")
	err := db.Transaction(func(tx *gorm.DB) error {
		if _, err := ApplyAgentReportTx(tx, 101, pending.ID, AgentReportUpdate{
			OS: "linux", OSVersion: "rolled-back", CPUCores: 64, MemoryGB: 64, DiskGB: 64, Actor: "agent:1",
		}); err != nil {
			return err
		}
		return sentinel
	})
	if !errors.Is(err, sentinel) {
		t.Fatalf("transaction error = %v", err)
	}
	afterRollback := fetchHostRow(t, db, pending.ID)
	if afterRollback.StateVersion != beforeInvalid.StateVersion || afterRollback.OSVersion == "rolled-back" {
		t.Fatalf("rolled-back report persisted: %+v", afterRollback)
	}
}

func assertAgentReportCrossTenantOtherHost(t *testing.T, db *gorm.DB, otherService *HostService) {
	t.Helper()
	otherHost, err := otherService.Create(CreateHostRequest{Hostname: "other-tenant-agent", IP: "10.60.0.23", OS: "linux"}, "8")
	if err != nil {
		t.Fatalf("create other tenant host: %v", err)
	}
	if _, err := ApplyAgentReportTx(db, 101, otherHost.ID, AgentReportUpdate{
		OS: "linux", CPUCores: 1, Actor: "agent:1",
	}); err == nil || err.Error() != "business.cmdb.agent.hostNotFound" {
		t.Fatalf("cross-tenant other host error = %v", err)
	}
}

func TestApplyAgentReportTxEnforcesTenantLifecycleValidationAndTransaction(t *testing.T) {
	db := setupTestDB(t)
	tenantService := NewHostService(db).WithTenantContext(multiTenantContext(101))
	otherService := NewHostService(db).WithTenantContext(multiTenantContext(202))
	pending, err := tenantService.Create(CreateHostRequest{Hostname: "pending-agent", IP: "10.60.0.21", OS: "linux"}, "7")
	if err != nil {
		t.Fatalf("create pending host: %v", err)
	}
	// Pending lifecycle remains pending while connectivity is observed reachable.
	updatedPending, err := ApplyAgentReportTx(db, 101, pending.ID, AgentReportUpdate{
		OS: "linux", OSVersion: "Debian 12", CPUCores: 2, MemoryGB: 4, DiskGB: 80,
		ObservedAt: time.Now().UTC(), Actor: "agent:1",
	})
	if err != nil {
		t.Fatalf("pending host report: %v", err)
	}
	if updatedPending.Status != HostLifecyclePending || updatedPending.ConnectivityState != HostConnectivityReachable {
		t.Fatalf("pending lifecycle status projection mismatch: %+v", updatedPending)
	}

	// Another tenant cannot update this host.
	if _, err := ApplyAgentReportTx(db, 202, pending.ID, AgentReportUpdate{
		OS: "linux", OSVersion: "x", CPUCores: 1, MemoryGB: 1, DiskGB: 1, Actor: "agent:2",
	}); err == nil || err.Error() != "business.cmdb.agent.hostNotFound" {
		t.Fatalf("cross-tenant report error = %v", err)
	}

	assertAgentReportRetiredRejected(t, db, tenantService)
	beforeInvalid := assertAgentReportInvalidPayloads(t, db, pending)
	assertAgentReportRollback(t, db, pending, beforeInvalid)
	assertAgentReportCrossTenantOtherHost(t, db, otherService)
}
