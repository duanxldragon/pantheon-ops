package modulegovernance

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/rbacbind"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	governanceModuleKey        = "business.module_governance"
	governanceMenuKey          = "business.module_governance.menu.title"
	governanceRouteName        = "module-governance"
	governancePath             = "/business/module-governance"
	governanceComponent        = "business/modulegovernance/ModuleGovernancePage"
	governancePagePermission   = permView
	governanceModuleMenuKey    = "operations.module_governance.menu"
	governanceModulePermUpdKey = "business.module_governance.module.permission.update"
	governanceIntegrationKey   = "business.module_governance.integration.permission.update"
	governanceDiagnoseKey      = "business.module_governance.diagnose.permission.view"
)

type menuSeed struct {
	Key       string
	ParentKey string
	TitleKey  string
	Path      string
	Component string
	PagePerm  string
	Perms     string
	Type      string
	Icon      string
	RouteName string
	Module    string
	Sort      int
}

type i18nSeed struct {
	Module string
	Locale string
	Group  string
	Key    string
	Value  string
}

var menuSeeds = []menuSeed{
	{
		Key:       "module-governance",
		ParentKey: "",
		TitleKey:  governanceMenuKey,
		Path:      governancePath,
		Component: governanceComponent,
		PagePerm:  "business:module-governance:view",
		Type:      "C",
		Icon:      "settings",
		RouteName: governanceRouteName,
		Module:    governanceModuleKey,
		Sort:      110,
	},
	{Key: "module-governance-module-update", ParentKey: governanceRouteName, TitleKey: governanceModulePermUpdKey, Perms: "business:module-governance:module:update", Type: "F", Module: governanceModuleKey, Sort: 1},
	{Key: "module-governance-integration-update", ParentKey: governanceRouteName, TitleKey: governanceIntegrationKey, Perms: "business:module-governance:integration:update", Type: "F", Module: governanceModuleKey, Sort: 2},
	{Key: "module-governance-diagnose", ParentKey: governanceRouteName, TitleKey: governanceDiagnoseKey, Perms: "business:module-governance:diagnose:view", Type: "F", Module: governanceModuleKey, Sort: 3},
}

var i18nSeeds = []i18nSeed{
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "menu", Key: governanceMenuKey, Value: "运维平台设置"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "menu", Key: governanceMenuKey, Value: "Ops Platform Settings"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "permission", Key: governanceModulePermUpdKey, Value: "修改模块启停"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "permission", Key: governanceModulePermUpdKey, Value: "Update module activation"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "permission", Key: governanceIntegrationKey, Value: "修改模块集成"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "permission", Key: governanceIntegrationKey, Value: "Update module integrations"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "permission", Key: governanceDiagnoseKey, Value: "查看模块诊断"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "permission", Key: governanceDiagnoseKey, Value: "View module diagnostics"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyUnknownModule, Value: "模块不存在"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyUnknownModule, Value: "Module does not exist"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyNotDisableable, Value: "该内部支撑模块不允许停用"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyNotDisableable, Value: "This internal support module cannot be disabled"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyDependencyMissing, Value: "必需依赖模块未启用"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyDependencyMissing, Value: "A required dependency module is disabled"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyDependencyCycle, Value: "模块依赖存在循环"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyDependencyCycle, Value: "Module dependencies contain a cycle"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyDependencyConflict, Value: "模块之间存在互斥冲突"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyDependencyConflict, Value: "Modules conflict with each other"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyInvalidState, Value: "模块状态无效"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyInvalidState, Value: "Module state is invalid"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyInvalidIntegration, Value: "模块集成不存在"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyInvalidIntegration, Value: "Module integration does not exist"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyIntegrationPrereq, Value: "集成依赖的模块未启用"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyIntegrationPrereq, Value: "An integration prerequisite module is disabled"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyIntegrationRequired, Value: "必需集成不允许关闭"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyIntegrationRequired, Value: "A required integration cannot be disabled"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyInvalidDependencyMode, Value: "模块依赖模式无效"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyInvalidDependencyMode, Value: "Module dependency mode is invalid"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyIntegrationDisabled, Value: "模块集成已关闭"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyIntegrationDisabled, Value: "The module integration is disabled"},
	{Module: governanceModuleKey, Locale: "zh-CN", Group: "error", Key: ErrKeyModuleDisabled, Value: "模块已停用，新写入操作被拒绝"},
	{Module: governanceModuleKey, Locale: "en-US", Group: "error", Key: ErrKeyModuleDisabled, Value: "Module is disabled; write operations are rejected"},
}

