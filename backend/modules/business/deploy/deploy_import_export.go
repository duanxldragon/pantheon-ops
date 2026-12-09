package deploy

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/impexp"
	"gorm.io/datatypes"
	"gorm.io/gorm"
)

const (
	maxDeployExportRows       = 5000
	deployExportPageSize      = 100
	errImportImmutableError   = "business.deploy.import.immutable"
	nameAndVersionWhereClause = "name = ? AND version = ?"
	errDeployTemplateInvalid  = "deploytemplate.invalid"
)

var deployPackageCSVHeaders = []string{"name", "version", "description", "installCommand", "uninstallCommand", "executionMode", "templateCode", "templateConfig", "sourceObjectKey", "sourceFileName", "sourceUrl", "status"}
var deployTemplateCSVHeaders = []string{"name", "version", "description", "category", "executionMode", "defaultAction", "packageId", "templateCode", "templateConfig", "parameterSchema", "status", "steps"}
var deployTaskCSVHeaders = []string{"id", "name", "templateName", "templateVersion", "packageName", "packageVersion", "businessScopeName", "serviceName", "serviceInstanceName", "action", "targetType", "executorType", "status", "startedAt", "finishedAt", "remark"}

// ExportPackages builds a CSV file for deploy packages across all matching pages
// up to maxDeployExportRows instead of stopping at the 10-row list default.
func (s *DeployService) ExportPackages(query PackageQuery) (*impexp.CSVFile, error) {
	rows := make([][]string, 0)
	query.Page = 1
	query.PageSize = deployExportPageSize
	for len(rows) < maxDeployExportRows {
		list, err := s.ListPackages(query)
		if err != nil {
			return nil, err
		}
		for _, p := range list.Items {
			if len(rows) >= maxDeployExportRows {
				break
			}
			config, _ := json.Marshal(p.TemplateConfig)
			rows = append(rows, []string{p.Name, p.Version, p.Description, p.InstallCommand, p.UninstallCommand, p.ExecutionMode, p.TemplateCode, string(config), p.SourceObjectKey, p.SourceFileName, p.SourceURL, p.Status})
		}
		if len(list.Items) < query.PageSize || int64(len(rows)) >= list.Total {
			break
		}
		query.Page++
	}
	return &impexp.CSVFile{Filename: "deploy-packages.csv", Headers: deployPackageCSVHeaders, Rows: rows}, nil
}

// ExportTemplates builds a CSV file for deploy templates across all matching pages
// up to maxDeployExportRows instead of stopping at the 10-row list default.
func (s *DeployService) ExportTemplates(query TemplateQuery) (*impexp.CSVFile, error) {
	rows := make([][]string, 0)
	query.Page = 1
	query.PageSize = deployExportPageSize
	for len(rows) < maxDeployExportRows {
		list, err := s.ListTemplates(query)
		if err != nil {
			return nil, err
		}
		for _, t := range list.Items {
			if len(rows) >= maxDeployExportRows {
				break
			}
			config, _ := json.Marshal(t.TemplateConfig)
			schema, _ := json.Marshal(t.ParameterSchema)
			steps, _ := json.Marshal(t.Steps)
			rows = append(rows, []string{t.Name, t.Version, t.Description, t.Category, t.ExecutionMode, t.DefaultAction, fmt.Sprint(t.PackageID), t.TemplateCode, string(config), string(schema), t.Status, string(steps)})
		}
		if len(list.Items) < query.PageSize || int64(len(rows)) >= list.Total {
			break
		}
		query.Page++
	}
	return &impexp.CSVFile{Filename: "deploy-templates.csv", Headers: deployTemplateCSVHeaders, Rows: rows}, nil
}

