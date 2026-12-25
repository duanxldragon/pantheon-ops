package opsinit

import (
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/system/i18n"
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
var opsBrandI18nSeeds = []opsBrandI18nSeed{
	{Locale: "zh-CN", Key: "app.name", Value: opsBrandName},
	{Locale: "zh-CN", Key: "app.footer", Value: "Pantheon Ops · 运维业务工作台"},
	{Locale: "zh-CN", Key: "auth.login.entryTag", Value: "统一运维入口"},
	{Locale: "zh-CN", Key: "auth.login.consoleLabel", Value: "运维认证控制台"},
	{Locale: "zh-CN", Key: "auth.login.visualTitle", Value: "运维业务统一工作台"},
	{Locale: "zh-CN", Key: "auth.login.visualDesc", Value: "连接业务域、服务目录与基础设施，统一管理 CMDB、部署、Kubernetes 与可观测性，让运维变更可追溯、可恢复、可验证。"},
	{Locale: "zh-CN", Key: "auth.login.feature.modules", Value: "CMDB 与资产服务目录"},
	{Locale: "zh-CN", Key: "auth.login.feature.security", Value: "受控部署与集群变更"},
	{Locale: "zh-CN", Key: "auth.login.feature.i18n", Value: "多语言运维体验"},
	{Locale: "zh-CN", Key: "auth.login.subtitle", Value: "登录后进入运维工作台，统一管理业务域、服务目录、主机资源与部署任务。"},
	{Locale: "en-US", Key: "app.name", Value: opsBrandName},
	{Locale: "en-US", Key: "app.footer", Value: "Pantheon Ops · Operations Business Console"},
	{Locale: "en-US", Key: "auth.login.entryTag", Value: "Unified Ops Entry"},
	{Locale: "en-US", Key: "auth.login.consoleLabel", Value: "Ops Auth Console"},
	{Locale: "en-US", Key: "auth.login.visualTitle", Value: "Unified Operations Workspace"},
	{Locale: "en-US", Key: "auth.login.visualDesc", Value: "Connect business scopes, service catalogs, and infrastructure. Manage CMDB, deployments, Kubernetes, and observability with traceable, recoverable, and verifiable operations."},
	{Locale: "en-US", Key: "auth.login.feature.modules", Value: "CMDB & Service Catalog"},
	{Locale: "en-US", Key: "auth.login.feature.security", Value: "Controlled Deployments & Cluster Changes"},
	{Locale: "en-US", Key: "auth.login.feature.i18n", Value: "Multilingual Operations Experience"},
	{Locale: "en-US", Key: "auth.login.subtitle", Value: "Sign in to the operations workspace to manage business scopes, service catalogs, hosts, and deployment tasks."},
	{Locale: "ja-JP", Key: "app.name", Value: opsBrandName},
	{Locale: "ja-JP", Key: "app.footer", Value: "Pantheon Ops · 運用業務ワークスペース"},
	{Locale: "ja-JP", Key: "auth.login.entryTag", Value: "統合運用入口"},
	{Locale: "ja-JP", Key: "auth.login.consoleLabel", Value: "運用認証コンソール"},
	{Locale: "ja-JP", Key: "auth.login.visualTitle", Value: "運用業務統合ワークスペース"},
	{Locale: "ja-JP", Key: "auth.login.visualDesc", Value: "ビジネスドメイン、サービスカタログ、インフラを接続し、CMDB、デプロイ、Kubernetes、可観測性を統合管理します。運用変更を追跡・復旧・検証可能にします。"},
	{Locale: "ja-JP", Key: "auth.login.feature.modules", Value: "CMDB と資産サービスカタログ"},
	{Locale: "ja-JP", Key: "auth.login.feature.security", Value: "制御されたデプロイとクラスタ変更"},
	{Locale: "ja-JP", Key: "auth.login.feature.i18n", Value: "多言語運用エクスペリエンス"},
	{Locale: "ja-JP", Key: "auth.login.subtitle", Value: "サインインして運用ワークスペースに入り、ビジネスドメイン、サービスカタログ、ホストリソース、デプロイタスクを管理します。"},
	{Locale: "ko-KR", Key: "app.name", Value: opsBrandName},
	{Locale: "ko-KR", Key: "app.footer", Value: "Pantheon Ops · 운영 비즈니스 콘솔"},
	{Locale: "ko-KR", Key: "auth.login.entryTag", Value: "통합 운영 진입점"},
	{Locale: "ko-KR", Key: "auth.login.consoleLabel", Value: "운영 인증 콘솔"},
	{Locale: "ko-KR", Key: "auth.login.visualTitle", Value: "운영 비즈니스 통합 워크스페이스"},
	{Locale: "ko-KR", Key: "auth.login.visualDesc", Value: "비즈니스 도메인, 서비스 카탈로그, 인프라를 연결하고 CMDB, 배포, Kubernetes, 관측성을 통합 관리합니다. 운영 변경을 추적, 복구, 검증할 수 있습니다."},
	{Locale: "ko-KR", Key: "auth.login.feature.modules", Value: "CMDB 및 자산 서비스 카탈로그"},
	{Locale: "ko-KR", Key: "auth.login.feature.security", Value: "통제된 배포 및 클러스터 변경"},
	{Locale: "ko-KR", Key: "auth.login.feature.i18n", Value: "다국어 운영 경험"},
	{Locale: "ko-KR", Key: "auth.login.subtitle", Value: "로그인하여 운영 워크스페이스에서 비즈니스 도메인, 서비스 카탈로그, 호스트 리소스, 배포 작업을 관리하세요."},
	{Locale: "fr-FR", Key: "app.name", Value: opsBrandName},
	{Locale: "fr-FR", Key: "app.footer", Value: "Pantheon Ops · Console métier d’exploitation"},
	{Locale: "fr-FR", Key: "auth.login.entryTag", Value: "Entrée unifiée d’exploitation"},
	{Locale: "fr-FR", Key: "auth.login.consoleLabel", Value: "Console d’authentification Ops"},
	{Locale: "fr-FR", Key: "auth.login.visualTitle", Value: "Espace de travail unifié des opérations"},
	{Locale: "fr-FR", Key: "auth.login.visualDesc", Value: "Reliez les domaines métier, les catalogues de services et l’infrastructure. Gérez le CMDB, les déploiements, Kubernetes et l’observabilité avec des opérations traçables, récupérables et vérifiables."},
	{Locale: "fr-FR", Key: "auth.login.feature.modules", Value: "CMDB et catalogue de services"},
	{Locale: "fr-FR", Key: "auth.login.feature.security", Value: "Déploiements et changements de cluster contrôlés"},
	{Locale: "fr-FR", Key: "auth.login.feature.i18n", Value: "Expérience d’exploitation multilingue"},
	{Locale: "fr-FR", Key: "auth.login.subtitle", Value: "Connectez-vous à l’espace d’exploitation pour gérer les domaines métier, les catalogues de services, les hôtes et les tâches de déploiement."},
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
				if err := tx.Table("system_menu").Where("id = ?", menuID).Updates(map[string]interface{}{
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
			if err := tx.Table("system_i18n").Where("id = ?", existingID).Updates(payload).Error; err != nil {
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
	return i18n.ReloadDefaultCache()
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
			if err := tx.Table("system_setting").Where("id = ?", row.ID).Updates(map[string]interface{}{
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
		baseDefault, _ := i18n.BuiltinLocaleValue(seed.Locale, seed.Key)
		for _, row := range rows {
			trimmed := strings.TrimSpace(row.Value)
			if trimmed == seed.Value {
				continue
			}
			if trimmed != "" && trimmed != strings.TrimSpace(baseDefault) {
				continue
			}
			if err := tx.Table("system_i18n").Where("id = ?", row.ID).Updates(map[string]interface{}{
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
