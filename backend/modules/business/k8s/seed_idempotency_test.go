package k8s

import (
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestSeedI18nPreservesCustomerOverridesAndIsIdempotent(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.Exec(`CREATE TABLE system_i18n (
		id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
		module VARCHAR(64) NOT NULL,
		group_name VARCHAR(64) NOT NULL DEFAULT 'messages',
		` + "`key`" + ` VARCHAR(128) NOT NULL,
		locale VARCHAR(10) NOT NULL,
		value TEXT NOT NULL,
		remark VARCHAR(255) DEFAULT NULL,
		lifecycle_status VARCHAR(16) NOT NULL DEFAULT 'active',
		lifecycle_marked_at DATETIME(3) DEFAULT NULL,
		created_at DATETIME(3) DEFAULT NULL,
		updated_at DATETIME(3) DEFAULT NULL,
		updated_by VARCHAR(64) DEFAULT NULL,
		KEY idx_test_i18n_lookup (module, locale, ` + "`key`" + `)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).Error; err != nil {
		t.Fatalf("create system_i18n table: %v", err)
	}

	// First run: inserts every default row as system-owned (updated_by NULL).
	if err := seedI18n(db); err != nil {
		t.Fatalf("first seedI18n: %v", err)
	}
	var totalRows, nonSystemOwner int64
	if err := db.Raw("SELECT COUNT(*) FROM system_i18n").Scan(&totalRows).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Raw("SELECT COUNT(*) FROM system_i18n WHERE updated_by IS NOT NULL AND updated_by <> ''").Scan(&nonSystemOwner).Error; err != nil {
		t.Fatal(err)
	}
	distinctSeedKeys := map[string]bool{}
	for _, s := range i18nSeeds {
		distinctSeedKeys[s.Module+"\x00"+s.Locale+"\x00"+s.Key] = true
	}
	if totalRows != int64(len(distinctSeedKeys)) || nonSystemOwner != 0 {
		t.Fatalf("unexpected initial seed rows: total=%d wantDistinct=%d nonSystemOwner=%d", totalRows, len(distinctSeedKeys), nonSystemOwner)
	}

	// Capture baseline timestamps for all system rows before second run.
	type rowState struct {
		ID        uint64     `gorm:"column:id"`
		Value     string     `gorm:"column:value"`
		Status    string     `gorm:"column:lifecycle_status"`
		UpdatedAt *time.Time `gorm:"column:updated_at"`
		UpdatedBy *string    `gorm:"column:updated_by"`
	}
	readState := func(key, locale string) rowState {
		var st rowState
		if err := db.Table("system_i18n").Select("id", "value", "lifecycle_status", "updated_at", "updated_by").
			Where("module = ? AND locale = ? AND `key` = ?", k8sModuleKey, locale, key).Limit(1).Scan(&st).Error; err != nil {
			t.Fatalf("read row %s %s: %v", key, locale, err)
		}
		return st
	}

	// Locate two distinct zh-CN default seeds for legacy-default and customer-override cases.
	var legacyKey, customKey string
	for _, s := range i18nSeeds {
		if s.Locale != "zh-CN" {
			continue
		}
		if legacyKey == "" {
			legacyKey = s.Key
		} else if customKey == "" && s.Key != legacyKey {
			customKey = s.Key
			break
		}
	}
	if legacyKey == "" || customKey == "" {
		t.Fatal("expected at least two zh-CN i18n seeds")
	}

	// Simulate legacy system default value (empty updated_by) with a fixed old timestamp.
	pastTime := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	legacyValue := "历史旧默认 K8s 文案"
	if err := db.Table("system_i18n").Where("module = ? AND locale = ? AND `key` = ?", k8sModuleKey, "zh-CN", legacyKey).
		Updates(map[string]interface{}{"value": legacyValue, "updated_by": "", "updated_at": pastTime}).Error; err != nil {
		t.Fatal(err)
	}
	// Simulate customer custom translation via admin UI (non-empty updated_by, custom value and inactive status).
	customUpdatedAt := time.Date(2026, 2, 2, 12, 0, 0, 0, time.UTC)
	customValue := "客户自定义权限文案XYZ"
	if err := db.Table("system_i18n").Where("module = ? AND locale = ? AND `key` = ?", k8sModuleKey, "zh-CN", customKey).
		Updates(map[string]interface{}{"value": customValue, "updated_by": "customer-admin", "lifecycle_status": "draft", "updated_at": customUpdatedAt}).Error; err != nil {
		t.Fatal(err)
	}

	time.Sleep(20 * time.Millisecond)
	// Second run: must migrate legacy system default, keep all other system rows' updated_at unchanged,
	// and never touch the customer row.
	if err := seedI18n(db); err != nil {
		t.Fatalf("second seedI18n: %v", err)
	}

	legacySt := readState(legacyKey, "zh-CN")
	wantLegacy := ""
	for _, s := range i18nSeeds {
		if s.Key == legacyKey && s.Locale == "zh-CN" {
			wantLegacy = s.Value
		}
	}
	if legacySt.Value != wantLegacy {
		t.Fatalf("legacy system default was not migrated: got %q want %q", legacySt.Value, wantLegacy)
	}
	if legacySt.UpdatedAt == nil || !legacySt.UpdatedAt.After(pastTime) {
		t.Fatalf("expected legacy row updated_at to advance, got %v", legacySt.UpdatedAt)
	}

	customSt := readState(customKey, "zh-CN")
	if customSt.Value != customValue || customSt.UpdatedBy == nil || *customSt.UpdatedBy != "customer-admin" {
		t.Fatalf("customer translation value/owner overwritten: %+v", customSt)
	}
	if customSt.Status != "draft" {
		t.Fatalf("customer lifecycle_status overwritten: got %s", customSt.Status)
	}
	if customSt.UpdatedAt == nil || !customSt.UpdatedAt.Equal(customUpdatedAt) {
		t.Fatalf("customer updated_at changed: got %v want %v", customSt.UpdatedAt, customUpdatedAt)
	}

	// Compare directly against a snapshot taken right before the third run to assert zero no-op writes.
	type tsPair struct {
		ID        uint64     `gorm:"column:id"`
		UpdatedAt *time.Time `gorm:"column:updated_at"`
	}
	var beforeThird []tsPair
	if err := db.Table("system_i18n").Select("id", "updated_at").Find(&beforeThird).Error; err != nil {
		t.Fatal(err)
	}
	beforeMap := make(map[uint64]*time.Time, len(beforeThird))
	for _, p := range beforeThird {
		beforeMap[p.ID] = p.UpdatedAt
	}
	time.Sleep(20 * time.Millisecond)
	if err := seedI18n(db); err != nil {
		t.Fatalf("third seedI18n: %v", err)
	}
	var afterThird []tsPair
	if err := db.Table("system_i18n").Select("id", "updated_at").Find(&afterThird).Error; err != nil {
		t.Fatal(err)
	}
	if len(afterThird) != len(beforeMap) {
		t.Fatalf("row count changed across idempotent runs: %d -> %d", len(beforeMap), len(afterThird))
	}
	for _, p := range afterThird {
		prev := beforeMap[p.ID]
		if (prev == nil) != (p.UpdatedAt == nil) || (prev != nil && p.UpdatedAt != nil && !prev.Equal(*p.UpdatedAt)) {
			t.Fatalf("idempotent third run modified updated_at for row id=%d: %v -> %v", p.ID, prev, p.UpdatedAt)
		}
	}
	// Rollback of system default: only revert rows still equal to the new default and system-owned.
	rollbackDefault := func(beforeVal string) int64 {
		res := db.Table("system_i18n").
			Where("module = ? AND locale = ? AND `key` = ? AND value = ? AND (updated_by IS NULL OR updated_by = '')",
				k8sModuleKey, "zh-CN", legacyKey, wantLegacy).
			Updates(map[string]interface{}{"value": beforeVal})
		if res.Error != nil {
			t.Fatal(res.Error)
		}
		return res.RowsAffected
	}
	if affected := rollbackDefault(legacyValue); affected != 1 {
		t.Fatalf("rollback of default row affected %d rows, want 1", affected)
	}
	if got := readState(legacyKey, "zh-CN").Value; got != legacyValue {
		t.Fatalf("rollback value mismatch: %q", got)
	}
	// Customer row rollback guard: value filter and updated_by filter prevent touching it.
	if affected := int64(db.Table("system_i18n").
		Where("module = ? AND locale = ? AND `key` = ? AND value = ? AND (updated_by IS NULL OR updated_by = '')",
			k8sModuleKey, "zh-CN", customKey, wantLegacy).
		Updates(map[string]interface{}{"value": legacyValue}).RowsAffected); affected != 0 {
		t.Fatalf("customer row must not be touched by rollback, affected=%d", affected)
	}
	if got := readState(customKey, "zh-CN").Value; got != customValue {
		t.Fatalf("customer row changed after rollback: %q", got)
	}
	// Self-heal on next restart re-applies system default cleanly.
	if err := seedI18n(db); err != nil {
		t.Fatal(err)
	}
	if got := readState(legacyKey, "zh-CN").Value; got != wantLegacy {
		t.Fatalf("self-heal after rollback failed: got %q want %q", got, wantLegacy)
	}
}
