package cmdb

import (
	"context"
	"testing"
	"time"

	cmdbhost "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestHostDiscoveryCapabilityIsTenantScopedAndPreservesPlatformFields(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&cmdbhost.Host{}); err != nil {
		t.Fatalf("AutoMigrate host: %v", err)
	}
	hostA := cmdbhost.Host{
		TenantID:          11,
		Hostname:          "tenant-a-host",
		IP:                "10.71.0.1",
		SSHPort:           22,
		OS:                "linux",
		Owner:             "owner-a",
		Remark:            "keep-me",
		LifecycleState:    cmdbhost.HostLifecycleAssigned,
		ConnectivityState: cmdbhost.HostConnectivityUnknown,
	}
	hostB := cmdbhost.Host{
		TenantID:          22,
		Hostname:          "tenant-b-host",
		IP:                "10.71.0.2",
		SSHPort:           22,
		OS:                "linux",
		Owner:             "owner-b",
		ConnectivityState: cmdbhost.HostConnectivityUnknown,
	}
	if err := db.Create(&hostA).Error; err != nil {
		t.Fatalf("seed host A: %v", err)
	}
	if err := db.Create(&hostB).Error; err != nil {
		t.Fatalf("seed host B: %v", err)
	}

	capability := NewDeployCMDBCapability(db)
	tenantA := &tenant.Context{TenantID: 11, Mode: tenant.ModeMulti}
	tenantB := &tenant.Context{TenantID: 22, Mode: tenant.ModeMulti}
	ctx := context.Background()

	snapshotsA, err := capability.ListHostSnapshots(ctx, tenantA)
	if err != nil {
		t.Fatalf("ListHostSnapshots tenant A: %v", err)
	}
	if len(snapshotsA) != 1 || snapshotsA[0].ID != hostA.ID || snapshotsA[0].Hostname != hostA.Hostname || snapshotsA[0].SSHPort != 22 {
		t.Fatalf("tenant A snapshots leak or mismatch: %+v", snapshotsA)
	}
	snapshotsB, err := capability.ListHostSnapshots(ctx, tenantB)
	if err != nil {
		t.Fatalf("ListHostSnapshots tenant B: %v", err)
	}
	if len(snapshotsB) != 1 || snapshotsB[0].ID != hostB.ID {
		t.Fatalf("tenant B snapshots leak or mismatch: %+v", snapshotsB)
	}

	observed := time.Now().UTC().Truncate(time.Second)
	if err := capability.RecordHostConnectivity(ctx, tenantB, hostA.ID, "reachable", observed); err != nil {
		t.Fatalf("RecordHostConnectivity cross-tenant: %v", err)
	}
	var reloadedA cmdbhost.Host
	if err := db.First(&reloadedA, hostA.ID).Error; err != nil {
		t.Fatalf("reload host A: %v", err)
	}
	if reloadedA.ConnectivityState != cmdbhost.HostConnectivityUnknown || reloadedA.ConnectivityObservedAt != nil {
		t.Fatalf("cross-tenant write changed host A: %+v", reloadedA)
	}

	if err := capability.RecordHostConnectivity(ctx, tenantA, hostA.ID, "reachable", observed); err != nil {
		t.Fatalf("RecordHostConnectivity tenant A: %v", err)
	}
	if err := db.First(&reloadedA, hostA.ID).Error; err != nil {
		t.Fatalf("reload host A: %v", err)
	}
	if reloadedA.ConnectivityState != cmdbhost.HostConnectivityReachable || reloadedA.ConnectivityObservedAt == nil || !reloadedA.ConnectivityObservedAt.Equal(observed) {
		t.Fatalf("connectivity not recorded: %+v", reloadedA)
	}
	if reloadedA.Owner != "owner-a" || reloadedA.Remark != "keep-me" || reloadedA.LifecycleState != cmdbhost.HostLifecycleAssigned {
		t.Fatalf("platform-authoritative fields were overwritten: %+v", reloadedA)
	}
}
