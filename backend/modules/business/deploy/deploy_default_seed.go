package deploy

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// The pinned component and task-template catalog is maintained in a sibling
// JSON file so it can be reviewed and updated without touching seeding or
// validation logic. Keep it as a direct file under the module directory:
// generated-module cleanup treats new untracked subdirectories as disposable.
//
//go:embed default_catalog_seed.json
var defaultCatalogSeedFS embed.FS

const defaultCatalogSeedPath = "default_catalog_seed.json"

const defaultCatalogSeedActor = "system-seed"

type deployDefaultCatalogSeed struct {
	Packages  []deployDefaultPackageSeed  `json:"packages"`
	Templates []deployDefaultTemplateSeed `json:"templates"`
}

type deployDefaultPackageSeed struct {
	Name            string         `json:"name"`
	Version         string         `json:"version"`
	Description     string         `json:"description"`
	ExecutionMode   string         `json:"executionMode"`
	TemplateCode    string         `json:"templateCode"`
	TemplateConfig  map[string]any `json:"templateConfig"`
	SourceObjectKey string         `json:"sourceObjectKey"`
	SourceFileName  string         `json:"sourceFileName"`
	SourceURL       string         `json:"sourceUrl"`
	Status          string         `json:"status"`
}

type deployDefaultTemplateSeed struct {
	Name            string                  `json:"name"`
	Version         string                  `json:"version"`
	Description     string                  `json:"description"`
	Category        string                  `json:"category"`
	ExecutionMode   string                  `json:"executionMode"`
	DefaultAction   string                  `json:"defaultAction"`
	PackageName     string                  `json:"packageName"`
	PackageVersion  string                  `json:"packageVersion"`
	TemplateCode    string                  `json:"templateCode"`
	TemplateConfig  map[string]any          `json:"templateConfig"`
	ParameterSchema map[string]any          `json:"parameterSchema"`
	Status          string                  `json:"status"`
	Steps           []deployDefaultStepSeed `json:"steps"`
}

type deployDefaultStepSeed struct {
	StepCode              string         `json:"stepCode"`
	StepName              string         `json:"stepName"`
	StepType              string         `json:"stepType"`
	Action                string         `json:"action"`
	PackageName           string         `json:"packageName"`
	PackageVersion        string         `json:"packageVersion"`
	TemplateCode          string         `json:"templateCode"`
	TemplateParams        map[string]any `json:"templateParams"`
	StepConfig            map[string]any `json:"stepConfig"`
	ContinueOnHostFailure bool           `json:"continueOnHostFailure"`
	Sort                  int            `json:"sort"`
}

// SeedDefaultCatalog idempotently provisions the pinned Ops deploy component
// and task-template catalog. Existing rows are left untouched so operator edits
// survive later startups while a freshly created database is usable immediately.
func SeedDefaultCatalog(db *gorm.DB) error {
	if db == nil {
		return nil
	}
	if !db.Migrator().HasTable(&DeployPackage{}) || !db.Migrator().HasTable(&DeployTemplate{}) || !db.Migrator().HasTable(&DeployTemplateStep{}) {
		return nil
	}
	raw, err := defaultCatalogSeedFS.ReadFile(defaultCatalogSeedPath)
	if err != nil {
		return fmt.Errorf("read deploy default catalog seed: %w", err)
	}
	var seed deployDefaultCatalogSeed
	if err := json.Unmarshal(raw, &seed); err != nil {
		return fmt.Errorf("parse deploy default catalog seed: %w", err)
	}
	if err := validateDefaultCatalogSeed(&seed); err != nil {
		return err
	}
	return db.Transaction(func(tx *gorm.DB) error {
		packageIDs := make(map[string]uint64, len(seed.Packages))
		for _, item := range seed.Packages {
			id, active, err := ensureDefaultPackage(tx, item)
			if err != nil {
				return err
			}
			if !active {
				continue
			}
			packageIDs[defaultCatalogPackageKey(item.Name, item.Version)] = id
		}
		for _, item := range seed.Templates {
			if err := ensureDefaultTemplate(tx, item, packageIDs); err != nil {
				return err
			}
		}
		return nil
	})
}

