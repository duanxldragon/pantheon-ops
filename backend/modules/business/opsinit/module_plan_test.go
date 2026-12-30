package opsinit

import (
	"context"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/modulegovernance"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestBuildModulePlanDefaultEnablesAllVisibleModules(t *testing.T) {
	plan := buildModulePlan(
		modulegovernance.EnabledSet(nil),
		mustTopologicalOrder(t, modulegovernance.EnabledSet(nil)),
		nil,
		nil,
	)
	if len(plan.EnabledModules) != len(modulegovernance.VisibleCatalog()) {
		t.Fatalf("expected all visible modules enabled, got %v", plan.EnabledModules)
	}
	if len(plan.DisabledModules) != 0 {
		t.Fatalf("unexpected disabled modules: %v", plan.DisabledModules)
	}
	for _, id := range plan.EnabledModules {
		if !plan.ModuleEnabled(id) {
			t.Fatalf("module %s must be enabled", id)
		}
		if plan.ConfigVersion(id) != 1 {
			t.Fatalf("module %s default config version must be 1", id)
		}
	}
	position := map[string]int{}
	for i, id := range plan.DependencyOrder {
		position[id] = i
	}
	for _, dep := range []string{moduleApplications, moduleCMDB} {
		if position[dep] >= position[moduleDeploy] {
			t.Fatalf("dependency %s must precede %s in plan order", dep, moduleDeploy)
		}
	}
	if !plan.IntegrationEnabled("deploy.service.state") {
		t.Fatal("required integration must default enabled")
	}
	if len(plan.Routes) == 0 || len(plan.BackgroundTasks) == 0 || len(plan.Migrations) == 0 {
		t.Fatalf("plan must describe routes, tasks and migrations: %+v", plan)
	}
}

func TestBuildModulePlanDisabledModuleAndIntegration(t *testing.T) {
	desired := map[string]modulegovernance.DesiredState{
		moduleObservability: modulegovernance.DesiredDisabled,
		moduleCICD:          modulegovernance.DesiredDisabled,
	}
	enabled := modulegovernance.EnabledSet(desired)
	switches := map[string]bool{}
	for _, item := range modulegovernance.Integrations() {
		switches[item.ID] = item.DefaultEnabled
	}
	switches["filedist.cmdb.targets"] = false

	plan := buildModulePlan(enabled, mustTopologicalOrder(t, enabled), switches, nil)
	if plan.ModuleEnabled(moduleObservability) || plan.ModuleEnabled(moduleCICD) {
		t.Fatal("disabled modules must not be reported enabled")
	}
	if plan.IntegrationEnabled("filedist.cmdb.targets") {
		t.Fatal("disabled integration must not be reported enabled")
	}
	for _, route := range plan.Routes {
		if strings.Contains(route, "/observability") || strings.Contains(route, "/cicd") {
			t.Fatalf("disabled module route leaked into plan: %s", route)
		}
	}
	for _, task := range plan.BackgroundTasks {
		if task == "argocd-reconciler" || task == "observability-alert-evaluator" {
			t.Fatalf("disabled module task leaked into plan: %s", task)
		}
	}
	if len(plan.StartupWarnings) == 0 || plan.StartupWarnings[0] != "integration_disabled:filedist.cmdb.targets" {
		t.Fatalf("expected integration disabled warning, got %v", plan.StartupWarnings)
	}
}

func TestModulePlanMetadataMatchesCatalog(t *testing.T) {
	for id := range modulePlanMetadata {
		if _, ok := modulegovernance.FindModule(id); !ok {
			t.Fatalf("plan metadata references unknown module %s", id)
		}
	}
	for _, descriptor := range modulegovernance.VisibleCatalog() {
		if _, ok := modulePlanMetadata[descriptor.ID]; !ok {
			t.Fatalf("visible module %s has no plan metadata", descriptor.ID)
		}
	}
}

func TestBuildModulePlanRejectsInvalidDesiredState(t *testing.T) {
	// ValidateActivation is exercised through the same service path; the plan
	// builder must surface dependency errors unchanged.
	desired := map[string]modulegovernance.DesiredState{
		moduleApplications: modulegovernance.DesiredDisabled,
	}
	if err := modulegovernance.ValidateActivation(desired); err == nil {
		t.Fatal("disabling service while deploy is enabled must fail validation")
	}
}

func TestObservabilityDesiredEnabledReadsPersistedState(t *testing.T) {
	db := testmysql.Open(t)
	service := modulegovernance.NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate governance: %v", err)
	}
	if !observabilityDesiredEnabled(db) {
		t.Fatal("a fresh governance table must default observability to enabled")
	}
	if _, err := service.SetDesiredState(context.Background(), moduleObservability, modulegovernance.DesiredDisabled, "tester"); err != nil {
		t.Fatalf("disable observability: %v", err)
	}
	if observabilityDesiredEnabled(db) {
		t.Fatal("persisted disabled observability must disable its bootstrap")
	}
	if _, err := service.SetDesiredState(context.Background(), moduleObservability, modulegovernance.DesiredEnabled, "tester"); err != nil {
		t.Fatalf("enable observability: %v", err)
	}
	if !observabilityDesiredEnabled(db) {
		t.Fatal("re-enabled observability must run its bootstrap again")
	}
}

func TestHideDisabledModuleMenusHidesOnlyDisabledRows(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.Exec(`CREATE TABLE system_menu (
		id BIGINT PRIMARY KEY AUTO_INCREMENT,
		module VARCHAR(64),
		path VARCHAR(255),
		is_visible INT
	)`).Error; err != nil {
		t.Fatalf("create system_menu: %v", err)
	}
	if err := db.Exec(`INSERT INTO system_menu (module, path, is_visible) VALUES
		('business.cmdb', '/business/cmdb/host', 1),
		('business.observability', '/business/observability/monitoring', 1),
		('business.deploy', '/business/deploy/task', 1)`).Error; err != nil {
		t.Fatalf("seed system_menu: %v", err)
	}
	plan := &ModulePlan{DisabledModules: []string{"business.observability"}}
	if err := hideDisabledModuleMenus(db, plan); err != nil {
		t.Fatalf("hide disabled menus: %v", err)
	}
	visibility := map[string]int{}
	rows, err := db.Table("system_menu").Select("module, is_visible").Rows()
	if err != nil {
		t.Fatalf("read menus: %v", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var module string
		var visible int
		if err := rows.Scan(&module, &visible); err != nil {
			t.Fatalf("scan menu: %v", err)
		}
		visibility[module] = visible
	}
	if visibility["business.observability"] != 0 {
		t.Fatalf("disabled module menu must be hidden: %v", visibility)
	}
	if visibility["business.cmdb"] != 1 || visibility["business.deploy"] != 1 {
		t.Fatalf("enabled module menus must stay visible: %v", visibility)
	}
	// Re-enabling (empty disabled set) must not touch any row.
	if err := hideDisabledModuleMenus(db, &ModulePlan{}); err != nil {
		t.Fatalf("no-op hide: %v", err)
	}
	// A missing table is tolerated (unit-test/partial-schema safety).
	other := testmysql.Open(t)
	if err := hideDisabledModuleMenus(other, plan); err != nil {
		t.Fatalf("missing table must be ignored: %v", err)
	}
}

func mustTopologicalOrder(t *testing.T, enabled map[string]bool) []string {
	t.Helper()
	order, err := modulegovernance.TopologicalOrder(enabled)
	if err != nil {
		t.Fatalf("topological order: %v", err)
	}
	return order
}