// ExportTasks builds a CSV file for deploy tasks across all matching pages
// up to maxDeployExportRows instead of stopping at the 10-row list default.
func (s *DeployService) ExportTasks(query TaskQuery, scope *common.DataScopeReq) (*impexp.CSVFile, error) {
	rows := make([][]string, 0)
	query.Page = 1
	query.PageSize = deployExportPageSize
	for len(rows) < maxDeployExportRows {
		list, err := s.ListTasks(query, scope)
		if err != nil {
			return nil, err
		}
		for _, t := range list.Items {
			if len(rows) >= maxDeployExportRows {
				break
			}
			rows = append(rows, []string{fmt.Sprint(t.ID), t.Name, t.TemplateName, t.TemplateVersion, t.PackageName, t.PackageVersion, t.BusinessScopeName, t.ServiceName, t.ServiceInstanceName, t.Action, t.TargetType, t.ExecutorType, t.Status, formatDeployTime(t.StartedAt), formatDeployTime(t.FinishedAt), t.Remark})
		}
		if len(list.Items) < query.PageSize || int64(len(rows)) >= list.Total {
			break
		}
		query.Page++
	}
	return &impexp.CSVFile{Filename: "deploy-tasks.csv", Headers: deployTaskCSVHeaders, Rows: rows}, nil
}

func formatDeployTime(value *time.Time) string {
	if value == nil {
		return ""
	}
	return value.Format(time.RFC3339)
}

// ImportPackages validates all CSV rows up front (including source URLs,
// fixed-template definitions, and immutable-lock checks) and persists them
// atomically in a single transaction only when every row is valid.
func (s *DeployService) ImportPackages(records [][]string, actor string) (*impexp.ImportResult, error) {
	result := &impexp.ImportResult{Errors: []impexp.ImportError{}}
	if len(records) == 0 {
		impexp.AppendImportError(result, 0, "file", "import.file.empty")
		return result, nil
	}
	index := csvHeaderIndex(records[0])
	if !requireHeaders(result, index, deployPackageCSVHeaders[:2]) {
		return result, nil
	}

	parsed := make([]packageCSVRow, 0, len(records)-1)
	for rowNo, record := range records[1:] {
		if impexp.IsCSVRecordEmpty(record) {
			continue
		}
		row := parsePackageCSV(record, index, result, rowNo+2)
		if err := s.validatePackageCSVImmutable(row, result, rowNo+2); err != nil {
			return nil, err
		}
		parsed = append(parsed, row)
	}
	if result.Failed > 0 {
		result.Applied = false
		return result, nil
	}

	err := s.db.Transaction(func(tx *gorm.DB) error {
		scope := s.Scope()
		tenantID := s.TenantOwnerID()
		for _, row := range parsed {
			if err := upsertPackageCSVRow(tx, scope, tenantID, row, actor, result); err != nil {
				return err
			}
		}
		result.Applied = true
		return nil
	})
	return result, err
}

func (s *DeployService) validatePackageCSVImmutable(row packageCSVRow, result *impexp.ImportResult, rowNum int) error {
	if s.db == nil || row.Name == "" || row.Version == "" {
		return nil
	}
	var existing DeployPackage
	err := s.scoped(s.db).Where(nameAndVersionWhereClause, row.Name, row.Version).First(&existing).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	referenced, err := s.isPackageReferenced(existing.ID)
	if err != nil {
		return err
	}
	if !referenced {
		return nil
	}
	if packageCSVChangesExecutionDefinition(existing, row) {
		impexp.AppendImportError(result, rowNum, "name", errDeployPackageImmutable)
	}
	return nil
}

func packageCSVChangesExecutionDefinition(existing DeployPackage, row packageCSVRow) bool {
	if strings.TrimSpace(existing.InstallCommand) != strings.TrimSpace(row.InstallCommand) ||
		strings.TrimSpace(existing.UninstallCommand) != strings.TrimSpace(row.UninstallCommand) ||
		strings.TrimSpace(existing.ExecutionMode) != strings.TrimSpace(row.ExecutionMode) ||
		strings.TrimSpace(existing.TemplateCode) != strings.TrimSpace(row.TemplateCode) ||
		strings.TrimSpace(existing.SourceObjectKey) != strings.TrimSpace(row.SourceObjectKey) ||
		strings.TrimSpace(existing.SourceFileName) != strings.TrimSpace(row.SourceFileName) ||
		strings.TrimSpace(existing.SourceURL) != strings.TrimSpace(row.SourceURL) {
		return true
	}
	return !bytes.Equal(bytes.TrimSpace(existing.TemplateConfig), bytes.TrimSpace(row.TemplateConfig))
}

