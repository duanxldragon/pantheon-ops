package ingress

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func ingressMultiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

// TestIngressSnapshotTenantIsolation seeds one snapshot per tenant and proves
// list, guessed-id delete and the cluster/namespace ownership checks stay inside
// the request tenant.
func TestIngressSnapshotTenantIsolation(t *testing.T) {
	db := testmysql.Open(t)
	if db == nil {
		return
	}
	if err := db.AutoMigrate(&cluster.Cluster{}, &namespace.NamespaceBinding{}, &Ingress{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	clusterA := cluster.Cluster{TenantID: 11, Code: "ingress-cluster", Name: "Tenant One", Environment: "test", BusinessScopeID: 1, Status: "unknown"}
	clusterB := cluster.Cluster{TenantID: 22, Code: "ingress-cluster", Name: "Tenant Two", Environment: "test", BusinessScopeID: 2, Status: "unknown"}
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
	ingressA := Ingress{TenantID: 11, Name: "shared-ingress", Namespace: "default", ClusterID: clusterA.ID, BusinessScopeID: 1, Status: "active"}
	ingressB := Ingress{TenantID: 22, Name: "shared-ingress", Namespace: "default", ClusterID: clusterB.ID, BusinessScopeID: 2, Status: "active"}
	if err := db.Create(&ingressA).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&ingressB).Error; err != nil {
		t.Fatal(err)
	}

	base := NewIngressService(db, cluster.NewClusterService(db), namespace.NewNamespaceService(cluster.NewClusterService(db), db))
	tenantOne := base.WithTenantContext(ingressMultiTenant(11))
	tenantTwo := base.WithTenantContext(ingressMultiTenant(22))

	listA, err := tenantOne.List(IngressListQuery{ClusterID: clusterA.ID}, nil)
	if err != nil {
		t.Fatalf("tenant one ingress list: %v", err)
	}
	if listA.Total != 1 || listA.Items[0].ID != ingressA.ID {
		t.Fatalf("tenant one ingress list = %+v", listA.Items)
	}
	if err := tenantTwo.Delete(ingressA.ID, nil); err == nil {
		t.Fatal("cross-tenant ingress delete was allowed")
	}
	listB, err := tenantTwo.List(IngressListQuery{ClusterID: clusterB.ID}, nil)
	if err != nil {
		t.Fatalf("tenant two ingress list: %v", err)
	}
	if listB.Total != 1 || listB.Items[0].ID != ingressB.ID {
		t.Fatalf("tenant two ingress list = %+v", listB.Items)
	}
}
