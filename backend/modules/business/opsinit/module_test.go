package opsinit

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"gorm.io/gorm"
)

// Register a test-local hook stub so brand seeding can detect Base defaults
// without importing system module internals (depguard blocks that import).
func init() {
	_ = contracts.RegisterI18nHooks(contracts.I18nHooks{
		ReloadDefaultCache: func() error { return nil },
		BuiltinLocaleValue: func(locale, key string) (string, bool) {
			if locale == "en-US" && key == "app.name" {
				return "Pantheon Base", true
			}
			return "", false
		},
	})
}

func TestBuildOpsBrandI18nSeeds(t *testing.T) {
	if len(opsBrandI18nSeeds) == 0 {
		t.Fatal("expected embedded brand i18n seeds")
	}
	perKey := map[string]int{}
	for _, seed := range opsBrandI18nSeeds {
		if seed.Key == "" || seed.Locale == "" || seed.Value == "" {
			t.Fatalf("incomplete brand seed: %+v", seed)
		}
		perKey[seed.Key]++
	}
	for key, count := range perKey {
		if count != len(opsBrandLocaleOrder) {
			t.Fatalf("brand seed %s has %d locales, want %d", key, count, len(opsBrandLocaleOrder))
		}
	}
}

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
		"CREATE TABLE system_setting (" +
			"id BIGINT PRIMARY KEY AUTO_INCREMENT," +
			"tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0," +
			"setting_key VARCHAR(128) NOT NULL," +
			"setting_value TEXT," +
			"value_type VARCHAR(16)," +
			"group_key VARCHAR(32)," +
			"module VARCHAR(64)," +
			"is_public INT," +
			"is_encrypted INT," +
			"remark VARCHAR(255)," +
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
	if err := db.Exec("INSERT INTO system_setting (tenant_id, setting_key, setting_value, value_type, group_key, module, is_public, is_encrypted, remark, created_at, updated_at) VALUES " +
		"(0, 'site.name', 'Pantheon Base', 'string', 'basic', 'system', 1, 0, '', NOW(), NOW())," +
		"(0, 'site.logo', '', 'string', 'basic', 'system', 1, 0, '', NOW(), NOW())," +
		"(77, 'site.name', 'Tenant Custom', 'string', 'basic', 'system', 1, 0, '', NOW(), NOW())").Error; err != nil {
		t.Fatalf("seed system settings: %v", err)
	}
	if err := db.Exec("INSERT INTO system_i18n (module, group_name, `key`, locale, value, lifecycle_status, created_at, updated_at) VALUES " +
		"('system', 'common', 'app.name', 'en-US', 'Pantheon Base', 'active', NOW(), NOW())," +
		"('system', 'common', 'auth.login.visualTitle', 'zh-CN', '自定义标题', 'active', NOW(), NOW())").Error; err != nil {
		t.Fatalf("seed system i18n defaults: %v", err)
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
	wantI18nCount := int64(len(opsInitI18nSeeds) + len(opsBrandI18nSeeds))
	if i18nCount != wantI18nCount {
		t.Fatalf("expected %d opsinit/brand i18n seeds after reseed, got %d", wantI18nCount, i18nCount)
	}
	assertSettingValue(t, db, 0, "site.name", "Pantheon Ops")
	assertSettingValue(t, db, 0, "site.logo", "/brand/pantheon-ops.svg")
	assertSettingValue(t, db, 77, "site.name", "Tenant Custom")
	assertI18nValue(t, db, "en-US", "app.name", "Pantheon Ops")
	assertI18nValue(t, db, "zh-CN", "auth.login.visualTitle", "自定义标题")
	assertI18nValue(t, db, "en-US", "auth.login.visualTitle", "Unified Operations Workspace")
}

func assertSettingValue(t *testing.T, db *gorm.DB, tenantID uint64, key, want string) {
	t.Helper()
	var got string
	if err := db.Table("system_setting").Select("setting_value").
		Where("tenant_id = ? AND setting_key = ?", tenantID, key).Limit(1).Scan(&got).Error; err != nil {
		t.Fatalf("read setting %s: %v", key, err)
	}
	if got != want {
		t.Fatalf("unexpected setting %s for tenant %d: got %q want %q", key, tenantID, got, want)
	}
}

func assertI18nValue(t *testing.T, db *gorm.DB, locale, key, want string) {
	t.Helper()
	var got string
	if err := db.Table("system_i18n").Select("value").
		Where("locale = ? AND `key` = ?", locale, key).Limit(1).Scan(&got).Error; err != nil {
		t.Fatalf("read i18n %s/%s: %v", locale, key, err)
	}
	if got != want {
		t.Fatalf("unexpected i18n %s/%s: got %q want %q", locale, key, got, want)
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