// upsertPackageCSVRow updates the package identified by name and version, or
// creates it when it does not exist yet.
func upsertPackageCSVRow(tx *gorm.DB, scope func(*gorm.DB) *gorm.DB, tenantID uint64, row packageCSVRow, actor string, result *impexp.ImportResult) error {
	var item DeployPackage
	err := scope(tx).Where(nameAndVersionWhereClause, row.Name, row.Version).First(&item).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	if err == nil {
		if err := scope(tx.Model(&item)).Updates(row.updates(actor)).Error; err != nil {
			return err
		}
		result.Updated++
		return nil
	}
	if err := tx.Create(&DeployPackage{TenantID: tenantID, Name: row.Name, Version: row.Version, Description: row.Description, InstallCommand: row.InstallCommand, UninstallCommand: row.UninstallCommand, ExecutionMode: row.ExecutionMode, TemplateCode: row.TemplateCode, TemplateConfig: row.TemplateConfig, SourceObjectKey: row.SourceObjectKey, SourceFileName: row.SourceFileName, SourceURL: row.SourceURL, Status: row.Status, CreatedBy: actor, UpdatedBy: actor}).Error; err != nil {
		return err
	}
	result.Created++
	return nil
}

type packageCSVRow struct {
	Name, Version, Description, InstallCommand, UninstallCommand, ExecutionMode, TemplateCode, SourceObjectKey, SourceFileName, SourceURL, Status string
	TemplateConfig                                                                                                                                []byte
}

func (r packageCSVRow) updates(actor string) map[string]any {
	return map[string]any{"description": r.Description, "install_command": r.InstallCommand, "uninstall_command": r.UninstallCommand, "execution_mode": r.ExecutionMode, "template_code": r.TemplateCode, "template_config": r.TemplateConfig, "source_object_key": r.SourceObjectKey, "source_file_name": r.SourceFileName, "source_url": r.SourceURL, "status": r.Status, "updated_by": actor}
}

func parsePackageCSV(record []string, index map[string]int, result *impexp.ImportResult, row int) packageCSVRow {
	r := packageCSVRow{
		Name:             strings.TrimSpace(impexp.ReadCSVField(record, index, "name")),
		Version:          strings.TrimSpace(impexp.ReadCSVField(record, index, "version")),
		Description:      impexp.ReadCSVField(record, index, "description"),
		InstallCommand:   impexp.ReadCSVField(record, index, "installCommand"),
		UninstallCommand: impexp.ReadCSVField(record, index, "uninstallCommand"),
		ExecutionMode:    strings.TrimSpace(impexp.ReadCSVField(record, index, "executionMode")),
		TemplateCode:     strings.TrimSpace(impexp.ReadCSVField(record, index, "templateCode")),
		SourceObjectKey:  strings.TrimSpace(impexp.ReadCSVField(record, index, "sourceObjectKey")),
		SourceFileName:   strings.TrimSpace(impexp.ReadCSVField(record, index, "sourceFileName")),
		SourceURL:        strings.TrimSpace(impexp.ReadCSVField(record, index, "sourceUrl")),
		Status:           strings.TrimSpace(impexp.ReadCSVField(record, index, "status")),
	}
	if r.Name == "" {
		impexp.AppendImportError(result, row, "name", "deploypackage.name_required")
	}
	if r.Version == "" {
		impexp.AppendImportError(result, row, "version", "deploypackage.version_required")
	}
	if r.ExecutionMode == "" {
		r.ExecutionMode = ExecutionModeFixed
	}
	if !validExecutionMode(r.ExecutionMode) {
		impexp.AppendImportError(result, row, "executionMode", "deploypackage.invalid")
	}
	if r.Status == "" {
		r.Status = PackageStatusEnabled
	}
	if !validPackageStatus(r.Status) {
		impexp.AppendImportError(result, row, "status", "deploypackage.invalid")
	}
	var configMap map[string]any
	raw := strings.TrimSpace(impexp.ReadCSVField(record, index, "templateConfig"))
	if raw != "" {
		if !json.Valid([]byte(raw)) {
			impexp.AppendImportError(result, row, "templateConfig", "deploypackage.template_config_invalid")
		} else {
			r.TemplateConfig = []byte(raw)
			_ = json.Unmarshal(r.TemplateConfig, &configMap)
		}
	}
	if err := validateTemplateDefinition(r.ExecutionMode, r.TemplateCode, configMap); err != nil {
		impexp.AppendImportError(result, row, "templateCode", err.Error())
	}
	if err := validateDeployPackageSource(r.SourceFileName, r.SourceURL); err != nil {
		impexp.AppendImportError(result, row, "sourceUrl", err.Error())
	}
	return r
}

