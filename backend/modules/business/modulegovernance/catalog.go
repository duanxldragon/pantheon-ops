// Package modulegovernance owns the Ops built-in module catalog, desired and
// runtime activation state, dependency validation and optional integration
// configuration. It does not load or unload Go packages: module entry points
// stay compiled and are wired by the composition root from the stored state.
package modulegovernance

import (
	"errors"
	"sort"
	"strings"
)

const (
	moduleIDCMDB          = "business.cmdb"
	moduleIDBizScope      = "business.bizscope"
	moduleIDK8s           = "business.k8s"
	moduleIDApplications  = "business.applications"
	moduleIDDeploy        = "business.deploy"
	moduleIDFiledist      = "business.filedist"
	moduleIDObservability = "business.observability"
)

// Module categories follow the governance taskbook classification.
const (
	CategoryCore     = "core"
	CategoryOptional = "optional"
	CategoryStrong   = "strong"
	CategoryExternal = "external"
	CategoryInternal = "internal"
	ScopeInstance    = "instance"
	ScopeTenant      = "tenant"
)

// ErrInvalidCatalog reports duplicate, empty or inconsistent catalog entries.
var ErrInvalidCatalog = errors.New("business.module_governance.invalid_catalog")

// ModuleDescriptor is the single compiled description of one built-in module.
// IDs are stable and must match the module keys used by menus and capabilities.
type ModuleDescriptor struct {
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	Description     string   `json:"description"`
	Category        string   `json:"category"`
	RequiredModules []string `json:"requiredModules,omitempty"`
	OptionalModules []string `json:"optionalModules,omitempty"`
	ConflictsWith   []string `json:"conflictsWith,omitempty"`
	Provides        []string `json:"provides,omitempty"`
	Requires        []string `json:"requires,omitempty"`
	CanDisable      bool     `json:"canDisable"`
	Visible         bool     `json:"visible"`
	Scope           string   `json:"scope"`
}

var catalog = []ModuleDescriptor{
	{
		ID:          moduleIDCMDB,
		Name:        "CMDB 资产管理",
		Description: "主机、分组、标签与远程运维能力；核心资产可在未启用 BizScope 时独立运行。",
		Category:    CategoryCore,
		OptionalModules: []string{
			moduleIDBizScope,
		},
		Provides:   []string{"cmdb.host.reader", "cmdb.ownership.command", "cmdb.target.selection"},
		CanDisable: true,
		Visible:    true,
		Scope:      ScopeInstance,
	},
	{
		ID:          moduleIDBizScope,
		Name:        "业务域与环境",
		Description: "业务域、环境与主机业务归属；为其他模块提供 BizScopeReader 与 EnvironmentReader。",
		Category:    CategoryOptional,
		Provides:    []string{"bizscope.reader", "bizscope.active_lister", "bizscope.environment.reader"},
		CanDisable:  true,
		Visible:     true,
		Scope:       ScopeInstance,
	},
	{
		ID:          moduleIDK8s,
		Name:        "Kubernetes 管理",
		Description: "集群、命名空间、工作负载、发布、入口、存储、RBAC、同步与备份；主机安装依赖 CMDB。",
		Category:    CategoryCore,
		OptionalModules: []string{
			moduleIDCMDB,
			moduleIDBizScope,
		},
		Provides:   []string{"k8s.target.reader"},
		CanDisable: true,
		Visible:    true,
		Scope:      ScopeInstance,
	},
	{
		ID:          moduleIDApplications,
		Name:        "服务目录与实例",
		Description: "应用、服务与服务实例；按实例类型使用 CMDB、K8s 与 BizScope 能力。",
		Category:    CategoryStrong,
		OptionalModules: []string{
			moduleIDCMDB,
			moduleIDK8s,
			moduleIDBizScope,
		},
		Provides:   []string{"service.reader", "service.instance.state.applier", "service.instance.reference.reader"},
		CanDisable: true,
		Visible:    true,
		Scope:      ScopeInstance,
	},
	{
		ID:              moduleIDDeploy,
		Name:            "安装部署编排与执行",
		Description:     "部署模板、任务与执行器；强依赖 Service 与 CMDB 主机能力。",
		Category:        CategoryStrong,
		RequiredModules: []string{moduleIDApplications, moduleIDCMDB},
		OptionalModules: []string{moduleIDBizScope},
		Provides:        []string{"deploy.executor", "deploy.deployment.reference.reader"},
		CanDisable:      true,
		Visible:         true,
		Scope:           ScopeInstance,
	},
	{
		ID:          moduleIDFiledist,
		Name:        "文件存储与分发",
		Description: "文件库、存储与分发任务；CMDB 目标选择为可选集成。",
		Category:    CategoryOptional,
		OptionalModules: []string{
			moduleIDCMDB,
		},
		Provides:   []string{"filedist.storage", "filedist.distribution"},
		CanDisable: true,
		Visible:    true,
		Scope:      ScopeInstance,
	},
	{
		ID:          moduleIDObservability,
		Name:        "可观测性",
		Description: "监控目标、数据源、告警、日志与追踪；业务域过滤与主机目标为可选集成。",
		Category:    CategoryOptional,
		OptionalModules: []string{
			moduleIDBizScope,
			moduleIDCMDB,
		},
		Provides:   []string{"observability.query", "observability.alerting"},
		CanDisable: true,
		Visible:    true,
		Scope:      ScopeInstance,
	},
	{
		ID:          "business.cicd",
		Name:        "CICD / ArgoCD",
		Description: "ArgoCD 集成与对账；外部连接配置与模块启停分离。",
		Category:    CategoryExternal,
		Provides:    []string{"cicd.argocd"},
		CanDisable:  true,
		Visible:     true,
		Scope:       ScopeInstance,
	},
	{
		ID:          "credential",
		Name:        "凭据基础设施",
		Description: "内部支撑：加密凭据存储、轮换与解析，不暴露用户开关。",
		Category:    CategoryInternal,
		Provides:    []string{"credential.vault"},
		CanDisable:  false,
		Visible:     false,
		Scope:       ScopeInstance,
	},
	{
		ID:          "secrets",
		Name:        "业务加密支撑",
		Description: "内部支撑：AES-256-GCM 加密 helper，不暴露用户开关。",
		Category:    CategoryInternal,
		Provides:    []string{"secrets.crypto"},
		CanDisable:  false,
		Visible:     false,
		Scope:       ScopeInstance,
	},
	{
		ID:          "metrics",
		Name:        "业务指标支撑",
		Description: "内部支撑：业务 Prometheus 指标，不暴露用户开关。",
		Category:    CategoryInternal,
		Provides:    []string{"metrics.registry"},
		CanDisable:  false,
		Visible:     false,
		Scope:       ScopeInstance,
	},
	{
		ID:          "capability",
		Name:        "跨模块契约",
		Description: "内部支撑：跨模块接口与 DTO 契约层，不暴露用户开关。",
		Category:    CategoryInternal,
		Provides:    []string{"capability.contracts"},
		CanDisable:  false,
		Visible:     false,
		Scope:       ScopeInstance,
	},
	{
		ID:          "shared",
		Name:        "共享技术支撑",
		Description: "内部支撑：远程访问、租户上下文、事务与看板技术层，不暴露用户开关。",
		Category:    CategoryInternal,
		Provides:    []string{"shared.remoteaccess", "shared.tenantcontext"},
		CanDisable:  false,
		Visible:     false,
		Scope:       ScopeInstance,
	},
	{
		ID:          "opsinit",
		Name:        "组合根",
		Description: "内部支撑：Ops 组合根装配入口，不暴露用户开关。",
		Category:    CategoryInternal,
		Provides:    []string{"ops.composition_root"},
		CanDisable:  false,
		Visible:     false,
		Scope:       ScopeInstance,
	},
}

