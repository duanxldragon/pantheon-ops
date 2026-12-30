package opsinit

import (
	"context"
	"sort"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/modulegovernance"
	"gorm.io/gorm"
)

// Stable module IDs referenced by the composition root. They mirror the
// modulegovernance catalog; a unit test keeps both lists aligned.
const (
	moduleCMDB          = "business.cmdb"
	moduleBizScope      = "business.bizscope"
	moduleK8s           = "business.k8s"
	moduleApplications  = "business.applications"
	moduleDeploy        = "business.deploy"
	moduleFileDist      = "business.filedist"
	moduleObservability = "business.observability"
	moduleCICD          = "business.cicd"
)

type modulePlanMeta struct {
	migrations      []string
	routes          []string
	backgroundTasks []string
	externalDepends []string
}

var modulePlanMetadata = map[string]modulePlanMeta{
	moduleCMDB: {
		migrations:      []string{"versioned:business.cmdb"},
		routes:          []string{"/api/v1/business/cmdb"},
		backgroundTasks: []string{"cmdb-schedule-scheduler", "cmdb-recording-retention", "cmdb-webshell-sessions"},
	},
	moduleBizScope: {
		migrations: []string{"versioned:business.bizscope"},
		routes:     []string{"/api/v1/business/bizscope"},
	},
	moduleK8s: {
		migrations:      []string{"versioned:business.k8s"},
		routes:          []string{"/api/v1/business/k8s", "/api/v1/install"},
		backgroundTasks: []string{"k8s-rbac-sync", "k8s-sync-center", "k8s-backup-reconciler"},
		externalDepends: []string{"kubernetes-cluster-api"},
	},
	moduleApplications: {
		migrations: []string{"versioned:business.service"},
		routes:     []string{"/api/v1/business/service"},
	},
	moduleDeploy: {
		migrations:      []string{"versioned:business.deploy"},
		routes:          []string{"/api/v1/business/deploy"},
		backgroundTasks: []string{"deploy-queue-reconciler"},
		externalDepends: []string{"ssh-targets"},
	},
	moduleFileDist: {
		migrations:      []string{"versioned:business.filedist"},
		routes:          []string{"/api/v1/business/filedist"},
		backgroundTasks: []string{"filedist-runtime"},
	},
	moduleObservability: {
		migrations:      []string{"versioned:business.observability"},
		routes:          []string{"/api/v1/business/observability", "/api/v1/observability"},
		backgroundTasks: []string{"observability-alert-evaluator"},
		externalDepends: []string{"monitoring-datasources"},
	},
	moduleCICD: {
		migrations:      []string{"versioned:business.cicd"},
		routes:          []string{"/api/v1/business/cicd"},
		backgroundTasks: []string{"argocd-reconciler"},
		externalDepends: []string{"argocd-api"},
	},
}

// ModulePlan is the read-only, secret-free startup assembly plan derived from
// the persisted module governance configuration.
type ModulePlan struct {
	EnabledModules       []string            `json:"enabledModules"`
	DisabledModules      []string            `json:"disabledModules"`
	DependencyOrder      []string            `json:"dependencyOrder"`
	Dependencies         map[string][]string `json:"dependencies"`
	DisabledIntegrations []string            `json:"disabledIntegrations"`
	Migrations           []string            `json:"migrations"`
	Routes               []string            `json:"routes"`
	BackgroundTasks      []string            `json:"backgroundTasks"`
	ExternalDependencies []string            `json:"externalDependencies"`
	StartupWarnings      []string            `json:"startupWarnings,omitempty"`

	enabled      map[string]bool
	integrations map[string]bool
	versions     map[string]uint64
}

// hideDisabledModuleMenus keeps the navigation tree aligned with the runtime
// plan. Disabled modules are not initialized and do not re-seed menus; hiding
// their existing rows makes the menu and the frontend route guard reject the
// old URLs. Reactivation re-runs the module seed and restores visibility
// without deleting any business data. A failed hide is returned so startup
// fails closed instead of leaving a disabled module's menu visible.
func hideDisabledModuleMenus(db *gorm.DB, plan *ModulePlan) error {
	if db == nil || plan == nil || len(plan.DisabledModules) == 0 {
		return nil
	}
	if !db.Migrator().HasTable("system_menu") {
		return nil
	}
	if err := db.Table("system_menu").
		Where("module IN ?", plan.DisabledModules).
		Update("is_visible", 0).Error; err != nil {
		return err
	}
	return nil
}

// ModuleEnabled reports whether the module is enabled in this process plan.
func (p *ModulePlan) ModuleEnabled(moduleID string) bool {
	if p == nil || p.enabled == nil {
		return true
	}
	enabled, ok := p.enabled[moduleID]
	return !ok || enabled
}

