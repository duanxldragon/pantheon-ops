package release

import (
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func multiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader}
}

// TestReleaseTenantIsolation covers T14's dual-tenant contract for the k8s
// release extension: the idempotency key is unique per tenant rather than
// globally, a replay stays inside its own tenant, and the list query never
// returns another tenant's release.
func TestReleaseTenantIsolation(t *testing.T) {
	db := testmysql.Open(t)
	clusterSvc := cluster.NewClusterService(db)
	if err := clusterSvc.Migrate(); err != nil {
		t.Fatal(err)
	}
	itemA := cluster.Cluster{TenantID: 11, Code: "tenant-release", Name: "Tenant Release A", Environment: "test"}
	itemB := cluster.Cluster{TenantID: 22, Code: "tenant-release", Name: "Tenant Release B", Environment: "test"}
	for _, item := range []*cluster.Cluster{&itemA, &itemB} {
		if err := db.Create(item).Error; err != nil {
			t.Fatal(err)
		}
	}

	base := NewReleaseService(db, clusterSvc)
	if err := base.Migrate(); err != nil {
		t.Fatal(err)
	}
	svcA := base.WithTenantContext(multiTenant(11))
	svcB := base.WithTenantContext(multiTenant(22))

	snapshot := releaseRequestSnapshot{
		Operation: "apply", Name: "api", ClusterID: itemA.ID, Namespace: "default",
		WorkloadType: "deployment", WorkloadName: "api", ContainerName: "api", Image: "api:v2",
	}
	snapshotB := snapshot
	snapshotB.ClusterID = itemB.ID
	createdA, replayA, err := svcA.persistIntentWithKey(snapshot, "same-key", "a", nil)
	if err != nil || replayA {
		t.Fatalf("tenant 11 release: %+v replay=%v err=%v", createdA, replayA, err)
	}
	createdB, replayB, err := svcB.persistIntentWithKey(snapshotB, "same-key", "b", nil)
	if err != nil || replayB {
		t.Fatalf("tenant 22 reusing the same idempotency key: %+v replay=%v err=%v", createdB, replayB, err)
	}
	if createdA.ID == createdB.ID || createdA.TenantID != 11 || createdB.TenantID != 22 {
		t.Fatalf("per-tenant releases = %d/%d tenants %d/%d", createdA.ID, createdB.ID, createdA.TenantID, createdB.TenantID)
	}

	replayed, replay, err := svcA.persistIntentWithKey(snapshot, "same-key", "a", nil)
	if err != nil || !replay || replayed.ID != createdA.ID {
		t.Fatalf("tenant 11 replay = %+v replay=%v err=%v", replayed, replay, err)
	}
	changed := snapshot
	changed.Image = "api:v3"
	if _, _, err := svcA.persistIntentWithKey(changed, "same-key", "a", nil); !errors.Is(err, errReleaseIdempotency) {
		t.Fatalf("tenant 11 conflicting replay err = %v, want %v", err, errReleaseIdempotency)
	}

	listA, err := svcA.List(ReleaseListQuery{Page: 1, PageSize: 10}, nil)
	if err != nil || listA.Total != 1 || listA.Items[0].ID != createdA.ID {
		t.Fatalf("tenant 11 release list = %+v, %v", listA, err)
	}
	listB, err := svcB.List(ReleaseListQuery{Page: 1, PageSize: 10}, nil)
	if err != nil || listB.Total != 1 || listB.Items[0].ID != createdB.ID {
		t.Fatalf("tenant 22 release list = %+v, %v", listB, err)
	}
}
