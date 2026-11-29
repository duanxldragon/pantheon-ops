package ingress

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

// setupIngressService opens an isolated MySQL test database and migrates the
// ingress snapshot table.
func setupIngressService(t *testing.T) *IngressService {
	t.Helper()
	db := testmysql.Open(t)
	svc := NewIngressService(db, nil, nil)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate ingress snapshot table: %v", err)
	}
	return svc
}

// TestReplaceScopedRowsKeepsUnrelatedNamespaces is the privilege guard: a
// namespace-scoped refresh must only touch the namespaces it collected, and
// must never remove rows from another namespace or another cluster.
func TestReplaceScopedRowsKeepsUnrelatedNamespaces(t *testing.T) {
	svc := setupIngressService(t)
	db := svc.db

	const ownedCluster uint64 = 100
	const otherCluster uint64 = 200

	seed := []Ingress{
		{Name: "stale", Namespace: "scope-a", ClusterID: ownedCluster},
		{Name: "keep", Namespace: "scope-b", ClusterID: ownedCluster},
		{Name: "foreign", Namespace: "scope-a", ClusterID: otherCluster},
	}
	if err := db.Create(&seed).Error; err != nil {
		t.Fatalf("seed rows: %v", err)
	}

	synced, err := svc.replaceScopedRows(ownedCluster, map[string]struct{}{"scope-a": {}}, nil)
	if err != nil {
		t.Fatalf("empty refresh should succeed, got %v", err)
	}
	if synced != 0 {
		t.Fatalf("empty refresh synced = %d, want 0", synced)
	}

	var inScope int64
	if err := db.Model(&Ingress{}).Where("cluster_id = ? AND namespace = ?", ownedCluster, "scope-a").Count(&inScope).Error; err != nil {
		t.Fatalf("count scoped rows: %v", err)
	}
	if inScope != 0 {
		t.Fatalf("collected namespace rows should be replaced, got %d remaining", inScope)
	}

	var untouched int64
	if err := db.Model(&Ingress{}).Where("cluster_id = ? AND namespace = ?", ownedCluster, "scope-b").Count(&untouched).Error; err != nil {
		t.Fatalf("count untouched namespace rows: %v", err)
	}
	if untouched != 1 {
		t.Fatalf("uncollected namespace rows must survive, got %d", untouched)
	}

	var foreign int64
	if err := db.Model(&Ingress{}).Where("cluster_id = ?", otherCluster).Count(&foreign).Error; err != nil {
		t.Fatalf("count other cluster rows: %v", err)
	}
	if foreign != 1 {
		t.Fatalf("other cluster rows must survive, got %d", foreign)
	}
}

// TestReplaceScopedRowsPreservesAuditFields keeps created_at/created_by for a
// row that still exists after a refresh, so collection does not reset audit
// metadata on every sync.
func TestReplaceScopedRowsPreservesAuditFields(t *testing.T) {
	svc := setupIngressService(t)
	db := svc.db

	const cluster uint64 = 300
	original := Ingress{Name: "web", Namespace: "scope-a", ClusterID: cluster, CreatedBy: "alice"}
	if err := db.Create(&original).Error; err != nil {
		t.Fatalf("seed row: %v", err)
	}
	var stored Ingress
	if err := db.First(&stored, original.ID).Error; err != nil {
		t.Fatalf("read seeded row: %v", err)
	}
	if stored.CreatedAt.IsZero() {
		t.Fatalf("seeded row should carry created_at")
	}

	rows := []Ingress{{Name: "web", Namespace: "scope-a", ClusterID: cluster, IngressClass: "traefik"}}
	if _, err := svc.replaceScopedRows(cluster, map[string]struct{}{"scope-a": {}}, rows); err != nil {
		t.Fatalf("refresh: %v", err)
	}

	var refreshed []Ingress
	if err := db.Where("cluster_id = ?", cluster).Find(&refreshed).Error; err != nil {
		t.Fatalf("query refreshed rows: %v", err)
	}
	if len(refreshed) != 1 {
		t.Fatalf("row count = %d, want 1", len(refreshed))
	}
	if refreshed[0].CreatedBy != "alice" {
		t.Fatalf("created_by = %q, want preserved alice", refreshed[0].CreatedBy)
	}
	if !refreshed[0].CreatedAt.Equal(stored.CreatedAt) {
		t.Fatalf("created_at = %v, want preserved %v", refreshed[0].CreatedAt, stored.CreatedAt)
	}
	if refreshed[0].IngressClass != "traefik" {
		t.Fatalf("ingress_class = %q, want refreshed traefik", refreshed[0].IngressClass)
	}
}

// TestReplaceScopedRowsIsIdempotent guards against duplicate rows when the same
// snapshot is collected repeatedly.
func TestReplaceScopedRowsIsIdempotent(t *testing.T) {
	svc := setupIngressService(t)
	db := svc.db

	const cluster uint64 = 400
	scope := map[string]struct{}{"scope-a": {}, "scope-b": {}}
	rows := []Ingress{
		{Name: "a", Namespace: "scope-a", ClusterID: cluster, IngressClass: "traefik"},
		{Name: "b", Namespace: "scope-b", ClusterID: cluster},
	}
	for attempt := 0; attempt < 2; attempt++ {
		if _, err := svc.replaceScopedRows(cluster, scope, rows); err != nil {
			t.Fatalf("refresh attempt %d: %v", attempt, err)
		}
	}

	var total int64
	if err := db.Model(&Ingress{}).Where("cluster_id = ?", cluster).Count(&total).Error; err != nil {
		t.Fatalf("count rows: %v", err)
	}
	if total != 2 {
		t.Fatalf("row count after repeated refresh = %d, want 2", total)
	}
}