func csvHeaderIndex(headers []string) map[string]int {
	index := make(map[string]int, len(headers))
	for i, h := range headers {
		index[strings.TrimSpace(h)] = i
	}
	return index
}

func requireHeaders(result *impexp.ImportResult, index map[string]int, headers []string) bool {
	ok := true
	for _, h := range headers {
		if _, exists := index[h]; !exists {
			impexp.AppendImportError(result, 0, h, "import.header.missing")
			ok = false
		}
	}
	return ok
}

// ImportTemplates validates all CSV rows up front (including immutable locks,
// StepConfig types, and DAG acyclicity) and writes them atomically in a single
// transaction only when every row is valid.
func (s *DeployService) ImportTemplates(records [][]string, actor string) (*impexp.ImportResult, error) {
	result := &impexp.ImportResult{Errors: []impexp.ImportError{}}
	if len(records) == 0 {
		impexp.AppendImportError(result, 0, "file", "import.file.empty")
		return result, nil
	}
	index := csvHeaderIndex(records[0])
	if !requireHeaders(result, index, deployTemplateCSVHeaders[:2]) {
		return result, nil
	}

	parsed := make([]templateCSVRow, 0, len(records)-1)
	for rowNo, record := range records[1:] {
		if impexp.IsCSVRecordEmpty(record) {
			continue
		}
		rowNum := rowNo + 2
		row := parseTemplateCSV(record, index, result, rowNum)
		steps, ok := readTemplateCSVSteps(record, index, result, rowNum)
		if ok {
			row.Steps = steps
			validateTemplateCSVSteps(steps, result, rowNum)
		}
		if err := s.validateTemplateCSVImmutable(row, result, rowNum); err != nil {
			return nil, err
		}
		parsed = append(parsed, row)
	}
	if result.Failed > 0 {
		result.Applied = false
		return result, nil
	}

	err := s.db.Transaction(func(tx *gorm.DB) error {
		scope := s.Scope()
		tenantID := s.TenantOwnerID()
		for _, row := range parsed {
			if err := upsertTemplateCSVRow(tx, scope, tenantID, row, actor, result); err != nil {
				return err
			}
		}
		result.Applied = true
		return nil
	})
	return result, err
}

func validateTemplateCSVSteps(steps []TemplateStepPayload, result *impexp.ImportResult, rowNum int) {
	if len(steps) == 0 {
		return
	}
	modelSteps := make([]DeployTemplateStep, 0, len(steps))
	for i, step := range steps {
		if err := validateStepConfigTypes(step.StepConfig); err != nil {
			impexp.AppendImportError(result, rowNum, "steps", err.Error())
			return
		}
		stepConfigRaw, err := json.Marshal(step.StepConfig)
		if err != nil {
			impexp.AppendImportError(result, rowNum, "steps", "deploytemplate.steps_invalid")
			return
		}
		code := strings.TrimSpace(step.StepCode)
		if code == "" {
			code = fmt.Sprintf("step-%d", i+1)
		}
		modelSteps = append(modelSteps, DeployTemplateStep{
			StepCode:   code,
			StepConfig: datatypes.JSON(stepConfigRaw),
		})
	}
	if err := validateTemplateStepDAG(modelSteps); err != nil {
		impexp.AppendImportError(result, rowNum, "steps", errDeployTaskTemplateInvalid)
	}
}