func validateDefaultPackageSeed(item deployDefaultPackageSeed, index int, seenPackages map[string]bool) error {
	name := strings.TrimSpace(item.Name)
	version := strings.TrimSpace(item.Version)
	if name == "" || version == "" {
		return fmt.Errorf("deploy default catalog package[%d]: name and version are required", index)
	}
	key := defaultCatalogPackageKey(name, version)
	if seenPackages[key] {
		return fmt.Errorf("deploy default catalog package[%d]: duplicate %s@%s", index, name, version)
	}
	seenPackages[key] = true
	if !validPackageStatus(firstNonEmptySeedValue(item.Status, PackageStatusEnabled)) {
		return fmt.Errorf("deploy default catalog package %s@%s: invalid status", name, version)
	}
	mode := firstNonEmptySeedValue(item.ExecutionMode, ExecutionModeFixed)
	if !validExecutionMode(mode) {
		return fmt.Errorf("deploy default catalog package %s@%s: invalid execution mode", name, version)
	}
	if err := validateTemplateDefinition(mode, item.TemplateCode, item.TemplateConfig); err != nil {
		return fmt.Errorf("deploy default catalog package %s@%s: %w", name, version, err)
	}
	if err := validateDeployPackageSource(item.SourceFileName, item.SourceURL); err != nil {
		return fmt.Errorf("deploy default catalog package %s@%s: %w", name, version, err)
	}
	return nil
}

func validateDefaultTemplateHeader(item deployDefaultTemplateSeed, index int, seenPackages, seenTemplates map[string]bool) (string, bool, error) {
	name := strings.TrimSpace(item.Name)
	version := strings.TrimSpace(item.Version)
	if name == "" || version == "" {
		return "", false, fmt.Errorf("deploy default catalog template[%d]: name and version are required", index)
	}
	key := name + "\x00" + version
	if seenTemplates[key] {
		return "", false, fmt.Errorf("deploy default catalog template[%d]: duplicate %s@%s", index, name, version)
	}
	seenTemplates[key] = true
	mode := firstNonEmptySeedValue(item.ExecutionMode, ExecutionModeFixed)
	action := normalizeTaskAction(item.DefaultAction)
	if action == "" {
		action = TaskActionInstall
	}
	status := firstNonEmptySeedValue(item.Status, TemplateStatusEnabled)
	if !validTemplateStatus(status) || !validExecutionMode(mode) || !validTaskAction(action) {
		return "", false, fmt.Errorf("deploy default catalog template %s@%s: invalid status, mode or action", name, version)
	}
	if err := validateTemplateDefinition(mode, item.TemplateCode, item.TemplateConfig); err != nil {
		return "", false, fmt.Errorf("deploy default catalog template %s@%s: %w", name, version, err)
	}
	hasPackage := strings.TrimSpace(item.PackageName) != ""
	if strings.TrimSpace(item.PackageName) != "" || strings.TrimSpace(item.PackageVersion) != "" {
		if !hasPackage || strings.TrimSpace(item.PackageVersion) == "" {
			return "", false, fmt.Errorf("deploy default catalog template %s@%s: package name and version must be paired", name, version)
		}
		if !seenPackages[defaultCatalogPackageKey(item.PackageName, item.PackageVersion)] {
			return "", false, fmt.Errorf("deploy default catalog template %s@%s: unknown package %s@%s", name, version, item.PackageName, item.PackageVersion)
		}
	}
	return action, hasPackage, nil
}