// Catalog returns a copy of the compiled built-in module catalog.
func Catalog() []ModuleDescriptor {
	out := make([]ModuleDescriptor, len(catalog))
	copy(out, catalog)
	return out
}

// FindModule returns the descriptor for a module ID.
func FindModule(id string) (ModuleDescriptor, bool) {
	id = canonicalModuleID(id)
	for _, d := range catalog {
		if d.ID == id {
			return d, true
		}
	}
	return ModuleDescriptor{}, false
}

const legacyApplicationsModuleID = "business.service"

func canonicalModuleID(id string) string {
	id = strings.TrimSpace(id)
	if id == legacyApplicationsModuleID {
		return moduleIDApplications
	}
	return id
}

// CanonicalModuleID maps the legacy Service module ID to Applications.
func CanonicalModuleID(id string) string { return canonicalModuleID(id) }

func validateCatalogEntry(d ModuleDescriptor, seen map[string]struct{}) error {
	id := strings.TrimSpace(d.ID)
	if id == "" || id != d.ID {
		return ErrInvalidCatalog
	}
	if _, dup := seen[id]; dup {
		return ErrInvalidCatalog
	}
	seen[id] = struct{}{}
	if strings.TrimSpace(d.Name) == "" || strings.TrimSpace(d.Category) == "" || strings.TrimSpace(d.Scope) == "" {
		return ErrInvalidCatalog
	}
	if d.Category == CategoryInternal && d.CanDisable {
		return ErrInvalidCatalog
	}
	return nil
}

func validateCatalogDependencies(seen map[string]struct{}) error {
	for _, d := range catalog {
		for _, dep := range append(append([]string{}, d.RequiredModules...), d.OptionalModules...) {
			if _, ok := seen[dep]; !ok {
				return ErrInvalidCatalog
			}
		}
	}
	return nil
}

// ValidateCatalog checks uniqueness, non-empty IDs and dependency references.
func ValidateCatalog() error {
	seen := make(map[string]struct{}, len(catalog))
	for _, d := range catalog {
		if err := validateCatalogEntry(d, seen); err != nil {
			return err
		}
	}
	return validateCatalogDependencies(seen)
}

// VisibleCatalog returns only user-facing modules in stable ID order.
func VisibleCatalog() []ModuleDescriptor {
	out := make([]ModuleDescriptor, 0, len(catalog))
	for _, d := range catalog {
		if d.Visible {
			out = append(out, d)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}
