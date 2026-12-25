package opsinit

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/rbacbind"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	opsInitModuleKey          = "business.opsinit"
	opsInitWorkbenchMenuKey   = "business.opsinit.workbench.title"
	opsInitWorkbenchRouteKey  = "ops-workbench"
	opsInitWorkbenchPath      = "/ops/workbench"
	opsInitWorkbenchComponent = "business/opsinit/OpsWorkbench"
	opsInitWorkbenchPagePerm  = "business:opsinit:workbench:view"
	opsBrandName              = "Pantheon Ops"
	opsBrandLogo              = "/brand/pantheon-ops.svg"
	idColumnWhere             = "id = ?"
)

type opsInitMenuSeed struct {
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

type opsInitI18nSeed struct {
	Module string
	Locale string
	Group  string
	Key    string
	Value  string
}

var opsInitMenuSeeds = []opsInitMenuSeed{
	{
		Key:       "ops-workbench",
		ParentKey: "",
		TitleKey:  opsInitWorkbenchMenuKey,
		Path:      opsInitWorkbenchPath,
		Component: opsInitWorkbenchComponent,
		PagePerm:  opsInitWorkbenchPagePerm,
		Type:      "C",
		Icon:      "dashboard",
		RouteName: opsInitWorkbenchRouteKey,
		Module:    opsInitModuleKey,
		Sort:      100,
	},
}

var opsInitI18nSeeds = []opsInitI18nSeed{
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "menu", Key: "app.workspace.ops", Value: "运维控制台"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "menu", Key: "app.workspace.ops", Value: "Operations Console"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "menu", Key: opsInitWorkbenchMenuKey, Value: "运维工作台"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "menu", Key: opsInitWorkbenchMenuKey, Value: "Operations Workbench"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.subtitle", Value: "按授权查看待处置的失败部署与常用运维入口。"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.subtitle", Value: "See the failed deployments that need action and the common operations entries you are authorized to use."},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.refresh", Value: "刷新"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.refresh", Value: "Refresh"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.failedTasks", Value: "失败部署任务"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.failedTasks", Value: "Failed deployments"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.failedTasksDesc", Value: "最近失败的部署，可直接进入同一任务与失败节点"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.failedTasksDesc", Value: "Recently failed deployments; open the same task and failed node"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.failedTasksEmpty", Value: "当前没有失败的部署任务"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.failedTasksEmpty", Value: "No failed deployment task"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.failedBadge", Value: "失败"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.failedBadge", Value: "Failed"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.openTask", Value: "进入任务"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.openTask", Value: "Open task"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.unassignedService", Value: "未绑定服务实例"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.unassignedService", Value: "No service instance"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.unassignedScope", Value: "未绑定业务域"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.unassignedScope", Value: "No business scope"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.loadError", Value: "失败部署任务加载失败，请稍后重试。"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.loadError", Value: "Failed to load failed deployments. Try again later."},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.workbench.emptyEntries", Value: "当前没有可用的运维入口，请联系管理员分配业务权限。"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.workbench.emptyEntries", Value: "No operations entry is available. Ask an administrator for business permissions."},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.deploy", Value: "部署任务"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.deploy", Value: "Deployment tasks"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.deployDesc", Value: "查看部署进度与失败恢复"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.deployDesc", Value: "Follow progress and recover failures"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.k8s", Value: "Kubernetes 工作负载"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.k8s", Value: "Kubernetes workloads"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.k8sDesc", Value: "按命名空间定位异常工作负载"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.k8sDesc", Value: "Find unhealthy workloads by namespace"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.alerts", Value: "告警中心"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.alerts", Value: "Alert center"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.alertsDesc", Value: "处置触发中的告警与静默"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.alertsDesc", Value: "Handle firing alerts and silences"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.cmdb", Value: "主机资源台账"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.cmdb", Value: "Host inventory"},
	{Module: opsInitModuleKey, Locale: "zh-CN", Group: "page", Key: "business.opsinit.entry.cmdbDesc", Value: "查看主机资产与采集覆盖"},
	{Module: opsInitModuleKey, Locale: "en-US", Group: "page", Key: "business.opsinit.entry.cmdbDesc", Value: "Review host assets and collection coverage"},
}

type opsBrandI18nSeed struct {
	Locale string
	Key    string
	Value  string
}