func validateDefaultTemplateStep(item deployDefaultTemplateSeed, step deployDefaultStepSeed, stepIndex int, action string, seenPackages map[string]bool) error {
	name := strings.TrimSpace(item.Name)
	version := strings.TrimSpace(item.Version)
	stepCode := strings.TrimSpace(step.StepCode)
	if stepCode == "" {
		return fmt.Errorf("deploy default catalog template %s@%s step[%d]: stepCode is required", name, version, stepIndex)
	}
	stepType := firstNonEmptySeedValue(step.StepType, TemplateStepTypePackage)
	if !validStepType(stepType) {
		return fmt.Errorf("deploy default catalog template %s@%s step %s: invalid step type", name, version, stepCode)
	}
	stepAction := normalizeTaskAction(step.Action)
	if stepAction == "" {
		stepAction = action
	}
	if !validTaskAction(stepAction) {
		return fmt.Errorf("deploy default catalog template %s@%s step %s: invalid action", name, version, stepCode)
	}
	if err := validateStepConfigTypes(step.StepConfig); err != nil {
		return fmt.Errorf("deploy default catalog template %s@%s step %s: %w", name, version, stepCode, err)
	}
	if step.PackageName != "" || step.PackageVersion != "" {
		if strings.TrimSpace(step.PackageName) == "" || strings.TrimSpace(step.PackageVersion) == "" {
			return fmt.Errorf("deploy default catalog template %s@%s step %s: package name and version must be paired", name, version, stepCode)
		}
		if !seenPackages[defaultCatalogPackageKey(step.PackageName, step.PackageVersion)] {
			return fmt.Errorf("deploy default catalog template %s@%s step %s: unknown package %s@%s", name, version, stepCode, step.PackageName, step.PackageVersion)
		}
	}
	return nil
}

func validateDefaultTemplateDAG(item deployDefaultTemplateSeed, steps []deployDefaultStepSeed) error {
	if len(steps) == 0 {
		return nil
	}
	models := make([]DeployTemplateStep, 0, len(steps))
	for stepIndex, step := range steps {
		stepType := firstNonEmptySeedValue(step.StepType, TemplateStepTypePackage)
		models = append(models, DeployTemplateStep{
			StepCode:   strings.TrimSpace(step.StepCode),
			StepType:   stepType,
			StepConfig: mustJSON(step.StepConfig),
			Sort:       nextSeedSort(step.Sort, stepIndex),
		})
	}
	if err := validateTemplateStepDAG(models); err != nil {
		return fmt.Errorf("deploy default catalog template %s@%s: %w", strings.TrimSpace(item.Name), strings.TrimSpace(item.Version), err)
	}
	return nil
}

func validateDefaultTemplateSeed(item deployDefaultTemplateSeed, index int, seenPackages, seenTemplates map[string]bool) error {
	action, hasPackage, err := validateDefaultTemplateHeader(item, index, seenPackages, seenTemplates)
	if err != nil {
		return err
	}
	mode := firstNonEmptySeedValue(item.ExecutionMode, ExecutionModeFixed)
	steps := item.Steps
	if len(steps) == 0 && !hasPackage && mode == ExecutionModeFixed {
		return fmt.Errorf("deploy default catalog template %s@%s: fixed template requires a package or explicit steps", strings.TrimSpace(item.Name), strings.TrimSpace(item.Version))
	}
	for stepIndex, step := range steps {
		if err := validateDefaultTemplateStep(item, step, stepIndex, action, seenPackages); err != nil {
			return err
		}
	}
	return validateDefaultTemplateDAG(item, steps)
}

func validateDefaultCatalogSeed(seed *deployDefaultCatalogSeed) error {
	seenPackages := make(map[string]bool, len(seed.Packages))
	for index, item := range seed.Packages {
		if err := validateDefaultPackageSeed(item, index, seenPackages); err != nil {
			return err
		}
	}
	seenTemplates := make(map[string]bool, len(seed.Templates))
	for index, item := range seed.Templates {
		if err := validateDefaultTemplateSeed(item, index, seenPackages, seenTemplates); err != nil {
			return err
		}
	}
	return nil
}

