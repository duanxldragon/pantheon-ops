package deploy

import (
	"database/sql"
	_ "embed"
	"testing"
)

//go:embed migrations/000045_ops_business_table_prefix_a.up.sql
var tablePrefixUp string

//go:embed migrations/000045_ops_business_table_prefix_a.down.sql
var tablePrefixDown string

// TestBizPrefixMigrationRenamesLegacyTables covers the upgrade path on a real
// MySQL schema: the eight AutoMigrate-only tables move to biz_*, their
// table-embedded index names move with them, rows (and tenant ownership)
// survive, a rerun is a no-op, and down restores the old names without
// deleting rows.
func TestBizPrefixMigrationRenamesLegacyTables(t *testing.T) {
	conn, _ := openExtensionConn(t)
	execAll(t, conn,
		`CREATE TABLE filedist_storage (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(128) NOT NULL, deleted_at DATETIME(3) NULL, PRIMARY KEY (id),
			UNIQUE INDEX uk_filedist_storage_name (tenant_id, name), INDEX idx_filedist_storage_deleted_at (deleted_at)) ENGINE=InnoDB`,
		`CREATE TABLE filedist_file (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			storage_id BIGINT UNSIGNED NOT NULL, deleted_at DATETIME(3) NULL, PRIMARY KEY (id),
			INDEX idx_filedist_file_storage_id (storage_id), INDEX idx_filedist_file_deleted_at (deleted_at)) ENGINE=InnoDB`,
		`CREATE TABLE filedist_task (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			status VARCHAR(32) NOT NULL, PRIMARY KEY (id), INDEX idx_filedist_task_status (status)) ENGINE=InnoDB`,
		`CREATE TABLE filedist_target (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			task_id BIGINT UNSIGNED NOT NULL, PRIMARY KEY (id), INDEX idx_filedist_target_task_id (task_id)) ENGINE=InnoDB`,
		`CREATE TABLE obs_alert_rule (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(128) NOT NULL, datasource_id BIGINT UNSIGNED NOT NULL, PRIMARY KEY (id),
			UNIQUE INDEX uk_obs_alert_rule_name (tenant_id, name), INDEX idx_obs_alert_rule_datasource_id (datasource_id)) ENGINE=InnoDB`,
		`CREATE TABLE obs_alert_event (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			rule_id BIGINT UNSIGNED NOT NULL, PRIMARY KEY (id), INDEX idx_obs_alert_event_rule_id (rule_id)) ENGINE=InnoDB`,
		`CREATE TABLE obs_notification_channel (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(128) NOT NULL, PRIMARY KEY (id), UNIQUE INDEX uk_obs_notification_channel_name (tenant_id, name)) ENGINE=InnoDB`,
		`CREATE TABLE obs_notification_log (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			sent_at DATETIME(3) NOT NULL, PRIMARY KEY (id), INDEX idx_obs_notification_log_sent_at (sent_at)) ENGINE=InnoDB`,
		`INSERT INTO filedist_storage (tenant_id, name) VALUES (0, 'platform'), (7, 'tenant-seven')`,
		`INSERT INTO filedist_file (tenant_id, storage_id) VALUES (0, 1)`,
		`INSERT INTO filedist_task (tenant_id, status) VALUES (0, 'pending')`,
		`INSERT INTO filedist_target (tenant_id, task_id) VALUES (0, 1)`,
		`INSERT INTO obs_alert_rule (tenant_id, name, datasource_id) VALUES (0, 'rule', 1)`,
		`INSERT INTO obs_alert_event (tenant_id, rule_id) VALUES (0, 1)`,
		`INSERT INTO obs_notification_channel (tenant_id, name) VALUES (0, 'channel')`,
		`INSERT INTO obs_notification_log (tenant_id, sent_at) VALUES (0, UTC_TIMESTAMP(3))`,
	)

	applySQLScript(t, conn, tablePrefixUp, "table prefix migration")
	applySQLScript(t, conn, tablePrefixUp, "table prefix migration rerun")

	requireTablePrefixTables(t, conn,
		"filedist_storage", "biz_filedist_storage",
		"filedist_file", "biz_filedist_file",
		"filedist_task", "biz_filedist_task",
		"filedist_target", "biz_filedist_target",
		"obs_alert_rule", "biz_observability_alert_rule",
		"obs_alert_event", "biz_observability_alert_event",
		"obs_notification_channel", "biz_observability_notification_channel",
		"obs_notification_log", "biz_observability_notification_log",
	)

	indexes := []string{
		"biz_filedist_storage:uk_biz_filedist_storage_name",
		"biz_filedist_file:idx_biz_filedist_file_storage_id",
		"biz_filedist_task:idx_biz_filedist_task_status",
		"biz_filedist_target:idx_biz_filedist_target_task_id",
		"biz_observability_alert_rule:uk_biz_observability_alert_rule_name",
		"biz_observability_alert_event:idx_biz_observability_alert_event_rule_id",
		"biz_observability_notification_channel:uk_biz_observability_notification_channel_name",
		"biz_observability_notification_log:idx_biz_observability_notification_log_sent_at",
	}
	for _, index := range indexes {
		table, name := splitTableIndex(t, index)
		requireCount(t, conn, 1, `SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?`, table, name)
	}

	requireCount(t, conn, 2, `SELECT COUNT(*) FROM biz_filedist_storage`)
	requireCount(t, conn, 2, `SELECT COUNT(DISTINCT tenant_id) FROM biz_filedist_storage`)
	requireCount(t, conn, 1, `SELECT COUNT(*) FROM biz_filedist_storage WHERE tenant_id=7 AND name='tenant-seven'`)
	for _, table := range []string{"biz_filedist_file", "biz_filedist_task", "biz_filedist_target", "biz_observability_alert_rule", "biz_observability_alert_event", "biz_observability_notification_channel", "biz_observability_notification_log"} {
		requireCount(t, conn, 1, `SELECT COUNT(*) FROM `+table)
	}

	applySQLScript(t, conn, tablePrefixDown, "table prefix down")
	requireTablePrefixTables(t, conn,
		"biz_filedist_storage", "filedist_storage",
		"biz_filedist_file", "filedist_file",
		"biz_filedist_task", "filedist_task",
		"biz_filedist_target", "filedist_target",
		"biz_observability_alert_rule", "obs_alert_rule",
		"biz_observability_alert_event", "obs_alert_event",
		"biz_observability_notification_channel", "obs_notification_channel",
		"biz_observability_notification_log", "obs_notification_log",
	)
	requireCount(t, conn, 2, `SELECT COUNT(*) FROM filedist_storage`)
	requireCount(t, conn, 1, `SELECT COUNT(*) FROM obs_notification_log`)
	requireCount(t, conn, 1, `SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage' AND INDEX_NAME='uk_filedist_storage_name'`)

	applySQLScript(t, conn, tablePrefixUp, "table prefix migration after down")
	requireCount(t, conn, 1, `SELECT COUNT(*) FROM biz_filedist_storage WHERE tenant_id=7 AND name='tenant-seven'`)
}

