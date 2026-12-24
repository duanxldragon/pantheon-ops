package deploy

import (
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

func TestSeedDefaultCatalogIsIdempotentAndPinned(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&DeployPackage{}, &DeployTemplate{}, &DeployTemplateStep{}); err != nil {
		t.Fatalf("migrate deploy default seed tables: %v", err)
	}
	if err := SeedDefaultCatalog(db); err != nil {
		t.Fatalf("first default catalog seed: %v", err)
	}
	if err := SeedDefaultCatalog(db); err != nil {
		t.Fatalf("second default catalog seed: %v", err)
	}

	assertDeploySeedCount(t, db, "biz_deploy_package", 7)
	assertDeploySeedCount(t, db, "biz_deploy_template", 8)
	assertDeploySeedCount(t, db, "biz_deploy_template_step", 9)

	var nginx DeployPackage
	if err := db.Where("name = ? AND version = ?", "Nginx", "1.31.9").First(&nginx).Error; err != nil {
		t.Fatalf("load seeded nginx package: %v", err)
	}
	if nginx.ExecutionMode != ExecutionModeFixed || nginx.TemplateCode != TemplateCodeNginxSystemd {
		t.Fatalf("unexpected seeded nginx shape: mode=%s code=%s", nginx.ExecutionMode, nginx.TemplateCode)
	}
	if nginx.SourceFileName != "nginx-1.31.9.tar.gz" || !strings.Contains(nginx.SourceURL, "nginx-1.31.9.tar.gz") {
		t.Fatalf("unexpected seeded nginx source: file=%s url=%s", nginx.SourceFileName, nginx.SourceURL)
	}

	var scriptTemplate DeployTemplate
	if err := db.Where("name = ? AND version = ?", "Linux 主机基础巡检", "1.0.0").First(&scriptTemplate).Error; err != nil {
		t.Fatalf("load seeded inspection template: %v", err)
	}
	if scriptTemplate.ExecutionMode != ExecutionModeOrchestrated || scriptTemplate.PackageID != 0 {
		t.Fatalf("unexpected inspection template shape: mode=%s package=%d", scriptTemplate.ExecutionMode, scriptTemplate.PackageID)
	}
	var steps []DeployTemplateStep
	if err := db.Where("template_id = ?", scriptTemplate.ID).Order("sort ASC").Find(&steps).Error; err != nil {
		t.Fatalf("load inspection template steps: %v", err)
	}
	if len(steps) != 2 || steps[0].StepType != TemplateStepTypeScript || steps[1].StepType != TemplateStepTypeScript {
		t.Fatalf("expected two script steps, got %+v", steps)
	}
	if !strings.Contains(string(steps[0].StepConfig), "PANTHEON_ACCEPTANCE_HOST=") || !strings.Contains(string(steps[1].StepConfig), "PANTHEON_ACCEPTANCE_DISK=") {
		t.Fatalf("inspection template steps are missing acceptance markers: %s | %s", steps[0].StepConfig, steps[1].StepConfig)
	}

	var redisTemplate DeployTemplate
	if err := db.Where("name = ? AND version = ?", "Redis 安装", "1.0.0").First(&redisTemplate).Error; err != nil {
		t.Fatalf("load seeded redis template: %v", err)
	}
	var redisStep DeployTemplateStep
	if err := db.Where("template_id = ?", redisTemplate.ID).First(&redisStep).Error; err != nil {
		t.Fatalf("load seeded redis template step: %v", err)
	}
	if redisStep.PackageID == 0 || redisStep.TemplateCode != TemplateCodeRedisSystemd {
		t.Fatalf("seeded redis template step is not bound to package: %+v", redisStep)
	}
	if err := validateFixedTemplateParams(TemplateCodeRedisSystemd, decodeJSONMap(redisStep.TemplateParams)); err != nil {
		t.Fatalf("seeded redis template params must validate: %v", err)
	}

	var mysqlTemplate DeployTemplate
	if err := db.Where("name = ? AND version = ?", "MySQL 安装", "1.0.0").First(&mysqlTemplate).Error; err != nil {
		t.Fatalf("load seeded mysql template: %v", err)
	}
	if _, ok := decodeJSONMap(mysqlTemplate.ParameterSchema)["rootPassword"]; !ok {
		t.Fatalf("seeded mysql template must declare the secret rootPassword param: %s", mysqlTemplate.ParameterSchema)
	}

	// Re-seeding must not overwrite operator edits to an existing seeded row.
	if err := db.Model(&DeployTemplate{}).Where("id = ?", scriptTemplate.ID).Update("description", "operator edited").Error; err != nil {
		t.Fatalf("edit seeded template description: %v", err)
	}
	if err := SeedDefaultCatalog(db); err != nil {
		t.Fatalf("third default catalog seed: %v", err)
	}
	var reloaded DeployTemplate
	if err := db.First(&reloaded, scriptTemplate.ID).Error; err != nil {
		t.Fatalf("reload seeded template: %v", err)
	}
	if reloaded.Description != "operator edited" {
		t.Fatalf("re-seed overwrote operator edit: %q", reloaded.Description)
	}
	assertDeploySeedCount(t, db, "biz_deploy_package", 7)
	assertDeploySeedCount(t, db, "biz_deploy_template", 8)
	assertDeploySeedCount(t, db, "biz_deploy_template_step", 9)
}