func ensureDefaultPackage(tx *gorm.DB, item deployDefaultPackageSeed) (uint64, bool, error) {
	name := strings.TrimSpace(item.Name)
	version := strings.TrimSpace(item.Version)
	var existing DeployPackage
	// Query unscoped so an operator soft-delete is respected instead of being
	// resurrected on the next restart.
	err := tx.Unscoped().Where("tenant_id = ? AND name = ? AND version = ?", uint64(0), name, version).First(&existing).Error
	if err == nil {
		if existing.DeletedAt.Valid {
			return 0, false, nil
		}
		return existing.ID, true, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return 0, false, err
	}
	config := item.TemplateConfig
	if config == nil {
		config = map[string]any{}
	}
	record := DeployPackage{
		TenantID:        0,
		Name:            name,
		Version:         version,
		Description:     strings.TrimSpace(item.Description),
		ExecutionMode:   firstNonEmptySeedValue(item.ExecutionMode, ExecutionModeFixed),
		TemplateCode:    strings.TrimSpace(item.TemplateCode),
		TemplateConfig:  datatypes.JSON(mustJSON(config)),
		SourceObjectKey: strings.TrimSpace(item.SourceObjectKey),
		SourceFileName:  strings.TrimSpace(item.SourceFileName),
		SourceURL:       strings.TrimSpace(item.SourceURL),
		Status:          firstNonEmptySeedValue(item.Status, PackageStatusEnabled),
		CreatedBy:       defaultCatalogSeedActor,
		UpdatedBy:       defaultCatalogSeedActor,
	}
	if err := tx.Create(&record).Error; err != nil {
		return 0, false, err
	}
	return record.ID, true, nil
}