// InitModule registers governance routes, seeds and diagnostics. It returns the
// service so the composition root can record runtime state.
func InitModule(r *gin.RouterGroup, db *gorm.DB) (*Service, error) {
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		return nil, err
	}
	if err := RegisterPermissionRoutes(); err != nil {
		return nil, err
	}
	if err := RegisterAuditRoutes(); err != nil {
		return nil, err
	}
	if err := RegisterRequestLimits(); err != nil {
		return nil, err
	}
	handler := NewHandler(service)
	module := contracts.FuncModule{
		ModuleName:    governanceModuleKey,
		MigrateFunc:   func(_ *gorm.DB) error { return service.Migrate() },
		BootstrapFunc: func(_ *gorm.DB) error { return service.Migrate() },
		SeedMenusFunc: seedMenus,
		SeedPermsFunc: func(_ *gorm.DB) error { return nil },
		SeedI18nFunc:  seedI18n,
		Register: func(r *gin.RouterGroup) {
			group, err := contracts.TenantScopedBusinessGroup(r, governancePath, contracts.BusinessTenantGroupOptions{
				DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true,
			})
			if err != nil {
				panic(err)
			}
			handler.RegisterRoutes(group)
		},
	}
	contracts.RegisterBackendModules(r, db, module)
	if err := ValidateCatalog(); err != nil {
		return nil, err
	}
	// Record default runtime state so the process reports active modules.
	for _, d := range catalog {
		service.SetRuntimeState(d.ID, RuntimeActive, "", 1, nil)
	}
	return service, nil
}

// IsIntegrationEnabled is a package-level convenience for optional integration
// checks when no service instance is available (defaults from compiled catalog).
func IsIntegrationEnabled(integrationID string) bool {
	desc, ok := FindIntegration(integrationID)
	if !ok {
		return false
	}
	return desc.DefaultEnabled
}

// ResolveEnabledIntegration reads the persisted switch with compiled default.
func ResolveEnabledIntegration(ctx context.Context, service *Service, integrationID string) bool {
	if service == nil {
		return IsIntegrationEnabled(integrationID)
	}
	enabled, err := service.IntegrationEnabled(ctx, integrationID)
	if err != nil {
		return false
	}
	return enabled
}

func findMenuID(tx *gorm.DB, seed menuSeed) (uint64, error) {
	var menuID uint64
	if seed.Path != "" {
		if err := tx.Table("system_menu").Select("id").Where("path = ?", seed.Path).Limit(1).Pluck("id", &menuID).Error; err != nil {
			return 0, err
		}
	}
	if menuID == 0 && seed.Perms != "" {
		if err := tx.Table("system_menu").Select("id").Where("perms = ?", seed.Perms).Limit(1).Pluck("id", &menuID).Error; err != nil {
			return 0, err
		}
	}
	return menuID, nil
}

func resolveParentMenuID(tx *gorm.DB, parentKey string) (uint64, error) {
	if parentKey == "" {
		return 0, nil
	}
	var parentID uint64
	err := tx.Table("system_menu").Select("id").Where("route_name = ?", parentKey).Limit(1).Pluck("id", &parentID).Error
	return parentID, err
}