// opsBrandI18nSeeds override Base brand copy only when the stored row is
// missing or still equals the Base built-in default; operator customizations stay intact.
var opsBrandLocaleOrder = [...]string{"zh-CN", "en-US", "ja-JP", "ko-KR", "fr-FR"}

//go:embed brand_i18n.json
var opsBrandTranslationsJSON []byte

type opsBrandTranslation struct {
	Key    string   `json:"key"`
	Values []string `json:"values"`
}

var opsBrandI18nSeeds = buildOpsBrandI18nSeeds()

func buildOpsBrandI18nSeeds() []opsBrandI18nSeed {
	var translations []opsBrandTranslation
	if err := json.Unmarshal(opsBrandTranslationsJSON, &translations); err != nil {
		panic(fmt.Sprintf("opsinit: decode brand_i18n.json: %v", err))
	}
	seeds := make([]opsBrandI18nSeed, 0, len(translations)*len(opsBrandLocaleOrder))
	for _, entry := range translations {
		if len(entry.Values) != len(opsBrandLocaleOrder) {
			panic(fmt.Sprintf("opsinit: brand translation %q has %d locales, want %d", entry.Key, len(entry.Values), len(opsBrandLocaleOrder)))
		}
		for index, value := range entry.Values {
			seeds = append(seeds, opsBrandI18nSeed{Locale: opsBrandLocaleOrder[index], Key: entry.Key, Value: value})
		}
	}
	return seeds
}

func opsInitBackendModule() contracts.FuncModule {
	return contracts.FuncModule{
		ModuleName:    opsInitModuleKey,
		SeedMenusFunc: seedOpsInitMenus,
		SeedI18nFunc:  seedOpsInitI18n,
	}
}

func registerOpsInitModule(r *gin.RouterGroup, db *gorm.DB) {
	contracts.RegisterBackendModules(r, db, opsInitBackendModule())
}

func seedOpsInitMenus(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("system_menu") {
		return nil
	}
	return db.Transaction(func(tx *gorm.DB) error {
		for _, seed := range opsInitMenuSeeds {
			var menuID uint64
			if err := tx.Table("system_menu").Select("id").Where("path = ?", seed.Path).Limit(1).Pluck("id", &menuID).Error; err != nil {
				return err
			}
			if menuID == 0 {
				payload := map[string]interface{}{
					"parent_id":  0,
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
					"created_at": time.Now(),
					"updated_at": time.Now(),
				}
				if err := tx.Table("system_menu").Create(payload).Error; err != nil {
					return err
				}
				if err := tx.Table("system_menu").Select("id").Where("path = ?", seed.Path).Limit(1).Pluck("id", &menuID).Error; err != nil {
					return err
				}
			} else {
				if err := tx.Table("system_menu").Where(idColumnWhere, menuID).Updates(map[string]interface{}{
					"title_key":  seed.TitleKey,
					"component":  seed.Component,
					"page_perm":  seed.PagePerm,
					"perms":      seed.Perms,
					"type":       seed.Type,
					"icon":       seed.Icon,
					"route_name": seed.RouteName,
					"module":     seed.Module,
					"sort":       seed.Sort,
					"is_visible": 1,
					"updated_at": time.Now(),
				}).Error; err != nil {
					return err
				}
			}
			if err := bindOpsInitAdmin(tx, menuID, seed); err != nil {
				return err
			}
		}
		return nil
	})
}

