package opsinit

import (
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

type opsBrandTranslation struct {
	Key    string
	Values [5]string
}

var opsBrandTranslations = []opsBrandTranslation{
	{Key: "app.name", Values: [5]string{opsBrandName, opsBrandName, opsBrandName, opsBrandName, opsBrandName}},
	{Key: "app.footer", Values: [5]string{
		"Pantheon Ops · 运维业务工作台",
		"Pantheon Ops · Operations Business Console",
		"Pantheon Ops · 運用業務ワークスペース",
		"Pantheon Ops · 운영 비즈니스 콘솔",
		"Pantheon Ops · Console métier d’exploitation",
	}},
	{Key: "auth.login.entryTag", Values: [5]string{
		"统一运维入口",
		"Unified Ops Entry",
		"統合運用入口",
		"통합 운영 진입점",
		"Entrée unifiée d’exploitation",
	}},
	{Key: "auth.login.consoleLabel", Values: [5]string{
		"运维认证控制台",
		"Ops Auth Console",
		"運用認証コンソール",
		"운영 인증 콘솔",
		"Console d’authentification Ops",
	}},
	{Key: "auth.login.visualTitle", Values: [5]string{
		"运维业务统一工作台",
		"Unified Operations Workspace",
		"運用業務統合ワークスペース",
		"운영 비즈니스 통합 워크스페이스",
		"Espace de travail unifié des opérations",
	}},
	{Key: "auth.login.visualDesc", Values: [5]string{
		"连接业务域、服务目录与基础设施，统一管理 CMDB、部署、Kubernetes 与可观测性，让运维变更可追溯、可恢复、可验证。",
		"Connect business scopes, service catalogs, and infrastructure. Manage CMDB, deployments, Kubernetes, and observability with traceable, recoverable, and verifiable operations.",
		"ビジネスドメイン、サービスカタログ、インフラを接続し、CMDB、デプロイ、Kubernetes、可観測性を統合管理します。運用変更を追跡・復旧・検証可能にします。",
		"비즈니스 도메인, 서비스 카탈로그, 인프라를 연결하고 CMDB, 배포, Kubernetes, 관측성을 통합 관리합니다. 운영 변경을 추적, 복구, 검증할 수 있습니다.",
		"Reliez les domaines métier, les catalogues de services et l’infrastructure. Gérez le CMDB, les déploiements, Kubernetes et l’observabilité avec des opérations traçables, récupérables et vérifiables.",
	}},
	{Key: "auth.login.feature.modules", Values: [5]string{
		"CMDB 与资产服务目录",
		"CMDB & Service Catalog",
		"CMDB と資産サービスカタログ",
		"CMDB 및 자산 서비스 카탈로그",
		"CMDB et catalogue de services",
	}},
	{Key: "auth.login.feature.security", Values: [5]string{
		"受控部署与集群变更",
		"Controlled Deployments & Cluster Changes",
		"制御されたデプロイとクラスタ変更",
		"통제된 배포 및 클러스터 변경",
		"Déploiements et changements de cluster contrôlés",
	}},
	{Key: "auth.login.feature.i18n", Values: [5]string{
		"多语言运维体验",
		"Multilingual Operations Experience",
		"多言語運用エクスペリエンス",
		"다국어 운영 경험",
		"Expérience d’exploitation multilingue",
	}},
	{Key: "auth.login.subtitle", Values: [5]string{
		"登录后进入运维工作台，统一管理业务域、服务目录、主机资源与部署任务。",
		"Sign in to the operations workspace to manage business scopes, service catalogs, hosts, and deployment tasks.",
		"サインインして運用ワークスペースに入り、ビジネスドメイン、サービスカタログ、ホストリソース、デプロイタスクを管理します。",
		"로그인하여 운영 워크스페이스에서 비즈니스 도메인, 서비스 카탈로그, 호스트 리소스, 배포 작업을 관리하세요.",
		"Connectez-vous à l’espace d’exploitation pour gérer les domaines métier, les catalogues de services, les hôtes et les tâches de déploiement.",
	}},
}

var opsBrandI18nSeeds = buildOpsBrandI18nSeeds()

func buildOpsBrandI18nSeeds() []opsBrandI18nSeed {
	seeds := make([]opsBrandI18nSeed, 0, len(opsBrandTranslations)*len(opsBrandLocaleOrder))
	for _, entry := range opsBrandTranslations {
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
		baseDefault, _ := contracts.BuiltinI18nLocaleValue(seed.Locale, seed.Key)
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
