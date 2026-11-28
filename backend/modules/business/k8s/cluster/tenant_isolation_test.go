package cluster

import (
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

func clusterMultiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

func clusterCompatTenant() *tenant.Context {
	return &tenant.Context{TenantID: 0, Mode: tenant.ModeCompat, ResolvedBy: tenant.ResolvedByCompatFallback}
}

func clusterRowTenantID(t *testing.T, db *gorm.DB, model any, id uint64) uint64 {
	t.Helper()
	var tenantID uint64
	if err := db.Model(model).Where("id = ?", id).Pluck("tenant_id", &tenantID).Error; err != nil {
		t.Fatalf("load tenant_id for %T %d: %v", model, id, err)
	}
	return tenantID
}

// TestClusterTenantIsolation covers the dual-tenant contract for registered
// clusters and their credential references: rows carry the creating tenant,
// lists and guessed ids never cross tenants, the same code can exist once per
// tenant, and compat mode still sees only tenant_id=0.
func TestClusterTenantIsolation(t *testing.T) {
	t.Setenv(clusterTestKubeconfigKey, strings.Repeat("a1", 32))
	db := testmysql.Open(t)
	if db == nil {
		return
	}
	if err := db.AutoMigrate(&Cluster{}, &ClusterCredentialRef{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	base := NewClusterService(db)
	tenantOne := base.WithTenantContext(clusterMultiTenant(11))
	tenantTwo := base.WithTenantContext(clusterMultiTenant(22))
	compat := base.WithTenantContext(clusterCompatTenant())

	clusterA, err := tenantOne.Create(CreateClusterRequest{
		Code: "shared-cluster", Name: "Tenant One", Environment: "test",
		Kubeconfig: clusterTestKubeconfig("tenant-one-token"),
	}, "1", 0)
	if err != nil {
		t.Fatalf("tenant one cluster: %v", err)
	}
	if got := clusterRowTenantID(t, db, &Cluster{}, clusterA.ID); got != 11 {
		t.Fatalf("cluster ownership = %d, want 11", got)
	}
	if got := clusterRowTenantID(t, db, &ClusterCredentialRef{}, clusterA.CredentialRefID); got != 11 {
		t.Fatalf("credential ownership = %d, want 11", got)
	}

	clusterB, err := tenantTwo.Create(CreateClusterRequest{
		Code: "shared-cluster", Name: "Tenant Two", Environment: "test",
		Kubeconfig: clusterTestKubeconfig("tenant-two-token"),
	}, "2", 0)
	if err != nil {
		t.Fatalf("tenant two reuse of the same cluster code: %v", err)
	}
	if got := clusterRowTenantID(t, db, &Cluster{}, clusterB.ID); got != 22 {
		t.Fatalf("second cluster ownership = %d, want 22", got)
	}

	list, err := tenantTwo.List(ClusterListQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant two cluster list: %v", err)
	}
	if len(list.Items) != 1 || list.Items[0].ID != clusterB.ID {
		t.Fatalf("tenant two list leaked another tenant: %+v", list.Items)
	}
	if _, err := tenantTwo.GetByID(clusterA.ID, nil); err == nil {
		t.Fatal("cross-tenant cluster read was allowed")
	}
	if _, err := tenantTwo.GetCredential(clusterA.ID, nil); err == nil {
		t.Fatal("cross-tenant credential read was allowed")
	}
	name := "hijacked"
	if _, err := tenantTwo.Update(clusterA.ID, UpdateClusterRequest{Name: &name}, "2", nil); err == nil {
		t.Fatal("cross-tenant cluster update was allowed")
	}
	if err := tenantTwo.Delete(clusterA.ID, nil); err == nil {
		t.Fatal("cross-tenant cluster delete was allowed")
	}
	var reloaded Cluster
	if err := db.First(&reloaded, clusterA.ID).Error; err != nil {
		t.Fatalf("reload tenant one cluster: %v", err)
	}
	if reloaded.Name != "Tenant One" || reloaded.DeletedAt.Valid {
		t.Fatalf("tenant one cluster changed after foreign writes: %+v", reloaded)
	}

	compatCluster, err := compat.Create(CreateClusterRequest{
		Code: "compat-cluster", Name: "Compat", Environment: "test",
		Kubeconfig: clusterTestKubeconfig("compat-token"),
	}, "0", 0)
	if err != nil {
		t.Fatalf("compat cluster: %v", err)
	}
	if got := clusterRowTenantID(t, db, &Cluster{}, compatCluster.ID); got != 0 {
		t.Fatalf("compat cluster ownership = %d, want 0", got)
	}
	compatList, err := compat.List(ClusterListQuery{}, nil)
	if err != nil {
		t.Fatalf("compat cluster list: %v", err)
	}
	if len(compatList.Items) != 1 || compatList.Items[0].ID != compatCluster.ID {
		t.Fatalf("compat list leaked multi-tenant clusters: %+v", compatList.Items)
	}
}
