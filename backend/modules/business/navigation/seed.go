// Package navigation owns Ops-only menu directories. It deliberately does not
// register a governance module, API, table, or runtime dependency: directories
// are presentation structure shared by independently managed business modules.
package navigation

import (
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/rbacbind"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"gorm.io/gorm"
)

const (
	navigationOwner = "business.navigation"

	resourcesPath       = "/business/resources"
	applicationPath     = "/business/application-delivery"
	resourcesTitleKey   = "operations.navigation.resources"
	applicationTitleKey = "operations.navigation.applicationDelivery"
)

type directorySeed struct {
	Path      string
	TitleKey  string
	Icon      string
	RouteName string
	Sort      int
}

var directorySeeds = []directorySeed{
	{Path: resourcesPath, TitleKey: resourcesTitleKey, Icon: "storage", RouteName: "business-resources", Sort: 1},
	{Path: applicationPath, TitleKey: applicationTitleKey, Icon: "apps", RouteName: "business-application-delivery", Sort: 2},
}

// directoryChildren are existing menu rows. Their IDs and all authorization
// columns stay untouched; only parent_id is changed by this seed.
var directoryChildren = map[string]string{
	"/business/cmdb":            resourcesPath,
	"/business/k8s":             resourcesPath,
	"/business/service-catalog": applicationPath,
	"/business/deploy":          applicationPath,
	"/business/cicd/argocd":     applicationPath,
}

type i18nSeed struct {
	Locale string
	Value  string
}

var directoryI18n = map[string][]i18nSeed{
	resourcesTitleKey: {
		{Locale: "zh-CN", Value: "资源管理"},
		{Locale: "en-US", Value: "Resource Management"},
		{Locale: "ja-JP", Value: "リソース管理"},
		{Locale: "ko-KR", Value: "리소스 관리"},
		{Locale: "fr-FR", Value: "Gestion des ressources"},
	},
	applicationTitleKey: {
		{Locale: "zh-CN", Value: "应用交付"},
		{Locale: "en-US", Value: "Application Delivery"},
		{Locale: "ja-JP", Value: "アプリケーション配信"},
		{Locale: "ko-KR", Value: "애플리케이션 배포"},
		{Locale: "fr-FR", Value: "Livraison des applications"},
	},
}

// Seed is safe to call after all business modules have seeded their own rows.
// It preserves menu identity and role bindings while making the shared IA
// converge on every startup.
func Seed(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("system_menu") {
		return nil
	}
	if err := db.Transaction(func(tx *gorm.DB) error {
		ids := make(map[string]uint64, len(directorySeeds))
		for _, seed := range directorySeeds {
			id, err := upsertDirectory(tx, seed)
			if err != nil {
				return err
			}
			ids[seed.Path] = id
			if err := bindDirectoryAdmin(tx, id); err != nil {
				return err
			}
		}
		for childPath, parentPath := range directoryChildren {
			parentID := ids[parentPath]
			if parentID == 0 {
				continue
			}
			if err := tx.Table("system_menu").Where("path = ?", childPath).Update("parent_id", parentID).Error; err != nil {
				return err
			}
		}
		for _, seed := range directorySeeds {
			if err := refreshDirectoryVisibility(tx, seed.Path, ids[seed.Path]); err != nil {
				return err
			}
		}
		return seedI18n(tx)
	}); err != nil {
		return err
	}
	return contracts.ReloadI18nDefaultCache()
}

func upsertDirectory(tx *gorm.DB, seed directorySeed) (uint64, error) {
	var id uint64
	if err := tx.Table("system_menu").Select("id").Where("path = ?", seed.Path).Limit(1).Pluck("id", &id).Error; err != nil {
		return 0, err
	}
	payload := map[string]any{
		"parent_id":  0,
		"title_key":  seed.TitleKey,
		"path":       seed.Path,
		"component":  "",
		"page_perm":  "",
		"perms":      "",
		"type":       "M",
		"icon":       seed.Icon,
		"route_name": seed.RouteName,
		"module":     navigationOwner,
		"sort":       seed.Sort,
		"is_visible": 1,
		"is_cache":   0,
		"updated_at": time.Now(),
	}
	if id == 0 {
		payload["created_at"] = time.Now()
		if err := tx.Table("system_menu").Create(payload).Error; err != nil {
			return 0, err
		}
		if err := tx.Table("system_menu").Select("id").Where("path = ?", seed.Path).Limit(1).Pluck("id", &id).Error; err != nil {
			return 0, err
		}
		return id, nil
	}
	return id, tx.Table("system_menu").Where("id = ?", id).Updates(payload).Error
}

func bindDirectoryAdmin(tx *gorm.DB, menuID uint64) error {
	if menuID == 0 || !tx.Migrator().HasTable("system_role") || !tx.Migrator().HasTable("system_role_menu") {
		return nil
	}
	var roleID uint64
	if err := tx.Table("system_role").Select("id").Where("role_key = ? AND tenant_id = ?", "admin", tenant.PlatformGlobalTenantID).Limit(1).Pluck("id", &roleID).Error; err != nil {
		return err
	}
	if roleID == 0 {
		return nil
	}
	return rbacbind.EnsureRoleMenu(tx, tenant.PlatformGlobalTenantID, roleID, menuID)
}

func refreshDirectoryVisibility(tx *gorm.DB, path string, id uint64) error {
	if id == 0 {
		return nil
	}
	var children int64
	if err := tx.Table("system_menu").Where("parent_id = ? AND is_visible = ? AND type <> ?", id, 1, "F").Count(&children).Error; err != nil {
		return err
	}
	visible := 0
	if children > 0 {
		visible = 1
	}
	return tx.Table("system_menu").Where("path = ?", path).Update("is_visible", visible).Error
}

func seedI18n(tx *gorm.DB) error {
	if !tx.Migrator().HasTable("system_i18n") {
		return nil
	}
	for key, values := range directoryI18n {
		for _, item := range values {
			var id uint64
			if err := tx.Table("system_i18n").Select("id").Where("module = ? AND locale = ? AND `key` = ?", navigationOwner, item.Locale, key).Limit(1).Pluck("id", &id).Error; err != nil {
				return err
			}
			payload := map[string]any{
				"module":           navigationOwner,
				"group_name":       "menu",
				"key":              key,
				"locale":           item.Locale,
				"value":            item.Value,
				"lifecycle_status": "active",
				"updated_at":       time.Now(),
			}
			if id == 0 {
				payload["created_at"] = time.Now()
				if err := tx.Table("system_i18n").Create(payload).Error; err != nil {
					return err
				}
				continue
			}
			if err := tx.Table("system_i18n").Where("id = ?", id).Updates(payload).Error; err != nil {
				return err
			}
		}
	}
	return nil
}