func TestSeedDefaultCatalogRespectsOperatorSoftDeletes(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&DeployPackage{}, &DeployTemplate{}, &DeployTemplateStep{}); err != nil {
		t.Fatalf("migrate deploy default seed tables: %v", err)
	}
	if err := SeedDefaultCatalog(db); err != nil {
		t.Fatalf("initial default catalog seed: %v", err)
	}
	var redisTemplate DeployTemplate
	if err := db.Where("name = ? AND version = ?", "Redis 安装", "1.0.0").First(&redisTemplate).Error; err != nil {
		t.Fatalf("load redis template: %v", err)
	}
	if err := db.Delete(&redisTemplate).Error; err != nil {
		t.Fatalf("soft-delete redis template: %v", err)
	}
	var nginxPackage DeployPackage
	if err := db.Where("name = ? AND version = ?", "Nginx", "1.31.9").First(&nginxPackage).Error; err != nil {
		t.Fatalf("load nginx package: %v", err)
	}
	if err := db.Delete(&nginxPackage).Error; err != nil {
		t.Fatalf("soft-delete nginx package: %v", err)
	}
	var nginxTemplate DeployTemplate
	if err := db.Where("name = ? AND version = ?", "Nginx 安装", "1.0.0").First(&nginxTemplate).Error; err != nil {
		t.Fatalf("load nginx template: %v", err)
	}
	if err := db.Delete(&nginxTemplate).Error; err != nil {
		t.Fatalf("soft-delete nginx template: %v", err)
	}
	if err := SeedDefaultCatalog(db); err != nil {
		t.Fatalf("re-seed after operator soft deletes: %v", err)
	}
	var activeRedisTemplates int64
	if err := db.Model(&DeployTemplate{}).Where("name = ? AND version = ?", "Redis 安装", "1.0.0").Count(&activeRedisTemplates).Error; err != nil {
		t.Fatalf("count active redis template: %v", err)
	}
	if activeRedisTemplates != 0 {
		t.Fatalf("soft-deleted redis template was resurrected: %d", activeRedisTemplates)
	}
	var activeNginxPackages int64
	if err := db.Model(&DeployPackage{}).Where("name = ? AND version = ?", "Nginx", "1.31.9").Count(&activeNginxPackages).Error; err != nil {
		t.Fatalf("count active nginx package: %v", err)
	}
	if activeNginxPackages != 0 {
		t.Fatalf("soft-deleted nginx package was resurrected: %d", activeNginxPackages)
	}
	// The package's template must also stay absent rather than pointing at a deleted package.
	var activeNginxTemplates int64
	if err := db.Model(&DeployTemplate{}).Where("name = ? AND version = ?", "Nginx 安装", "1.0.0").Count(&activeNginxTemplates).Error; err != nil {
		t.Fatalf("count active nginx template: %v", err)
	}
	if activeNginxTemplates != 0 {
		t.Fatalf("template for soft-deleted package was seeded or resurrected: %d", activeNginxTemplates)
	}
}

