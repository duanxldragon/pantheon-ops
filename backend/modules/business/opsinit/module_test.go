package opsinit

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"gorm.io/gorm"
)

func TestSeedOpsInitModuleIsIdempotent(t *testing.T) {
	db := testmysql.Open(t)
	statements := []string{
		`CREATE TABLE system_role (
			id BIGINT PRIMARY KEY AUTO_INCREMENT,
			tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			role_key VARCHAR(64) NOT NULL,
			UNIQUE KEY uk_system_role_tenant_key (tenant_id, role_key)
		)`,
		`CREATE TABLE system_menu (
			id BIGINT PRIMARY KEY AUTO_INCREMENT,
			parent_id BIGINT,
			title_key VARCHAR(128),
			path VARCHAR(255),
			component VARCHAR(255),
			page_perm VARCHAR(255),
			perms VARCHAR(255),
			type VARCHAR(8),
			icon VARCHAR(64),
			route_name VARCHAR(128),
			module VARCHAR(64),
			sort INT,
			is_visible INT,
			is_cache INT,
			created_at DATETIME,
			updated_at DATETIME
		)`,
		`CREATE TABLE system_role_menu (
			tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			role_id BIGINT UNSIGNED NOT NULL,
			menu_id BIGINT UNSIGNED NOT NULL,
			PRIMARY KEY (tenant_id, role_id, menu_id)
		)`,
		`CREATE TABLE system_role_permission (
			id BIGINT PRIMARY KEY AUTO_INCREMENT,
			tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			role_id BIGINT UNSIGNED NOT NULL,
			permission_key VARCHAR(255) NOT NULL,
			UNIQUE KEY uk_role_permission_tenant (tenant_id, role_id, permission_key)
		)`,
		"CREATE TABLE system_i18n (" +
			"id BIGINT PRIMARY KEY AUTO_INCREMENT," +
			"module VARCHAR(128)," +
			"group_name VARCHAR(64)," +
			"`key` VARCHAR(255)," +
			"locale VARCHAR(16)," +
			"value TEXT," +
			"lifecycle_status VARCHAR(32)," +
			"created_at DATETIME," +
			"updated_at DATETIME" +
			")",
	}
	for _, statement := range statements {
		if err := db.Exec(statement).Error; err != nil {
			t.Fatalf("create opsinit seed table: %v", err)
		}
	}
	if err := db.Exec("INSERT INTO system_role (id, tenant_id, role_key) VALUES (1, 0, 'admin'), (2, 101, 'admin')").Error; err != nil {
		t.Fatalf("seed admin roles: %v", err)
	}

	for attempt := 0; attempt < 2; attempt++ {
		if err := seedOpsInitMenus(db); err != nil {
			t.Fatalf("seed opsinit menus attempt %d: %v", attempt+1, err)
		}
		if err := seedOpsInitI18n(db); err != nil {
			t.Fatalf("seed opsinit i18n attempt %d: %v", attempt+1, err)
		}
	}

	assertOpsInitCount(t, db, "system_menu", "path = ? AND component = ? AND page_perm = ? AND module = ?",
		[]interface{}{opsInitWorkbenchPath, opsInitWorkbenchComponent, opsInitWorkbenchPagePerm, opsInitModuleKey}, 1)
	assertOpsInitCount(t, db, "system_role_menu", "tenant_id = ? AND role_id = ?", []interface{}{0, 1}, 1)
	assertOpsInitCount(t, db, "system_role_menu", "role_id = ?", []interface{}{2}, 0)
	assertOpsInitCount(t, db, "system_role_permission", "tenant_id = ? AND role_id = ? AND permission_key = ?",
		[]interface{}{0, 1, opsInitWorkbenchPagePerm}, 1)
	assertOpsInitCount(t, db, "system_role_permission", "role_id = ?", []interface{}{2}, 0)
	assertOpsInitCount(t, db, "system_i18n", "module = ? AND locale = ? AND `key` = ?",
		[]interface{}{opsInitModuleKey, "zh-CN", opsInitWorkbenchMenuKey}, 1)

	var menuCount int64
	if err := db.Table("system_menu").Count(&menuCount).Error; err != nil {
		t.Fatalf("count system_menu: %v", err)
	}
	if menuCount != 1 {
		t.Fatalf("expected one opsinit menu after reseed, got %d", menuCount)
	}
	var i18nCount int64
	if err := db.Table("system_i18n").Count(&i18nCount).Error; err != nil {
		t.Fatalf("count system_i18n: %v", err)
	}
	if i18nCount != int64(len(opsInitI18nSeeds)) {
		t.Fatalf("expected %d opsinit i18n seeds after reseed, got %d", len(opsInitI18nSeeds), i18nCount)
	}
}

func assertOpsInitCount(t *testing.T, db *gorm.DB, table, where string, args []interface{}, want int64) {
	t.Helper()
	var got int64
	if err := db.Table(table).Where(where, args...).Count(&got).Error; err != nil {
		t.Fatalf("count %s: %v", table, err)
	}
	if got != want {
		t.Fatalf("unexpected %s count for %q: got %d want %d", table, where, got, want)
	}
}
