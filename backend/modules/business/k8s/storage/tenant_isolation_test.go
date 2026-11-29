package storage

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func storageMultiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

// TestStorageSnapshotTenantIsolation seeds PV/PVC/StorageClass snapshots for
// two tenants and proves list plus guessed-id delete never cross the tenant
// boundary.
func TestStorageSnapshotTenantIsolation(t *testing.T) {
	db := testmysql.Open(t)
	if db == nil {
		return
	}
	if err := db.AutoMigrate(&cluster.Cluster{}, &namespace.NamespaceBinding{}, &PV{}, &PVC{}, &StorageClass{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	clusterA := cluster.Cluster{TenantID: 11, Code: "storage-cluster", Name: "Tenant One", Environment: "test", BusinessScopeID: 1, Status: "unknown"}
	clusterB := cluster.Cluster{TenantID: 22, Code: "storage-cluster", Name: "Tenant Two", Environment: "test", BusinessScopeID: 2, Status: "unknown"}
	if err := db.Create(&clusterA).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&clusterB).Error; err != nil {
		t.Fatal(err)
	}
	for _, binding := range []namespace.NamespaceBinding{
		{TenantID: 11, ClusterID: clusterA.ID, Namespace: "default", BusinessScopeID: 1, Environment: "test", AllowedActions: `["delete"]`},
		{TenantID: 22, ClusterID: clusterB.ID, Namespace: "default", BusinessScopeID: 2, Environment: "test", AllowedActions: `["delete"]`},
	} {
		if err := db.Create(&binding).Error; err != nil {
			t.Fatal(err)
		}
	}
	rows := []any{
		&PV{TenantID: 11, Name: "shared-pv", ClusterID: clusterA.ID, BusinessScopeID: 1},
		&PV{TenantID: 22, Name: "shared-pv", ClusterID: clusterB.ID, BusinessScopeID: 2},
		&PVC{TenantID: 11, Name: "shared-pvc", Namespace: "default", ClusterID: clusterA.ID, BusinessScopeID: 1},
		&PVC{TenantID: 22, Name: "shared-pvc", Namespace: "default", ClusterID: clusterB.ID, BusinessScopeID: 2},
		&StorageClass{TenantID: 11, Name: "shared-sc", ClusterID: clusterA.ID, BusinessScopeID: 1},
		&StorageClass{TenantID: 22, Name: "shared-sc", ClusterID: clusterB.ID, BusinessScopeID: 2},
	}
	for _, row := range rows {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}

	base := NewStorageService(db, cluster.NewClusterService(db), namespace.NewNamespaceService(cluster.NewClusterService(db), db))
	tenantOne := base.WithTenantContext(storageMultiTenant(11))
	tenantTwo := base.WithTenantContext(storageMultiTenant(22))

	pvs, err := tenantOne.ListPVs(ListQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant one PV list: %v", err)
	}
	if pvs.Total != 1 || pvs.Items.([]PV)[0].TenantID != 11 {
		t.Fatalf("tenant one PV list = %+v", pvs.Items)
	}
	pvcs, err := tenantOne.ListPVCs(ListQuery{ClusterID: clusterA.ID}, nil)
	if err != nil {
		t.Fatalf("tenant one PVC list: %v", err)
	}
	if pvcs.Total != 1 || pvcs.Items.([]PVC)[0].TenantID != 11 {
		t.Fatalf("tenant one PVC list = %+v", pvcs.Items)
	}
	classes, err := tenantTwo.ListStorageClasses(ListQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant two StorageClass list: %v", err)
	}
	if classes.Total != 1 || classes.Items.([]StorageClass)[0].TenantID != 22 {
		t.Fatalf("tenant two StorageClass list = %+v", classes.Items)
	}
	var foreignPV PV
	if err := db.Where("tenant_id = ?", 11).First(&foreignPV).Error; err != nil {
		t.Fatal(err)
	}
	if err := tenantTwo.DeletePV(foreignPV.ID, nil); err == nil {
		t.Fatal("cross-tenant PV delete was allowed")
	}
	var stillThere PV
	if err := db.First(&stillThere, foreignPV.ID).Error; err != nil {
		t.Fatalf("tenant one PV disappeared: %v", err)
	}
}
