package modulegovernance

import (
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestApplicationsIdentifierMigrationIsReplayable(t *testing.T) {
	db := testmysql.Open(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("initial migrate: %v", err)
	}
	now := time.Now().UTC()
	if err := db.Create(&ModuleStateRecord{ModuleID: legacyApplicationsModuleID, DesiredState: string(DesiredDisabled), ConfigVersion: 7, UpdatedBy: "legacy", CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("insert legacy module: %v", err)
	}
	if err := db.Create(&IntegrationRecord{IntegrationID: "service.cmdb.host", Enabled: false, Required: false, ConfigSchemaVersion: 3, ConfigScope: ScopeInstance, ValidationStatus: "valid", ChangedAt: now, CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("insert legacy integration: %v", err)
	}
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate legacy identifiers: %v", err)
	}
	var module ModuleStateRecord
	if err := db.Where("module_id = ?", moduleIDApplications).First(&module).Error; err != nil {
		t.Fatalf("canonical module missing: %v", err)
	}
	if module.DesiredState != string(DesiredDisabled) || module.ConfigVersion != 7 {
		t.Fatalf("legacy module state not preserved: %+v", module)
	}
	var integration IntegrationRecord
	if err := db.Where("integration_id = ?", "applications.cmdb.host").First(&integration).Error; err != nil {
		t.Fatalf("canonical integration missing: %v", err)
	}
	if integration.Enabled || integration.ConfigSchemaVersion != 3 {
		t.Fatalf("legacy integration state not preserved: %+v", integration)
	}
	var legacyCount int64
	if err := db.Model(&ModuleStateRecord{}).Where("module_id = ?", legacyApplicationsModuleID).Count(&legacyCount).Error; err != nil {
		t.Fatalf("count legacy module: %v", err)
	}
	if legacyCount != 0 {
		t.Fatalf("legacy module row remains after migration: %d", legacyCount)
	}
	if err := service.Migrate(); err != nil {
		t.Fatalf("replay migrate: %v", err)
	}
}

func TestApplicationsIdentifierMigrationFailsClosedOnConflict(t *testing.T) {
	db := testmysql.Open(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("initial migrate: %v", err)
	}
	now := time.Now().UTC()
	if err := db.Create(&ModuleStateRecord{ModuleID: legacyApplicationsModuleID, DesiredState: string(DesiredDisabled), ConfigVersion: 2, CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("insert legacy module: %v", err)
	}
	if err := db.Create(&ModuleStateRecord{ModuleID: moduleIDApplications, DesiredState: string(DesiredEnabled), ConfigVersion: 2, CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("insert canonical module: %v", err)
	}
	if err := service.Migrate(); err == nil {
		t.Fatal("expected module ID conflict to fail closed")
	}
}
