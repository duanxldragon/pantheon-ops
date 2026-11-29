package namespace

import (
	"context"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func namespaceMultiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

// TestNamespaceBindingTenantIsolation proves bindings are tenant-owned: the
// same cluster/namespace pair can be bound per tenant, a foreign binding is
// invisible, and the cluster service reached through the binding is rebound to
// the request tenant.
func TestNamespaceBindingTenantIsolation(t *testing.T) {
	db := testmysql.Open(t)
	if db == nil {
		return
	}
	if err := db.AutoMigrate(&cluster.Cluster{}, &NamespaceBinding{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	clusterA := cluster.Cluster{TenantID: 11, Code: "ns-cluster", Name: "Tenant One", Environment: "test", BusinessScopeID: 1, Status: "unknown"}
	clusterB := cluster.Cluster{TenantID: 22, Code: "ns-cluster", Name: "Tenant Two", Environment: "test", BusinessScopeID: 2, Status: "unknown"}
	if err := db.Create(&clusterA).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&clusterB).Error; err != nil {
		t.Fatal(err)
	}
	bindingA := NamespaceBinding{TenantID: 11, ClusterID: clusterA.ID, Namespace: "shared-ns", BusinessScopeID: 1, Environment: "test", AllowedActions: `["workload:scale"]`}
	bindingB := NamespaceBinding{TenantID: 22, ClusterID: clusterB.ID, Namespace: "shared-ns", BusinessScopeID: 2, Environment: "test", AllowedActions: `["configmap:create"]`}
	if err := db.Create(&bindingA).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&bindingB).Error; err != nil {
		t.Fatal(err)
	}

	base := NewNamespaceService(cluster.NewClusterService(db), db)
	tenantOne := base.WithTenantContext(namespaceMultiTenant(11))
	tenantTwo := base.WithTenantContext(namespaceMultiTenant(22))

	if err := tenantOne.RequireWrite(clusterA.ID, "shared-ns", "workload:scale"); err != nil {
		t.Fatalf("tenant one own binding: %v", err)
	}
	if err := tenantTwo.RequireWrite(clusterB.ID, "shared-ns", "configmap:create"); err != nil {
		t.Fatalf("tenant two own binding: %v", err)
	}
	if err := tenantTwo.RequireWrite(clusterA.ID, "shared-ns", "workload:scale"); err == nil {
		t.Fatal("foreign binding was visible through the tenant scope")
	}
	if err := tenantOne.RequireWriteForClusterWithContext(context.Background(), clusterB.ID, "shared-ns", "configmap:create", nil); err == nil {
		t.Fatal("tenant one reached another tenant's cluster")
	}

	readableOne, err := tenantOne.ReadableNamespaces(context.Background(), clusterA.ID, nil)
	if err != nil || len(readableOne) != 1 {
		t.Fatalf("tenant one readable namespaces = %v, %v", readableOne, err)
	}
	if _, ok := readableOne["shared-ns"]; !ok {
		t.Fatal("tenant one lost its own namespace")
	}
	if _, err := tenantOne.ReadableNamespaces(context.Background(), clusterB.ID, nil); err == nil {
		t.Fatal("tenant one listed namespaces of a foreign cluster")
	}
}
