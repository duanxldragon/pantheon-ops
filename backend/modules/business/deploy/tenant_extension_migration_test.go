package deploy

import (
	"context"
	"database/sql"
	_ "embed"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

//go:embed migrations/000043_extension_business_tenant_ownership.up.sql
var extensionTenantOwnershipUp string

//go:embed migrations/000043_extension_business_tenant_ownership.down.sql
var extensionTenantOwnershipDown string

func createLegacyExtensionTables(t *testing.T, conn *sql.Conn) {
	t.Helper()
	legacy := []string{
		`CREATE TABLE biz_argocd_server (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			name VARCHAR(128) NOT NULL,
			endpoint VARCHAR(256) NOT NULL,
			PRIMARY KEY (id),
			UNIQUE INDEX idx_biz_argocd_server_name (name)
		) ENGINE=InnoDB`,
		`CREATE TABLE filedist_storage (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			name VARCHAR(128) NOT NULL,
			type VARCHAR(32) NOT NULL,
			PRIMARY KEY (id),
			UNIQUE INDEX idx_filedist_storage_name (name)
		) ENGINE=InnoDB`,
		`CREATE TABLE biz_k8s_release (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			idempotency_key VARCHAR(128) NOT NULL,
			PRIMARY KEY (id),
			UNIQUE INDEX uk_k8s_release_idempotency (idempotency_key)
		) ENGINE=InnoDB`,
	}
	for _, statement := range legacy {
		if _, err := conn.ExecContext(context.Background(), statement); err != nil {
			t.Fatal(err)
		}
	}
}

// TestExtensionTenantOwnershipMigrationUpgradesLegacyNameKeys verifies the T14
// schema contract on the legacy-upgrade path: extension tables without
// tenant_id gain it, their global natural-name keys become tenant-first, two
// tenants may reuse a name, and a duplicate inside one tenant is still rejected.
func TestExtensionTenantOwnershipMigrationUpgradesLegacyNameKeys(t *testing.T) {
	db := testmysql.Open(t)
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	conn, err := sqlDB.Conn(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	createLegacyExtensionTables(t, conn)
	applySQLScript(t, conn, extensionTenantOwnershipUp, "T14 migration")
	applySQLScript(t, conn, extensionTenantOwnershipUp, "T14 migration rerun")
	applySQLScript(t, conn, extensionTenantOwnershipDown, "T14 down migration")

	requireTenantFirstIndex(t, conn, "biz_argocd_server", "idx_biz_argocd_server_name", []string{"tenant_id", "name"})
	requireTenantFirstIndex(t, conn, "filedist_storage", "idx_filedist_storage_name", []string{"tenant_id", "name"})
	requireTenantFirstIndex(t, conn, "biz_k8s_release", "uk_k8s_release_idempotency", []string{"tenant_id", "idempotency_key"})

	insert := func(sqlText string) error {
		_, err := conn.ExecContext(ctx, sqlText)
		return err
	}
	if err := insert(`INSERT INTO biz_argocd_server (name, endpoint, tenant_id) VALUES ('argocd','https://a',0)`); err != nil {
		t.Fatalf("tenant 0 server: %v", err)
	}
	if err := insert(`INSERT INTO biz_argocd_server (name, endpoint, tenant_id) VALUES ('argocd','https://b',7)`); err != nil {
		t.Fatalf("tenant 7 same-name server: %v", err)
	}
	if err := insert(`INSERT INTO biz_argocd_server (name, endpoint, tenant_id) VALUES ('argocd','https://c',0)`); err == nil {
		t.Fatal("duplicate server name inside tenant 0 was accepted")
	}
	if err := insert(`INSERT INTO filedist_storage (name, type, tenant_id) VALUES ('files','local',0)`); err != nil {
		t.Fatalf("tenant 0 storage: %v", err)
	}
	if err := insert(`INSERT INTO filedist_storage (name, type, tenant_id) VALUES ('files','local',7)`); err != nil {
		t.Fatalf("tenant 7 same-name storage: %v", err)
	}
	if err := insert(`INSERT INTO filedist_storage (name, type, tenant_id) VALUES ('files','local',7)`); err == nil {
		t.Fatal("duplicate storage name inside tenant 7 was accepted")
	}
	if err := insert(`INSERT INTO biz_k8s_release (idempotency_key, tenant_id) VALUES ('key-1',0)`); err != nil {
		t.Fatalf("tenant 0 release: %v", err)
	}
	if err := insert(`INSERT INTO biz_k8s_release (idempotency_key, tenant_id) VALUES ('key-1',7)`); err != nil {
		t.Fatalf("tenant 7 same-key release: %v", err)
	}
	if err := insert(`INSERT INTO biz_k8s_release (idempotency_key, tenant_id) VALUES ('key-1',7)`); err == nil {
		t.Fatal("duplicate idempotency key inside tenant 7 was accepted")
	}

	for _, table := range []string{"biz_argocd_server", "filedist_storage", "biz_k8s_release"} {
		var count int
		if err := conn.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME='tenant_id'`, table).Scan(&count); err != nil || count != 1 {
			t.Fatalf("%s.tenant_id column count = %d, err=%v", table, count, err)
		}
	}
}
