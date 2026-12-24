package modulegovernance

import (
	"context"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestServiceDesiredStatePersistenceAndValidation(t *testing.T) {
	db := testmysql.Open(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()

	modules, err := service.ListModules(ctx)
	if err != nil {
		t.Fatalf("list modules: %v", err)
	}
	if len(modules) != 8 {
		t.Fatalf("expected 8 visible modules, got %d", len(modules))
	}
	for _, m := range modules {
		if m.DesiredState != DesiredEnabled {
			t.Fatalf("module %s must default to enabled, got %s", m.ModuleID, m.DesiredState)
		}
	}

	// Disabling deploy without disabling service is rejected by required dependency.
	if _, err := service.SetDesiredState(ctx, "business.service", DesiredDisabled, "tester"); !IsValidationErrorKey(err, ErrKeyDependencyMissing) {
		t.Fatalf("expected dependency missing, got %v", err)
	}
	// Internal module is rejected.
	if _, err := service.SetDesiredState(ctx, "credential", DesiredDisabled, "tester"); !IsValidationErrorKey(err, ErrKeyNotDisableable) {
		t.Fatalf("expected not disableable, got %v", err)
	}
	// Unknown module is rejected.
	if _, err := service.SetDesiredState(ctx, "business.unknown", DesiredDisabled, "tester"); !IsValidationErrorKey(err, ErrKeyUnknownModule) {
		t.Fatalf("expected unknown module, got %v", err)
	}

	// Disable deploy, then service succeeds and config version increments.
	first, err := service.SetDesiredState(ctx, "business.deploy", DesiredDisabled, "tester")
	if err != nil {
		t.Fatalf("disable deploy: %v", err)
	}
	if first.ConfigVersion != 2 || !first.RestartRequired {
		t.Fatalf("unexpected first state: %+v", first)
	}
	second, err := service.SetDesiredState(ctx, "business.deploy", DesiredEnabled, "tester")
	if err != nil {
		t.Fatalf("enable deploy: %v", err)
	}
	if second.ConfigVersion != 3 {
		t.Fatalf("config version must increment, got %d", second.ConfigVersion)
	}

	// Re-list shows persisted desired state and restart_required.
	modules, err = service.ListModules(ctx)
	if err != nil {
		t.Fatalf("re-list modules: %v", err)
	}
	for _, m := range modules {
		if m.ModuleID == "business.deploy" && m.DesiredState != DesiredEnabled {
			t.Fatalf("deploy desired state not persisted: %+v", m)
		}
	}
}

func TestServiceIntegrationValidationAndPersistence(t *testing.T) {
	db := testmysql.Open(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()

	items, err := service.ListIntegrations(ctx)
	if err != nil {
		t.Fatalf("list integrations: %v", err)
	}
	if len(items) != len(Integrations()) {
		t.Fatalf("expected %d integrations, got %d", len(Integrations()), len(items))
	}

	// Required integration cannot be disabled.
	if _, err := service.SetIntegrationEnabled(ctx, "deploy.service.state", false, "tester"); !IsValidationErrorKey(err, ErrKeyIntegrationRequired) {
		t.Fatalf("expected required integration rejection, got %v", err)
	}
	// Unknown integration rejected.
	if _, err := service.SetIntegrationEnabled(ctx, "nope", false, "tester"); !IsValidationErrorKey(err, ErrKeyInvalidIntegration) {
		t.Fatalf("expected invalid integration, got %v", err)
	}
	// Disabling an integration persists.
	cfg, err := service.SetIntegrationEnabled(ctx, "filedist.cmdb.targets", false, "tester")
	if err != nil {
		t.Fatalf("disable filedist.cmdb.targets: %v", err)
	}
	if cfg.Enabled || cfg.ChangedBy != "tester" {
		t.Fatalf("unexpected integration config: %+v", cfg)
	}
	enabled, err := service.IntegrationEnabled(ctx, "filedist.cmdb.targets")
	if err != nil {
		t.Fatalf("read integration: %v", err)
	}
	if enabled {
		t.Fatal("integration should be disabled after persistence")
	}

	// Disabling prerequisite module prevents enabling an integration.
	if _, err := service.SetDesiredState(ctx, "business.cmdb", DesiredDisabled, "tester"); err == nil {
		t.Fatal("cmdb cannot be disabled while deploy requires it")
	}
}

func TestServiceRejectsIntegrationWhenPrerequisiteDisabled(t *testing.T) {
	db := testmysql.Open(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()
	// Disable deploy and service first so cmdb can be disabled.
	for _, id := range []string{"business.deploy", "business.service"} {
		if _, err := service.SetDesiredState(ctx, id, DesiredDisabled, "tester"); err != nil {
			t.Fatalf("disable %s: %v", id, err)
		}
	}
	if _, err := service.SetDesiredState(ctx, "business.cmdb", DesiredDisabled, "tester"); err != nil {
		t.Fatalf("disable cmdb: %v", err)
	}
	if _, err := service.SetIntegrationEnabled(ctx, "filedist.cmdb.targets", true, "tester"); !IsValidationErrorKey(err, ErrKeyIntegrationPrereq) {
		t.Fatalf("expected prerequisite rejection, got %v", err)
	}
}