func TestSeedDefaultCatalogFixedTemplateSchemasValidate(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&DeployPackage{}, &DeployTemplate{}, &DeployTemplateStep{}); err != nil {
		t.Fatalf("migrate deploy default seed tables: %v", err)
	}
	if err := SeedDefaultCatalog(db); err != nil {
		t.Fatalf("seed default catalog: %v", err)
	}
	var templates []DeployTemplate
	if err := db.Where("execution_mode = ?", ExecutionModeFixed).Order("id ASC").Find(&templates).Error; err != nil {
		t.Fatalf("load fixed templates: %v", err)
	}
	if len(templates) != 7 {
		t.Fatalf("expected 7 fixed templates, got %d", len(templates))
	}
	for _, template := range templates {
		params := decodeJSONMap(template.ParameterSchema)
		for _, secretKey := range fixedTemplateSecretParamKeys(template.TemplateCode) {
			if strings.TrimSpace(anyToString(params[secretKey])) == "" {
				params[secretKey] = "Acceptance#123"
			}
		}
		if err := validateFixedTemplateParams(template.TemplateCode, params); err != nil {
			t.Fatalf("seeded template %s (%s) params do not validate: %v", template.Name, template.TemplateCode, err)
		}
	}
}

func TestSeedDefaultCatalogInspectionTemplateCanCreateTask(t *testing.T) {
	db := setupDeployTestDB(t)
	if err := SeedDefaultCatalog(db); err != nil {
		t.Fatalf("seed default catalog: %v", err)
	}
	svc := newDeployTestService(db, cmdb.NewDeployCMDBCapability(db))
	scope := deployTestBizScope{Code: "acceptance-catalog-scope", Name: "验收目录", Status: "active"}
	if err := db.Create(&scope).Error; err != nil {
		t.Fatalf("seed scope: %v", err)
	}
	host := deployTestHost{
		Hostname:          "acceptance-catalog-host",
		IP:                "10.40.0.88",
		OS:                "linux",
		Status:            "online",
		BusinessScopeID:   scope.ID,
		BusinessScopeName: scope.Name,
	}
	if err := db.Create(&host).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}
	var template DeployTemplate
	if err := db.Where("name = ? AND version = ?", "Linux 主机基础巡检", "1.0.0").First(&template).Error; err != nil {
		t.Fatalf("load inspection template: %v", err)
	}
	task, err := svc.CreateTask(CreateTaskRequest{
		Name:            "catalog inspection task",
		TemplateID:      template.ID,
		BusinessScopeID: scope.ID,
		TargetType:      TargetTypeHost,
		TargetIDs:       []uint64{host.ID},
		ExecutorType:    ExecutorTypeSSH,
	}, "1", nil)
	if err != nil {
		t.Fatalf("create task from seeded inspection template: %v", err)
	}
	if task.TemplateID != template.ID || task.ExecutionMode != ExecutionModeOrchestrated || task.PackageID != 0 {
		t.Fatalf("unexpected inspection task shape: %+v", task)
	}
	if len(task.TemplateParams) != 0 {
		t.Fatalf("expected no template params, got %+v", task.TemplateParams)
	}
}

func assertDeploySeedCount(t *testing.T, db *gorm.DB, table string, want int64) {
	t.Helper()
	var count int64
	if err := db.Table(table).Where("tenant_id = ?", uint64(0)).Count(&count).Error; err != nil {
		t.Fatalf("count %s: %v", table, err)
	}
	if count != want {
		t.Fatalf("unexpected %s row count: got %d want %d", table, count, want)
	}
}