func ensureDefaultTemplate(tx *gorm.DB, item deployDefaultTemplateSeed, packageIDs map[string]uint64) error {
	name := strings.TrimSpace(item.Name)
	version := strings.TrimSpace(item.Version)
	var existing DeployTemplate
	err := tx.Unscoped().Where("tenant_id = ? AND name = ? AND version = ?", uint64(0), name, version).First(&existing).Error
	if err == nil {
		return nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	mode := firstNonEmptySeedValue(item.ExecutionMode, ExecutionModeFixed)
	action := normalizeTaskAction(item.DefaultAction)
	if action == "" {
		action = TaskActionInstall
	}
	var packageID uint64
	var packageName, packageVersion string
	if strings.TrimSpace(item.PackageName) != "" {
		packageID = packageIDs[defaultCatalogPackageKey(item.PackageName, item.PackageVersion)]
		if packageID == 0 {
			// The prerequisite package was soft-deleted by an operator; skip its
			// template instead of resurrecting the package or failing startup.
			return nil
		}
		packageName = strings.TrimSpace(item.PackageName)
		packageVersion = strings.TrimSpace(item.PackageVersion)
	}
	templateCode := strings.TrimSpace(item.TemplateCode)
	if templateCode == "" && packageID > 0 {
		var pkg DeployPackage
		if err := tx.First(&pkg, packageID).Error; err != nil {
			return err
		}
		templateCode = pkg.TemplateCode
	}
	config := item.TemplateConfig
	if config == nil {
		config = map[string]any{}
	}
	schema := item.ParameterSchema
	if schema == nil {
		schema = map[string]any{}
	}
	record := DeployTemplate{
		TenantID:        0,
		Name:            name,
		Version:         version,
		Description:     strings.TrimSpace(item.Description),
		Category:        strings.TrimSpace(item.Category),
		ExecutionMode:   mode,
		DefaultAction:   action,
		PackageID:       packageID,
		PackageName:     packageName,
		PackageVersion:  packageVersion,
		TemplateCode:    templateCode,
		TemplateConfig:  datatypes.JSON(mustJSON(config)),
		ParameterSchema: datatypes.JSON(mustJSON(schema)),
		Status:          firstNonEmptySeedValue(item.Status, TemplateStatusEnabled),
		CreatedBy:       defaultCatalogSeedActor,
		UpdatedBy:       defaultCatalogSeedActor,
	}
	if err := tx.Create(&record).Error; err != nil {
		return err
	}
	steps := item.Steps
	if len(steps) == 0 && packageID > 0 {
		steps = []deployDefaultStepSeed{{
			StepCode:       "default",
			StepName:       packageName,
			StepType:       TemplateStepTypePackage,
			Action:         action,
			PackageName:    packageName,
			PackageVersion: packageVersion,
			TemplateCode:   templateCode,
			TemplateParams: schema,
			Sort:           1,
		}}
	}
	return createDefaultTemplateSteps(tx, steps, defaultTemplateStepSeedContext{
		templateID:     record.ID,
		action:         action,
		templateCode:   templateCode,
		packageID:      packageID,
		packageName:    packageName,
		packageVersion: packageVersion,
		packageIDs:     packageIDs,
	})
}

type defaultTemplateStepSeedContext struct {
	templateID     uint64
	action         string
	templateCode   string
	packageID      uint64
	packageName    string
	packageVersion string
	packageIDs     map[string]uint64
}

func buildDefaultTemplateStepModel(seed defaultTemplateStepSeedContext, step deployDefaultStepSeed, index int) DeployTemplateStep {
	stepType := firstNonEmptySeedValue(step.StepType, TemplateStepTypePackage)
	stepAction := normalizeTaskAction(step.Action)
	if stepAction == "" {
		stepAction = seed.action
	}
	stepPackageID := seed.packageID
	stepPackageName := seed.packageName
	stepPackageVersion := seed.packageVersion
	if strings.TrimSpace(step.PackageName) != "" {
		stepPackageID = seed.packageIDs[defaultCatalogPackageKey(step.PackageName, step.PackageVersion)]
		stepPackageName = strings.TrimSpace(step.PackageName)
		stepPackageVersion = strings.TrimSpace(step.PackageVersion)
	}
	stepCode := strings.TrimSpace(step.StepCode)
	stepName := strings.TrimSpace(step.StepName)
	if stepName == "" {
		stepName = stepPackageName
	}
	if stepName == "" {
		stepName = stepCode
	}
	stepTemplateCode := strings.TrimSpace(step.TemplateCode)
	if stepTemplateCode == "" && isComponentType(stepType) {
		stepTemplateCode = componentTypeToTemplateCode[stepType]
	}
	if stepTemplateCode == "" && stepType == TemplateStepTypePackage {
		stepTemplateCode = seed.templateCode
	}
	stepParams := step.TemplateParams
	if stepParams == nil {
		stepParams = map[string]any{}
	}
	stepConfig := step.StepConfig
	if stepConfig == nil {
		stepConfig = map[string]any{}
	}
	return DeployTemplateStep{
		TenantID:              0,
		TemplateID:            seed.templateID,
		StepCode:              stepCode,
		StepName:              stepName,
		StepType:              stepType,
		Action:                stepAction,
		PackageID:             stepPackageID,
		PackageName:           stepPackageName,
		PackageVersion:        stepPackageVersion,
		TemplateCode:          stepTemplateCode,
		TemplateParams:        datatypes.JSON(mustJSON(stepParams)),
		StepConfig:            datatypes.JSON(mustJSON(stepConfig)),
		ContinueOnHostFailure: step.ContinueOnHostFailure,
		Sort:                  nextSeedSort(step.Sort, index),
		CreatedAt:             time.Now(),
		UpdatedAt:             time.Now(),
	}
}

func createDefaultTemplateSteps(tx *gorm.DB, steps []deployDefaultStepSeed, seed defaultTemplateStepSeedContext) error {
	for index, step := range steps {
		model := buildDefaultTemplateStepModel(seed, step, index)
		if err := tx.Create(&model).Error; err != nil {
			return err
		}
	}
	return nil
}

func defaultCatalogPackageKey(name, version string) string {
	return strings.TrimSpace(name) + "\x00" + strings.TrimSpace(version)
}

func firstNonEmptySeedValue(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func nextSeedSort(value, index int) int {
	if value > 0 {
		return value
	}
	return index + 1
}

func mustJSON(value any) []byte {
	if value == nil {
		return []byte("{}")
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return []byte("{}")
	}
	return raw
}