func upsertMenuSeed(tx *gorm.DB, seed menuSeed, menuID, parentID uint64) (uint64, error) {
	now := time.Now()
	payload := map[string]interface{}{
		"parent_id":  parentID,
		"title_key":  seed.TitleKey,
		"path":       seed.Path,
		"component":  seed.Component,
		"page_perm":  seed.PagePerm,
		"perms":      seed.Perms,
		"type":       seed.Type,
		"icon":       seed.Icon,
		"route_name": seed.RouteName,
		"module":     seed.Module,
		"sort":       seed.Sort,
		"is_visible": 1,
		"is_cache":   0,
		"updated_at": now,
	}
	if menuID == 0 {
		payload["created_at"] = now
		if err := tx.Table("system_menu").Create(payload).Error; err != nil {
			return 0, err
		}
		if seed.Path != "" {
			var createdID uint64
			if err := tx.Table("system_menu").Select("id").Where("path = ?", seed.Path).Limit(1).Pluck("id", &createdID).Error; err != nil {
				return 0, err
			}
			return createdID, nil
		}
		if seed.Perms != "" {
			var createdID uint64
			if err := tx.Table("system_menu").Select("id").Where("perms = ?", seed.Perms).Limit(1).Pluck("id", &createdID).Error; err != nil {
				return 0, err
			}
			return createdID, nil
		}
		return 0, nil
	}
	if err := tx.Table("system_menu").Where("id = ?", menuID).Updates(payload).Error; err != nil {
		return 0, err
	}
	return menuID, nil
}

func seedMenus(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("system_menu") {
		return nil
	}
	return db.Transaction(func(tx *gorm.DB) error {
		for _, seed := range menuSeeds {
			menuID, err := findMenuID(tx, seed)
			if err != nil {
				return err
			}
			parentID, err := resolveParentMenuID(tx, seed.ParentKey)
			if err != nil {
				return err
			}
			menuID, err = upsertMenuSeed(tx, seed, menuID, parentID)
			if err != nil {
				return err
			}
			if err := bindAdmin(tx, menuID, seed); err != nil {
				return err
			}
		}
		return nil
	})
}

func bindAdmin(tx *gorm.DB, menuID uint64, seed menuSeed) error {
	if menuID == 0 || !tx.Migrator().HasTable("system_role") {
		return nil
	}
	var adminRoleID uint64
	if err := tx.Table("system_role").Select("id").Where("role_key = ? AND tenant_id = ?", "admin", tenant.PlatformGlobalTenantID).Limit(1).Pluck("id", &adminRoleID).Error; err != nil {
		return err
	}
	if adminRoleID == 0 {
		return nil
	}
	if seed.Type != "F" && tx.Migrator().HasTable("system_role_menu") {
		if err := rbacbind.EnsureRoleMenu(tx, tenant.PlatformGlobalTenantID, adminRoleID, menuID); err != nil {
			return err
		}
	}
	if !tx.Migrator().HasTable("system_role_permission") {
		return nil
	}
	for _, key := range []string{strings.TrimSpace(seed.PagePerm), strings.TrimSpace(seed.Perms)} {
		if err := rbacbind.EnsureRolePermission(tx, tenant.PlatformGlobalTenantID, adminRoleID, key); err != nil {
			return err
		}
	}
	return nil
}

func seedI18n(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("system_i18n") {
		return nil
	}
	return db.Transaction(func(tx *gorm.DB) error {
		for _, seed := range i18nSeeds {
			var existingID uint64
			if err := tx.Table("system_i18n").Select("id").Where("module = ? AND locale = ? AND `key` = ?", seed.Module, seed.Locale, seed.Key).Limit(1).Pluck("id", &existingID).Error; err != nil {
				return err
			}
			now := time.Now()
			payload := map[string]interface{}{
				"module":           seed.Module,
				"group_name":       seed.Group,
				"key":              seed.Key,
				"locale":           seed.Locale,
				"value":            seed.Value,
				"lifecycle_status": "active",
				"updated_at":       now,
			}
			if existingID == 0 {
				payload["created_at"] = now
				if err := tx.Table("system_i18n").Create(payload).Error; err != nil {
					return err
				}
				continue
			}
			if err := tx.Table("system_i18n").Where("id = ?", existingID).Updates(payload).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

var _ = errors.New