func (s *DeployService) validateTemplateCSVImmutable(row templateCSVRow, result *impexp.ImportResult, rowNum int) error {
	if s.db == nil || row.Name == "" || row.Version == "" {
		return nil
	}
	var existing DeployTemplate
	err := s.scoped(s.db).Where(nameAndVersionWhereClause, row.Name, row.Version).First(&existing).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	referenced, err := s.isTemplateReferenced(existing.ID)
	if err != nil {
		return err
	}
	if !referenced {
		return nil
	}
	if templateCSVChangesExecutionDefinition(existing, row) {
		impexp.AppendImportError(result, rowNum, "name", errDeployTemplateImmutable)
	}
	return nil
}

func templateCSVChangesExecutionDefinition(existing DeployTemplate, row templateCSVRow) bool {
	if strings.TrimSpace(existing.ExecutionMode) != strings.TrimSpace(row.ExecutionMode) ||
		strings.TrimSpace(existing.DefaultAction) != strings.TrimSpace(row.DefaultAction) ||
		strings.TrimSpace(existing.TemplateCode) != strings.TrimSpace(row.TemplateCode) ||
		len(row.Steps) > 0 {
		return true
	}
	return false
}

type templateCSVRow struct {
	Name, Version, Description, Category, ExecutionMode, DefaultAction, TemplateCode, Status string
	Steps                                                                                    []TemplateStepPayload
}

func (r templateCSVRow) updates(actor string) map[string]any {
	return map[string]any{"description": r.Description, "category": r.Category, "execution_mode": r.ExecutionMode, "default_action": r.DefaultAction, "template_code": r.TemplateCode, "status": r.Status, "updated_by": actor}
}

// parseTemplateCSV reads the template columns of one CSV record and reports the
// required-key and domain validation errors.
func parseTemplateCSV(record []string, index map[string]int, result *impexp.ImportResult, row int) templateCSVRow {
	r := templateCSVRow{
		Name:          strings.TrimSpace(impexp.ReadCSVField(record, index, "name")),
		Version:       strings.TrimSpace(impexp.ReadCSVField(record, index, "version")),
		Description:   impexp.ReadCSVField(record, index, "description"),
		Category:      strings.TrimSpace(impexp.ReadCSVField(record, index, "category")),
		ExecutionMode: strings.TrimSpace(impexp.ReadCSVField(record, index, "executionMode")),
		DefaultAction: strings.TrimSpace(impexp.ReadCSVField(record, index, "defaultAction")),
		TemplateCode:  strings.TrimSpace(impexp.ReadCSVField(record, index, "templateCode")),
		Status:        strings.TrimSpace(impexp.ReadCSVField(record, index, "status")),
	}
	if r.Name == "" {
		impexp.AppendImportError(result, row, "name", "deploytemplate.name_required")
	}
	if r.Version == "" {
		impexp.AppendImportError(result, row, "version", "deploytemplate.version_required")
	}
	if r.ExecutionMode == "" {
		r.ExecutionMode = ExecutionModeFixed
	}
	if !validExecutionMode(r.ExecutionMode) {
		impexp.AppendImportError(result, row, "executionMode", errDeployTemplateInvalid)
	}
	if r.DefaultAction == "" {
		r.DefaultAction = TaskActionInstall
	} else {
		r.DefaultAction = normalizeTaskAction(r.DefaultAction)
	}
	if !validTaskAction(r.DefaultAction) {
		impexp.AppendImportError(result, row, "defaultAction", errDeployTemplateInvalid)
	}
	if r.Status == "" {
		r.Status = TemplateStatusEnabled
	}
	if !validTemplateStatus(r.Status) {
		impexp.AppendImportError(result, row, "status", errDeployTemplateInvalid)
	}
	if err := validateTemplateDefinition(r.ExecutionMode, r.TemplateCode, nil); err != nil {
		impexp.AppendImportError(result, row, "templateCode", err.Error())
	}
	return r
}