// IntegrationEnabled reports whether an optional integration is switched on.
func (p *ModulePlan) IntegrationEnabled(integrationID string) bool {
	if p == nil || p.integrations == nil {
		return modulegovernance.IsIntegrationEnabled(integrationID)
	}
	canonical := modulegovernance.CanonicalIntegrationID(integrationID)
	enabled, ok := p.integrations[canonical]
	if !ok {
		return modulegovernance.IsIntegrationEnabled(integrationID)
	}
	return enabled
}

// ConfigVersion returns the persisted config version for a module (default 1).
func (p *ModulePlan) ConfigVersion(moduleID string) uint64 {
	if p == nil || p.versions == nil {
		return 1
	}
	if version := p.versions[moduleID]; version > 0 {
		return version
	}
	return 1
}

// BuildModulePlan validates desired states and builds the assembly plan. A
// validation error must stop startup before any business module is registered.
func BuildModulePlan(ctx context.Context, service *modulegovernance.Service) (*ModulePlan, error) {
	desired, versions, err := service.DesiredStates(ctx)
	if err != nil {
		return nil, err
	}
	if err := modulegovernance.ValidateActivation(desired); err != nil {
		return nil, err
	}
	enabled := modulegovernance.EnabledSet(desired)
	order, err := modulegovernance.TopologicalOrder(enabled)
	if err != nil {
		return nil, err
	}
	switches, err := service.IntegrationSwitches(ctx)
	if err != nil {
		return nil, err
	}
	return buildModulePlan(enabled, order, switches, versions), nil
}

func appendVisibleModules(plan *ModulePlan, enabled map[string]bool) {
	for _, d := range modulegovernance.VisibleCatalog() {
		if enabled[d.ID] {
			plan.EnabledModules = append(plan.EnabledModules, d.ID)
		} else {
			plan.DisabledModules = append(plan.DisabledModules, d.ID)
		}
		deps := append(append([]string{}, d.RequiredModules...), d.OptionalModules...)
		if len(deps) > 0 {
			sort.Strings(deps)
			plan.Dependencies[d.ID] = deps
		}
	}
	sort.Strings(plan.EnabledModules)
	sort.Strings(plan.DisabledModules)
}

func appendDisabledIntegrations(plan *ModulePlan, switches map[string]bool) {
	for _, d := range modulegovernance.Integrations() {
		on, ok := switches[d.ID]
		if !ok {
			on = d.DefaultEnabled
		}
		if !on {
			plan.DisabledIntegrations = append(plan.DisabledIntegrations, d.ID)
		}
	}
	sort.Strings(plan.DisabledIntegrations)
}

func appendPlanMetadata(plan *ModulePlan, order []string, enabled map[string]bool) {
	for _, id := range order {
		meta, ok := modulePlanMetadata[id]
		if !ok || !enabled[id] {
			continue
		}
		plan.Migrations = append(plan.Migrations, meta.migrations...)
		plan.Routes = append(plan.Routes, meta.routes...)
		plan.BackgroundTasks = append(plan.BackgroundTasks, meta.backgroundTasks...)
		plan.ExternalDependencies = append(plan.ExternalDependencies, meta.externalDepends...)
	}
	sort.Strings(plan.Migrations)
	sort.Strings(plan.Routes)
	sort.Strings(plan.BackgroundTasks)
	sort.Strings(plan.ExternalDependencies)
}

func buildModulePlan(enabled map[string]bool, order []string, switches map[string]bool, versions map[string]uint64) *ModulePlan {
	plan := &ModulePlan{
		EnabledModules:       []string{},
		DisabledModules:      []string{},
		DependencyOrder:      append([]string{}, order...),
		Dependencies:         map[string][]string{},
		DisabledIntegrations: []string{},
		Migrations:           []string{},
		Routes:               []string{},
		BackgroundTasks:      []string{},
		ExternalDependencies: []string{},
		enabled:              enabled,
		integrations:         switches,
		versions:             versions,
	}
	appendVisibleModules(plan, enabled)
	appendDisabledIntegrations(plan, switches)
	appendPlanMetadata(plan, order, enabled)
	for _, id := range plan.DisabledIntegrations {
		plan.StartupWarnings = append(plan.StartupWarnings, "integration_disabled:"+id)
	}
	sort.Strings(plan.StartupWarnings)
	return plan
}

// DisabledModuleRoutePrefixes returns the sorted, deduplicated API route
// prefixes of modules disabled in the startup plan, including legacy
// compatibility aliases (Applications keeps /business/service and /business/applications).
func DisabledModuleRoutePrefixes(plan *ModulePlan) []string {
	if plan == nil || len(plan.DisabledModules) == 0 {
		return nil
	}
	set := map[string]struct{}{}
	for _, moduleID := range plan.DisabledModules {
		meta, ok := modulePlanMetadata[moduleID]
		if ok {
			for _, route := range meta.routes {
				set[route] = struct{}{}
			}
		}
		if moduleID == moduleApplications {
			set["/api/v1/business/applications"] = struct{}{}
		}
	}
	out := make([]string, 0, len(set))
	for route := range set {
		out = append(out, route)
	}
	sort.Strings(out)
	return out
}