// TestBizPrefixMigrationSkipsFreshInstall covers the fresh-install branch: the
// module already created the biz_* tables (and their indexes), so the migration
// must not rename anything or fail.
func TestBizPrefixMigrationSkipsFreshInstall(t *testing.T) {
	conn, _ := openExtensionConn(t)
	execAll(t, conn,
		`CREATE TABLE biz_filedist_storage (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(128) NOT NULL, PRIMARY KEY (id), UNIQUE INDEX uk_biz_filedist_storage_name (tenant_id, name)) ENGINE=InnoDB`,
		`CREATE TABLE biz_observability_alert_rule (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(128) NOT NULL, PRIMARY KEY (id), UNIQUE INDEX uk_biz_observability_alert_rule_name (tenant_id, name)) ENGINE=InnoDB`,
		`INSERT INTO biz_filedist_storage (tenant_id, name) VALUES (4, 'fresh')`,
	)

	applySQLScript(t, conn, tablePrefixUp, "table prefix migration on fresh schema")

	requireCount(t, conn, 1, `SELECT COUNT(*) FROM biz_filedist_storage WHERE tenant_id=4 AND name='fresh'`)
	requireCount(t, conn, 0, `SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage'`)
	requireCount(t, conn, 1, `SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_storage' AND INDEX_NAME='uk_biz_filedist_storage_name'`)
}

func requireTablePrefixTables(t *testing.T, conn *sql.Conn, pairs ...string) {
	t.Helper()
	for i := 0; i < len(pairs); i += 2 {
		oldName, newName := pairs[i], pairs[i+1]
		requireCount(t, conn, 0, `SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?`, oldName)
		requireCount(t, conn, 1, `SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?`, newName)
	}
}

func splitTableIndex(t *testing.T, value string) (string, string) {
	t.Helper()
	for i := 0; i < len(value); i++ {
		if value[i] == ':' {
			return value[:i], value[i+1:]
		}
	}
	t.Fatalf("invalid table:index fixture %q", value)
	return "", ""
}