// readTemplateCSVSteps decodes the JSON step payload of one CSV record. It
// returns false when the payload is invalid and the row must be skipped.
func readTemplateCSVSteps(record []string, index map[string]int, result *impexp.ImportResult, row int) ([]TemplateStepPayload, bool) {
	rawSteps := strings.TrimSpace(impexp.ReadCSVField(record, index, "steps"))
	if rawSteps == "" {
		return nil, true
	}
	var steps []TemplateStepPayload
	if json.Unmarshal([]byte(rawSteps), &steps) != nil {
		impexp.AppendImportError(result, row, "steps", "deploytemplate.steps_invalid")
		return nil, false
	}
	return steps, true
}

// upsertTemplateCSVRow updates the template identified by name and version, or
// creates it when it does not exist yet, and rewrites its steps.
func upsertTemplateCSVRow(tx *gorm.DB, scope func(*gorm.DB) *gorm.DB, tenantID uint64, row templateCSVRow, actor string, result *impexp.ImportResult) error {
	var item DeployTemplate
	err := scope(tx).Where(nameAndVersionWhereClause, row.Name, row.Version).First(&item).Error
	switch {
	case err == nil:
		if err := scope(tx.Model(&item)).Updates(row.updates(actor)).Error; err != nil {
			return err
		}
		result.Updated++
	case errors.Is(err, gorm.ErrRecordNotFound):
		item = DeployTemplate{TenantID: tenantID, Name: row.Name, Version: row.Version, Description: row.Description, Category: row.Category, ExecutionMode: row.ExecutionMode, DefaultAction: row.DefaultAction, TemplateCode: row.TemplateCode, Status: row.Status, CreatedBy: actor, UpdatedBy: actor}
		if item.ExecutionMode == "" {
			item.ExecutionMode = ExecutionModeFixed
		}
		if item.Status == "" {
			item.Status = TemplateStatusEnabled
		}
		if err := tx.Create(&item).Error; err != nil {
			return err
		}
		result.Created++
	default:
		return err
	}
	return replaceTemplateCSVSteps(tx, tenantID, item.ID, row.Steps)
}

// replaceTemplateCSVSteps rewrites the persisted step rows of a template; an
// empty payload keeps the existing steps untouched.
func replaceTemplateCSVSteps(tx *gorm.DB, tenantID, templateID uint64, steps []TemplateStepPayload) error {
	if len(steps) == 0 {
		return nil
	}
	if err := tx.Where("template_id = ?", templateID).Delete(&DeployTemplateStep{}).Error; err != nil {
		return err
	}
	for i := range steps {
		stepConfigRaw, _ := json.Marshal(steps[i].StepConfig)
		templateParamsRaw, _ := json.Marshal(steps[i].TemplateParams)
		if err := tx.Create(&DeployTemplateStep{
			TenantID:       tenantID,
			TemplateID:     templateID,
			StepCode:       steps[i].StepCode,
			StepName:       steps[i].StepName,
			StepType:       steps[i].StepType,
			Action:         steps[i].Action,
			PackageID:      steps[i].PackageID,
			PackageName:    steps[i].PackageName,
			PackageVersion: steps[i].PackageVersion,
			TemplateCode:   steps[i].TemplateCode,
			TemplateParams: datatypes.JSON(templateParamsRaw),
			StepConfig:     datatypes.JSON(stepConfigRaw),
			Sort:           steps[i].Sort,
		}).Error; err != nil {
			return err
		}
	}
	return nil
}
