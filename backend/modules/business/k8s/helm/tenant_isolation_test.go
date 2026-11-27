package helm

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func multiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader}
}

// TestHelmTenantIsolation covers T14's dual-tenant contract for Helm release
// records: two tenants may register the same release name, list only sees its
// own rows, and a cross-tenant delete is a silent no-op rather than a delete.
func TestHelmTenantIsolation(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&HelmRelease{}); err != nil {
		t.Fatal(err)
	}
	svcA := NewHelmService(db).WithTenantContext(multiTenant(11))
	svcB := NewHelmService(db).WithTenantContext(multiTenant(22))

	recA, err := svcA.Create(CreateHelmReleaseRequest{Name: "shared", ClusterID: 1, Namespace: "prod", Chart: "redis", Version: "1.0.0"}, "a")
	if err != nil {
		t.Fatalf("tenant 11 helm release: %v", err)
	}
	recB, err := svcB.Create(CreateHelmReleaseRequest{Name: "shared", ClusterID: 1, Namespace: "prod", Chart: "redis", Version: "1.0.0"}, "b")
	if err != nil {
		t.Fatalf("tenant 22 reusing the same release name: %v", err)
	}
	if recA.ID == recB.ID || recA.TenantID != 11 || recB.TenantID != 22 {
		t.Fatalf("per-tenant releases = %d/%d tenants %d/%d", recA.ID, recB.ID, recA.TenantID, recB.TenantID)
	}

	listA, err := svcA.List(ListQuery{}, nil)
	if err != nil || listA.Total != 1 || listA.Items[0].ID != recA.ID {
		t.Fatalf("tenant 11 helm list = %+v, %v", listA, err)
	}
	listB, err := svcB.List(ListQuery{}, nil)
	if err != nil || listB.Total != 1 || listB.Items[0].ID != recB.ID {
		t.Fatalf("tenant 22 helm list = %+v, %v", listB, err)
	}

	if err := svcB.Delete(recA.ID, nil); err != nil {
		t.Fatalf("cross-tenant delete must not error: %v", err)
	}
	var survived HelmRelease
	if err := db.First(&survived, recA.ID).Error; err != nil {
		t.Fatalf("tenant 11 release was deleted by tenant 22: %v", err)
	}
	if err := svcA.Delete(recA.ID, nil); err != nil {
		t.Fatalf("tenant 11 delete own release: %v", err)
	}
}