func bindOpsInitAdmin(tx *gorm.DB, menuID uint64, seed opsInitMenuSeed) error {
	if menuID == 0 || !tx.Migrator().HasTable("system_role") {
		return nil
	}
	var adminRoleID uint64
	if err := tx.Table("system_role").Select("id").
		Where("role_key = ? AND tenant_id = ?", "admin", tenant.PlatformGlobalTenantID).
		Limit(1).Pluck("id", &adminRoleID).Error; err != nil {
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
	for _, permissionKey := range []string{strings.TrimSpace(seed.PagePerm), strings.TrimSpace(seed.Perms)} {
		if err := rbacbind.EnsureRolePermission(tx, tenant.PlatformGlobalTenantID, adminRoleID, permissionKey); err != nil {
			return err
		}
	}
	return nil
}

func seedOpsInitI18n(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("system_i18n") {
		return nil
	}
	err := db.Transaction(func(tx *gorm.DB) error {
		for _, seed := range opsInitI18nSeeds {
			var existingID uint64
			if err := tx.Table("system_i18n").Select("id").
				Where("module = ? AND locale = ? AND `key` = ?", seed.Module, seed.Locale, seed.Key).
				Limit(1).Pluck("id", &existingID).Error; err != nil {
				return err
			}
			payload := map[string]interface{}{
				"module":           seed.Module,
				"group_name":       seed.Group,
				"key":              seed.Key,
				"locale":           seed.Locale,
				"value":            seed.Value,
				"lifecycle_status": "active",
				"updated_at":       time.Now(),
			}
			if existingID == 0 {
				payload["created_at"] = time.Now()
				if err := tx.Table("system_i18n").Create(payload).Error; err != nil {
					return err
				}
				continue
			}
			if err := tx.Table("system_i18n").Where(idColumnWhere, existingID).Updates(payload).Error; err != nil {
				return err
			}
		}
		if err := seedOpsBrandSettings(tx); err != nil {
			return err
		}
		if err := seedOpsBrandI18n(tx); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return err
	}
	return contracts.ReloadI18nDefaultCache()
}

func seedOpsBrandSettings(tx *gorm.DB) error {
	if !tx.Migrator().HasTable("system_setting") {
		return nil
	}
	seeds := []struct {
		Key          string
		Value        string
		BaseDefaults []string
	}{
		{Key: "site.name", Value: opsBrandName, BaseDefaults: []string{"", "Pantheon Base"}},
		{Key: "site.logo", Value: opsBrandLogo, BaseDefaults: []string{"", "/favicon.svg"}},
	}
	for _, seed := range seeds {
		var rows []struct {
			ID           uint64
			SettingValue string
		}
		if err := tx.Table("system_setting").Select("id, setting_value").
			Where("tenant_id = ? AND setting_key = ?", 0, seed.Key).Find(&rows).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			payload := map[string]interface{}{
				"tenant_id":     0,
				"setting_key":   seed.Key,
				"setting_value": seed.Value,
				"value_type":    "string",
				"group_key":     "basic",
				"module":        "system",
				"is_public":     1,
				"is_encrypted":  0,
				"remark":        "system.setting.remark." + seed.Key,
				"created_at":    time.Now(),
				"updated_at":    time.Now(),
			}
			if err := tx.Table("system_setting").Create(payload).Error; err != nil {
				return err
			}
			continue
		}
		for _, row := range rows {
			if !matchesBrandDefault(row.SettingValue, seed.BaseDefaults, seed.Value) {
				continue
			}
			if err := tx.Table("system_setting").Where(idColumnWhere, row.ID).Updates(map[string]interface{}{
				"setting_value": seed.Value,
				"is_public":     1,
				"updated_at":    time.Now(),
			}).Error; err != nil {
				return err
			}
		}
	}
	return nil
}

func seedOpsBrandI18n(tx *gorm.DB) error {
	for _, seed := range opsBrandI18nSeeds {
		var rows []struct {
			ID    uint64
			Value string
		}
		if err := tx.Table("system_i18n").Select("id, value").
			Where("locale = ? AND `key` = ?", seed.Locale, seed.Key).Find(&rows).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			if err := tx.Table("system_i18n").Create(map[string]interface{}{
				"module":           opsInitModuleKey,
				"group_name":       "brand",
				"key":              seed.Key,
				"locale":           seed.Locale,
				"value":            seed.Value,
				"lifecycle_status": "active",
				"created_at":       time.Now(),
				"updated_at":       time.Now(),
			}).Error; err != nil {
				return err
			}
			continue
		}
		baseDefault, _ := contracts.BuiltinI18nLocaleValue(seed.Locale, seed.Key)
		for _, row := range rows {
			trimmed := strings.TrimSpace(row.Value)
			if trimmed == seed.Value {
				continue
			}
			if trimmed != "" && trimmed != strings.TrimSpace(baseDefault) {
				continue
			}
			if err := tx.Table("system_i18n").Where(idColumnWhere, row.ID).Updates(map[string]interface{}{
				"module":           opsInitModuleKey,
				"group_name":       "brand",
				"value":            seed.Value,
				"lifecycle_status": "active",
				"updated_at":       time.Now(),
			}).Error; err != nil {
				return err
			}
		}
	}
	return nil
}

func matchesBrandDefault(existing string, baseDefaults []string, brandValue string) bool {
	trimmed := strings.TrimSpace(existing)
	if trimmed == brandValue {
		return false
	}
	for _, defaultValue := range baseDefaults {
		if trimmed == strings.TrimSpace(defaultValue) {
			return true
		}
	}
	return false
}
