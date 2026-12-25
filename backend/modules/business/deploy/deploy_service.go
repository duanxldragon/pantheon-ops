package deploy

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"regexp"
	"runtime/debug"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/credential"
	executorprovider "github.com/duanxldragon/pantheon-base/backend/modules/business/deploy/executor"
	deployorchestrator "github.com/duanxldragon/pantheon-base/backend/modules/business/deploy/orchestrator"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/service"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"golang.org/x/crypto/ssh"
	"gorm.io/datatypes"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type DeployService struct {
	tenant.Scoper
	db                       *gorm.DB
	credentials              *credential.Service
	cmdbCapability           cmdb.DeployCMDBCapability
	bizScopeReader           bizcap.BizScopeReader
	hostReader               bizcap.CMDBHostReader
	integrationEnabled       func(string) bool
	serviceState             bizcap.ServiceInstanceStateApplier
	serviceStateTransaction  func(*gorm.DB) bizcap.ServiceInstanceStateApplier
	serviceReader            service.Reader
	serviceReaderTransaction func(*gorm.DB) service.Reader
	sshRunnerFactory         func(ctx context.Context, host cmdbHostSnapshot, req StartTaskRequest) (deploySSHRunner, error)
	executor                 DeployExecutor
	asyncExecution           bool
	taskCancels              *sync.Map
	taskWorkers              *sync.Map
	ownership                *executionOwnership
	leaseTiming              *ownershipTiming
	executionRoot            *DeployService
}

const deployAttemptMax = 3

const deployCMDBHostsIntegrationID = "deploy.cmdb.hosts"

const (
	defaultDeployExecutionTimeout = 30 * time.Minute
	maxDeployExecutionTimeout     = 24 * time.Hour
)

// DeployExecutor is the provider boundary for remote task execution. Providers
// receive a frozen task/host request and must never persist secret material.
//
//nolint:revive // Public API name retained for compatibility.
type DeployExecutor interface {
	ExecuteHost(context.Context, DeployExecutionHostRequest) error
}

// DeployExecutionHostRequest is the persisted execution context supplied to a
// provider. Credential contains decrypted material only in process memory.
//
//nolint:revive // Public API name retained for compatibility.
type DeployExecutionHostRequest struct {
	Task       DeployTask
	TaskHost   TaskHostResponse
	Credential StartTaskRequest
	Actor      string
	ownership  *executionOwnership
}

type sshDeployExecutor struct{ service *DeployService }

func (e *sshDeployExecutor) ExecuteHost(ctx context.Context, req DeployExecutionHostRequest) error {
	target := cmdbHostSnapshot{ID: req.TaskHost.HostID, Hostname: req.TaskHost.Hostname, IP: req.TaskHost.HostIP, SSHPort: req.TaskHost.SSHPort, OS: req.TaskHost.OS, BusinessScopeID: req.TaskHost.BusinessScopeID}
	return e.service.executeOrchestratedSSHHost(ctx, req.Task, target, req.TaskHost, req.Credential, req.Actor)
}

type deployExecutionStep struct {
	Index                 int
	StepCode              string
	StepName              string
	StepType              string
	Action                string
	ContinueOnHostFailure bool
	Package               DeployPackage
	TemplateParams        map[string]any
	StepConfig            map[string]any
	Dependencies          []string
	Condition             map[string]any
	FailurePolicy         string
}

type deployExecutionSummary struct {
	InstalledComponents   []cmdb.InstalledComponentUpsert
	RemovedComponentNames []string
}

var (
	errDeployTaskNotFound  = errors.New("business.deploy.task.notFound")
	errDeployTaskForbidden = errors.New("business.deploy.task.forbidden")
)

const (
	errDeployTaskTemplateParamsInvalid    = "business.deploy.task.templateParamsInvalid"
	errDeployTaskTemplateInvalid          = "business.deploy.task.templateInvalid"
	errDeployExecutorTypeUnsupported      = "business.deploy.task.executorTypeUnsupported"
	errDeployTaskTemplateNotFound         = "business.deploy.task.templateNotFound"
	errDeployTaskTemplateDisabled         = "business.deploy.task.templateDisabled"
	errDeployTaskInstallCommandRequired   = "business.deploy.task.installCommandRequired"
	errDeployTaskUninstallCommandRequired = "business.deploy.task.uninstallCommandRequired"
	errDeployTaskPackageNotFound          = "business.deploy.task.packageNotFound"
	errDeployTaskPackageSourceMissing     = "business.deploy.task.packageSourceMissing"
	errDeployTaskInvalidUpdateState       = "business.deploy.task.invalidUpdateState"
	errDeployTaskInvalidDeleteState       = "business.deploy.task.invalidDeleteState"
	errDeployTaskSSHHostKeyRequired       = "business.deploy.task.sshHostKeyRequired"
	errDeployTaskSSHHostKeyMismatch       = "business.deploy.task.sshHostKeyMismatch"
	errDeployTaskSSHUserRequired          = "business.deploy.task.sshUserRequired"
	errDeployTaskSSHPasswordRequired      = "business.deploy.task.sshPasswordRequired"
	errDeployTaskSSHPrivateKeyRequired    = "business.deploy.task.sshPrivateKeyRequired"
	errDeployTaskSSHAuthFailed            = "business.deploy.task.sshAuthFailed"
	errDeployTaskSSHConnectFailed         = "business.deploy.task.sshConnectFailed"
	errDeployTaskAlreadyRunning           = "business.deploy.task.alreadyRunning"
	errDeployTaskLeaseConflict            = "business.deploy.task.leaseConflict"
	errDeployTaskSnapshotMissing          = "business.deploy.task.snapshotMissing"
	errDeployTaskHostStaleReport          = "business.deploy.taskHost.staleReport"
	errDeployPackageImmutable             = "business.deploy.package.immutable"
	errDeployTemplateImmutable            = "business.deploy.template.immutable"
	errDeployTaskInvalidPauseState        = "business.deploy.task.invalidPauseState"
	errDeployTaskInvalidResumeState       = "business.deploy.task.invalidResumeState"
	errDeployTaskInvalidRetryState        = "business.deploy.task.invalidRetryState"
	errDeployTaskInvalidCancelState       = "business.deploy.task.invalidCancelState"
)

const (
	defaultHostLeaseDuration = 30 * time.Minute
	observedStateUnknown     = "unknown"
	observedStateStopped     = "stopped"
)

const (
	idDescOrder             = "id DESC"
	idAscOrder              = "id ASC"
	taskIDWhereClause       = "task_id = ?"
	idWhereClause           = "id = ?"
	hostIDWhereClause       = "host_id = ?"
	taskHostIDInWhereClause = "task_host_id IN ?"
	statusWhereClause       = "status = ?"
	// idAndStatusWhereClause and taskIDAndStatusInWhereClause guard the
	// optimistic state transitions on the task and task-host tables.
	idAndStatusWhereClause       = "id = ? AND status = ?"
	taskIDAndStatusInWhereClause = "task_id = ? AND status IN ?"
)

// NewDeployService creates the deployment service with owner-module capabilities.
func NewDeployService(db *gorm.DB, cmdbCapability cmdb.DeployCMDBCapability, readers ...bizcap.BizScopeReader) *DeployService {
	var bizScopeReader bizcap.BizScopeReader
	if len(readers) > 0 {
		bizScopeReader = readers[0]
	}
	hostReader, _ := cmdbCapability.(bizcap.CMDBHostReader)
	service := &DeployService{
		db:               db,
		credentials:      credential.NewService(db, bizScopeReader),
		cmdbCapability:   cmdbCapability,
		bizScopeReader:   bizScopeReader,
		hostReader:       hostReader,
		taskCancels:      &sync.Map{},
		taskWorkers:      &sync.Map{},
		sshRunnerFactory: newDeploySSHRunner,
	}
	service.executor = &sshDeployExecutor{service: service}
	return service
}

// WithTenantContext binds the request tenant to a shallow clone. The receiver
// is shared by every request, so the context is never set on it directly.
func (s *DeployService) WithTenantContext(ctx *tenant.Context) *DeployService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	clone.credentials = s.credentials.WithTenantContext(ctx)
	return &clone
}

// scoped applies the tenant read filter at query-build time. Only the
// tenant-owned root entities (package, template, credential, task) are scoped;
// their child rows are reached through a root that was already tenant-checked.
func (s *DeployService) scoped(db *gorm.DB) *gorm.DB { return s.Scoped(db) }

// inheritTenant keeps the originating tenant across the derived services used
// by target discovery, transaction callbacks and owned execution.
func (s *DeployService) inheritTenant(inner *DeployService) *DeployService {
	inner.Scoper = s.Scoper
	return inner
}

// SetAsyncExecution enables the same-process durable worker used by production
// module wiring. Tests can leave it disabled to exercise execution inline.
func (s *DeployService) SetAsyncExecution(enabled bool) { s.asyncExecution = enabled }

// SetIntegrationEnabledChecker installs the composition-root integration gate.
func (s *DeployService) SetIntegrationEnabledChecker(checker func(string) bool) {
	s.integrationEnabled = checker
}

func (s *DeployService) integrationOn(integrationID string) bool {
	if s == nil || s.integrationEnabled == nil {
		return true
	}
	return s.integrationEnabled(integrationID)
}

// SetExecutor replaces the remote execution provider. A nil provider restores
// the SSH provider used by this module.
func (s *DeployService) SetExecutor(executor DeployExecutor) {
	if executor == nil {
		executor = &sshDeployExecutor{service: s}
	}
	s.executor = executor
}

// SetServiceInstanceStateApplier replaces the owner and clears any old owner's
// transaction factory. Configure an owner/factory pair before starting workers.
func (s *DeployService) SetServiceInstanceStateApplier(applier bizcap.ServiceInstanceStateApplier) {
	s.SetServiceInstanceStateApplierWithTransaction(applier, nil)
}

// SetServiceInstanceStateApplierWithTransaction configures state writeback and
// its same-owner transaction factory together before background reconciliation.
func (s *DeployService) SetServiceInstanceStateApplierWithTransaction(applier bizcap.ServiceInstanceStateApplier, factory func(*gorm.DB) bizcap.ServiceInstanceStateApplier) {
	if applier == nil {
		factory = nil
	} else if nilServiceInstanceState(applier) {
		applier, factory = unboundServiceInstanceState{}, nil
	}
	s.serviceState = applier
	s.serviceStateTransaction = factory
}

func (s *DeployService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&DeployPackage{}, &DeployTemplate{}, &DeployTemplateStep{}, &DeployTask{}, &DeployTaskHost{}, &DeployHostLease{}, &DeployTaskAttempt{}, &DeployCredentialRef{}, &DeployTaskSecret{}, &DeployTaskStep{}, &DeployStepHistory{}, &DeployTaskEvent{}, &DeployTaskLogChunk{})
}

func (s *DeployService) CreatePackage(req CreatePackageRequest, actor string) (*PackageResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Version = strings.TrimSpace(req.Version)
	if req.Name == "" || req.Version == "" {
		return nil, errors.New("deploypackage.invalid")
	}
	if req.Status == "" {
		req.Status = PackageStatusEnabled
	}
	if strings.TrimSpace(req.ExecutionMode) == "" {
		req.ExecutionMode = ExecutionModeFixed
	}
	if !validPackageStatus(req.Status) {
		return nil, errors.New("deploypackage.status_invalid")
	}
	if !validExecutionMode(req.ExecutionMode) {
		return nil, errors.New("deploypackage.execution_mode_invalid")
	}
	if err := validateTemplateDefinition(req.ExecutionMode, req.TemplateCode, req.TemplateConfig); err != nil {
		return nil, err
	}
	if err := validateDeployPackageSource(req.SourceFileName, req.SourceURL); err != nil {
		return nil, err
	}
	if s.packageExists(req.Name, req.Version, 0) {
		return nil, errors.New("deploypackage.exists")
	}
	templateConfigJSON, _ := json.Marshal(req.TemplateConfig)
	item := DeployPackage{
		TenantID:         s.TenantOwnerID(),
		Name:             req.Name,
		Version:          req.Version,
		Description:      req.Description,
		InstallCommand:   req.InstallCommand,
		UninstallCommand: req.UninstallCommand,
		ExecutionMode:    req.ExecutionMode,
		TemplateCode:     strings.TrimSpace(req.TemplateCode),
		TemplateConfig:   datatypes.JSON(templateConfigJSON),
		SourceObjectKey:  strings.TrimSpace(req.SourceObjectKey),
		SourceFileName:   strings.TrimSpace(req.SourceFileName),
		SourceURL:        strings.TrimSpace(req.SourceURL),
		Status:           req.Status,
		CreatedBy:        actor,
		UpdatedBy:        actor,
	}
	if err := s.db.Create(&item).Error; err != nil {
		return nil, err
	}
	resp := packageToResponse(&item, packageDeploymentStat{})
	return &resp, nil
}

func (s *DeployService) ListPackages(query PackageQuery) (*PackageListResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 || query.PageSize > 100 {
		query.PageSize = 10
	}
	db := s.scoped(s.db.Model(&DeployPackage{}))
	if strings.TrimSpace(query.Keyword) != "" {
		like := "%" + strings.TrimSpace(query.Keyword) + "%"
		db = db.Where("name LIKE ? OR version LIKE ?", like, like)
	}
	if strings.TrimSpace(query.Status) != "" {
		db = db.Where(statusWhereClause, strings.TrimSpace(query.Status))
	}
	if strings.TrimSpace(query.ExecutionMode) != "" {
		db = db.Where("execution_mode = ?", strings.TrimSpace(query.ExecutionMode))
	}
	if strings.TrimSpace(query.TemplateCode) != "" {
		db = db.Where("template_code = ?", strings.TrimSpace(query.TemplateCode))
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []DeployPackage
	if err := db.Order(idDescOrder).Offset((query.Page - 1) * query.PageSize).Limit(query.PageSize).Find(&rows).Error; err != nil {
		return nil, err
	}
	packageIDs := make([]uint64, 0, len(rows))
	for _, row := range rows {
		packageIDs = append(packageIDs, row.ID)
	}
	statsByPackage, err := s.loadPackageDeploymentStats(packageIDs)
	if err != nil {
		return nil, err
	}
	items := make([]PackageResponse, 0, len(rows))
	for i := range rows {
		items = append(items, packageToResponse(&rows[i], statsByPackage[rows[i].ID]))
	}
	return &PackageListResponse{Items: items, Total: total, Page: query.Page, PageSize: query.PageSize}, nil
}

func (s *DeployService) GetPackage(id uint64) (*PackageResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var item DeployPackage
	if err := s.scoped(s.db).First(&item, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("deploypackage.not_found")
		}
		return nil, err
	}
	statsByPackage, err := s.loadPackageDeploymentStats([]uint64{item.ID})
	if err != nil {
		return nil, err
	}
	resp := packageToResponse(&item, statsByPackage[item.ID])
	return &resp, nil
}

func (s *DeployService) UpdatePackage(id uint64, req UpdatePackageRequest, actor string) (*PackageResponse, error) {
	item, err := s.loadPackage(id)
	if err != nil {
		return nil, err
	}
	referenced, err := s.isPackageReferenced(id)
	if err != nil {
		return nil, err
	}
	if referenced && updatePackageChangesExecutionDefinition(req) {
		return nil, errors.New(errDeployPackageImmutable)
	}
	updates := map[string]interface{}{"updated_by": actor, "updated_at": time.Now()}
	name, version := applyPackageScalarUpdates(updates, req, item.Name, item.Version)
	if name == "" || version == "" {
		return nil, errors.New("deploypackage.invalid")
	}
	if s.packageExists(name, version, id) {
		return nil, errors.New("deploypackage.exists")
	}
	nextExecutionMode, nextTemplateCode, nextTemplateConfig, err := applyPackageModeUpdates(updates, req, item)
	if err != nil {
		return nil, err
	}
	if err := validateTemplateDefinition(nextExecutionMode, nextTemplateCode, nextTemplateConfig); err != nil {
		return nil, err
	}
	if err := applyPackageStatusUpdate(updates, req); err != nil {
		return nil, err
	}
	if err := s.scoped(s.db.Model(&item)).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	if err := s.scoped(s.db).First(&item, id).Error; err != nil {
		return nil, err
	}
	statsByPackage, err := s.loadPackageDeploymentStats([]uint64{item.ID})
	if err != nil {
		return nil, err
	}
	resp := packageToResponse(&item, statsByPackage[item.ID])
	return &resp, nil
}

func (s *DeployService) loadPackage(id uint64) (DeployPackage, error) {
	var item DeployPackage
	if err := s.scoped(s.db).First(&item, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return DeployPackage{}, errors.New("deploypackage.not_found")
		}
		return DeployPackage{}, err
	}
	return item, nil
}

func applyPackageScalarUpdates(updates map[string]interface{}, req UpdatePackageRequest, name, version string) (string, string) {
	if req.Name != nil {
		name = strings.TrimSpace(*req.Name)
		updates["name"] = name
	}
	if req.Version != nil {
		version = strings.TrimSpace(*req.Version)
		updates["version"] = version
	}
	if req.Description != nil {
		updates["description"] = *req.Description
	}
	if req.InstallCommand != nil {
		updates["install_command"] = *req.InstallCommand
	}
	if req.UninstallCommand != nil {
		updates["uninstall_command"] = *req.UninstallCommand
	}
	return name, version
}

func applyPackageModeUpdates(updates map[string]interface{}, req UpdatePackageRequest, item DeployPackage) (string, string, map[string]any, error) {
	if req.ExecutionMode != nil {
		if !validExecutionMode(*req.ExecutionMode) {
			return "", "", nil, errors.New("deploypackage.execution_mode_invalid")
		}
		updates["execution_mode"] = *req.ExecutionMode
	}
	nextExecutionMode := item.ExecutionMode
	if req.ExecutionMode != nil {
		nextExecutionMode = strings.TrimSpace(*req.ExecutionMode)
	}
	nextTemplateCode := item.TemplateCode
	if req.TemplateCode != nil {
		nextTemplateCode = strings.TrimSpace(*req.TemplateCode)
		updates["template_code"] = nextTemplateCode
	}
	nextTemplateConfig := decodeJSONMap(item.TemplateConfig)
	if req.TemplateConfig != nil {
		nextTemplateConfig = *req.TemplateConfig
		templateConfigJSON, _ := json.Marshal(*req.TemplateConfig)
		updates["template_config"] = datatypes.JSON(templateConfigJSON)
	}
	if req.SourceObjectKey != nil {
		updates["source_object_key"] = strings.TrimSpace(*req.SourceObjectKey)
	}
	if req.SourceFileName != nil {
		updates["source_file_name"] = strings.TrimSpace(*req.SourceFileName)
	}
	if req.SourceURL != nil {
		updates["source_url"] = strings.TrimSpace(*req.SourceURL)
	}
	nextSourceFileName := item.SourceFileName
	if req.SourceFileName != nil {
		nextSourceFileName = strings.TrimSpace(*req.SourceFileName)
	}
	nextSourceURL := item.SourceURL
	if req.SourceURL != nil {
		nextSourceURL = strings.TrimSpace(*req.SourceURL)
	}
	if err := validateDeployPackageSource(nextSourceFileName, nextSourceURL); err != nil {
		return "", "", nil, err
	}
	return nextExecutionMode, nextTemplateCode, nextTemplateConfig, nil
}

func applyPackageStatusUpdate(updates map[string]interface{}, req UpdatePackageRequest) error {
	if req.Status != nil {
		if !validPackageStatus(*req.Status) {
			return errors.New("deploypackage.status_invalid")
		}
		updates["status"] = *req.Status
	}
	return nil
}

func (s *DeployService) DeletePackage(id uint64) error {
	var count int64
	if err := s.scoped(s.db.Model(&DeployTask{})).Where("package_id = ?", id).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return errors.New("deploypackage.in_use")
	}
	result := s.scoped(s.db).Delete(&DeployPackage{}, id)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New("deploypackage.not_found")
	}
	return nil
}

func (s *DeployService) createTask(req CreateTaskRequest, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	targetIDs, err := validateCreateTaskRequest(&req)
	if err != nil {
		return nil, err
	}
	// FZ-02: split write-only secret params out of the persisted template
	// params. Secret values live in biz_deploy_task_secret only.
	req.TemplateParams, req.SecretParams = splitDeploySecretParams(req.TemplateParams)
	template, err := s.applyTemplateToCreateRequest(&req)
	if err != nil {
		return nil, err
	}
	action := normalizeTaskAction(req.Action)
	if !validTaskAction(action) {
		return nil, errors.New("business.deploy.task.invalidAction")
	}
	metadata := action == TaskActionRetire
	if metadata && (req.ExecutorType != ExecutorTypeManual || req.ServiceID == 0 || req.ServiceInstanceID == 0 || retireParamsHaveExecution(req.TemplateParams)) {
		return nil, errors.New(errDeployTaskTemplateInvalid)
	}
	var pkg DeployPackage
	if metadata {
		pkg, err = s.loadTaskPackageReference(req.PackageID)
	} else {
		pkg, err = s.loadTaskPackage(req.PackageID, template, req.TemplateParams)
	}
	if err != nil {
		return nil, err
	}
	req.SecretParams = applyDeployTemplateSecretParamSentinels(req.TemplateParams, nil, req.SecretParams, pkg.TemplateCode)
	if err := validateDeployStructuralParams(req.TemplateParams); err != nil {
		return nil, err
	}
	if err := validateDeploySecretParams(req.SecretParams); err != nil {
		return nil, err
	}
	scopeName, err := s.resolveCreateTaskScopeName(&req, targetIDs, action, dataScope)
	if err != nil {
		return nil, err
	}
	linkTask := serviceLinkTask(req.BusinessScopeID, req.ServiceID, req.ServiceInstanceID, req.TargetType, targetIDs)
	if err := s.validateServiceLink(linkTask, dataScope, nil); err != nil {
		return nil, err
	}
	req.serviceName = linkTask.ServiceName
	task, err := s.buildCreateTask(&req, pkg, template, targetIDs, action, scopeName, actor)
	if err != nil {
		return nil, err
	}
	if err := s.persistDeployTaskSecrets(task.ID, req.SecretParams); err != nil {
		return nil, err
	}
	return s.GetTask(task.ID, dataScope)
}

func validateCreateTaskRequest(req *CreateTaskRequest) ([]uint64, error) {
	req.Name = strings.TrimSpace(req.Name)
	targetIDs := common.NormalizeUint64IDs(req.TargetIDs)
	if req.Name == "" {
		return nil, errors.New("business.deploy.task.nameRequired")
	}
	if len(targetIDs) == 0 {
		return nil, errors.New("business.deploy.task.targetRequired")
	}
	if !validTargetType(req.TargetType) {
		return nil, errors.New("business.deploy.task.invalidTargetType")
	}
	if req.ExecutorType == "" {
		req.ExecutorType = ExecutorTypeManual
	}
	if req.ExecutorType == ExecutorTypeAgent {
		return nil, errors.New(errDeployExecutorTypeUnsupported)
	}
	if !validExecutorType(req.ExecutorType) {
		return nil, errors.New("business.deploy.task.invalidExecutorType")
	}
	return targetIDs, nil
}

func (s *DeployService) applyTemplateToCreateRequest(req *CreateTaskRequest) (*TemplateResponse, error) {
	if req.TemplateID == 0 {
		return nil, nil
	}
	templateDetail, err := s.GetTemplate(req.TemplateID)
	if err != nil {
		return nil, mapDeployTaskTemplateLookupError(err)
	}
	if templateDetail.Status != TemplateStatusEnabled {
		return nil, errors.New(errDeployTaskTemplateDisabled)
	}
	if req.PackageID == 0 {
		req.PackageID = templateDetail.PackageID
		if req.PackageID == 0 && len(templateDetail.Steps) > 0 {
			req.PackageID = templateDetail.Steps[0].PackageID
		}
	}
	if strings.TrimSpace(req.Action) == "" {
		req.Action = templateDetail.DefaultAction
	}
	if normalizeTaskAction(req.Action) != TaskActionRetire && len(req.TemplateParams) == 0 && len(templateDetail.ParameterSchema) > 0 {
		req.TemplateParams = templateDetail.ParameterSchema
	}
	return templateDetail, nil
}

func (s *DeployService) resolveCreateTaskScopeName(req *CreateTaskRequest, targetIDs []uint64, action string, dataScope *common.DataScopeReq) (string, error) {
	if req.TargetType != TargetTypeHost {
		return "", nil
	}
	return s.resolveDeployScopeName(req.BusinessScopeID, targetIDs, action, dataScope)
}

func (s *DeployService) resolveDeployScopeName(businessScopeID uint64, targetIDs []uint64, action string, dataScope *common.DataScopeReq) (string, error) {
	if businessScopeID == 0 {
		return "", errors.New("business.deploy.task.scopeRequired")
	}
	if !s.integrationOn("deploy.bizscope.scope") || s.bizScopeReader == nil {
		return "", errors.New("business.module_governance.integration_disabled")
	}
	if !s.integrationOn(deployCMDBHostsIntegrationID) || s.cmdbCapability == nil {
		return "", errors.New("business.module_governance.integration_disabled")
	}
	scope, err := s.bizScopeReader.GetActive(s.requestContext(), businessScopeID, dataScope)
	if err != nil {
		return "", errors.New(taskCommandScopeInvalid)
	}
	hosts, err := s.cmdbCapability.ResolveDeployTargets(cmdb.DeployHostResolveRequest{
		Tenant:          s.TenantCtx,
		BusinessScopeID: businessScopeID,
		TargetType:      TargetTypeHost,
		TargetIDs:       targetIDs,
		DataScope:       dataScope,
	})
	if err != nil {
		return "", err
	}
	if len(hosts) != len(targetIDs) {
		return "", errors.New("business.deploy.task.targetOutOfScope")
	}
	scopeName := scope.Name
	for _, host := range hosts {
		if !hostStatusAllowedForAction(host.Status, action) {
			return "", errors.New("business.deploy.task.targetStatusMismatch")
		}
		scopeName = host.BusinessScopeName
	}
	return scopeName, nil
}

func (s *DeployService) buildCreateTask(req *CreateTaskRequest, pkg DeployPackage, template *TemplateResponse, targetIDs []uint64, action, scopeName, actor string) (*DeployTask, error) {
	targetJSON, _ := json.Marshal(targetIDs)
	// The in-memory view still carries decrypted secrets so required-parameter
	// validation inside the snapshot builder can see them. The snapshot is
	// redacted to sentinels below and the persisted params are stripped.
	var executionSnapshot deployExecutionSnapshot
	if normalizeTaskAction(action) == TaskActionRetire {
		executionSnapshot = retireMetadataExecutionSnapshot(template)
	} else {
		var err error
		executionSnapshot, err = s.buildDeployExecutionSnapshot(pkg, template, action, req.TemplateParams)
		if err != nil {
			return nil, err
		}
	}
	redactExecutionSnapshotSecrets(&executionSnapshot, req.SecretParams)
	persistParams := make(map[string]any, len(req.TemplateParams))
	for key, value := range req.TemplateParams {
		if isDeployTaskSecretParam(key) {
			continue
		}
		persistParams[key] = value
	}
	templateParamsJSON, _ := json.Marshal(persistParams)
	executionSnapshotJSON, _ := json.Marshal(executionSnapshot)
	task := DeployTask{
		TenantID:          s.TenantOwnerID(),
		Name:              req.Name,
		TemplateID:        req.TemplateID,
		PackageID:         pkg.ID,
		TemplateName:      "",
		TemplateVersion:   "",
		PackageName:       pkg.Name,
		PackageVersion:    pkg.Version,
		BusinessScopeID:   req.BusinessScopeID,
		BusinessScopeName: scopeName,
		ServiceID:         req.ServiceID,
		ServiceInstanceID: req.ServiceInstanceID,
		ServiceName:       req.serviceName,
		Action:            action,
		TargetType:        req.TargetType,
		TargetIDs:         datatypes.JSON(targetJSON),
		ExecutorType:      req.ExecutorType,
		ExecutionMode:     pkg.ExecutionMode,
		TemplateParams:    datatypes.JSON(templateParamsJSON),
		ExecutionSnapshot: datatypes.JSON(executionSnapshotJSON),
		Status:            TaskStatusDraft,
		Remark:            req.Remark,
		CreatedBy:         actor,
		UpdatedBy:         actor,
	}
	if template != nil {
		task.TemplateName = template.Name
		task.TemplateVersion = template.Version
		task.ExecutionMode = template.ExecutionMode
	}
	if err := s.db.Create(&task).Error; err != nil {
		return nil, err
	}
	return &task, nil
}

func (s *DeployService) ListTasks(query TaskQuery, dataScope *common.DataScopeReq) (*TaskListResponse, error) {
	query = normalizeTaskQueryPagination(query)
	db := s.scoped(s.db.Model(&DeployTask{}))
	db, err := applyTaskTimeRange(db, query)
	if err != nil {
		return nil, err
	}
	if query.HostID > 0 {
		hostVisible, err := s.verifyScopedQueryHostVisible(query.HostID, dataScope)
		if err != nil {
			return nil, err
		}
		if !hostVisible {
			return &TaskListResponse{Items: []TaskResponse{}, Page: query.Page, PageSize: query.PageSize}, nil
		}
	}
	db = s.applyTaskListFilters(db, query)
	rows, total, err := s.loadPagedTaskRows(db, query, dataScope)
	if err != nil {
		return nil, err
	}
	items, err := s.buildTaskListResponses(rows, dataScope)
	if err != nil {
		return nil, err
	}
	return &TaskListResponse{Items: items, Total: total, Page: query.Page, PageSize: query.PageSize}, nil
}

func normalizeTaskQueryPagination(query TaskQuery) TaskQuery {
	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 || query.PageSize > 100 {
		query.PageSize = 10
	}
	return query
}

func (s *DeployService) verifyScopedQueryHostVisible(hostID uint64, dataScope *common.DataScopeReq) (bool, error) {
	if !requiresScopedTaskVisibility(dataScope) {
		return true, nil
	}
	if !s.integrationOn(deployCMDBHostsIntegrationID) || s.hostReader == nil {
		return false, errors.New("business.module_governance.integration_disabled")
	}
	page, err := s.hostReader.GetByIDs(s.requestContext(), bizcap.HostIDsQuery{HostIDs: []uint64{hostID}, DataScope: dataScope})
	if err != nil {
		return false, err
	}
	return len(page.Items) == 1 && page.Items[0].ID == hostID, nil
}

func (s *DeployService) applyTaskListFilters(db *gorm.DB, query TaskQuery) *gorm.DB {
	if query.BusinessScopeID > 0 {
		db = db.Where("business_scope_id = ?", query.BusinessScopeID)
	}
	if query.ServiceID > 0 {
		db = db.Where("service_id = ?", query.ServiceID)
	}
	if query.ServiceInstanceID > 0 {
		db = db.Where("service_instance_id = ?", query.ServiceInstanceID)
	}
	if query.HostID > 0 {
		// Older executions used the default tenant on child rows. The globally
		// unique task ID still identifies their owning task.
		frozenHosts := s.db.Model(&DeployTaskHost{}).Select("1").
			Where("task_id = biz_deploy_task.id AND tenant_id IN (0, biz_deploy_task.tenant_id) AND host_id = ?", query.HostID)
		db = db.Where("(target_type = ? AND JSON_CONTAINS(target_ids, ?)) OR (target_type = ? AND EXISTS (?))",
			TargetTypeHost, strconv.FormatUint(query.HostID, 10), TargetTypeGroup, frozenHosts)
	}
	if strings.TrimSpace(query.Keyword) != "" {
		like := "%" + strings.TrimSpace(query.Keyword) + "%"
		db = db.Where("name LIKE ? OR package_name LIKE ?", like, like)
	}
	if strings.TrimSpace(query.Status) != "" {
		db = db.Where(statusWhereClause, strings.TrimSpace(query.Status))
	}
	if strings.TrimSpace(query.ExecutorType) != "" {
		db = db.Where("executor_type = ?", strings.TrimSpace(query.ExecutorType))
	}
	return db
}

func (s *DeployService) loadPagedTaskRows(db *gorm.DB, query TaskQuery, dataScope *common.DataScopeReq) ([]DeployTask, int64, error) {
	pageStart := (query.Page - 1) * query.PageSize
	if requiresScopedTaskVisibility(dataScope) {
		return s.loadScopedPagedTaskRows(db, pageStart, query.PageSize, dataScope)
	}
	return loadUnscopedPagedTaskRows(db, pageStart, query.PageSize)
}

func (s *DeployService) loadScopedPagedTaskRows(db *gorm.DB, pageStart, pageSize int, dataScope *common.DataScopeReq) ([]DeployTask, int64, error) {
	// NEW-01: resolve visible task ids before paging (ids only plus one batched
	// CMDB scope lookup) instead of loading every task row and paginating in
	// memory. Total stays exact because it counts the visible id set.
	// shortcut: scoped visibility depends on the external CMDB host reader, so
	// candidate ids are still enumerated; upgrade to a joined SQL scope predicate
	// when the CMDB capability exposes one.
	var candidateIDs []uint64
	if err := db.Order(idDescOrder).Pluck("id", &candidateIDs).Error; err != nil {
		return nil, 0, err
	}
	visibleIDs, err := s.filterVisibleTaskIDs(candidateIDs, dataScope)
	if err != nil {
		return nil, 0, err
	}
	total := int64(len(visibleIDs))
	if pageStart >= len(visibleIDs) {
		return nil, total, nil
	}
	end := pageStart + pageSize
	if end > len(visibleIDs) {
		end = len(visibleIDs)
	}
	var rows []DeployTask
	if err := s.scoped(s.db).Where("id IN ?", visibleIDs[pageStart:end]).Order(idDescOrder).Find(&rows).Error; err != nil {
		return nil, 0, err
	}
	return rows, total, nil
}

func loadUnscopedPagedTaskRows(db *gorm.DB, pageStart, pageSize int) ([]DeployTask, int64, error) {
	// Unscoped callers get a true SQL count plus limit/offset page: no full-table load.
	var total int64
	if err := db.Session(&gorm.Session{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if pageStart >= int(total) {
		return nil, total, nil
	}
	var rows []DeployTask
	if err := db.Session(&gorm.Session{}).Order(idDescOrder).Limit(pageSize).Offset(pageStart).Find(&rows).Error; err != nil {
		return nil, 0, err
	}
	return rows, total, nil
}

func (s *DeployService) buildTaskListResponses(rows []DeployTask, dataScope *common.DataScopeReq) ([]TaskResponse, error) {
	taskIDs := extractTaskIDs(rows)
	hostsByTaskID, err := s.loadTaskHostsByTaskIDs(taskIDs, dataScope)
	if err != nil {
		return nil, err
	}
	sequences, err := s.taskCommandSequences(taskIDs)
	if err != nil {
		return nil, err
	}
	items := make([]TaskResponse, 0, len(rows))
	for i := range rows {
		response := taskToResponse(&rows[i], hostsByTaskID[rows[i].ID])
		response.StateVersion = taskCommandVersion(&rows[i], sequences[rows[i].ID])
		items = append(items, response)
	}
	return items, nil
}

func (s *DeployService) GetTask(id uint64, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	task, err := s.loadVisibleTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	var hosts []DeployTaskHost
	if err := s.db.Where(taskIDWhereClause, id).Order(idAscOrder).Find(&hosts).Error; err != nil {
		return nil, err
	}
	hosts, err = s.visibleTaskHosts(hosts, dataScope)
	if err != nil {
		return nil, err
	}
	visibleHostIDs := make([]uint64, 0, len(hosts))
	for _, host := range hosts {
		visibleHostIDs = append(visibleHostIDs, host.ID)
	}
	hostResp, err := s.taskHostDetails(id, hosts)
	if err != nil {
		return nil, err
	}
	resp := taskToResponse(task, hostResp)
	sequences, err := s.taskCommandSequences([]uint64{id})
	if err != nil {
		return nil, err
	}
	resp.StateVersion = taskCommandVersion(task, sequences[id])
	resp.SecretPresence = s.deployTaskSecretPresence(task.ID)
	resp.StepHistory, resp.StepHistoryLimited, err = s.loadStepHistory(id, hosts)
	if err != nil {
		return nil, err
	}
	var steps []DeployTaskStep
	if err := s.db.Where(taskIDWhereClause, id).Where(taskHostIDInWhereClause, visibleHostIDs).Order("task_host_id ASC, step_order ASC, id ASC").Find(&steps).Error; err != nil {
		return nil, err
	}
	resp.Steps = make([]TaskStepResponse, 0, len(steps))
	for _, step := range steps {
		resp.Steps = append(resp.Steps, TaskStepResponse{
			ID: step.ID, TaskHostID: step.TaskHostID, StepKey: step.StepKey,
			StepOrder: step.StepOrder, Status: step.Status, AttemptNo: step.AttemptNo,
			StateVersion: step.StateVersion, StartedAt: step.StartedAt, FinishedAt: step.FinishedAt,
		})
	}
	if err := s.db.Model(&DeployTaskLogChunk{}).Select("task_host_id, attempt_no").Where("task_id = ? AND attempt_no > 0", id).Where(taskHostIDInWhereClause, visibleHostIDs).
		Group("task_host_id, attempt_no").Order("task_host_id ASC, attempt_no ASC").Scan(&resp.LogAttempts).Error; err != nil {
		return nil, err
	}
	return &resp, nil
}

// getTaskReused returns the task marked as a reused idempotent Start replay.
func (s *DeployService) getTaskReused(id uint64, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	resp, err := s.GetTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	resp.StartRequestReused = true
	return resp, nil
}

type taskUpdateValues struct {
	name              string
	templateID        uint64
	packageID         uint64
	businessScopeID   uint64
	serviceID         uint64
	serviceInstanceID uint64
	action            string
	targetType        string
	targetIDs         []uint64
	executorType      string
	templateParams    map[string]any
	remark            string
}

func (s *DeployService) updateTask(id uint64, req UpdateTaskRequest, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	task, err := s.loadVisibleTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	if task.Status != TaskStatusPending && task.Status != TaskStatusDraft {
		return nil, errors.New(errDeployTaskInvalidUpdateState)
	}
	newSecretParams, err := extractUpdateTaskSecretParams(&req)
	if err != nil {
		return nil, err
	}
	values, err := s.buildTaskUpdateValues(task, req)
	if err != nil {
		return nil, err
	}
	template, err := s.applyTemplateToTaskUpdate(&values, req)
	if err != nil {
		return nil, err
	}
	if err := s.validateTaskUpdateRetireTransition(task, values); err != nil {
		return nil, err
	}
	pkg, err := s.loadTaskUpdatePackage(values, template)
	if err != nil {
		return nil, err
	}
	values.targetIDs = common.NormalizeUint64IDs(values.targetIDs)
	if len(values.targetIDs) == 0 {
		return nil, errors.New("business.deploy.task.targetRequired")
	}
	scopeName, err := s.resolveTaskUpdateScopeName(&values, dataScope)
	if err != nil {
		return nil, err
	}
	if err := s.validateServiceLink(serviceLinkTask(values.businessScopeID, values.serviceID, values.serviceInstanceID, values.targetType, values.targetIDs), dataScope, nil); err != nil {
		return nil, err
	}
	if err := s.persistUpdatedTaskAndSecrets(task, &values, pkg, template, scopeName, actor, newSecretParams); err != nil {
		return nil, err
	}
	return s.GetTask(id, dataScope)
}

func (s *DeployService) persistUpdatedTaskAndSecrets(task *DeployTask, values *taskUpdateValues, pkg DeployPackage, template *TemplateResponse, scopeName, actor string, newSecretParams map[string]string) error {
	pendingSecrets, effectiveSecrets, err := s.mergeTaskUpdateSecrets(task.ID, values.templateParams, newSecretParams, pkg.TemplateCode)
	if err != nil {
		return err
	}
	if err := s.persistTaskUpdate(task, values, pkg, template, scopeName, actor, effectiveSecrets); err != nil {
		return err
	}
	return s.persistDeployTaskSecrets(task.ID, pendingSecrets)
}

func extractUpdateTaskSecretParams(req *UpdateTaskRequest) (map[string]string, error) {
	// FZ-02: task updates may carry write-only secret params while the task is
	// still draft/pending. A nil SecretParams means "keep existing secrets";
	// only an explicit map replaces supplied keys.
	var newSecretParams map[string]string
	if req.SecretParams != nil {
		if err := validateDeploySecretParams(*req.SecretParams); err != nil {
			return nil, err
		}
		newSecretParams = cloneDeploySecretMap(*req.SecretParams)
	}
	if req.TemplateParams == nil {
		return newSecretParams, nil
	}
	stripped, embedded := splitDeploySecretParams(*req.TemplateParams)
	req.TemplateParams = &stripped
	if len(embedded) == 0 {
		return newSecretParams, nil
	}
	if newSecretParams == nil {
		newSecretParams = map[string]string{}
	}
	for key, value := range embedded {
		if _, exists := newSecretParams[key]; !exists {
			newSecretParams[key] = value
		}
	}
	return newSecretParams, nil
}

func (s *DeployService) validateTaskUpdateRetireTransition(task *DeployTask, values taskUpdateValues) error {
	// Evaluate the final action after template defaults, including indirect
	// attempts to turn an existing executable task into lifecycle metadata.
	taskAction := normalizeTaskAction(task.Action)
	if taskAction != TaskActionRetire && values.action != TaskActionRetire {
		return nil
	}
	// Only Create introduces metadata intent. An old executable record cannot
	// become safe merely by changing its action, executor or references.
	if taskAction != TaskActionRetire || values.action != TaskActionRetire {
		return errors.New(errDeployTaskTemplateInvalid)
	}
	if _, err := s.resolveTaskExecutionPlan(*task); err != nil {
		return err
	}
	if values.executorType != ExecutorTypeManual || values.serviceID == 0 || values.serviceInstanceID == 0 || retireParamsHaveExecution(values.templateParams) {
		return errors.New(errDeployTaskTemplateInvalid)
	}
	return nil
}

func (s *DeployService) loadTaskUpdatePackage(values taskUpdateValues, template *TemplateResponse) (DeployPackage, error) {
	if values.action == TaskActionRetire {
		return s.loadTaskPackageReference(values.packageID)
	}
	return s.loadTaskPackage(values.packageID, template, values.templateParams)
}

func (s *DeployService) mergeTaskUpdateSecrets(taskID uint64, templateParams map[string]any, newSecretParams map[string]string, templateCode string) (map[string]string, map[string]string, error) {
	existingSecrets, _, err := s.loadDeployTaskSecretMaterial(taskID)
	if err != nil {
		return nil, nil, err
	}
	pendingSecrets := applyDeployTemplateSecretParamSentinels(templateParams, existingSecrets, newSecretParams, templateCode)
	effectiveSecrets := cloneDeploySecretMap(existingSecrets)
	if effectiveSecrets == nil {
		effectiveSecrets = map[string]string{}
	}
	for key, value := range pendingSecrets {
		effectiveSecrets[key] = value
	}
	return pendingSecrets, effectiveSecrets, nil
}

func (s *DeployService) buildTaskUpdateValues(task *DeployTask, req UpdateTaskRequest) (taskUpdateValues, error) {
	values := taskUpdateValues{
		name:              task.Name,
		templateID:        task.TemplateID,
		packageID:         task.PackageID,
		businessScopeID:   task.BusinessScopeID,
		serviceID:         task.ServiceID,
		serviceInstanceID: task.ServiceInstanceID,
		action:            normalizeTaskAction(task.Action),
		targetType:        task.TargetType,
		targetIDs:         parseUint64JSON(task.TargetIDs),
		executorType:      task.ExecutorType,
		templateParams:    decodeJSONMap(task.TemplateParams),
		remark:            task.Remark,
	}
	applyTaskSimpleOverrides(&values, req)
	if err := applyTaskNameOverride(&values, req); err != nil {
		return values, err
	}
	if err := applyTaskActionOverride(&values, req); err != nil {
		return values, err
	}
	if err := applyTaskTargetOverride(&values, req); err != nil {
		return values, err
	}
	return values, nil
}

func applyTaskSimpleOverrides(values *taskUpdateValues, req UpdateTaskRequest) {
	if req.TemplateID != nil {
		values.templateID = *req.TemplateID
	}
	if req.PackageID != nil {
		values.packageID = *req.PackageID
	}
	if req.BusinessScopeID != nil {
		values.businessScopeID = *req.BusinessScopeID
	}
	if req.ServiceID != nil {
		values.serviceID = *req.ServiceID
	}
	if req.ServiceInstanceID != nil {
		values.serviceInstanceID = *req.ServiceInstanceID
	}
	if req.TemplateParams != nil {
		values.templateParams = *req.TemplateParams
	}
	if req.Remark != nil {
		values.remark = *req.Remark
	}
}

func applyTaskNameOverride(values *taskUpdateValues, req UpdateTaskRequest) error {
	if req.Name != nil {
		values.name = strings.TrimSpace(*req.Name)
		if values.name == "" {
			return errors.New("business.deploy.task.nameRequired")
		}
	}
	return nil
}

func applyTaskActionOverride(values *taskUpdateValues, req UpdateTaskRequest) error {
	if req.Action != nil {
		values.action = normalizeTaskAction(*req.Action)
		if !validTaskAction(values.action) {
			return errors.New("business.deploy.task.invalidAction")
		}
	}
	return nil
}

func applyTaskTargetOverride(values *taskUpdateValues, req UpdateTaskRequest) error {
	if req.TargetType != nil {
		if !validTargetType(*req.TargetType) {
			return errors.New("business.deploy.task.invalidTargetType")
		}
		values.targetType = *req.TargetType
	}
	if req.TargetIDs != nil {
		values.targetIDs = common.NormalizeUint64IDs(req.TargetIDs)
		if len(values.targetIDs) == 0 {
			return errors.New("business.deploy.task.targetRequired")
		}
	}
	if req.ExecutorType != nil {
		if *req.ExecutorType == ExecutorTypeAgent {
			return errors.New(errDeployExecutorTypeUnsupported)
		}
		if !validExecutorType(*req.ExecutorType) {
			return errors.New("business.deploy.task.invalidExecutorType")
		}
		values.executorType = *req.ExecutorType
	}
	return nil
}

func (s *DeployService) applyTemplateToTaskUpdate(values *taskUpdateValues, req UpdateTaskRequest) (*TemplateResponse, error) {
	if values.templateID == 0 {
		return nil, nil
	}
	templateDetail, err := s.GetTemplate(values.templateID)
	if err != nil {
		return nil, mapDeployTaskTemplateLookupError(err)
	}
	if templateDetail.Status != TemplateStatusEnabled {
		return nil, errors.New(errDeployTaskTemplateDisabled)
	}
	if req.PackageID == nil {
		values.packageID = templateDetail.PackageID
		if values.packageID == 0 && len(templateDetail.Steps) > 0 {
			values.packageID = templateDetail.Steps[0].PackageID
		}
	}
	if req.Action == nil && values.action != TaskActionRetire {
		values.action = normalizeTaskAction(templateDetail.DefaultAction)
	}
	if values.action != TaskActionRetire && req.TemplateParams == nil && len(templateDetail.ParameterSchema) > 0 {
		values.templateParams = templateDetail.ParameterSchema
	}
	return templateDetail, nil
}

func (s *DeployService) loadTaskPackage(packageID uint64, template *TemplateResponse, templateParams map[string]any) (DeployPackage, error) {
	if packageID == 0 {
		if template != nil && len(template.Steps) > 0 {
			if templateHasOnlyScriptSteps(template.Steps) {
				return DeployPackage{}, nil
			}
			if firstPkgID, ok := firstSelfContainedStepPackageID(template.Steps); ok {
				return s.loadTaskPackageReference(firstPkgID)
			}
		}
		return DeployPackage{}, errors.New("business.deploy.task.packageRequired")
	}
	pkg, err := s.loadTaskPackageReference(packageID)
	if err != nil {
		return pkg, err
	}
	if template == nil {
		if err := validateTemplateParams(pkg.ExecutionMode, pkg.TemplateCode, pkg.TemplateConfig, templateParams); err != nil {
			return DeployPackage{}, err
		}
	}
	return pkg, nil
}

// A lifecycle metadata reference does not require install parameters or scripts.
func (s *DeployService) loadTaskPackageReference(packageID uint64) (DeployPackage, error) {
	if packageID == 0 {
		return DeployPackage{}, nil
	}
	var pkg DeployPackage
	if err := s.scoped(s.db).First(&pkg, packageID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return DeployPackage{}, errors.New(errDeployTaskPackageNotFound)
		}
		return DeployPackage{}, err
	}
	if pkg.Status != PackageStatusEnabled {
		return DeployPackage{}, errors.New("business.deploy.task.packageDisabled")
	}
	return pkg, nil
}

func templateHasOnlyScriptSteps(steps []TemplateStepResponse) bool {
	if len(steps) == 0 {
		return false
	}
	for _, step := range steps {
		if strings.TrimSpace(step.StepType) != TemplateStepTypeScript {
			return false
		}
	}
	return true
}

// firstSelfContainedStepPackageID returns the first referenced package ID when
// every non-script step in an orchestrated template already declares its own
// packageId, so multi-package DAG templates do not require a redundant
// top-level packageId when creating a task.
func firstSelfContainedStepPackageID(steps []TemplateStepResponse) (uint64, bool) {
	var first uint64
	for _, step := range steps {
		if strings.TrimSpace(step.StepType) == TemplateStepTypeScript {
			continue
		}
		if step.PackageID == 0 {
			return 0, false
		}
		if first == 0 {
			first = step.PackageID
		}
	}
	return first, first > 0
}

func (s *DeployService) resolveTaskUpdateScopeName(values *taskUpdateValues, dataScope *common.DataScopeReq) (string, error) {
	if values.targetType != TargetTypeHost {
		if values.serviceID == 0 && values.serviceInstanceID == 0 {
			values.businessScopeID = 0
		}
		return "", nil
	}
	return s.resolveDeployScopeName(values.businessScopeID, values.targetIDs, values.action, dataScope)
}

func (s *DeployService) persistTaskUpdate(task *DeployTask, values *taskUpdateValues, pkg DeployPackage, template *TemplateResponse, scopeName, actor string, secretParams map[string]string) error {
	targetJSON, _ := json.Marshal(values.targetIDs)
	templateParamsJSON, _ := json.Marshal(values.templateParams)
	var executionSnapshot deployExecutionSnapshot
	if values.action == TaskActionRetire {
		// The existing marker was validated above; this only updates draft metadata.
		executionSnapshot = retireMetadataExecutionSnapshot(template)
	} else {
		var err error
		executionSnapshot, err = s.buildDeployExecutionSnapshot(pkg, template, values.action, values.templateParams)
		if err != nil {
			return err
		}
	}
	redactExecutionSnapshotSecrets(&executionSnapshot, secretParams)
	executionSnapshotJSON, _ := json.Marshal(executionSnapshot)
	updates := map[string]interface{}{
		"name":                values.name,
		"template_id":         uint64(0),
		"template_name":       "",
		"template_version":    "",
		"package_id":          pkg.ID,
		"package_name":        pkg.Name,
		"package_version":     pkg.Version,
		"business_scope_id":   values.businessScopeID,
		"business_scope_name": scopeName,
		"service_id":          values.serviceID,
		"service_instance_id": values.serviceInstanceID,
		"action":              values.action,
		"target_type":         values.targetType,
		"target_ids":          datatypes.JSON(targetJSON),
		"executor_type":       values.executorType,
		"execution_mode":      pkg.ExecutionMode,
		"template_params":     datatypes.JSON(templateParamsJSON),
		"execution_snapshot":  datatypes.JSON(executionSnapshotJSON),
		"remark":              values.remark,
		"updated_by":          actor,
		"updated_at":          time.Now(),
	}
	if template != nil {
		updates["template_id"] = template.ID
		updates["template_name"] = template.Name
		updates["template_version"] = template.Version
		updates["execution_mode"] = template.ExecutionMode
	}
	return s.db.Model(task).Updates(updates).Error
}

func (s *DeployService) DeleteTask(id uint64, actor string, dataScope *common.DataScopeReq) error {
	task, err := s.loadVisibleTask(id, dataScope)
	if err != nil {
		return err
	}
	// A process crash can leave a task in running with only expired leases.
	// Reconcile that orphaned execution before applying the normal delete
	// guard; otherwise the task can never be cleaned up from the Web UI.
	if task.Status == TaskStatusRunning && task.UpdatedAt.Before(time.Now().Add(-5*time.Minute)) {
		if err := s.reconcileStaleRunningTaskForDelete(task, actor); err != nil {
			return err
		}
	}
	// A task may be cleaned up after it reaches a terminal state. Running and
	// transition states remain protected so a worker cannot race a soft delete.
	if isProtectedDeleteTaskStatus(task.Status) {
		return errors.New(errDeployTaskInvalidDeleteState)
	}
	return s.fencedTransaction(task.ID, func(tx *gorm.DB, state lockedDeployment) error {
		return deleteLockedTaskTx(tx, task, state, actor)
	})
}

func isProtectedDeleteTaskStatus(status string) bool {
	return status == TaskStatusRunning || status == TaskStatusPauseRequested || status == TaskStatusCancelRequested
}

func (s *DeployService) reconcileStaleRunningTaskForDelete(task *DeployTask, actor string) error {
	return s.fencedTransaction(task.ID, func(tx *gorm.DB, state lockedDeployment) error {
		return s.reconcileStaleRunningTaskForDeleteTx(tx, state, task, actor)
	})
}

func (s *DeployService) reconcileStaleRunningTaskForDeleteTx(tx *gorm.DB, state lockedDeployment, task *DeployTask, actor string) error {
	if state.task.Status != TaskStatusRunning {
		task.Status = state.task.Status
		return nil
	}
	active, err := s.targetTransactionService(tx, s.cmdbCapability).hasActiveTaskAttempt(task.ID, 0, time.Time{})
	if err != nil || active {
		return err
	}
	now, err := databaseNow(tx)
	if err != nil {
		return err
	}
	if !state.task.UpdatedAt.Before(now.Add(-5*time.Minute)) || hasBlockingTaskLeaseForDeleteReconcile(state.leases, task.ID, now) {
		return nil
	}
	if err := expireRunningAttemptsForDeleteTx(tx, state.attempts, now); err != nil {
		return err
	}
	if err := tx.Model(&DeployTask{}).Where(idWhereClause, task.ID).Updates(map[string]any{"status": TaskStatusFailed, "finished_at": now, "updated_by": actor, "updated_at": now}).Error; err != nil {
		return err
	}
	if err := appendTaskEventTx(tx, taskEventInput{taskID: task.ID, eventType: "task.reconciled_stale", fromStatus: TaskStatusRunning, toStatus: TaskStatusFailed, actor: actor, reason: "worker lease expired"}); err != nil {
		return err
	}
	task.Status = TaskStatusFailed
	return nil
}

func hasBlockingTaskLeaseForDeleteReconcile(leases []DeployHostLease, taskID uint64, now time.Time) bool {
	for _, lease := range leases {
		if lease.TaskID == taskID && (lease.RemoteAttemptID != 0 || lease.ExpiresAt.After(now)) {
			return true
		}
	}
	return false
}

func expireRunningAttemptsForDeleteTx(tx *gorm.DB, attempts []DeployTaskAttempt, now time.Time) error {
	for _, attempt := range attempts {
		if attempt.Status != TaskStatusRunning {
			continue
		}
		if err := tx.Model(&DeployTaskAttempt{}).Where(idWhereClause, attempt.ID).Updates(map[string]any{
			"status": "retryable", "lease_expires_at": nil, "finished_at": now, "updated_at": now, "error_message": "worker lease expired",
		}).Error; err != nil {
			return err
		}
	}
	return nil
}

func deleteLockedTaskTx(tx *gorm.DB, task *DeployTask, state lockedDeployment, actor string) error {
	if isProtectedDeleteTaskStatus(state.task.Status) {
		return errors.New(errDeployTaskInvalidDeleteState)
	}
	for _, lease := range state.leases {
		if lease.TaskID == task.ID && lease.RemoteAttemptID != 0 {
			return errRemoteStateUnknown
		}
	}
	if err := tx.Where(taskIDWhereClause, task.ID).Delete(&DeployTaskHost{}).Error; err != nil {
		return err
	}
	result := tx.Model(task).Updates(map[string]interface{}{
		"updated_by": actor,
		"updated_at": time.Now(),
	}).Delete(task)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errDeployTaskNotFound
	}
	return nil
}

func (s *DeployService) StartTask(id uint64, req StartTaskRequest, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	return s.StartTaskContext(context.Background(), id, req, actor, dataScope)
}

func (s *DeployService) validateStartState(task *DeployTask, key string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	switch task.Status {
	case TaskStatusRunning:
		if key != "" && key == task.StartRequestKey {
			return s.getTaskReused(task.ID, dataScope)
		}
		return nil, errors.New(errDeployTaskAlreadyRunning)
	case TaskStatusSuccess, TaskStatusFailed, TaskStatusCanceled,
		TaskStatusPauseRequested, TaskStatusPaused, TaskStatusCancelRequested:
		return nil, errors.New("business.deploy.task.invalidStartState")
	}
	if err := validateRetireTaskIntent(*task); err != nil {
		return nil, err
	}
	// Legacy rows may still carry the agent type; reading and updating them is
	// allowed, but nothing dispatches that executor, so starting one would only
	// leave a task stuck in running.
	if task.ExecutorType == ExecutorTypeAgent {
		return nil, errors.New(errDeployExecutorTypeUnsupported)
	}
	return nil, nil
}

// StartTaskContext runs the admission and ownership checks for starting a task.
func (s *DeployService) StartTaskContext(ctx context.Context, id uint64, req StartTaskRequest, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, s.ownershipTiming().operation)
	defer cancel()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	reads := s.targetDiscoveryService(ctx)
	task, err := reads.loadVisibleTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	credentialVersion := uint64(0)
	key := strings.TrimSpace(req.IdempotencyKey)

	// Reject or replay non-draft/pending states before attempting any claim.
	if reused, startErr := s.validateStartState(task, key, dataScope); startErr != nil || reused != nil {
		return reused, startErr
	}
	if task.ExecutorType == ExecutorTypeSSH {
		if err := rejectExternalDeployHostKeySentinels(req); err != nil {
			return nil, err
		}
		resolvedReq, version, err := reads.prepareStartCredential(req, *task, dataScope == nil || dataScope.IsAdmin)
		if err != nil {
			return nil, err
		}
		req, credentialVersion = resolvedReq, version
	}
	hosts, normalizedReq, err := reads.prepareStartTargetsWithRequest(task, req, dataScope)
	if err != nil {
		return nil, err
	}
	req = normalizedReq

	now := time.Now()
	claim := startTaskClaim{
		service: s, dataScope: dataScope,
		task:              task,
		req:               req,
		hosts:             hosts,
		actor:             actor,
		key:               key,
		now:               now,
		timeout:           normalizeDeployExecutionTimeout(req.TimeoutSeconds),
		leaseOwner:        deployHostLeaseOwner(task.ID),
		credentialVersion: credentialVersion,
	}
	claimErr := s.claimStartWithRetry(ctx, reads, id, dataScope, req, &claim)
	if claimErr != nil {
		return s.rejectFailedStartClaim(id, claimErr, key, dataScope)
	}
	task, hosts = claim.task, claim.hosts

	if err := s.dispatchStartedTask(task, hosts, req, actor); err != nil {
		return nil, err
	}
	return s.GetTask(id, dataScope)
}

func (s *DeployService) claimStartWithRetry(
	ctx context.Context,
	reads *DeployService,
	id uint64,
	dataScope *common.DataScopeReq,
	req StartTaskRequest,
	claim *startTaskClaim,
) error {
	var claimErr error
	for discovery := 0; discovery < 3; discovery++ {
		claimErr = s.targetRequestService(ctx).deploymentTransaction(claim.claim)
		if !errors.Is(claimErr, ErrTaskPreviewConflict) || req.RequirePreview || req.IntentVersion != "" {
			return claimErr
		}
		current, err := reads.loadVisibleTask(id, dataScope)
		if err != nil {
			return err
		}
		candidates, err := reads.prepareStartTargets(current, req, dataScope)
		if err != nil {
			return err
		}
		claim.task = current
		claim.hosts = candidates
	}
	return claimErr
}

// prepareStartCredential resolves the SSH credential reference of a start
// request into the values persisted on the task.
func (s *DeployService) prepareStartCredential(req StartTaskRequest, task DeployTask, allowGlobal bool) (StartTaskRequest, uint64, error) {
	if err := validateCredentialReferenceRequest(req); err != nil {
		return req, 0, err
	}
	resolvedReq, version, err := s.resolveStartCredential(req, task, allowGlobal)
	if err != nil {
		return req, 0, err
	}
	return resolvedReq, version, nil
}

// deployAutoPinHostKeySentinel marks an authorized SSH execution that allows
// controlled first-connect pinning when a host has no fingerprint yet, while
// strictly enforcing any already-pinned host fingerprint.
// deployPinnedPerHostSentinel marks an authorized multi-host SSH execution
// where every host already has a pinned fingerprint and TOFU is NOT permitted.
const (
	deployAutoPinHostKeySentinel = "AUTO_PIN"
	deployPinnedPerHostSentinel  = "PINNED_PER_HOST"
)

func rejectExternalDeployHostKeySentinels(req StartTaskRequest) error {
	fingerprint := strings.TrimSpace(req.HostFingerprint)
	if fingerprint == deployPinnedPerHostSentinel {
		return errors.New(errDeployTaskSSHHostKeyRequired)
	}
	if fingerprint == deployAutoPinHostKeySentinel && !req.AutoPinHostKey {
		return errors.New(errDeployTaskSSHHostKeyRequired)
	}
	return nil
}

func normalizeDeploySSHHostFingerprint(req StartTaskRequest, hosts []cmdbHostSnapshot) (StartTaskRequest, error) {
	fingerprint := strings.TrimSpace(req.HostFingerprint)
	if fingerprint == deployAutoPinHostKeySentinel && !req.AutoPinHostKey {
		return req, errors.New(errDeployTaskSSHHostKeyRequired)
	}
	allPinned, samePinned, sharedPinned := summarizePinnedHostFingerprints(hosts)
	if fingerprint == deployPinnedPerHostSentinel {
		if !allPinned {
			return req, errors.New(errDeployTaskSSHHostKeyRequired)
		}
		req.HostFingerprint = deployPinnedPerHostSentinel
		req.AutoPinHostKey = false
		return req, nil
	}
	if fingerprint != "" {
		req.HostFingerprint = fingerprint
		return req, nil
	}
	if allPinned && samePinned && sharedPinned != "" {
		req.HostFingerprint = sharedPinned
		return req, nil
	}
	if allPinned {
		req.HostFingerprint = deployPinnedPerHostSentinel
		return req, nil
	}
	if req.AutoPinHostKey {
		req.HostFingerprint = deployAutoPinHostKeySentinel
		return req, nil
	}
	return req, errors.New(errDeployTaskSSHHostKeyRequired)
}

func summarizePinnedHostFingerprints(hosts []cmdbHostSnapshot) (bool, bool, string) {
	allPinned := len(hosts) > 0
	samePinned := true
	var sharedPinned string
	for index, host := range hosts {
		fp := strings.TrimSpace(host.SSHHostFingerprint)
		if fp == "" {
			allPinned = false
			samePinned = false
			continue
		}
		if index == 0 {
			sharedPinned = fp
		} else if fp != sharedPinned {
			samePinned = false
		}
	}
	return allPinned, samePinned, sharedPinned
}

// prepareStartTargets validates the frozen execution snapshot and resolves the
// hosts the start request targets.
func (s *DeployService) prepareStartTargets(task *DeployTask, req StartTaskRequest, dataScope *common.DataScopeReq) ([]cmdbHostSnapshot, error) {
	hosts, _, err := s.prepareStartTargetsWithRequest(task, req, dataScope)
	return hosts, err
}

func (s *DeployService) prepareStartTargetsWithRequest(task *DeployTask, req StartTaskRequest, dataScope *common.DataScopeReq) ([]cmdbHostSnapshot, StartTaskRequest, error) {
	if err := s.validateActiveExecutionScope(s.requestContext(), task, dataScope); err != nil {
		return nil, req, err
	}
	// Validate the frozen execution snapshot before mutating anything.
	if _, err := s.resolveTaskExecutionPlan(*task); err != nil {
		return nil, req, mapDeployTaskExecutionPlanError(err)
	}
	hosts, err := s.resolveTaskTargets(task, dataScope)
	if err != nil {
		return nil, req, err
	}
	if len(hosts) == 0 {
		return nil, req, errors.New("business.deploy.task.emptyResolvedTargets")
	}
	if err := s.validateServiceLink(task, dataScope, hosts); err != nil {
		return nil, req, err
	}
	if task.ExecutorType == ExecutorTypeSSH {
		normalizedReq, err := normalizeDeploySSHHostFingerprint(req, hosts)
		if err != nil {
			return nil, req, err
		}
		req = normalizedReq
		if err := validateDeploySSHStartRequest(req); err != nil {
			return nil, req, err
		}
		if err := s.validateTaskExecutionPlan(*task, hosts); err != nil {
			return nil, req, mapDeployTaskExecutionPlanError(err)
		}
	}
	return hosts, req, nil
}

// startTaskClaim carries the resolved start request of the claiming
// transaction so the transaction keeps its inputs in one place.
type startTaskClaim struct {
	service              *DeployService
	dataScope            *common.DataScopeReq
	task                 *DeployTask
	req                  StartTaskRequest
	hosts                []cmdbHostSnapshot
	actor                string
	key                  string
	now                  time.Time
	timeout              time.Duration
	leaseOwner           string
	credentialVersion    uint64
	serviceStateSnapshot *deployServiceStateSnapshot
}

// claim flips the task to running, freezes the target snapshot and creates the
// per-host rows together with their leases.
func (c *startTaskClaim) claim(tx *gorm.DB) error {
	var current DeployTask
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&current, c.task.ID).Error; err != nil {
		return err
	}
	if current.Status != TaskStatusDraft && current.Status != TaskStatusPending {
		return errors.New(errDeployTaskAlreadyRunning)
	}
	c.task = &current
	sort.Slice(c.hosts, func(i, j int) bool { return c.hosts[i].ID < c.hosts[j].ID })
	// Reserve the task-host keys before physical leases and bound CMDB locks.
	for _, host := range c.hosts {
		row := DeployTaskHost{TenantID: c.task.TenantID, TaskID: c.task.ID, HostID: host.ID, Status: TaskHostStatusPending}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
			return err
		}
	}
	if _, err := lockDeployment(tx, c.task.ID, true); err != nil {
		return err
	}
	for _, host := range c.hosts {
		if err := acquireHostLease(tx, host.ID, c.task.ID, c.leaseOwner, c.now); err != nil {
			return err
		}
	}
	if err := c.validatePreview(tx); err != nil {
		return err
	}
	inner := c.service.targetTransactionService(tx, c.service.cmdbCapability)
	if c.task.ServiceInstanceID != 0 && inner.serviceState == nil {
		return errors.New(errDeployServiceLinkInvalid)
	}
	stateSnapshot, err := inner.beginServiceStateSnapshot(*c.task, c.actor, c.dataScope)
	if err != nil {
		return err
	}
	c.serviceStateSnapshot = stateSnapshot

	result := tx.Model(&DeployTask{}).
		Where(idWhereClause, c.task.ID).
		Where("status IN ?", []string{TaskStatusDraft, TaskStatusPending}).
		Updates(map[string]interface{}{
			"status":                    TaskStatusRunning,
			"started_at":                &c.now,
			"start_request_key":         c.key,
			"credential_ref_id":         c.req.CredentialRefID,
			"credential_ref_version":    c.credentialVersion,
			"ssh_host_fingerprint":      strings.TrimSpace(c.req.HostFingerprint),
			"execution_timeout_seconds": int(c.timeout.Seconds()),
			"updated_by":                c.actor,
			"updated_at":                c.now,
		})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New(errDeployTaskAlreadyRunning)
	}

	targetSnapshot := buildDeployTargetSnapshot(c.task, c.hosts, c.now)
	targetSnapshot.ServiceState = c.serviceStateSnapshot
	if c.serviceStateSnapshot != nil {
		targetSnapshot.ExecutionGeneration = 1
	}
	var selectionSnapshot deployTargetSnapshot
	if err := json.Unmarshal(c.task.TargetSnapshot, &selectionSnapshot); err == nil {
		targetSnapshot.Selection = selectionSnapshot.Selection
		targetSnapshot.ScopeVersion = selectionSnapshot.ScopeVersion
		targetSnapshot.Sources = selectionSnapshot.Sources
	}
	targetJSON, _ := json.Marshal(targetSnapshot)
	if err := tx.Model(&DeployTask{}).Where(idWhereClause, c.task.ID).Update("target_snapshot", datatypes.JSON(targetJSON)).Error; err != nil {
		return err
	}

	for _, host := range c.hosts {
		if err := c.createTaskHostRow(tx, host); err != nil {
			return err
		}
	}
	return appendTaskEventTx(tx, taskEventInput{taskID: c.task.ID, eventType: "task.started", fromStatus: c.task.Status, toStatus: TaskStatusRunning, actor: c.actor, requestID: c.key})
}

// createTaskHostRow acquires the host lease and persists the running host row
// with the execution steps needed for checkpoint recovery.
func (c startTaskClaim) createTaskHostRow(tx *gorm.DB, host cmdbHostSnapshot) error {

	initialTrace, _ := json.Marshal([]map[string]any{
		{"at": c.now.Format(time.RFC3339), "phase": "start", "message": "Task host queued"},
	})
	row := DeployTaskHost{
		TaskID:          c.task.ID,
		HostID:          host.ID,
		Hostname:        host.Hostname,
		HostIP:          host.IP,
		SSHPort:         host.SSHPort,
		OS:              host.OS,
		BusinessScopeID: host.BusinessScopeID,
		Status:          TaskHostStatusRunning,
		TraceSteps:      datatypes.JSON(initialTrace),
		StartedAt:       &c.now,
		ResolvedAt:      &c.now,
		UpdatedBy:       c.actor,
	}
	if err := tx.Where("task_id = ? AND host_id = ?", c.task.ID, host.ID).First(&row).Error; err != nil {
		return err
	}
	if err := tx.Model(&row).Updates(map[string]any{"hostname": host.Hostname, "host_ip": host.IP, "ssh_port": host.SSHPort, "os": host.OS, "business_scope_id": host.BusinessScopeID, "status": TaskHostStatusRunning, "trace_steps": datatypes.JSON(initialTrace), "started_at": c.now, "resolved_at": c.now, "updated_by": c.actor}).Error; err != nil {
		return err
	}
	// FZ-03: persist execution steps for checkpoint recovery.
	var executionSnapshot deployExecutionSnapshot
	if err := json.Unmarshal(c.task.ExecutionSnapshot, &executionSnapshot); err == nil && len(executionSnapshot.Steps) > 0 {
		return persistTaskSteps(tx, c.task.ID, row.ID, executionSnapshot.Steps)
	}
	return nil
}

// rejectFailedStartClaim replays an idempotent start that lost the claim race
// and otherwise reports the claim failure.
func (s *DeployService) rejectFailedStartClaim(id uint64, claimErr error, key string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	if strings.TrimSpace(errorText(claimErr)) != errDeployTaskAlreadyRunning {
		return nil, claimErr
	}
	current, loadErr := s.loadVisibleTask(id, dataScope)
	if loadErr == nil && current.Status == TaskStatusRunning && key != "" && current.StartRequestKey == key {
		return s.getTaskReused(id, dataScope)
	}
	return nil, errors.New(errDeployTaskAlreadyRunning)
}

// failStartedTask marks the claimed task and its hosts failed when the service
// instance could not be opened, and releases their leases.
func (s *DeployService) failStartedTask(task *DeployTask, _ []cmdbHostSnapshot, actor string, reason error) {
	if err := s.failQueuedTask(task.ID, actor, reason); err != nil {
		slog.Error("settle failed deploy start", "task_id", task.ID, "reason", reason, "error", err)
	}
}

// dispatchStartedTask hands the claimed task to the async worker or runs it
// inline for the current request.
func (s *DeployService) dispatchStartedTask(task *DeployTask, hosts []cmdbHostSnapshot, req StartTaskRequest, actor string) error {
	if task.ExecutorType != ExecutorTypeSSH {
		return nil
	}
	if s.asyncExecution {
		// 记录任务开始 metrics
		recordTaskStart(task)
		go s.runAsyncTask(task.ID, actor)
		return nil
	}
	return s.executeSSHTask(*task, hosts, req, actor)
}

type taskWorkerSlot struct {
	mu      sync.Mutex
	retired bool
	pending bool
	done    chan struct{}
}

func (slot *taskWorkerSlot) reserveDispatch() bool {
	slot.mu.Lock()
	defer slot.mu.Unlock()
	if slot.retired {
		return false
	}
	slot.pending = true
	return true
}

// taskMaps lazily initializes the two process-local maps so a zero-value
// service (tests, narrow constructors) cannot panic. NewDeployService always
// pre-populates them, so production paths never race the nil check.
func (s *DeployService) taskMaps() (*sync.Map, *sync.Map) {
	if s.taskCancels == nil {
		s.taskCancels = &sync.Map{}
	}
	if s.taskWorkers == nil {
		s.taskWorkers = &sync.Map{}
	}
	return s.taskCancels, s.taskWorkers
}

func (s *DeployService) reserveTaskWorker(taskID uint64) *taskWorkerSlot {
	_, workers := s.taskMaps()
	for {
		slot := &taskWorkerSlot{done: make(chan struct{})}
		current, loaded := workers.LoadOrStore(taskID, slot)
		if !loaded {
			return slot
		}
		if worker, ok := current.(*taskWorkerSlot); ok && worker.reserveDispatch() {
			return nil
		}
		// A dispatcher can load an old pointer before retirement and acquire
		// its lock after retirement. Retry the current map slot in that case.
	}
}

func (s *DeployService) releaseTaskWorker(taskID uint64, slot *taskWorkerSlot, cancel context.CancelFunc) bool {
	cancels, workers := s.taskMaps()
	slot.mu.Lock()
	defer slot.mu.Unlock()
	if cancel != nil {
		cancel()
		cancels.Delete(taskID)
	}
	slot.retired = true
	pending := slot.pending
	workers.CompareAndDelete(taskID, slot)
	return pending
}

func (s *DeployService) runAsyncTask(taskID uint64, actor string) {
	slot := s.reserveTaskWorker(taskID)
	if slot == nil {
		return
	}
	// Reservation retirement precedes final settlement. Signal complete exit
	// only after every deferred cleanup and database operation has returned.
	defer close(slot.done)
	var cancelTask context.CancelFunc
	var pending bool
	releaseWorker := sync.OnceFunc(func() {
		pending = s.releaseTaskWorker(taskID, slot, cancelTask)
	})
	defer releaseWorker()
	workerID := fmt.Sprintf("deploy-worker:%d", time.Now().UnixNano())
	if _, err := s.ReconcileDeployAttempts(time.Now()); err != nil {
		return
	}
	var task DeployTask
	if err := s.scoped(s.db).First(&task, taskID).Error; err != nil {
		return
	}
	s = s.forTaskTenant(task)
	if err := validateRetireRemoteIntent(task); err != nil {
		slog.Error("reject queued deploy execution intent", "task_id", taskID, "error", err)
		if settlementErr := s.failQueuedTask(taskID, actor, err); settlementErr != nil {
			slog.Error("settle rejected deploy execution intent failed", "task_id", taskID, "reason", err, "error", settlementErr)
		}
		return
	}
	req, err := s.startRequestForTask(task)
	if err != nil {
		if settlementErr := s.failQueuedTask(taskID, actor, err); settlementErr != nil {
			slog.Error("settle queued deploy credential failure", "task_id", taskID, "reason", err, "error", settlementErr)
		}
		return
	}
	var hosts []DeployTaskHost
	if err := s.db.Where(taskIDWhereClause, taskID).Order(idAscOrder).Find(&hosts).Error; err != nil {
		return
	}

	taskContext, cancelTask := context.WithCancel(context.Background())
	cancels, _ := s.taskMaps()
	cancels.Store(taskID, cancelTask)
	maxParallelHosts := deployMaxParallelHosts(task)
	continueOnHostFailure := taskContinueOnHostFailure(task)
	semaphore := make(chan struct{}, maxParallelHosts)
	var waitGroup sync.WaitGroup
	for _, host := range hosts {
		if s.taskCancellationRequested(taskID) || s.taskExecutionSuspended(taskID) {
			break
		}
		waitGroup.Add(1)
		go func(current DeployTaskHost) {
			defer waitGroup.Done()
			select {
			case semaphore <- struct{}{}:
				defer func() { <-semaphore }()
			case <-taskContext.Done():
				return
			}
			if failed := s.runAsyncTaskHost(taskContext, task, current, req, actor, workerID); failed && !continueOnHostFailure && !s.taskCancellationRequested(taskID) && !s.taskExecutionSuspended(taskID) {
				cancelTask()
			}
		}(host)
	}
	waitGroup.Wait()
	// Retire the reservation after hosts drain, preserving any Resume dispatch
	// received while an owned completion's pause commit reply was in flight.
	releaseWorker()
	// A pause or cancel can stop dispatch before any host claims an attempt.
	// Acknowledge it after draining through the same fenced completion path.
	if err := s.recomputeTaskStatus(taskID, actor); err != nil {
		slog.Error("settle drained deploy worker failed", "task_id", taskID, "error", err)
		return
	}
	if pending {
		if err := s.dispatchPendingTask(taskID, actor); err != nil {
			slog.Error("dispatch pending deploy worker failed", "task_id", taskID, "error", err)
		}
	}
}

func (s *DeployService) dispatchPendingTask(taskID uint64, actor string) error {
	var dispatch bool
	err := s.fencedTransaction(taskID, func(tx *gorm.DB, state lockedDeployment) error {
		ready, err := s.shouldDispatchPendingTaskTx(tx, taskID, state)
		if err != nil {
			return err
		}
		dispatch = ready
		return nil
	})
	if err == nil && dispatch {
		go s.runAsyncTask(taskID, actor)
	}
	return err
}

func (s *DeployService) shouldDispatchPendingTaskTx(tx *gorm.DB, taskID uint64, state lockedDeployment) (bool, error) {
	if state.task.Status != TaskStatusRunning || state.task.ExecutorType != ExecutorTypeSSH {
		return false, nil
	}
	ids := pendingOrRunningPhysicalHostIDs(state.hosts)
	if len(ids) == 0 {
		return false, nil
	}
	now, err := databaseNow(tx)
	if err != nil {
		return false, err
	}
	if hasAnyLiveRunningAttempt(state.attempts, now) || hasForeignLiveHostLease(state.leases, taskID, now) {
		return false, nil
	}
	return s.verifyPendingTaskServiceCallbackTx(tx, state.task, ids)
}

func pendingOrRunningPhysicalHostIDs(hosts []DeployTaskHost) []uint64 {
	ids := make([]uint64, 0, len(hosts))
	for _, host := range hosts {
		if host.Status == TaskHostStatusPending || host.Status == TaskHostStatusRunning {
			ids = append(ids, host.HostID)
		}
	}
	return ids
}

func hasAnyLiveRunningAttempt(attempts []DeployTaskAttempt, now time.Time) bool {
	for _, attempt := range attempts {
		if isRunningAttemptLeaseLive(attempt, now) {
			return true
		}
	}
	return false
}

func hasForeignLiveHostLease(leases []DeployHostLease, taskID uint64, now time.Time) bool {
	owner := deployHostLeaseOwner(taskID)
	for _, lease := range leases {
		if lease.ExpiresAt.After(now) && (lease.TaskID != taskID || lease.Owner != owner) {
			return true
		}
	}
	return false
}

func (s *DeployService) verifyPendingTaskServiceCallbackTx(tx *gorm.DB, task DeployTask, hostIDs []uint64) (bool, error) {
	if task.ServiceID == 0 && task.ServiceInstanceID == 0 {
		return true, nil
	}
	owner := s.forTaskTenant(task)
	provider, err := owner.boundCMDB(tx, hostIDs)
	if err != nil {
		return false, err
	}
	_, err = owner.targetTransactionService(tx, provider).serviceInstanceForCallback(task, true, nil)
	if errors.Is(err, errServiceExecutionSuperseded) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, nil
}

func (s *DeployService) runAsyncTaskHost(taskContext context.Context, task DeployTask, host DeployTaskHost, req StartTaskRequest, actor, workerID string) bool {
	for i := 0; i < deployAttemptMax; i++ {
		// A Resume may already be running while the paused attempt's commit
		// reply drains. The canceled old worker must leave retries to its successor.
		if taskContext.Err() != nil {
			return false
		}
		failed, err := s.runOwnedHost(taskContext, task, host, req, actor, workerID, true)
		if err != nil || !failed {
			return failed
		}
	}
	return true
}

// executeAsyncHostAttempt runs the deploy plan of one host under the execution
// timeout of its task.
func (s *DeployService) executeAsyncHostAttempt(taskContext context.Context, task DeployTask, host DeployTaskHost, req StartTaskRequest, actor string) error {
	target := cmdbHostSnapshot{ID: host.HostID, Hostname: host.Hostname, IP: host.HostIP, SSHPort: host.SSHPort, OS: host.OS, BusinessScopeID: host.BusinessScopeID}
	hostContext, cancelHost := context.WithTimeout(taskContext, deployExecutionTimeout(task))
	defer cancelHost()
	return s.executeTaskHostContext(hostContext, task, target, taskHostToResponse(&host), req, actor)
}

func deployMaxParallelHosts(task DeployTask) int {
	const maxParallelHosts = 16
	value := decodeJSONMap(task.TemplateParams)["maxParallelHosts"]
	parallel := 1
	switch typed := value.(type) {
	case float64:
		parallel = int(typed)
	case int:
		parallel = typed
	}
	if parallel < 1 {
		return 1
	}
	if parallel > maxParallelHosts {
		return maxParallelHosts
	}
	return parallel
}

func taskContinueOnHostFailure(task DeployTask) bool {
	snapshot, err := decodeExecutionSnapshot(task.ExecutionSnapshot)
	if err != nil {
		return false
	}
	for _, step := range snapshot.Steps {
		if step.ContinueOnHostFailure || step.FailurePolicy == FailurePolicyContinueHosts {
			return true
		}
	}
	return false
}

func normalizeDeployExecutionTimeout(seconds int) time.Duration {
	if seconds <= 0 {
		return defaultDeployExecutionTimeout
	}
	duration := time.Duration(seconds) * time.Second
	if duration > maxDeployExecutionTimeout {
		return maxDeployExecutionTimeout
	}
	return duration
}

// deployExecutionTimeout returns the per-attempt execution budget, not a
// whole-task deadline: executeAsyncHostAttempt re-arms it independently for
// every attempt (deployAttemptMax retries), so ExecutionTimeoutSeconds=T is
// "one attempt may run up to T", with an effective wall-clock ceiling of
// roughly T×deployAttemptMax when every attempt burns its full budget. A hung
// script is cut off at its own attempt's budget; visible wall-clock time may
// exceed T while later attempts retry. Ruled after round-7 triage
// (2026-11-20-ops-deploy-fixed-template-security): accepted as per-attempt
// semantics, documented, no behavior change.
func deployExecutionTimeout(task DeployTask) time.Duration {
	return normalizeDeployExecutionTimeout(task.ExecutionTimeoutSeconds)
}

func (s *DeployService) startRequestForTask(task DeployTask) (StartTaskRequest, error) {
	if task.ExecutorType != ExecutorTypeSSH {
		return StartTaskRequest{}, nil
	}
	if task.CredentialRefID == 0 || strings.TrimSpace(task.SSHHostFingerprint) == "" {
		return StartTaskRequest{}, errors.New("business.deploy.task.execution_snapshot_missing")
	}
	// A queue worker/restart path carries no caller scope: it replays the
	// snapshot the original start already authorized.
	autoPin := strings.TrimSpace(task.SSHHostFingerprint) == deployAutoPinHostKeySentinel
	req, version, err := s.resolveStartCredential(StartTaskRequest{CredentialRefID: task.CredentialRefID, HostFingerprint: task.SSHHostFingerprint, AutoPinHostKey: autoPin, TimeoutSeconds: task.ExecutionTimeoutSeconds}, task, true)
	if err != nil {
		return StartTaskRequest{}, err
	}
	if version != task.CredentialRefVersion {
		return StartTaskRequest{}, errors.New("business.deploy.credential.version_changed")
	}
	return req, nil
}

func (s *DeployService) failQueuedTask(taskID uint64, actor string, reason error) error {
	return s.fencedTransaction(taskID, func(tx *gorm.DB, state lockedDeployment) error {
		if state.task.Status != TaskStatusRunning {
			return nil
		}
		for _, a := range state.attempts {
			if a.Status == TaskHostStatusRunning {
				return errExecutionOwnership
			}
		}
		now, err := databaseNow(tx)
		if err != nil {
			return err
		}
		if err := tx.Model(&DeployTaskHost{}).Where(taskIDAndStatusInWhereClause, taskID, []string{TaskHostStatusPending, TaskHostStatusRunning}).Updates(map[string]any{"status": TaskHostStatusFailed, "error_message": truncateDeployLog(reason.Error(), 480), "finished_at": now, "updated_at": now, "updated_by": actor}).Error; err != nil {
			return err
		}
		for _, h := range state.hosts {
			if err := releaseHostLease(tx, h.HostID, deployHostLeaseOwner(taskID)); err != nil {
				return err
			}
		}
		return s.recomputeTaskStatusTx(tx, state.task, actor)
	})
}

func (s *DeployService) taskCanceled(taskID uint64) bool {
	status, err := s.executionTaskStatus(taskID)
	return err != nil || status == TaskStatusCanceled
}

func (s *DeployService) taskCancellationRequested(taskID uint64) bool {
	status, err := s.executionTaskStatus(taskID)
	return err != nil || status == TaskStatusCancelRequested || status == TaskStatusCanceled
}

func (s *DeployService) taskExecutionSuspended(taskID uint64) bool {
	status, err := s.executionTaskStatus(taskID)
	return err != nil || status == TaskStatusPauseRequested || status == TaskStatusPaused
}

func (s *DeployService) claimAttempt(taskID, taskHostID uint64, workerID string) *DeployTaskAttempt {
	attempt, err := s.claimOwnedAttempt(taskID, taskHostID, workerID)
	if err != nil {
		return nil
	}
	return attempt
}

// ReconcileDeployAttempts makes abandoned worker claims visible to the next
// worker. It is safe to call periodically or during worker startup.
func (s *DeployService) ReconcileDeployAttempts(_ time.Time) (int64, error) {
	return s.reconcileOwnership()
}

// ReconcileDeployQueue resumes durable running tasks after a worker restart.
// Claims remain protected by attempt leases, so concurrent process startup is
// safe and at most one worker can execute a task host at a time.
func (s *DeployService) ReconcileDeployQueue(actor string) (int, error) {
	if _, err := s.ReconcileDeployAttempts(time.Now()); err != nil {
		return 0, err
	}
	// Requested pause/cancel is acknowledged only after live ownership settles.
	// Include admitted tasks canceled before their first worker claim.
	var requestedTaskIDs []uint64
	ctx, cancel := context.WithTimeout(s.requestContext(), s.ownershipTiming().operation)
	defer cancel()
	if err := s.db.WithContext(ctx).Model(&DeployTask{}).Where("status IN ?", []string{TaskStatusPauseRequested, TaskStatusCancelRequested}).Order(idAscOrder).Pluck("id", &requestedTaskIDs).Error; err != nil {
		return 0, err
	}
	for _, id := range requestedTaskIDs {
		if err := s.recomputeTaskStatus(id, actor); err != nil {
			return 0, err
		}
	}
	var tasks []DeployTask
	if err := s.db.Where("status = ? AND executor_type = ?", TaskStatusRunning, ExecutorTypeSSH).Find(&tasks).Error; err != nil {
		return 0, err
	}
	for _, task := range tasks {
		go s.runAsyncTask(task.ID, actor)
	}
	return len(tasks), nil
}

func (s *DeployService) finishAttempt(o *executionOwnership, runErr error) {
	status := "success"
	if runErr != nil {
		status = "failed"
	}
	s.finishAttemptWithStatus(o, status, runErr)
}
func (s *DeployService) finishAttemptWithStatus(o *executionOwnership, status string, runErr error) {
	if o == nil {
		return
	}
	_ = s.ownedService(o).completeOwnedAttempt(status, runErr, "system", false)
}

func (s *DeployService) CancelTask(id uint64, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	response, err := s.taskControlTransaction(id, func(inner *DeployService) (*TaskResponse, error) {
		return inner.cancelTask(id, actor, dataScope)
	})
	if err == nil {
		cancels, _ := s.taskMaps()
		if cancel, ok := cancels.Load(id); ok {
			if cancelFunc, ok := cancel.(context.CancelFunc); ok {
				cancelFunc()
			}
		}
	}
	return response, err
}

func (s *DeployService) cancelTask(id uint64, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	now := time.Now()
	task, err := s.loadVisibleTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	allowed := map[string]bool{
		TaskStatusPending:         true,
		TaskStatusRunning:         true,
		TaskStatusPauseRequested:  true,
		TaskStatusPaused:          true,
		TaskStatusCancelRequested: task.ExecutorType == ExecutorTypeManual,
	}
	if !allowed[task.Status] {
		return nil, errors.New(errDeployTaskInvalidCancelState)
	}
	nextStatus := TaskStatusCancelRequested
	// Manual tasks have no worker to acknowledge cancellation. Complete both
	// a new cancel and a legacy stranded request through the existing CAS path.
	if task.Status == TaskStatusPending || task.Status == TaskStatusPaused || task.ExecutorType == ExecutorTypeManual {
		nextStatus = TaskStatusCanceled
	}
	updates := map[string]interface{}{
		"status":     nextStatus,
		"updated_by": actor,
		"updated_at": now,
	}
	if nextStatus == TaskStatusCanceled {
		updates["finished_at"] = &now
	}
	transition := s.db.Model(&DeployTask{}).
		Where(idAndStatusWhereClause, task.ID, task.Status).
		Updates(updates)
	if transition.Error != nil {
		return nil, transition.Error
	}
	if transition.RowsAffected == 0 {
		return nil, errors.New(errDeployTaskInvalidCancelState)
	}
	if nextStatus == TaskStatusCanceled {
		if err := s.db.Model(&DeployTaskHost{}).Where(taskIDAndStatusInWhereClause, id, []string{TaskHostStatusPending, TaskHostStatusRunning}).Updates(map[string]interface{}{
			"status":      TaskHostStatusSkipped,
			"finished_at": &now,
			"updated_by":  actor,
			"updated_at":  now,
		}).Error; err != nil {
			return nil, err
		}
		if task.Status != TaskStatusPending {
			settled := *task
			settled.Status = TaskStatusCanceled
			if err := s.finishServiceInstanceState(settled, MarkHostResultRequest{}, actor, dataScope); err != nil {
				return nil, err
			}
		}
		var hosts []DeployTaskHost
		if err := s.db.Where(taskIDWhereClause, id).Find(&hosts).Error; err != nil {
			return nil, err
		}
		for _, host := range hosts {
			if err := releaseHostLease(s.db, host.HostID, deployHostLeaseOwner(id)); err != nil {
				return nil, err
			}
		}
	}
	eventType := "task.cancel_requested"
	if nextStatus == TaskStatusCanceled {
		eventType = "task.canceled"
	}
	if err := s.appendTaskEvent(taskEventInput{taskID: task.ID, eventType: eventType, fromStatus: task.Status, toStatus: nextStatus, actor: actor}); err != nil {
		return nil, err
	}
	return s.GetTask(id, dataScope)
}

// PauseTask requests cooperative pause for a running task. The task enters
// pause_requested; the executor must finish the current step, then the worker
// transitions the task to paused.
func (s *DeployService) PauseTask(id uint64, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	task, err := s.loadVisibleTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	if task.Status != TaskStatusRunning {
		return nil, errors.New(errDeployTaskInvalidPauseState)
	}
	nextStatus := TaskStatusPauseRequested
	eventType := "task.pause_requested"
	// Manual execution has no worker to acknowledge a cooperative request.
	if task.ExecutorType == ExecutorTypeManual {
		nextStatus = TaskStatusPaused
		eventType = "task.paused"
	}
	now := time.Now()
	transition := s.db.Model(&DeployTask{}).
		Where(idAndStatusWhereClause, task.ID, TaskStatusRunning).
		Updates(map[string]interface{}{
			"status":     nextStatus,
			"updated_by": actor,
			"updated_at": now,
		})
	if transition.Error != nil {
		return nil, transition.Error
	}
	if transition.RowsAffected == 0 {
		return nil, errors.New(errDeployTaskInvalidPauseState)
	}
	if err := s.appendTaskEvent(taskEventInput{taskID: task.ID, eventType: eventType, fromStatus: TaskStatusRunning, toStatus: nextStatus, actor: actor}); err != nil {
		return nil, err
	}
	// Propagate cancellation to the current executor step so it finishes
	// promptly; the worker will transition to paused after the step returns.
	cancels, _ := s.taskMaps()
	if cancel, ok := cancels.Load(id); ok {
		if cancelFunc, ok := cancel.(context.CancelFunc); ok {
			cancelFunc()
		}
	}
	return s.GetTask(id, dataScope)
}

// ResumeTask resumes a paused task. The task re-enters running and the worker
// re-schedules unfinished hosts from the last checkpoint.
func (s *DeployService) ResumeTask(id uint64, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	response, err := s.taskControlTransaction(id, func(inner *DeployService) (*TaskResponse, error) {
		return inner.resumeTask(id, actor, dataScope)
	})
	if err != nil {
		return nil, err
	}
	if s.asyncExecution && response.ExecutorType == ExecutorTypeSSH {
		go s.runAsyncTask(id, actor)
	}
	return response, nil
}

func (s *DeployService) resumeTask(id uint64, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	task, err := s.loadVisibleTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	if task.Status != TaskStatusPaused {
		return nil, errors.New(errDeployTaskInvalidResumeState)
	}
	if err := s.validateTaskExecutionAdmission(task, dataScope); err != nil {
		return nil, err
	}
	if task.ServiceID != 0 || task.ServiceInstanceID != 0 {
		if _, err := s.serviceInstanceForCallback(*task, true, dataScope); err != nil {
			return nil, err
		}
	}
	now := time.Now()
	transition := s.db.Model(&DeployTask{}).
		Where(idAndStatusWhereClause, task.ID, TaskStatusPaused).
		Updates(map[string]interface{}{
			"status":     TaskStatusRunning,
			"updated_by": actor,
			"updated_at": now,
		})
	if transition.Error != nil {
		return nil, transition.Error
	}
	if transition.RowsAffected == 0 {
		return nil, errors.New(errDeployTaskInvalidResumeState)
	}
	if err := s.appendTaskEvent(taskEventInput{taskID: task.ID, eventType: "task.resumed", fromStatus: TaskStatusPaused, toStatus: TaskStatusRunning, actor: actor}); err != nil {
		return nil, err
	}
	// Re-run the async worker to pick up unfinished hosts from the checkpoint.
	if s.asyncExecution && task.ExecutorType == ExecutorTypeSSH {
		go s.runAsyncTask(task.ID, actor)
	}
	return s.GetTask(id, dataScope)
}

// RetryTask creates a new attempt for a failed task. Successful prior host
// results are retained; only failed, canceled, or not-started hosts are
// scheduled again.
func (s *DeployService) RetryTask(id uint64, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	response, err := s.taskControlTransaction(id, func(inner *DeployService) (*TaskResponse, error) {
		return inner.retryTask(id, actor, dataScope)
	})
	if err != nil {
		return nil, err
	}
	if s.asyncExecution && response.ExecutorType == ExecutorTypeSSH {
		go s.runAsyncTask(id, actor)
	}
	return response, nil
}

// Direct controls and versioned ControlTask use the same transaction seam.
// The inner service has no worker maps; side effects run after commit.
func (s *DeployService) taskControlTransaction(id uint64, command func(*DeployService) (*TaskResponse, error)) (*TaskResponse, error) {
	var response *TaskResponse
	err := s.deploymentTransaction(func(tx *gorm.DB) error {
		var task DeployTask
		if err := s.scoped(tx.Clauses(clause.Locking{Strength: "UPDATE"})).Select("id").First(&task, id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errDeployTaskNotFound
			}
			return err
		}
		if _, err := lockDeployment(tx, id); err != nil {
			return err
		}
		provider := s.cmdbCapability
		if owner, ok := provider.(cmdb.TargetSelectionCapability); ok {
			if bound, ok := owner.WithTargetTransaction(tx).(cmdb.DeployCMDBCapability); ok {
				provider = bound
			}
		}
		inner := s.targetTransactionService(tx, provider)
		var err error
		response, err = command(inner)
		return err
	})
	if err != nil {
		return nil, err
	}
	return response, nil
}

// Match claimAttempt's cumulative nonpaused budget before any control writes.
func (s *DeployService) validateRetryAttemptBudget(task *DeployTask) error {
	if task.ExecutorType != ExecutorTypeSSH {
		return nil
	}
	var hosts []DeployTaskHost
	if err := s.db.Clauses(clause.Locking{Strength: "UPDATE"}).Where("task_id = ? AND status <> ?", task.ID, TaskHostStatusSuccess).Order(idAscOrder).Find(&hosts).Error; err != nil {
		return err
	}
	for _, host := range hosts {
		var count int64
		if err := s.db.Model(&DeployTaskAttempt{}).Where("task_host_id = ? AND status <> ?", host.ID, TaskStatusPaused).Count(&count).Error; err != nil {
			return err
		}
		if count >= deployAttemptMax {
			return errors.New(msgDeployAttemptExhausted)
		}
	}
	return nil
}

func (s *DeployService) retryTask(id uint64, actor string, dataScope *common.DataScopeReq) (*TaskResponse, error) {
	task, err := s.loadVisibleTask(id, dataScope)
	if err != nil {
		return nil, err
	}
	if task.Status != TaskStatusFailed {
		return nil, errors.New(errDeployTaskInvalidRetryState)
	}
	if err := s.validateTaskExecutionAdmission(task, dataScope); err != nil {
		return nil, err
	}
	if err := s.validateRetryAttemptBudget(task); err != nil {
		return nil, err
	}
	snapshot := task.TargetSnapshot
	if task.ServiceID != 0 || task.ServiceInstanceID != 0 {
		var frozen deployTargetSnapshot
		if json.Unmarshal(task.TargetSnapshot, &frozen) != nil || len(frozen.Hosts) != 1 || frozen.ExecutionGeneration == 0 || frozen.ExecutionGeneration == ^uint64(0) {
			return nil, errors.New(errDeployServiceLinkInvalid)
		}
		state, err := s.beginServiceStateSnapshot(*task, actor, dataScope)
		if err != nil {
			return nil, err
		}
		frozen.ServiceState = state
		frozen.ExecutionGeneration++
		raw, err := json.Marshal(frozen)
		if err != nil {
			return nil, err
		}
		snapshot = raw
	}
	now := time.Now()
	transition := s.db.Model(&DeployTask{}).
		Where(idAndStatusWhereClause, task.ID, TaskStatusFailed).
		Updates(map[string]interface{}{
			"target_snapshot": snapshot,
			"status":          TaskStatusRunning,
			"finished_at":     nil,
			"updated_by":      actor,
			"updated_at":      now,
		})
	if transition.Error != nil {
		return nil, transition.Error
	}
	if transition.RowsAffected == 0 {
		return nil, errors.New(errDeployTaskInvalidRetryState)
	}
	if err := s.appendTaskEvent(taskEventInput{taskID: task.ID, eventType: "task.retried", fromStatus: TaskStatusFailed, toStatus: TaskStatusRunning, actor: actor}); err != nil {
		return nil, err
	}
	// Reset failed/canceled hosts to running so the worker re-executes them.
	if err := s.db.Model(&DeployTaskHost{}).
		Where(taskIDAndStatusInWhereClause, task.ID, []string{TaskHostStatusFailed, TaskHostStatusSkipped}).
		Updates(map[string]interface{}{
			"status":        TaskHostStatusRunning,
			"error_message": "",
			"finished_at":   nil,
			"reported_at":   nil,
			"updated_at":    now,
		}).Error; err != nil {
		return nil, err
	}
	if s.asyncExecution && task.ExecutorType == ExecutorTypeSSH {
		go s.runAsyncTask(task.ID, actor)
	}
	return s.GetTask(id, dataScope)
}

// --- FZ-03: Event append and step persistence ---

// taskEventInput is the payload of an append-only task event record. Omitted
// fields carry their zero value.
type taskEventInput struct {
	taskID     uint64
	taskHostID uint64
	taskStepID uint64
	eventType  string
	fromStatus string
	toStatus   string
	actor      string
	requestID  string
	reason     string
}

// appendTaskEvent writes an append-only event record for a task transition.
// The sequence is monotonically increasing per task and never reused.
func (s *DeployService) appendTaskEvent(event taskEventInput) error {
	if s.ownership != nil && (event.taskID != s.ownership.taskID || (event.taskHostID != 0 && event.taskHostID != s.ownership.taskHostID)) {
		s.ownership.fail(errExecutionOwnership)
		return errExecutionOwnership
	}
	err := s.withTaskSequence(event.taskID, &DeployTaskEvent{}, func(sequence, tenantID uint64, tx *gorm.DB) error {
		if event.taskHostID > 0 {
			if err := s.requireHostWriter(tx, event.taskID, event.taskHostID); err != nil {
				return err
			}
		}
		return tx.Create(&DeployTaskEvent{
			TenantID: tenantID,
			TaskID:   event.taskID, TaskHostID: event.taskHostID, TaskStepID: event.taskStepID,
			Sequence: sequence, EventType: event.eventType, FromStatus: event.fromStatus,
			ToStatus: event.toStatus, Actor: event.actor, RequestID: event.requestID,
			Reason: event.reason, CreatedAt: time.Now(),
		}).Error
	})
	if err != nil {
		slog.Error("append deploy task event failed", "task_id", event.taskID, "event_type", event.eventType, "error", err)
	}
	return err
}

func (s *DeployService) withTaskSequence(taskID uint64, model any, write func(uint64, uint64, *gorm.DB) error) error {
	return s.fencedTransaction(taskID, func(tx *gorm.DB, locked lockedDeployment) error {
		var maxSequence uint64
		if err := tx.Model(model).Where(taskIDWhereClause, taskID).Select("COALESCE(MAX(sequence), 0)").Scan(&maxSequence).Error; err != nil {
			return err
		}
		return write(maxSequence+1, locked.task.TenantID, tx)
	})
}

func resolveTaskTenantID(db *gorm.DB, taskID uint64) uint64 {
	if db == nil || taskID == 0 {
		return 0
	}
	var tenantID uint64
	_ = db.Model(&DeployTask{}).Select("tenant_id").Where(idWhereClause, taskID).Scan(&tenantID).Error
	return tenantID
}

// appendTaskEventTx writes an append-only event within an existing transaction.
// persistTaskSteps creates or updates step rows for a task host from the
// frozen execution snapshot. Steps are idempotent: existing steps are not
// overwritten, only missing steps are inserted.
func persistTaskSteps(db *gorm.DB, taskID, taskHostID uint64, steps []deployStepSnapshot) error {
	taskTenantID := resolveTaskTenantID(db, taskID)
	for i, step := range steps {
		stepKey := step.StepCode
		if stepKey == "" {
			stepKey = fmt.Sprintf("step-%d", i+1)
		}
		var existing DeployTaskStep
		err := db.Where("task_id = ? AND task_host_id = ? AND step_key = ?", taskID, taskHostID, stepKey).First(&existing).Error
		switch {
		case err == nil:
			// Step already exists; do not overwrite.
			continue
		case errors.Is(err, gorm.ErrRecordNotFound):
			dependencyJSON, marshalErr := json.Marshal(step.Dependencies)
			if marshalErr != nil {
				return marshalErr
			}
			conditionJSON, marshalErr := json.Marshal(step.Condition)
			if marshalErr != nil {
				return marshalErr
			}
			failurePolicy := step.FailurePolicy
			if failurePolicy == "" {
				failurePolicy = FailurePolicyFailFast
			}
			newStep := DeployTaskStep{
				TenantID:       taskTenantID,
				TaskID:         taskID,
				TaskHostID:     taskHostID,
				StepKey:        stepKey,
				StepOrder:      i + 1,
				StepType:       step.StepType,
				Action:         step.Action,
				DependencyJSON: datatypes.JSON(dependencyJSON),
				ConditionJSON:  datatypes.JSON(conditionJSON),
				FailurePolicy:  failurePolicy,
				Status:         StepStatusPending,
				StateVersion:   1,
				CreatedAt:      time.Now(),
				UpdatedAt:      time.Now(),
			}
			if err := db.Create(&newStep).Error; err != nil {
				return err
			}
		default:
			return err
		}
	}
	return nil
}

// loadTaskEvents returns the event log for a task, optionally filtered by sequence.
func (s *DeployService) loadTaskEvents(taskID, afterSequence uint64) ([]DeployTaskEvent, error) {
	var events []DeployTaskEvent
	db := s.db.Where(taskIDWhereClause, taskID)
	if afterSequence > 0 {
		db = db.Where("sequence > ?", afterSequence)
	}
	if err := db.Order("sequence ASC").Find(&events).Error; err != nil {
		return nil, err
	}
	return events, nil
}

// --- FZ-04: Append-only log chunks ---

const maxLogChunkSize = 16384 // 16 KiB

// appendLogChunk writes append-only segments for a task host step.
func (s *DeployService) appendLogChunk(taskID, taskHostID, taskStepID uint64, attemptNo int, stream, content string) {
	if s.ownership != nil && (taskID != s.ownership.taskID || taskHostID != s.ownership.taskHostID) {
		s.ownership.fail(errExecutionOwnership)
		return
	}
	if len(content) == 0 {
		return
	}
	for len(content) > 0 {
		segment, remaining := splitLogSegment(content)
		err := s.withTaskSequence(taskID, &DeployTaskLogChunk{}, func(sequence, tenantID uint64, tx *gorm.DB) error {
			if err := s.requireHostWriter(tx, taskID, taskHostID); err != nil {
				return err
			}
			return tx.Create(&DeployTaskLogChunk{
				TenantID: tenantID,
				TaskID:   taskID, TaskHostID: taskHostID, TaskStepID: taskStepID,
				Sequence: sequence, AttemptNo: attemptNo, Stream: stream, Content: segment, CreatedAt: time.Now(),
			}).Error
		})
		if err != nil {
			if s.ownership != nil {
				s.ownership.fail(err)
			}
			slog.Error("append deploy task log failed", "task_id", taskID, "stream", stream, "error", err)
			return
		}
		content = remaining
	}
}

func splitLogSegment(content string) (string, string) {
	if len(content) <= maxLogChunkSize {
		return content, ""
	}
	end := maxLogChunkSize
	for end > 0 && !utf8.ValidString(content[:end]) {
		end--
	}
	if end == 0 {
		end = maxLogChunkSize
	}
	return content[:end], content[end:]
}

type taskLogFilter struct {
	visibleHostIDs []uint64
	hostID         uint64
	stepID         uint64
	attemptNo      uint64
	firstError     bool
}

// loadLogChunks bounds each authorized provider-source page before it reaches the UI.
func (s *DeployService) loadLogChunks(taskID, afterSequence uint64, filter taskLogFilter) ([]DeployTaskLogChunk, error) {
	var chunks []DeployTaskLogChunk
	db := s.db.Where(taskIDWhereClause, taskID)
	if filter.visibleHostIDs != nil {
		db = db.Where(taskHostIDInWhereClause, filter.visibleHostIDs)
	}
	if afterSequence > 0 {
		db = db.Where("sequence > ?", afterSequence)
	}
	if filter.hostID > 0 {
		db = db.Where("task_host_id = ?", filter.hostID)
	}
	if filter.visibleHostIDs != nil || filter.stepID > 0 || filter.attemptNo > 0 {
		steps := s.db.Model(&DeployTaskStep{}).Select("id").Where(taskIDWhereClause, taskID)
		// Correlation also excludes a chunk mislabeled with another host's step.
		steps = steps.Where("task_host_id = biz_deploy_task_log_chunk.task_host_id")
		if filter.stepID > 0 {
			steps = steps.Where(idWhereClause, filter.stepID)
		}
		if filter.attemptNo > 0 {
			db = db.Where("attempt_no = ?", filter.attemptNo)
		}
		if filter.stepID == 0 && filter.attemptNo == 0 {
			db = db.Where("task_step_id = 0 OR task_step_id IN (?)", steps)
		} else {
			db = db.Where("task_step_id IN (?)", steps)
		}
	}
	limit := 500
	if filter.firstError {
		db = db.Where("stream = ?", "stderr")
		limit = 1
	}
	if err := db.Order("sequence ASC").Limit(limit).Find(&chunks).Error; err != nil {
		return nil, err
	}
	return chunks, nil
}

// WriteLog implements the executor.LogWriter interface for persistence.
func (s *DeployService) WriteLog(taskID, taskHostID uint64, stepKey, stream, content string) {
	secrets := s.renderSecrets(taskID)
	redacted := redactDeploySecrets(content, secrets)
	checkpoint, err := s.loadTaskStep(taskID, taskHostID, stepKey)
	if err != nil {
		if s.ownership != nil {
			s.ownership.fail(err)
		}
		slog.Error("load deploy task step for log failed", "task_id", taskID, "task_host_id", taskHostID, "step_key", stepKey, "error", err)
		return
	}
	s.appendLogChunk(taskID, taskHostID, checkpoint.ID, checkpoint.AttemptNo, stream, redacted)
}

func (s *DeployService) MarkHostResult(hostID uint64, req MarkHostResultRequest, actor string, dataScope *common.DataScopeReq) (*TaskHostResponse, error) {
	return s.markHostResultWithSummary(hostID, req, actor, dataScope, deployExecutionSummary{})
}

type manualHostResultOutcome struct {
	response *TaskHostResponse
	finished DeployTask
	settled  bool
}

func (s *DeployService) markHostResultWithSummary(hostID uint64, req MarkHostResultRequest, actor string, dataScope *common.DataScopeReq, summary deployExecutionSummary) (*TaskHostResponse, error) {
	if err := normalizeMarkHostResultRequest(&req); err != nil {
		return nil, err
	}
	if s.ownership != nil {
		return s.recordOwnedHostResult(hostID, req, summary)
	}
	if req.RemoteAttemptID != 0 {
		return s.confirmRemoteStopped(hostID, req, actor, dataScope)
	}
	var outcome manualHostResultOutcome
	err := s.deploymentTransaction(func(tx *gorm.DB) error {
		committed, err := s.commitManualHostResultTx(tx, hostID, req, actor, dataScope, summary)
		if err != nil {
			return err
		}
		outcome = committed
		return nil
	})
	if err == nil && outcome.response != nil {
		h := DeployTaskHost{ID: outcome.response.ID, Status: outcome.response.Status}
		recordHostResult(&h, outcome.finished.ExecutorType)
		if outcome.settled {
			s.recordTaskFinishMetrics(outcome.finished.ID, outcome.finished.Status)
		}
	}
	return outcome.response, err
}

func (s *DeployService) recordOwnedHostResult(hostID uint64, req MarkHostResultRequest, summary deployExecutionSummary) (*TaskHostResponse, error) {
	if hostID != s.ownership.taskHostID {
		return nil, errExecutionOwnership
	}
	err := s.fencedTransaction(s.ownership.taskID, func(_ *gorm.DB, _ lockedDeployment) error {
		// Final result and its projection are committed with finish/retry below.
		s.ownership.mu.Lock()
		defer s.ownership.mu.Unlock()
		if s.ownership.result != nil {
			return errExecutionOwnership
		}
		s.ownership.result = &req
		s.ownership.summary = summary
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &TaskHostResponse{ID: hostID, Status: req.Status}, nil
}

func (s *DeployService) commitManualHostResultTx(tx *gorm.DB, hostID uint64, req MarkHostResultRequest, actor string, dataScope *common.DataScopeReq, summary deployExecutionSummary) (manualHostResultOutcome, error) {
	var hint DeployTaskHost
	if err := s.taskHostHint(tx, hostID, &hint); err != nil {
		return manualHostResultOutcome{}, err
	}
	state, err := lockDeployment(tx, hint.TaskID, true)
	if err != nil {
		return manualHostResultOutcome{}, err
	}
	if err := validateManualRetireHostResult(state.task, req.Status, summary); err != nil {
		return manualHostResultOutcome{}, err
	}
	if err := s.requireHostWriter(tx, hint.TaskID, hostID); err != nil {
		return manualHostResultOutcome{}, err
	}
	if err := verifyManualHostLeaseOwnershipTx(tx, state, hint, hostID); err != nil {
		return manualHostResultOutcome{}, err
	}
	host, _ := state.findTaskHost(hostID)
	inner, err := s.authorizeManualHostResultTx(tx, state, host.HostID, req.ExecutionVersion, dataScope)
	if err != nil {
		return manualHostResultOutcome{}, err
	}
	if isTerminalTaskHostStatus(host.Status) {
		replayed, err := s.replayTerminalManualHostResult(host, &state.task, req)
		return manualHostResultOutcome{response: replayed}, err
	}
	return applyManualHostResultTx(tx, inner, state, host, req, actor, summary)
}

func validateManualRetireHostResult(task DeployTask, resultStatus string, summary deployExecutionSummary) error {
	if resultStatus != TaskHostStatusSuccess {
		return nil
	}
	if err := validateRetireTaskIntent(task); err != nil {
		return err
	}
	if normalizeTaskAction(task.Action) == TaskActionRetire {
		return validateRetireResult(task, summary)
	}
	return nil
}

func verifyManualHostLeaseOwnershipTx(tx *gorm.DB, state lockedDeployment, hint DeployTaskHost, hostID uint64) error {
	leaseNow, err := databaseNow(tx)
	if err != nil {
		return err
	}
	owner := deployHostLeaseOwner(hint.TaskID)
	for _, lease := range state.leases {
		if lease.HostID == hint.HostID && lease.ExpiresAt.After(leaseNow) && (lease.TaskID != hint.TaskID || lease.Owner != owner) {
			return errExecutionOwnership
		}
	}
	for _, a := range state.attempts {
		if a.TaskHostID == hostID && a.Status == TaskHostStatusRunning {
			return errExecutionOwnership
		}
	}
	return nil
}

func (s *DeployService) authorizeManualHostResultTx(tx *gorm.DB, state lockedDeployment, physicalHostID uint64, executionVersion string, dataScope *common.DataScopeReq) (*DeployService, error) {
	provider, err := s.boundCMDB(tx, []uint64{physicalHostID})
	if err != nil {
		return nil, err
	}
	inner := s.targetTransactionService(tx, provider)
	visible, err := inner.taskVisible(&state.task, dataScope)
	if err != nil {
		return nil, err
	}
	if !visible {
		return nil, errDeployTaskForbidden
	}
	// Public/manual reports cannot impersonate a durable worker.
	if state.task.ServiceID != 0 || state.task.ServiceInstanceID != 0 {
		version := taskExecutionVersion(&state.task)
		if version == "" || executionVersion != version {
			return nil, errors.New(errDeployTaskHostStaleReport)
		}
	}
	return inner, nil
}

func (s *DeployService) replayTerminalManualHostResult(host DeployTaskHost, task *DeployTask, req MarkHostResultRequest) (*TaskHostResponse, error) {
	response, err := s.hostResultReplayOrStale(host, req, strings.TrimSpace(req.ReportKey))
	if response != nil {
		response.ExecutionVersion = taskExecutionVersion(task)
	}
	return response, err
}

func applyManualHostResultTx(tx *gorm.DB, inner *DeployService, state lockedDeployment, host DeployTaskHost, req MarkHostResultRequest, actor string, summary deployExecutionSummary) (manualHostResultOutcome, error) {
	now, err := databaseNow(tx)
	if err != nil {
		return manualHostResultOutcome{}, err
	}
	if err := inner.commitHostResult(tx, host, &state.task, req, actor, summary, now); err != nil {
		return manualHostResultOutcome{}, err
	}
	if err := inner.recomputeTaskStatusTx(tx, state.task, actor, req); err != nil {
		return manualHostResultOutcome{}, err
	}
	var finalTask DeployTask
	if err := tx.First(&finalTask, state.task.ID).Error; err != nil {
		return manualHostResultOutcome{}, err
	}
	if err := releaseHostLease(tx, host.HostID, deployHostLeaseOwner(host.TaskID)); err != nil {
		return manualHostResultOutcome{}, err
	}
	if err := tx.First(&host, host.ID).Error; err != nil {
		return manualHostResultOutcome{}, err
	}
	r := taskHostToResponse(&host)
	r.ExecutionVersion = taskExecutionVersion(&state.task)
	return manualHostResultOutcome{
		response: &r,
		finished: finalTask,
		settled:  isTerminalTaskStatus(finalTask.Status) && finalTask.Status != state.task.Status,
	}, nil
}

// normalizeMarkHostResultRequest rejects unsupported host results, truncates the
// reported text and requires a reason for a failure.
func normalizeMarkHostResultRequest(req *MarkHostResultRequest) error {
	if req.Status != TaskHostStatusSuccess && req.Status != TaskHostStatusFailed && req.Status != TaskHostStatusSkipped {
		return errors.New("business.deploy.taskHost.invalidResultState")
	}
	req.Stdout = truncateDeployLog(req.Stdout, 60000)
	req.Stderr = truncateDeployLog(req.Stderr, 60000)
	req.ErrorMessage = truncateDeployLog(req.ErrorMessage, 480)
	if req.Status == TaskHostStatusFailed && strings.TrimSpace(req.ErrorMessage) == "" {
		return errors.New("business.deploy.taskHost.markFailed.reasonRequired")
	}
	return nil
}

// applyMarkedHostResult persists the reported result while the host is still
// pending or running. It returns false when a competing report settled it.
func (s *DeployService) applyMarkedHostResult(host DeployTaskHost, req MarkHostResultRequest, reportKey, actor string, now time.Time) (bool, error) {
	transition := s.db.Model(&DeployTaskHost{}).
		Where("id = ? AND status IN ?", host.ID, []string{TaskHostStatusPending, TaskHostStatusRunning}).
		Updates(map[string]interface{}{
			"status":        req.Status,
			"stdout":        req.Stdout,
			"stderr":        req.Stderr,
			"error_message": req.ErrorMessage,
			"executor_id":   req.ExecutorID,
			"report_key":    reportKey,
			"finished_at":   &now,
			"reported_at":   &now,
			"updated_by":    actor,
			"updated_at":    now,
		})
	if transition.Error != nil {
		return false, transition.Error
	}
	return transition.RowsAffected > 0, nil
}

// hostResultReplayOrStale replays the persisted result of an already settled
// host, and reports a stale report when the submission differs.
func (s *DeployService) hostResultReplayOrStale(host DeployTaskHost, req MarkHostResultRequest, reportKey string) (*TaskHostResponse, error) {
	if sameTaskHostReport(host, req, reportKey) {
		resp := taskHostToResponse(&host)
		return &resp, nil
	}
	return nil, errors.New(errDeployTaskHostStaleReport)
}

// replayLostHostResult reloads a host whose result transition did not apply and
// replays its persisted result.
func (s *DeployService) replayLostHostResult(hostID uint64, req MarkHostResultRequest, reportKey string) (*TaskHostResponse, error) {
	var current DeployTaskHost
	if err := s.db.First(&current, hostID).Error; err != nil {
		return nil, err
	}
	return s.hostResultReplayOrStale(current, req, reportKey)
}

// writebackMarkedHostResult publishes the installed or removed components of a
// successful host result to CMDB.
func (s *DeployService) writebackMarkedHostResult(host DeployTaskHost, task *DeployTask, req MarkHostResultRequest, actor string, summary deployExecutionSummary, now time.Time) error {
	if req.Status != TaskHostStatusSuccess {
		return nil
	}
	if _, tx := s.db.Statement.ConnPool.(gorm.TxCommitter); !tx || s.requestContext().Value(deploymentTxKey{}) != true {
		return errors.New("deploy.projection.transactionIsolationUnknown")
	}
	if err := validateRetireTaskIntent(*task); err != nil {
		return err
	}
	if normalizeTaskAction(task.Action) == TaskActionRetire {
		if s.ownership != nil {
			return errors.New(errDeployTaskTemplateInvalid)
		}
		return validateRetireResult(*task, summary)
	}
	writeback := cmdb.DeployHostWritebackRequest{
		HostID: host.HostID,
		Status: hostStatusForAction(task.Action),
		Actor:  actor,
	}
	switch {
	case len(summary.RemovedComponentNames) > 0 || len(summary.InstalledComponents) > 0:
		writeback.RemovedComponentNames = normalizeDeployStringValues(summary.RemovedComponentNames)
		writeback.InstalledComponents = summary.InstalledComponents
	case normalizeTaskAction(task.Action) == TaskActionUninstall:
		writeback.RemovedComponentNames = []string{task.PackageName}
	default:
		writeback.InstalledComponents = []cmdb.InstalledComponentUpsert{{
			Name:           task.PackageName,
			Version:        task.PackageVersion,
			DeployedAt:     now,
			DeployTaskID:   task.ID,
			DeployTaskName: task.Name,
			ExecutorType:   task.ExecutorType,
		}}
	}
	writeback.Tenant = s.TenantCtx
	return s.cmdbCapability.WriteDeployHostResult(writeback)
}

func isTerminalTaskStatus(status string) bool {
	return status == TaskStatusSuccess || status == TaskStatusFailed || status == TaskStatusCanceled
}

func (s *DeployService) beginServiceInstanceState(task DeployTask, actor string, scope *common.DataScopeReq) error {
	if task.ServiceID == 0 && task.ServiceInstanceID == 0 {
		return nil
	}
	instance, err := s.serviceInstanceForCallback(task, false, scope)
	if err != nil {
		return err
	}
	if normalizeTaskAction(task.Action) == TaskActionRetire && (instance.DesiredState != observedStateStopped || instance.ObservedState != observedStateStopped) {
		// Stopped-only is the conservative source supported by this coordinator.
		return errors.New("business.service.state_invalid")
	}
	action, observed, desired, ok := deployStateBegin(task.Action)
	if !ok {
		return nil
	}
	return s.serviceState.ApplyServiceInstanceState(s.requestContext(), bizcap.ServiceInstanceStateTransition{
		InstanceID:               task.ServiceInstanceID,
		ExpectedLifecycleVersion: instance.LifecycleVersion,
		Action:                   action,
		DesiredState:             desired,
		ObservedState:            observed,
		DesiredVersion:           strings.TrimSpace(task.PackageVersion),
		CurrentVersion:           "",
		CorrelationID:            fmt.Sprintf("deploy:%d:begin:%d", task.ID, instance.LifecycleVersion),
	}, actor, scope)
}

func (s *DeployService) finishServiceInstanceState(task DeployTask, result MarkHostResultRequest, actor string, scope *common.DataScopeReq) error {
	if task.ServiceID == 0 && task.ServiceInstanceID == 0 {
		return nil
	}
	instance, err := s.serviceInstanceForCallback(task, true, scope)
	if task.Status == TaskStatusCanceled && errors.Is(err, errServiceExecutionSuperseded) {
		return nil
	}
	if err != nil {
		return err
	}
	if normalizeTaskAction(task.Action) == TaskActionRetire && task.Status == TaskStatusSuccess && (instance.DesiredState != observedStateStopped || instance.ObservedState != observedStateStopped) {
		return errors.New("business.service.state_invalid")
	}
	action, observed, desired, health, currentVersion, ok := deployStateFinish(task.Action, task.Status, task.PackageVersion, result.HealthState)
	if !ok {
		return nil
	}
	desiredVersion := strings.TrimSpace(task.PackageVersion)
	if normalizeTaskAction(task.Action) == TaskActionRetire {
		desiredVersion = ""
	}
	err = s.serviceState.ApplyServiceInstanceState(s.requestContext(), bizcap.ServiceInstanceStateTransition{
		InstanceID:               task.ServiceInstanceID,
		ExpectedLifecycleVersion: instance.LifecycleVersion,
		Action:                   action,
		DesiredState:             desired,
		ObservedState:            observed,
		HealthState:              health,
		DesiredVersion:           desiredVersion,
		CurrentVersion:           currentVersion,
		HealthMessage:            firstNonBlank(result.HealthMessage, stateResultMessage(task)),
		HealthRevision:           strings.TrimSpace(result.HealthRevision),
		CorrelationID:            fmt.Sprintf("deploy:%d:finish:%s", task.ID, task.Status),
	}, actor, scope)
	if err != nil || task.Status != TaskStatusSuccess || normalizeTaskAction(task.Action) != TaskActionUninstall {
		return err
	}
	instance, err = s.serviceInstanceForCallback(task, false, scope)
	if err != nil {
		return err
	}
	return s.serviceState.ApplyServiceInstanceState(s.requestContext(), bizcap.ServiceInstanceStateTransition{
		InstanceID:               task.ServiceInstanceID,
		ExpectedLifecycleVersion: instance.LifecycleVersion,
		Action:                   "retire",
		DesiredState:             "retired",
		ObservedState:            "retired",
		HealthState:              "unknown",
		CorrelationID:            fmt.Sprintf("deploy:%d:retire", task.ID),
	}, actor, scope)
}

func deployStateBegin(rawAction string) (action, observed, desired string, ok bool) {
	switch normalizeTaskAction(rawAction) {
	case TaskActionInstall, TaskActionReinstall:
		return TaskActionInstall, "installing", observedStateStopped, true
	case TaskActionUpgrade:
		return TaskActionUpgrade, "upgrading", "", true
	case TaskActionRollback:
		return TaskActionRollback, "upgrading", "", true
	case TaskActionStart:
		return TaskActionStart, "starting", TaskStatusRunning, true
	case TaskActionStop, TaskActionUninstall:
		return TaskActionStop, "stopping", observedStateStopped, true
	default:
		return "", "", "", false
	}
}

// deployStateFinishResult is the service-instance state a finished deploy
// action leaves behind.
type deployStateFinishResult struct {
	action, observed, desired, health, currentVersion string
}

func deployStateFinish(rawAction, taskStatus, packageVersion, reportedHealth string) (action, observed, desired, health, currentVersion string, ok bool) {
	result, ok := resolveDeployStateFinish(normalizeTaskAction(rawAction), taskStatus == TaskStatusSuccess, packageVersion, reportedHealth)
	return result.action, result.observed, result.desired, result.health, result.currentVersion, ok
}

// resolveDeployStateFinish maps a normalized deploy action and its terminal task
// status onto the service-instance state.
func resolveDeployStateFinish(rawAction string, success bool, packageVersion, reportedHealth string) (deployStateFinishResult, bool) {
	switch rawAction {
	case TaskActionInstall, TaskActionReinstall:
		return finishComponentInstallState(success, packageVersion), true
	case TaskActionUpgrade:
		return finishVersionedServiceState(TaskActionUpgrade, success, packageVersion, reportedHealth), true
	case TaskActionRollback:
		return finishVersionedServiceState(TaskActionRollback, success, packageVersion, reportedHealth), true
	case TaskActionStart:
		return finishServiceStartState(success), true
	case TaskActionHealth:
		return finishHealthProbeState(success, reportedHealth), true
	case TaskActionStop, TaskActionUninstall:
		return finishServiceStopState(success), true
	case TaskActionRetire:
		return finishServiceRetireState(success)
	default:
		return deployStateFinishResult{}, false
	}
}

// finishComponentInstallState reports the stopped instance left by an install,
// reinstall or failed attempt of one.
func finishComponentInstallState(success bool, packageVersion string) deployStateFinishResult {
	if !success {
		return deployStateFinishResult{action: TaskActionInstall, observed: TaskStatusFailed, desired: observedStateStopped, health: observedStateUnknown}
	}
	return deployStateFinishResult{action: TaskActionInstall, observed: observedStateStopped, desired: observedStateStopped, health: observedStateUnknown, currentVersion: strings.TrimSpace(packageVersion)}
}

// finishVersionedServiceState reports the running instance an upgrade or
// rollback leaves behind, with the health the host reported.
func finishVersionedServiceState(action string, success bool, packageVersion, reportedHealth string) deployStateFinishResult {
	if !success {
		return deployStateFinishResult{action: action, observed: TaskStatusFailed, desired: "", health: observedStateUnknown}
	}
	return deployStateFinishResult{action: action, observed: TaskStatusRunning, desired: TaskStatusRunning, health: reportedHealthOrUnknown(reportedHealth), currentVersion: strings.TrimSpace(packageVersion)}
}

// finishServiceStartState reports the instance after a start action.
func finishServiceStartState(success bool) deployStateFinishResult {
	if !success {
		return deployStateFinishResult{action: TaskActionStart, observed: TaskStatusFailed, desired: TaskStatusRunning, health: observedStateUnknown}
	}
	return deployStateFinishResult{action: TaskActionStart, observed: TaskStatusRunning, desired: TaskStatusRunning, health: observedStateUnknown}
}

// finishHealthProbeState reports the instance after a health-only action; the
// desired state stays empty because the probe changes nothing.
func finishHealthProbeState(success bool, reportedHealth string) deployStateFinishResult {
	if !success {
		return deployStateFinishResult{action: TaskActionHealth, observed: TaskStatusRunning, desired: "", health: "unhealthy"}
	}
	return deployStateFinishResult{action: TaskActionHealth, observed: TaskStatusRunning, desired: "", health: reportedHealthOrUnknown(reportedHealth)}
}

// finishServiceStopState reports the stopped instance left by a stop or
// uninstall action.
func finishServiceStopState(success bool) deployStateFinishResult {
	if !success {
		return deployStateFinishResult{action: TaskActionStop, observed: TaskStatusFailed, desired: "stopped", health: observedStateUnknown}
	}
	return deployStateFinishResult{action: TaskActionStop, observed: observedStateStopped, desired: observedStateStopped, health: observedStateUnknown}
}

// finishServiceRetireState reports the retired instance; a failed retire leaves
// the state untouched.
func finishServiceRetireState(success bool) (deployStateFinishResult, bool) {
	if !success {
		return deployStateFinishResult{}, false
	}
	return deployStateFinishResult{action: TaskActionRetire, observed: "retired", desired: "retired", health: observedStateUnknown}, true
}

// reportedHealthOrUnknown falls back to the unknown probe state when the host
// did not report a health state.
func reportedHealthOrUnknown(reportedHealth string) string {
	health := strings.TrimSpace(reportedHealth)
	if health == "" {
		return observedStateUnknown
	}
	return health
}

func firstNonBlank(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func stateResultMessage(task DeployTask) string {
	if task.Status == TaskStatusFailed {
		return fmt.Sprintf("deploy task %d failed", task.ID)
	}
	return ""
}

func (s *DeployService) resolveTaskTargets(task *DeployTask, dataScope *common.DataScopeReq) ([]cmdbHostSnapshot, error) {
	targetIDs := parseUint64JSON(task.TargetIDs)
	if len(targetIDs) == 0 {
		return nil, nil
	}
	rows, err := s.cmdbCapability.ResolveDeployTargets(cmdb.DeployHostResolveRequest{
		Tenant:          s.TenantCtx,
		BusinessScopeID: task.BusinessScopeID,
		TargetType:      task.TargetType,
		TargetIDs:       targetIDs,
		DataScope:       dataScope,
	})
	if err != nil {
		return nil, err
	}
	result := make([]cmdbHostSnapshot, 0, len(rows))
	for _, row := range rows {
		result = append(result, cmdbHostSnapshot{
			StateVersion: row.StateVersion, UpdatedAt: row.UpdatedAt, InstalledComponents: row.InstalledComponents,
			ID:                     row.ID,
			Hostname:               row.Hostname,
			IP:                     row.IP,
			SSHPort:                row.SSHPort,
			SSHHostFingerprint:     row.SSHHostFingerprint,
			DefaultCredentialRefID: row.DefaultCredentialRefID,
			OS:                     row.OS,
			Status:                 row.Status,
			BusinessScopeID:        row.BusinessScopeID,
			BusinessScopeName:      row.BusinessScopeName,
			LabelValues:            row.LabelValues,
			DeptID:                 row.DeptID,
		})
	}
	return result, nil
}

func (s *DeployService) loadVisibleTask(id uint64, dataScope *common.DataScopeReq) (*DeployTask, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var task DeployTask
	if err := s.scoped(s.db).First(&task, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errDeployTaskNotFound
		}
		return nil, err
	}
	visible, err := s.taskVisible(&task, dataScope)
	if err != nil {
		return nil, err
	}
	if !visible {
		return nil, errDeployTaskForbidden
	}
	return &task, nil
}

func isDeployTaskNotFound(err error) bool {
	return errors.Is(err, errDeployTaskNotFound) || strings.TrimSpace(errorText(err)) == errDeployTaskNotFound.Error()
}

func isDeployTaskForbidden(err error) bool {
	return errors.Is(err, errDeployTaskForbidden) || strings.TrimSpace(errorText(err)) == errDeployTaskForbidden.Error()
}

func mapDeployTaskTemplateLookupError(err error) error {
	if err == nil {
		return nil
	}
	switch strings.TrimSpace(errorText(err)) {
	case "deploytemplate.not_found":
		return errors.New(errDeployTaskTemplateNotFound)
	case "deploytemplate.disabled":
		return errors.New(errDeployTaskTemplateDisabled)
	default:
		return err
	}
}

func mapDeployTaskExecutionPlanError(err error) error {
	if err == nil {
		return nil
	}
	switch strings.TrimSpace(errorText(err)) {
	case "deploytemplate.not_found":
		return errors.New(errDeployTaskTemplateNotFound)
	case "deploytemplate.disabled":
		return errors.New(errDeployTaskTemplateDisabled)
	case "deploytemplate.invalid":
		return errors.New(errDeployTaskTemplateInvalid)
	case "deploypackage.not_found":
		return errors.New(errDeployTaskPackageNotFound)
	case "deploypackage.disabled":
		return errors.New("business.deploy.task.packageDisabled")
	case "deploypackage.source_missing":
		return errors.New(errDeployTaskPackageSourceMissing)
	default:
		return err
	}
}

func errorText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

// filterVisibleTaskIDs resolves which candidate tasks are visible under the
// caller's data scope. Host-linked tasks are decided by a single CMDB reader
// call over all their hosts; tasks with no host rows fall back to target
// resolution, matching taskVisible.
func (s *DeployService) filterVisibleTaskIDs(taskIDs []uint64, dataScope *common.DataScopeReq) ([]uint64, error) {
	if len(taskIDs) == 0 {
		return nil, nil
	}
	hostsByTask, hostIDs, err := s.loadTaskPhysicalHostMap(taskIDs)
	if err != nil {
		return nil, err
	}
	visibleHosts, err := s.loadVisiblePhysicalHostSet(hostIDs, dataScope)
	if err != nil {
		return nil, err
	}
	visible, noHostIDs := partitionTasksByRecordedHosts(taskIDs, hostsByTask, visibleHosts)
	if err := s.markVisibleUnrecordedTasks(noHostIDs, dataScope, visible); err != nil {
		return nil, err
	}
	result := make([]uint64, 0, len(taskIDs))
	for _, id := range taskIDs {
		if visible[id] {
			result = append(result, id)
		}
	}
	return result, nil
}

func (s *DeployService) loadTaskPhysicalHostMap(taskIDs []uint64) (map[uint64][]uint64, []uint64, error) {
	var taskHosts []DeployTaskHost
	if err := s.db.Where("task_id IN ?", taskIDs).Find(&taskHosts).Error; err != nil {
		return nil, nil, err
	}
	hostsByTask := make(map[uint64][]uint64, len(taskIDs))
	hostIDs := make([]uint64, 0, len(taskHosts))
	for _, taskHost := range taskHosts {
		hostsByTask[taskHost.TaskID] = append(hostsByTask[taskHost.TaskID], taskHost.HostID)
		hostIDs = append(hostIDs, taskHost.HostID)
	}
	return hostsByTask, hostIDs, nil
}

func (s *DeployService) loadVisiblePhysicalHostSet(hostIDs []uint64, dataScope *common.DataScopeReq) (map[uint64]bool, error) {
	visibleHosts := make(map[uint64]bool, len(hostIDs))
	if len(hostIDs) == 0 {
		return visibleHosts, nil
	}
	if !s.integrationOn(deployCMDBHostsIntegrationID) || s.hostReader == nil {
		return nil, errors.New("business.module_governance.integration_disabled")
	}
	page, err := s.hostReader.GetByIDs(s.requestContext(), bizcap.HostIDsQuery{HostIDs: hostIDs, DataScope: dataScope})
	if err != nil {
		return nil, err
	}
	for _, host := range page.Items {
		visibleHosts[host.ID] = true
	}
	return visibleHosts, nil
}

func partitionTasksByRecordedHosts(taskIDs []uint64, hostsByTask map[uint64][]uint64, visibleHosts map[uint64]bool) (map[uint64]bool, []uint64) {
	visible := make(map[uint64]bool, len(taskIDs))
	var noHostIDs []uint64
	for _, id := range taskIDs {
		hostIDs, hasHosts := hostsByTask[id]
		if !hasHosts {
			noHostIDs = append(noHostIDs, id)
			continue
		}
		if anyPhysicalHostVisible(hostIDs, visibleHosts) {
			visible[id] = true
		}
	}
	return visible, noHostIDs
}

func anyPhysicalHostVisible(hostIDs []uint64, visibleHosts map[uint64]bool) bool {
	for _, hostID := range hostIDs {
		if visibleHosts[hostID] {
			return true
		}
	}
	return false
}

func (s *DeployService) markVisibleUnrecordedTasks(noHostIDs []uint64, dataScope *common.DataScopeReq, visible map[uint64]bool) error {
	if len(noHostIDs) == 0 {
		return nil
	}
	var tasks []DeployTask
	if err := s.scoped(s.db).Where("id IN ?", noHostIDs).Find(&tasks).Error; err != nil {
		return err
	}
	byID := make(map[uint64]*DeployTask, len(tasks))
	for i := range tasks {
		byID[tasks[i].ID] = &tasks[i]
	}
	for _, id := range noHostIDs {
		task := byID[id]
		if task == nil {
			continue
		}
		hosts, err := s.resolveTaskTargets(task, dataScope)
		if err != nil {
			return err
		}
		if len(hosts) > 0 {
			visible[id] = true
		}
	}
	return nil
}

func (s *DeployService) taskVisible(task *DeployTask, dataScope *common.DataScopeReq) (bool, error) {
	if task == nil {
		return false, nil
	}
	if !requiresScopedTaskVisibility(dataScope) {
		return true, nil
	}
	hasVisibleTaskHost, hasTaskHosts, err := s.taskHasVisibleTaskHost(task.ID, dataScope)
	if err != nil {
		return false, err
	}
	if hasTaskHosts {
		return hasVisibleTaskHost, nil
	}
	hosts, err := s.resolveTaskTargets(task, dataScope)
	if err != nil {
		return false, err
	}
	return len(hosts) > 0, nil
}

func (s *DeployService) taskHasVisibleTaskHost(taskID uint64, dataScope *common.DataScopeReq) (bool, bool, error) {
	var taskHostCount int64
	if err := s.db.Model(&DeployTaskHost{}).Where(taskIDWhereClause, taskID).Count(&taskHostCount).Error; err != nil {
		return false, false, err
	}
	if taskHostCount == 0 {
		return false, false, nil
	}
	if !s.integrationOn(deployCMDBHostsIntegrationID) || s.hostReader == nil {
		return false, true, errors.New("business.module_governance.integration_disabled")
	}
	var taskHosts []DeployTaskHost
	if err := s.db.Where(taskIDWhereClause, taskID).Find(&taskHosts).Error; err != nil {
		return false, true, err
	}
	ids := make([]uint64, 0, len(taskHosts))
	for _, taskHost := range taskHosts {
		ids = append(ids, taskHost.HostID)
	}
	page, err := s.hostReader.GetByIDs(s.requestContext(), bizcap.HostIDsQuery{HostIDs: ids, DataScope: dataScope})
	if err != nil {
		return false, true, err
	}
	return page.Total > 0, true, nil
}

func requiresScopedTaskVisibility(dataScope *common.DataScopeReq) bool {
	if dataScope == nil || dataScope.IsAdmin {
		return false
	}
	mode := strings.TrimSpace(dataScope.Mode)
	return mode != "" && mode != common.DataScopeModeAll
}

func (s *DeployService) recomputeTaskStatus(taskID uint64, actor string) error {
	var finished DeployTask
	var settled bool
	err := s.fencedTransaction(taskID, func(tx *gorm.DB, state lockedDeployment) error {
		if err := s.recomputeTaskStatusTx(tx, state.task, actor); err != nil {
			return err
		}
		if err := tx.First(&finished, taskID).Error; err != nil {
			return err
		}
		settled = isTerminalTaskStatus(finished.Status) && finished.Status != state.task.Status
		return nil
	})
	if err == nil && settled {
		root := s.executionRoot
		if root == nil {
			root = s
		}
		root.recordTaskFinishMetrics(taskID, finished.Status)
	}
	return err
}

// terminalTaskStatus derives the task status implied by the host rows. An
// empty result means at least one host is still pending or running.
func terminalTaskStatus(hosts []DeployTaskHost) string {
	allDone := true
	hasFailed := false
	allSkipped := true
	for _, host := range hosts {
		if host.Status == TaskHostStatusPending || host.Status == TaskHostStatusRunning {
			allDone = false
		}
		if host.Status == TaskHostStatusFailed {
			hasFailed = true
		}
		if host.Status != TaskHostStatusSkipped {
			allSkipped = false
		}
	}
	if !allDone {
		return ""
	}
	status := TaskStatusSuccess
	if hasFailed {
		status = TaskStatusFailed
	}
	if allSkipped {
		status = TaskStatusCanceled
	}
	return status
}

// recordTaskFinishMetrics reports completion/failure metrics for a task that
// just reached a terminal status and triggers the configured auto-rollback.
func (s *DeployService) recordTaskFinishMetrics(taskID uint64, status string) {
	ctx, cancel := context.WithTimeout(s.requestContext(), s.ownershipTiming().operation)
	defer cancel()
	var task DeployTask
	if err := s.db.WithContext(ctx).First(&task, taskID).Error; err != nil {
		return
	}
	if task.StartedAt != nil && task.FinishedAt != nil {
		recordTaskComplete(&task, task.FinishedAt.Sub(*task.StartedAt))
	}
	if status != TaskStatusFailed {
		return
	}
	recordTaskFailure(&task, "execution_failed")
	if !task.RollbackEnabled || task.RollbackStrategy != RollbackStrategyAuto {
		return
	}
	if rollbackErr := s.TriggerAutoRollback(ctx, &task); rollbackErr != nil {
		s.appendTaskEvent(taskEventInput{taskID: taskID, eventType: "rollback.auto_trigger_failed", actor: "system", reason: rollbackErr.Error()})
		return
	}
	s.appendTaskEvent(taskEventInput{taskID: taskID, eventType: "rollback.auto_triggered", actor: "system"})
}

// hasActiveTaskAttempt reports whether a worker currently owns a non-expired
// attempt. A zero taskHostID checks every host under the task.
func (s *DeployService) hasActiveTaskAttempt(taskID, taskHostID uint64, _ time.Time) (bool, error) {
	ctx, cancel := context.WithTimeout(s.requestContext(), s.ownershipTiming().operation)
	defer cancel()
	db := s.db.WithContext(ctx).Table("biz_deploy_task_attempt AS a").Where("a.task_id = ? AND a.status = 'running' AND a.worker_id <> '' AND a.lease_expires_at > CURRENT_TIMESTAMP(6)", taskID).
		Where("NOT EXISTS (SELECT 1 FROM biz_deploy_task_attempt newer WHERE newer.task_host_id = a.task_host_id AND (newer.attempt_no > a.attempt_no OR (newer.attempt_no = a.attempt_no AND newer.id > a.id)))").
		Where("EXISTS (SELECT 1 FROM biz_deploy_task_host h JOIN biz_deploy_host_lease l ON l.host_id = h.host_id WHERE h.id = a.task_host_id AND h.task_id = a.task_id AND l.task_id = a.task_id AND l.owner = ? AND l.expires_at > CURRENT_TIMESTAMP(6))", deployHostLeaseOwner(taskID))
	if taskHostID > 0 {
		db = db.Where("a.task_host_id = ?", taskHostID)
	}
	var count int64
	err := db.Count(&count).Error
	if s.ownership != nil {
		s.ownership.fail(err)
	}
	return count > 0, err
}

func (s *DeployService) packageExists(name, version string, excludeID uint64) bool {
	var count int64
	db := s.scoped(s.db.Model(&DeployPackage{})).Where(nameAndVersionWhereClause, name, version)
	if excludeID > 0 {
		db = db.Where("id <> ?", excludeID)
	}
	_ = db.Count(&count).Error
	return count > 0
}

func validPackageStatus(status string) bool {
	return status == PackageStatusEnabled || status == PackageStatusDisabled
}

func (s *DeployService) isPackageReferenced(packageID uint64) (bool, error) {
	var count int64
	if err := s.scoped(s.db.Model(&DeployTask{})).Where("package_id = ?", packageID).Count(&count).Error; err != nil {
		return false, err
	}
	return count > 0, nil
}

func (s *DeployService) isTemplateReferenced(templateID uint64) (bool, error) {
	var count int64
	if err := s.scoped(s.db.Model(&DeployTask{})).Where(templateIDWhereClause, templateID).Count(&count).Error; err != nil {
		return false, err
	}
	return count > 0, nil
}

func updatePackageChangesExecutionDefinition(req UpdatePackageRequest) bool {
	return req.Name != nil || req.Version != nil || req.InstallCommand != nil ||
		req.UninstallCommand != nil || req.ExecutionMode != nil || req.TemplateCode != nil ||
		req.TemplateConfig != nil || req.SourceObjectKey != nil || req.SourceFileName != nil ||
		req.SourceURL != nil
}

func updateTemplateChangesExecutionDefinition(req UpdateTemplateRequest) bool {
	return req.Name != nil || req.Version != nil || req.ExecutionMode != nil ||
		req.DefaultAction != nil || req.PackageID != nil || req.TemplateCode != nil ||
		req.TemplateConfig != nil || req.ParameterSchema != nil || req.Steps != nil
}

func validExecutionMode(mode string) bool {
	return mode == ExecutionModeFixed || mode == ExecutionModeOrchestrated
}

func normalizeTaskAction(action string) string {
	switch strings.TrimSpace(action) {
	case "", TaskActionInstall:
		return TaskActionInstall
	case TaskActionUninstall:
		return TaskActionUninstall
	case TaskActionUpgrade:
		return TaskActionUpgrade
	case TaskActionReinstall:
		return TaskActionReinstall
	case TaskActionStart:
		return TaskActionStart
	case TaskActionHealth:
		return TaskActionHealth
	case TaskActionStop:
		return TaskActionStop
	case TaskActionRollback:
		return TaskActionRollback
	case TaskActionRetire:
		return TaskActionRetire
	default:
		return strings.TrimSpace(action)
	}
}

func validTaskAction(action string) bool {
	switch action {
	case TaskActionInstall, TaskActionUninstall, TaskActionUpgrade, TaskActionReinstall,
		TaskActionStart, TaskActionHealth, TaskActionStop, TaskActionRollback, TaskActionRetire:
		return true
	default:
		return false
	}
}

func hostStatusForAction(action string) string {
	switch normalizeTaskAction(action) {
	case TaskActionUninstall, TaskActionRetire:
		return "assigned"
	default:
		return "online"
	}
}

func hostStatusAllowedForAction(status, action string) bool {
	switch normalizeTaskAction(action) {
	case TaskActionUninstall, TaskActionUpgrade, TaskActionStart, TaskActionHealth, TaskActionStop, TaskActionRollback:
		return strings.TrimSpace(status) == "online"
	case TaskActionReinstall, TaskActionRetire:
		return strings.TrimSpace(status) == "assigned" || strings.TrimSpace(status) == "online"
	default:
		return strings.TrimSpace(status) == "assigned" || strings.TrimSpace(status) == "online"
	}
}

func validTargetType(targetType string) bool {
	return targetType == TargetTypeHost || targetType == TargetTypeGroup
}

// validExecutorType accepts only executors with a real dispatch path. Agent
// stays as a legacy constant for stored rows; it is rejected on create, update
// and start because no agent protocol is implemented.
func validExecutorType(executorType string) bool {
	return executorType == ExecutorTypeManual || executorType == ExecutorTypeSimulated || executorType == ExecutorTypeSSH
}

func deployHostLeaseOwner(taskID uint64) string {
	return fmt.Sprintf("task:%d", taskID)
}

func buildDeployTargetSnapshot(task *DeployTask, hosts []cmdbHostSnapshot, now time.Time) deployTargetSnapshot {
	snapshot := deployTargetSnapshot{
		TargetType: task.TargetType,
		ResolvedAt: now.Format(time.RFC3339),
		Hosts:      make([]deployTargetHostSnapshot, 0, len(hosts)),
	}
	for _, host := range hosts {
		snapshot.Hosts = append(snapshot.Hosts, deployTargetHostSnapshot{
			HostID:            host.ID,
			Hostname:          host.Hostname,
			IP:                host.IP,
			SSHPort:           host.SSHPort,
			OS:                host.OS,
			BusinessScopeID:   host.BusinessScopeID,
			BusinessScopeName: host.BusinessScopeName,
			DeptID:            host.DeptID,
			Status:            host.Status,
		})
	}
	return snapshot
}

func acquireHostLease(tx *gorm.DB, hostID, taskID uint64, owner string, _ time.Time) error {
	// Duplicate-safe insertion materializes the unique physical key before its
	// locking read; competing processes cannot both pass a check-then-create.
	now, err := databaseNow(tx)
	if err != nil {
		return err
	}
	tenantID := resolveTaskTenantID(tx, taskID)
	lease := DeployHostLease{TenantID: tenantID, HostID: hostID, TaskID: taskID, Owner: owner, ExpiresAt: now, CreatedAt: now, UpdatedAt: now}
	if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&lease).Error; err != nil {
		return err
	}
	var current DeployHostLease
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(hostIDWhereClause, hostID).First(&current).Error; err != nil {
		return err
	}
	now, err = databaseNow(tx)
	if err != nil {
		return err
	}
	if current.RemoteAttemptID != 0 {
		return errRemoteStateUnknown
	}
	if current.ExpiresAt.After(now) && (current.TaskID != taskID || current.Owner != owner) {
		return errors.New(errDeployTaskLeaseConflict)
	}
	return tx.Model(&DeployHostLease{}).Where(hostIDWhereClause, hostID).Updates(map[string]any{"tenant_id": tenantID, "task_id": taskID, "owner": owner, "expires_at": now.Add(defaultHostLeaseDuration), "updated_at": now}).Error
}

func releaseHostLease(db *gorm.DB, hostID uint64, owner string) error {
	if _, tx := db.Statement.ConnPool.(gorm.TxCommitter); !tx || db.Statement.Context.Value(deploymentTxKey{}) != true {
		return errors.New("deploy.lease.requiresSerializedTransaction")
	}
	return db.Where("host_id = ? AND owner = ? AND remote_attempt_id = 0", hostID, owner).Delete(&DeployHostLease{}).Error
}

func isTerminalTaskHostStatus(status string) bool {
	return status == TaskHostStatusSuccess || status == TaskHostStatusFailed || status == TaskHostStatusSkipped
}

func sameTaskHostReport(host DeployTaskHost, req MarkHostResultRequest, reportKey string) bool {
	if reportKey != "" {
		return reportKey == host.ReportKey
	}
	return req.Status == host.Status
}

type deploySSHRunner interface {
	RunScript(ctx context.Context, script string) (stdout string, stderr string, err error)
	Close() error
}

type deploySSHClient struct {
	client *ssh.Client
}

func (c *deploySSHClient) RunScript(ctx context.Context, script string) (string, string, error) {
	if err := ctx.Err(); err != nil {
		return "", "", err
	}
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	done := make(chan error, 1)
	// Only the session goroutine writes this flag. Read it after joining.
	var commandRequested bool
	joined := make(chan struct{})
	go func() {
		defer close(joined)
		defer func() {
			if r := recover(); r != nil {
				slog.Error("ssh session goroutine panic recovered",
					"panic", r,
					"stack", string(debug.Stack()),
				)
				done <- fmt.Errorf("ssh session panic: %v", r)
			}
		}()
		session, err := c.client.NewSession()
		if err != nil {
			done <- err
			return
		}
		defer func() { _ = session.Close() }()
		session.Stdout = &stdout
		session.Stderr = &stderr
		session.Stdin = strings.NewReader(script)
		if err := ctx.Err(); err != nil {
			done <- err
			return
		}
		commandRequested = true
		done <- session.Run("/bin/bash -se")
	}()
	var err error
	select {
	case err = <-done:
	case <-ctx.Done():
		// Each runner owns one host connection. Closing it also unblocks a
		// pending channel-open request; session.Close alone cannot do that.
		_ = c.client.Close()
		err = <-done
		if err != nil {
			var exit *ssh.ExitError
			if !errors.As(err, &exit) {
				err = ctx.Err()
			}
		}
	}
	<-joined
	var exit *ssh.ExitError
	if commandRequested && err != nil && !errors.As(err, &exit) {
		err = errors.Join(errRemoteStateUnknown, err)
	}
	// Run waits for its stdout/stderr copy goroutines. Join it before reading
	// the buffers, including when cancellation closes the connection.
	return stdout.String(), stderr.String(), err
}

func runDeployScript(ctx context.Context, runner deploySSHRunner, script string) (string, string, error) {
	if err := ctx.Err(); err != nil {
		return "", "", err
	}
	return runner.RunScript(ctx, script)
}

func (c *deploySSHClient) Close() error {
	return c.client.Close()
}

func deployHostKeyCallback(expectedFingerprint string) ssh.HostKeyCallback {
	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		if strings.TrimSpace(ssh.FingerprintSHA256(key)) != strings.TrimSpace(expectedFingerprint) {
			return errors.New(errDeployTaskSSHHostKeyMismatch)
		}
		return nil
	}
}

func deployAutoPinHostKeyCallback(captured *string) ssh.HostKeyCallback {
	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		observed := strings.TrimSpace(ssh.FingerprintSHA256(key))
		if observed == "" {
			return errors.New(errDeployTaskSSHHostKeyRequired)
		}
		if captured != nil {
			*captured = observed
		}
		return nil
	}
}

type deployPinnedSSHClient struct {
	*deploySSHClient
	pinnedFingerprint string
}

func newDeploySSHRunner(ctx context.Context, host cmdbHostSnapshot, req StartTaskRequest) (deploySSHRunner, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	var capturedFingerprint string
	hostKeyCallback, err := buildDeploySSHHostKeyCallback(host, req, &capturedFingerprint)
	if err != nil {
		return nil, err
	}
	config, err := buildDeploySSHClientConfig(req, hostKeyCallback)
	if err != nil {
		return nil, err
	}
	port := host.SSHPort
	if port == 0 {
		port = 22
	}
	addr := net.JoinHostPort(host.IP, fmt.Sprint(port))
	connectCtx, cancel := context.WithTimeout(ctx, config.Timeout)
	defer cancel()
	runner, err := dialDeploySSHRunner(connectCtx, addr, config, capturedFingerprint)
	if err == nil {
		return runner, nil
	}
	if ctxErr := ctx.Err(); ctxErr != nil {
		return nil, ctxErr
	}
	if strings.Contains(strings.TrimSpace(err.Error()), errDeployTaskSSHHostKeyMismatch) {
		return nil, errors.New(errDeployTaskSSHHostKeyMismatch)
	}
	return nil, errors.New(errDeployTaskSSHConnectFailed)
}

func buildDeploySSHHostKeyCallback(host cmdbHostSnapshot, req StartTaskRequest, capturedFingerprint *string) (ssh.HostKeyCallback, error) {
	fingerprint := strings.TrimSpace(req.HostFingerprint)
	pinned := strings.TrimSpace(host.SSHHostFingerprint)
	switch fingerprint {
	case deployPinnedPerHostSentinel:
		if pinned == "" {
			return nil, errors.New(errDeployTaskSSHHostKeyRequired)
		}
		return deployHostKeyCallback(pinned), nil
	case deployAutoPinHostKeySentinel:
		if pinned != "" {
			return deployHostKeyCallback(pinned), nil
		}
		if req.AutoPinHostKey {
			return deployAutoPinHostKeyCallback(capturedFingerprint), nil
		}
		return nil, errors.New(errDeployTaskSSHHostKeyRequired)
	default:
		if fingerprint == "" {
			return nil, errors.New(errDeployTaskSSHHostKeyRequired)
		}
		return deployHostKeyCallback(fingerprint), nil
	}
}

func buildDeploySSHClientConfig(req StartTaskRequest, hostKeyCallback ssh.HostKeyCallback) (*ssh.ClientConfig, error) {
	user := strings.TrimSpace(req.SSHUser)
	if user == "" {
		return nil, errors.New(errDeployTaskSSHUserRequired)
	}
	config := &ssh.ClientConfig{
		User:            user,
		HostKeyCallback: hostKeyCallback,
		Timeout:         10 * time.Second,
	}
	if strings.TrimSpace(req.AuthMode) == "private_key" {
		signer, err := ssh.ParsePrivateKey([]byte(req.SSHPrivateKey))
		if err != nil {
			return nil, errors.New(errDeployTaskSSHAuthFailed)
		}
		config.Auth = []ssh.AuthMethod{ssh.PublicKeys(signer)}
		return config, nil
	}
	if strings.TrimSpace(req.SSHPassword) == "" {
		return nil, errors.New(errDeployTaskSSHPasswordRequired)
	}
	config.Auth = []ssh.AuthMethod{ssh.Password(req.SSHPassword)}
	return config, nil
}

func dialDeploySSHRunner(connectCtx context.Context, addr string, config *ssh.ClientConfig, capturedFingerprint string) (deploySSHRunner, error) {
	connection, err := (&net.Dialer{}).DialContext(connectCtx, "tcp", addr)
	if err != nil {
		return nil, err
	}
	// ssh.NewClientConn has no context parameter. Bound handshake I/O with
	// the same host context and existing ten-second connection budget.
	cancelJoined := make(chan struct{})
	stopCancel := context.AfterFunc(connectCtx, func() { defer close(cancelJoined); _ = connection.Close() })
	sshConnection, channels, requests, handshakeErr := ssh.NewClientConn(connection, addr, config)
	err = handshakeErr
	if !stopCancel() {
		<-cancelJoined
		err = connectCtx.Err()
	}
	if err != nil {
		_ = connection.Close()
		return nil, err
	}
	baseClient := &deploySSHClient{client: ssh.NewClient(sshConnection, channels, requests)}
	if capturedFingerprint != "" {
		return &deployPinnedSSHClient{deploySSHClient: baseClient, pinnedFingerprint: capturedFingerprint}, nil
	}
	return baseClient, nil
}

func parseUint64JSON(raw datatypes.JSON) []uint64 {
	var ids []uint64
	_ = json.Unmarshal(raw, &ids)
	return common.NormalizeUint64IDs(ids)
}

type deployInstalledComponent struct {
	Name           string `json:"name"`
	Version        string `json:"version"`
	DeployedAt     string `json:"deployedAt,omitempty"`
	DeployTaskID   uint64 `json:"deployTaskId,omitempty"`
	DeployTaskName string `json:"deployTaskName,omitempty"`
	ExecutorType   string `json:"executorType,omitempty"`
}

func (s *DeployService) executeSSHTask(task DeployTask, hosts []cmdbHostSnapshot, req StartTaskRequest, actor string) error {
	if err := validateRetireRemoteIntent(task); err != nil {
		return err
	}
	if _, err := s.resolveTaskExecutionPlan(task); err != nil {
		return mapDeployTaskExecutionPlanError(err)
	}
	worker := fmt.Sprintf("deploy-inline:%d", time.Now().UnixNano())
	for _, target := range hosts {
		var host DeployTaskHost
		if err := s.db.Where("task_id = ? AND host_id = ?", task.ID, target.ID).First(&host).Error; err != nil {
			return err
		}
		failed, err := s.runOwnedHost(context.Background(), task, host, req, actor, worker, false)
		if err != nil {
			return err
		}
		if failed && !taskContinueOnHostFailure(task) {
			if err := s.db.First(&host, host.ID).Error; err != nil {
				return err
			}
			if strings.TrimSpace(host.ErrorMessage) != "" {
				return errors.New(host.ErrorMessage)
			}
			return errors.New("business.deploy.task.hostFailed")
		}
	}
	return nil
}

// taskHostExecution accumulates stdout/stderr sections, the component summary,
// and the first unrecoverable execution error for a single target host.
type taskHostExecution struct {
	stdoutSections []string
	stderrSections []string
	summary        deployExecutionSummary
	executionErr   error
}

func (e *taskHostExecution) recordOutput(step deployExecutionStep, phase, stdout, stderr string) {
	if strings.TrimSpace(stdout) != "" {
		e.stdoutSections = append(e.stdoutSections, decorateStepPhaseOutput(step, phase, stdout))
	}
	if strings.TrimSpace(stderr) != "" {
		e.stderrSections = append(e.stderrSections, decorateStepPhaseOutput(step, phase, stderr))
	}
}

func (e *taskHostExecution) recordComponent(step deployExecutionStep, task DeployTask) {
	if normalizeTaskAction(task.Action) == TaskActionRetire || normalizeTaskAction(step.Action) == TaskActionRetire {
		return
	}
	if step.Package.ID == 0 {
		return
	}
	if normalizeTaskAction(step.Action) == TaskActionUninstall {
		e.summary.RemovedComponentNames = append(e.summary.RemovedComponentNames, step.Package.Name)
		return
	}
	e.summary.InstalledComponents = append(e.summary.InstalledComponents, cmdb.InstalledComponentUpsert{
		Name:           step.Package.Name,
		Version:        step.Package.Version,
		DeployedAt:     time.Now(),
		DeployTaskID:   task.ID,
		DeployTaskName: task.Name,
		ExecutorType:   task.ExecutorType,
	})
}

// executeTaskHost executes the full plan against one target host and persists
// the host result, returning a fatal error only when result persistence fails.
func (s *DeployService) executeTaskHostContext(ctx context.Context, task DeployTask, target cmdbHostSnapshot, taskHost TaskHostResponse, req StartTaskRequest, actor string) error {
	if err := validateRetireRemoteIntent(task); err != nil {
		return err
	}
	if s.ownership == nil {
		return errExecutionOwnership
	}
	if err := s.validateExecutionHosts(ctx, &task, []uint64{taskHost.HostID}, nil); err != nil {
		if recordErr := s.markSSHConnectFailure(task, taskHost, err, target.IP, actor); recordErr != nil {
			return recordErr
		}
		return err
	}
	if s.executor == nil {
		s.executor = &sshDeployExecutor{service: s}
	}
	if err := s.ownership.check(); err != nil {
		return err
	}
	return s.executor.ExecuteHost(ctx, DeployExecutionHostRequest{Task: task, TaskHost: taskHost, Credential: req, Actor: actor, ownership: s.ownership})
}

type sshStepProvider struct {
	service   *DeployService
	task      DeployTask
	target    cmdbHostSnapshot
	taskHost  TaskHostResponse
	runner    deploySSHRunner
	execution *taskHostExecution
	steps     map[string]deployExecutionStep
}

func (p *sshStepProvider) Type() string { return ExecutorTypeSSH }

func (p *sshStepProvider) Validate(_ context.Context, plan executorprovider.ExecutionPlan) error {
	if strings.TrimSpace(plan.TargetIP) == "" || len(plan.Steps) == 0 {
		return errors.New(errDeployTaskSnapshotMissing)
	}
	return nil
}

func (p *sshStepProvider) ExecuteStep(ctx context.Context, req executorprovider.StepRequest, logWriter executorprovider.LogWriter) executorprovider.StepResult {
	step, exists := p.steps[req.StepKey]
	if !exists {
		return executorprovider.StepResult{Status: StepStatusFailed, ErrorMessage: errDeployTaskSnapshotMissing}
	}
	checkpoint, err := p.service.loadTaskStep(p.task.ID, p.taskHost.ID, req.StepKey)
	if err != nil {
		return executorprovider.StepResult{Status: StepStatusFailed, ErrorMessage: err.Error()}
	}
	if checkpoint.Status == StepStatusSuccess || checkpoint.Status == StepStatusSkipped {
		return executorprovider.StepResult{Status: checkpoint.Status, Changed: checkpoint.Changed}
	}
	if err := p.service.updateTaskStepStatus(&checkpoint, StepStatusRunning, "", ""); err != nil {
		return executorprovider.StepResult{Status: StepStatusFailed, ErrorMessage: err.Error()}
	}
	p.service.appendTaskEvent(taskEventInput{taskID: p.task.ID, taskHostID: p.taskHost.ID, taskStepID: checkpoint.ID, eventType: "step.running", fromStatus: checkpoint.Status, toStatus: StepStatusRunning, actor: req.Actor})

	stdoutStart := len(p.execution.stdoutSections)
	stderrStart := len(p.execution.stderrSections)
	previousExecutionErr := p.execution.executionErr
	stop, changed := p.service.executeTaskStep(ctx, taskStepHostRun{task: p.task, target: p.target, taskHost: p.taskHost, runner: p.runner, execution: p.execution}, step)
	writeNewExecutionLogs(logWriter, req, p.execution, stdoutStart, stderrStart)
	if !stop {
		checkpoint.Changed = changed
		if err := p.service.updateTaskStepStatus(&checkpoint, StepStatusSuccess, "", ""); err != nil {
			return executorprovider.StepResult{Status: StepStatusFailed, ErrorMessage: err.Error()}
		}
		p.service.appendTaskEvent(taskEventInput{taskID: p.task.ID, taskHostID: p.taskHost.ID, taskStepID: checkpoint.ID, eventType: "step.success", fromStatus: StepStatusRunning, toStatus: StepStatusSuccess, actor: req.Actor})
		return executorprovider.StepResult{Status: StepStatusSuccess, Changed: changed}
	}

	if p.service.taskExecutionSuspended(p.task.ID) {
		p.execution.executionErr = previousExecutionErr
		_ = p.service.updateTaskStepStatus(&checkpoint, StepStatusPending, "", "")
		return executorprovider.StepResult{Status: StepStatusCanceled}
	}
	status := StepStatusFailed
	if p.service.taskCanceled(p.task.ID) || errors.Is(ctx.Err(), context.Canceled) {
		status = StepStatusCanceled
	}
	errorMessage := combineTaskExecutionErrors(p.execution.executionErr, nil)
	errorMessage = redactDeploySecrets(errorMessage, p.service.renderSecrets(p.task.ID))
	if err := p.service.updateTaskStepStatus(&checkpoint, status, "", errorMessage); err != nil {
		return executorprovider.StepResult{Status: StepStatusFailed, ErrorMessage: err.Error()}
	}
	p.service.appendTaskEvent(taskEventInput{taskID: p.task.ID, taskHostID: p.taskHost.ID, taskStepID: checkpoint.ID, eventType: "step." + status, fromStatus: StepStatusRunning, toStatus: status, actor: req.Actor, reason: truncateDeployLog(errorMessage, 256)})
	return executorprovider.StepResult{Status: status, ErrorMessage: errorMessage}
}

func (p *sshStepProvider) Cancel(_ context.Context, handle executorprovider.ExecutionHandle) error {
	if handle.CancelFunc != nil {
		handle.CancelFunc()
	}
	return nil
}

func writeNewExecutionLogs(logWriter executorprovider.LogWriter, req executorprovider.StepRequest, execution *taskHostExecution, stdoutStart, stderrStart int) {
	if logWriter == nil {
		return
	}
	if stdoutStart < len(execution.stdoutSections) {
		logWriter.WriteLog(req.TaskID, req.TaskHostID, req.StepKey, "stdout", strings.Join(execution.stdoutSections[stdoutStart:], "\n"))
	}
	if stderrStart < len(execution.stderrSections) {
		logWriter.WriteLog(req.TaskID, req.TaskHostID, req.StepKey, "stderr", strings.Join(execution.stderrSections[stderrStart:], "\n"))
	}
}

func (s *DeployService) loadTaskStep(taskID, taskHostID uint64, stepKey string) (DeployTaskStep, error) {
	if s.ownership != nil && (taskID != s.ownership.taskID || taskHostID != s.ownership.taskHostID) {
		s.ownership.fail(errExecutionOwnership)
		return DeployTaskStep{}, errExecutionOwnership
	}
	var checkpoint DeployTaskStep
	ctx, cancel := context.WithTimeout(s.requestContext(), s.ownershipTiming().operation)
	defer cancel()
	err := s.db.WithContext(ctx).Where("task_id = ? AND task_host_id = ? AND step_key = ?", taskID, taskHostID, stepKey).First(&checkpoint).Error
	if s.ownership != nil {
		s.ownership.fail(err)
	}
	return checkpoint, err
}

func (s *DeployService) updateTaskStepStatus(checkpoint *DeployTaskStep, status, errorCode, errorMessage string) error {
	now := time.Now()
	updates := map[string]any{"status": status, "error_code": errorCode, "error_message": truncateDeployLog(errorMessage, 1024), "changed": checkpoint.Changed, "updated_at": now, "state_version": gorm.Expr("state_version + 1")}
	switch status {
	case StepStatusRunning:
		updates["started_at"] = &now
		updates["finished_at"] = nil
		updates["attempt_no"] = gorm.Expr("attempt_no + 1")
	case StepStatusSuccess, StepStatusFailed, StepStatusSkipped, StepStatusCanceled:
		updates["finished_at"] = &now
	}
	err := s.fencedTransaction(checkpoint.TaskID, func(tx *gorm.DB, _ lockedDeployment) error {
		if err := s.requireHostWriter(tx, checkpoint.TaskID, checkpoint.TaskHostID); err != nil {
			return err
		}
		var current DeployTaskStep
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&current, checkpoint.ID).Error; err != nil {
			return err
		}
		if current.TaskID != checkpoint.TaskID || current.TaskHostID != checkpoint.TaskHostID || (s.ownership != nil && current.TaskHostID != s.ownership.taskHostID) {
			return errExecutionOwnership
		}
		if err := tx.Model(&DeployTaskStep{}).Where(idWhereClause, checkpoint.ID).Updates(updates).Error; err != nil {
			return err
		}
		if err := tx.First(&current, checkpoint.ID).Error; err != nil {
			return err
		}
		return appendStepCheckpointHistory(tx, current)
	})
	if err == nil {
		// 更新内存中的 checkpoint 状态以供 metrics 使用
		checkpoint.Status = status
		// 记录步骤结果 metrics
		recordStepResult(checkpoint)
	}
	return err
}

func (s *DeployService) executeOrchestratedSSHHost(ctx context.Context, task DeployTask, target cmdbHostSnapshot, taskHost TaskHostResponse, req StartTaskRequest, actor string) error {
	if err := validateRetireRemoteIntent(task); err != nil {
		return err
	}
	if s.ownership == nil {
		return errExecutionOwnership
	}
	if err := s.validateExecutionHosts(ctx, &task, []uint64{taskHost.HostID}, nil); err != nil {
		return s.markSSHConnectFailure(task, taskHost, err, target.IP, actor)
	}
	steps, err := s.resolveTaskExecutionPlan(task)
	if err != nil {
		return mapDeployTaskExecutionPlanError(err)
	}
	if err := s.assertCommandOwnership(); err != nil {
		return err
	}
	runner, runnerErr := s.openHostSSHRunner(ctx, target, req)
	if runnerErr != nil {
		return s.markSSHConnectFailure(task, taskHost, runnerErr, target.IP, actor)
	}
	defer func() { _ = runner.Close() }()
	runner = &executionScopeSSHRunner{deploySSHRunner: runner, service: s, task: task, hostID: taskHost.HostID}
	execution := &taskHostExecution{stdoutSections: make([]string, 0, len(steps)), stderrSections: make([]string, 0, len(steps)), summary: deployExecutionSummary{InstalledComponents: make([]cmdb.InstalledComponentUpsert, 0, len(steps)), RemovedComponentNames: make([]string, 0, len(steps))}}
	_ = s.appendTaskHostTrace(task.ID, taskHost.ID, []map[string]any{{"at": time.Now().Format(time.RFC3339), "phase": "connect", "message": "SSH connected"}})
	provider := &sshStepProvider{service: s, task: task, target: target, taskHost: taskHost, runner: runner, execution: execution, steps: make(map[string]deployExecutionStep, len(steps))}
	plan := executorprovider.ExecutionPlan{TaskID: task.ID, TaskHostID: taskHost.ID, TaskName: task.Name, Action: task.Action, ExecutorType: ExecutorTypeSSH, TargetIP: target.IP, TargetPort: target.SSHPort, TargetOS: target.OS, MaxParallelSteps: 1, Actor: actor}
	if err := s.registerOrchestrationSteps(steps, provider, &plan, task.ID, taskHost.ID); err != nil {
		_ = runner.Close()
		return err
	}
	registry := executorprovider.NewRegistry()
	registry.Register(provider)
	result := deployorchestrator.New(registry).RunHostSteps(ctx, plan, s)
	if err := s.persistSkippedTaskSteps(task, taskHost, result, actor); err != nil {
		_ = runner.Close()
		return err
	}
	if result.Status == deployorchestrator.StatusCanceled && s.ownership != nil {
		return context.Cause(ctx)
	}
	applyOrchestrationOutcome(ctx, result, execution)
	return s.finalizeTaskHostExecution(task, taskHost, runner, execution, target.IP, actor)
}

// markSSHConnectFailure records a host result for an SSH runner that never came
// up; a nil error means the host row was marked as failed.
func (s *DeployService) markSSHConnectFailure(task DeployTask, taskHost TaskHostResponse, runnerErr error, ip, actor string) error {
	// A command that interrupts connection setup follows the same pause/cancel
	// handling as an interrupted step; it is not a remote host failure.
	if errors.Is(runnerErr, context.Canceled) {
		if s.taskExecutionSuspended(task.ID) {
			return s.pauseTaskAfterSuspend(task, actor)
		}
		if s.taskCancellationRequested(task.ID) {
			return nil
		}
	}
	_, err := s.MarkHostResult(taskHost.ID, MarkHostResultRequest{
		Status:       TaskHostStatusFailed,
		ErrorMessage: runnerErr.Error(),
		ExecutorID:   fmt.Sprintf("ssh:%s", ip),
	}, actor, nil)
	return err
}

// registerOrchestrationSteps seeds the provider step index and the orchestrator
// plan with the checkpoint status of every plan step.
func (s *DeployService) registerOrchestrationSteps(steps []deployExecutionStep, provider *sshStepProvider, plan *executorprovider.ExecutionPlan, taskID, taskHostID uint64) error {
	for index, step := range steps {
		stepKey := step.StepCode
		if stepKey == "" {
			stepKey = fmt.Sprintf("step-%d", index+1)
			step.StepCode = stepKey
		}
		provider.steps[stepKey] = step
		checkpoint, loadErr := s.loadTaskStep(taskID, taskHostID, stepKey)
		if loadErr != nil {
			return loadErr
		}
		plan.Steps = append(plan.Steps, executorprovider.StepPlan{StepKey: stepKey, StepName: step.StepName, StepType: step.StepType, Action: step.Action, ContinueOnHostFailure: step.ContinueOnHostFailure, PackageName: step.Package.Name, PackageVersion: step.Package.Version, TemplateParams: step.TemplateParams, Dependencies: step.Dependencies, Condition: conditionType(step.Condition), ConditionParams: step.Condition, FailurePolicy: step.FailurePolicy, InitialStatus: checkpoint.Status})
	}
	return nil
}

// interruptOrchestratedHost reports whether a canceled orchestration result was
// caused by a pause or a cancel request; in that case the returned error is the
// caller's return value and the SSH runner is already closed.
func (s *DeployService) interruptOrchestratedHost(task DeployTask, result deployorchestrator.HostExecution, runner deploySSHRunner, actor string) (bool, error) {
	if result.Status != deployorchestrator.StatusCanceled {
		return false, nil
	}
	if s.taskExecutionSuspended(task.ID) {
		_ = runner.Close()
		return true, s.pauseTaskAfterSuspend(task, actor)
	}
	if s.taskCancellationRequested(task.ID) {
		_ = runner.Close()
		return true, nil
	}
	return false, nil
}

// pauseTaskAfterSuspend moves a task from pause-requested to paused.
func (s *DeployService) pauseTaskAfterSuspend(task DeployTask, actor string) error {
	if s.ownership != nil {
		return nil
	}
	return s.recomputeTaskStatus(task.ID, actor)
}

// applyOrchestrationOutcome records the error implied by a failed or canceled
// orchestration result when the step itself reported none.
func applyOrchestrationOutcome(ctx context.Context, result deployorchestrator.HostExecution, execution *taskHostExecution) {
	if result.Status == deployorchestrator.StatusFailed && execution.executionErr == nil {
		execution.executionErr = orchestrationExecutionError(result)
	}
	if result.Status != deployorchestrator.StatusCanceled || execution.executionErr != nil {
		return
	}
	if ctxErr := ctx.Err(); ctxErr != nil {
		execution.executionErr = ctxErr
		return
	}
	execution.executionErr = context.Canceled
}

func (s *DeployService) persistSkippedTaskSteps(task DeployTask, taskHost TaskHostResponse, result deployorchestrator.HostExecution, actor string) error {
	for _, step := range result.Steps {
		if step.Status != StepStatusSkipped {
			continue
		}
		checkpoint, err := s.loadTaskStep(task.ID, taskHost.ID, step.StepKey)
		if err != nil {
			return err
		}
		if checkpoint.Status == StepStatusSkipped {
			continue
		}
		if err := s.updateTaskStepStatus(&checkpoint, StepStatusSkipped, "", ""); err != nil {
			return err
		}
		s.appendTaskEvent(taskEventInput{taskID: task.ID, taskHostID: taskHost.ID, taskStepID: checkpoint.ID, eventType: "step.skipped", fromStatus: checkpoint.Status, toStatus: StepStatusSkipped, actor: actor, reason: "condition evaluated false"})
	}
	return nil
}

func orchestrationExecutionError(result deployorchestrator.HostExecution) error {
	for _, step := range result.Steps {
		if step.Status == deployorchestrator.StatusFailed && strings.TrimSpace(step.Error) != "" {
			return errors.New(step.Error)
		}
	}
	return errors.New("business.deploy.task.orchestrationFailed")
}

func conditionType(condition map[string]any) string {
	conditionType, _ := condition["type"].(string)
	return strings.TrimSpace(conditionType)
}

func (s *DeployService) executeSSHHost(ctx context.Context, task DeployTask, target cmdbHostSnapshot, taskHost TaskHostResponse, req StartTaskRequest, actor string) error {
	if err := validateRetireRemoteIntent(task); err != nil {
		return err
	}
	if s.ownership == nil {
		return errExecutionOwnership
	}
	if err := s.validateExecutionHosts(ctx, &task, []uint64{taskHost.HostID}, nil); err != nil {
		return s.markSSHConnectFailure(task, taskHost, err, target.IP, actor)
	}
	plan, err := s.resolveTaskExecutionPlan(task)
	if err != nil {
		return mapDeployTaskExecutionPlanError(err)
	}
	if err := s.assertCommandOwnership(); err != nil {
		return err
	}
	runner, runnerErr := s.openHostSSHRunner(ctx, target, req)
	if runnerErr != nil {
		return s.markSSHConnectFailure(task, taskHost, runnerErr, target.IP, actor)
	}
	defer func() { _ = runner.Close() }()
	runner = &executionScopeSSHRunner{deploySSHRunner: runner, service: s, task: task, hostID: taskHost.HostID}

	_ = s.appendTaskHostTrace(task.ID, taskHost.ID, []map[string]any{
		{"at": time.Now().Format(time.RFC3339), "phase": "connect", "message": "SSH connected"},
	})
	execution := &taskHostExecution{
		stdoutSections: make([]string, 0, len(plan)),
		stderrSections: make([]string, 0, len(plan)),
		summary: deployExecutionSummary{
			InstalledComponents:   make([]cmdb.InstalledComponentUpsert, 0, len(plan)),
			RemovedComponentNames: make([]string, 0, len(plan)),
		},
	}
	run := taskStepHostRun{task: task, target: target, taskHost: taskHost, runner: runner, execution: execution}
	for _, step := range plan {
		if stop, _ := s.executeTaskStep(ctx, run, step); stop {
			break
		}
	}
	return s.finalizeTaskHostExecution(task, taskHost, runner, execution, target.IP, actor)
}

// taskStepHostRun carries the host-scoped state shared by every plan step of a
// single host run.
type taskStepHostRun struct {
	task      DeployTask
	target    cmdbHostSnapshot
	taskHost  TaskHostResponse
	runner    deploySSHRunner
	execution *taskHostExecution
}

// executeTaskStep runs a single plan step and records its trace. It returns
// true when the host loop must stop on an unrecoverable failure.
func (s *DeployService) executeTaskStep(ctx context.Context, run taskStepHostRun, step deployExecutionStep) (bool, bool) {
	task, target := run.task, run.target
	taskHost, runner, execution := run.taskHost, run.runner, run.execution
	if normalizeTaskAction(task.Action) == TaskActionRetire || normalizeTaskAction(step.Action) == TaskActionRetire {
		execution.executionErr = errors.New(errDeployTaskTemplateInvalid)
		return true, false
	}
	stepLabel := buildDeployStepLabel(step)
	var script string
	var probeCommand string
	if isComponentType(step.StepType) {
		plan, err := s.resolveComponentPlan(step, task, target)
		if err != nil {
			execution.executionErr = mapDeployTaskExecutionPlanError(err)
			s.appendStepTrace(task, taskHost, step, "render_failed", err.Error())
			return true, false
		}
		if normalizeTaskAction(step.Action) == TaskActionUninstall {
			script = plan.UninstallScript
			probeCommand = plan.UninstallHealthCheckCommand
		} else {
			script = plan.InstallScript
			probeCommand = plan.HealthCheckCommand
		}
		if strings.TrimSpace(probeCommand) != "" {
			s.appendStepTrace(task, taskHost, step, "healthcheck", fmt.Sprintf("%s healthcheck started", stepLabel))
			stdout, stderr, probeErr := runDeployScript(ctx, runner, probeCommand)
			execution.recordOutput(step, "healthcheck", stdout, stderr)
			if probeErr == nil {
				// Already in the desired state → idempotent ok, no change.
				s.appendStepTrace(task, taskHost, step, "step_unchanged", fmt.Sprintf("%s already in desired state", stepLabel))
				execution.recordComponent(step, task)
				return false, false
			}
		}
	} else {
		rendered, renderErr := s.renderExecutionStepScript(step, task, target)
		if renderErr != nil {
			execution.executionErr = mapDeployTaskExecutionPlanError(renderErr)
			s.appendStepTrace(task, taskHost, step, "render_failed", renderErr.Error())
			return true, false
		}
		script = rendered
	}
	s.appendStepTrace(task, taskHost, step, "step_start", fmt.Sprintf("%s started", stepLabel))
	if s.runTaskStepCheck(ctx, run, step, taskStepCheckConfig{configKey: "precheckCommand", phase: "precheck", stepLabel: stepLabel}) {
		return true, false
	}
	s.appendStepTrace(task, taskHost, step, "script", fmt.Sprintf("%s script rendered", stepLabel))
	stdout, stderr, execErr := runDeployScript(ctx, runner, script)
	execution.recordOutput(step, "script", stdout, stderr)
	if execErr != nil {
		execution.executionErr = execErr
		s.appendStepTrace(task, taskHost, step, "step_failed", execErr.Error())
		return true, false
	}
	if s.runTaskStepCheck(ctx, run, step, taskStepCheckConfig{configKey: "postcheckCommand", phase: "postcheck", stepLabel: stepLabel}) {
		return true, false
	}
	s.appendStepTrace(task, taskHost, step, "step_success", fmt.Sprintf("%s completed", stepLabel))
	execution.recordComponent(step, task)
	return false, true
}

// taskStepCheckConfig bundles the per-check rendering parameters shared by the
// precheck and postcheck passes of a host step.
type taskStepCheckConfig struct {
	configKey string
	phase     string
	stepLabel string
}

// runTaskStepCheck renders and runs an optional precheck/postcheck snippet,
// returning true when the host loop must stop.
func (s *DeployService) runTaskStepCheck(ctx context.Context, run taskStepHostRun, step deployExecutionStep, check taskStepCheckConfig) bool {
	task, taskHost, execution := run.task, run.taskHost, run.execution
	if normalizeTaskAction(task.Action) == TaskActionRetire || normalizeTaskAction(step.Action) == TaskActionRetire {
		execution.executionErr = errors.New(errDeployTaskTemplateInvalid)
		return true
	}
	script, hasCheck, checkErr := renderDeployCheckSnippet(step, task, run.target, check.configKey)
	if checkErr != nil {
		execution.executionErr = mapDeployTaskExecutionPlanError(checkErr)
		s.appendStepTrace(task, taskHost, step, check.phase+"_render_failed", checkErr.Error())
		return true
	}
	if !hasCheck {
		return false
	}
	s.appendStepTrace(task, taskHost, step, check.phase, fmt.Sprintf("%s %s started", check.stepLabel, check.phase))
	stdout, stderr, execErr := runDeployScript(ctx, run.runner, script)
	execution.recordOutput(step, check.phase, stdout, stderr)
	if execErr != nil {
		execution.executionErr = fmt.Errorf("%s %s failed: %w", check.stepLabel, check.phase, execErr)
		s.appendStepTrace(task, taskHost, step, "step_failed", execution.executionErr.Error())
		return true
	}
	return false
}

// appendStepTrace records a per-step task-host trace entry with a common shape.
func (s *DeployService) appendStepTrace(task DeployTask, taskHost TaskHostResponse, step deployExecutionStep, phase, message string) {
	_ = s.appendTaskHostTrace(task.ID, taskHost.ID, []map[string]any{
		{
			"at":          time.Now().Format(time.RFC3339),
			"phase":       phase,
			"stepCode":    step.StepCode,
			"stepName":    step.StepName,
			"stepType":    step.StepType,
			"action":      step.Action,
			"packageName": step.Package.Name,
			"message":     message,
		},
	})
}

// finalizeTaskHostExecution closes the runner and persists the host result.
func (s *DeployService) finalizeTaskHostExecution(task DeployTask, taskHost TaskHostResponse, runner deploySSHRunner, execution *taskHostExecution, hostIP, actor string) error {
	closeErr := runner.Close()
	combinedStdout := strings.TrimSpace(strings.Join(execution.stdoutSections, "\n\n"))
	combinedStderr := strings.TrimSpace(strings.Join(execution.stderrSections, "\n\n"))
	// FZ-02: central redaction — output and error text never contain secret
	// material from the task secret store or the resolved SSH credential.
	secrets := s.renderSecrets(task.ID)
	combinedStdout = redactDeploySecrets(combinedStdout, secrets)
	combinedStderr = redactDeploySecrets(combinedStderr, secrets)
	errorMessage := redactDeploySecrets(combineTaskExecutionErrors(execution.executionErr, closeErr), secrets)
	if errorMessage != "" {
		if _, err := s.markHostResultWithSummary(taskHost.ID, MarkHostResultRequest{
			Status:       TaskHostStatusFailed,
			Stdout:       combinedStdout,
			Stderr:       combinedStderr,
			ErrorMessage: errorMessage,
			ExecutorID:   fmt.Sprintf("ssh:%s", hostIP),
		}, actor, nil, deployExecutionSummary{}); err != nil {
			return err
		}
		_ = s.appendTaskHostTrace(task.ID, taskHost.ID, []map[string]any{
			{"at": time.Now().Format(time.RFC3339), "phase": "failed", "message": errorMessage},
		})
		return nil
	}
	if _, err := s.markHostResultWithSummary(taskHost.ID, MarkHostResultRequest{
		Status:     TaskHostStatusSuccess,
		Stdout:     combinedStdout,
		Stderr:     combinedStderr,
		ExecutorID: fmt.Sprintf("ssh:%s", hostIP),
	}, actor, nil, execution.summary); err != nil {
		return err
	}
	_ = s.appendTaskHostTrace(task.ID, taskHost.ID, []map[string]any{
		{"at": time.Now().Format(time.RFC3339), "phase": "writeback", "message": fmt.Sprintf("Host marked %s", hostStatusForAction(task.Action))},
	})
	return nil
}

// combineTaskExecutionErrors merges the step execution error and runner close
// error into a single message (empty when both are nil).
func combineTaskExecutionErrors(executionErr, closeErr error) string {
	switch {
	case executionErr == nil && closeErr == nil:
		return ""
	case executionErr != nil && closeErr != nil:
		return fmt.Sprintf("%s; close: %s", executionErr.Error(), closeErr.Error())
	case executionErr != nil:
		return executionErr.Error()
	default:
		return closeErr.Error()
	}
}

// resolveTaskExecutionPlan reconstructs the execution steps from the frozen
// execution snapshot. It never reads live package/template rows, so a task's
// historical execution intent cannot drift after Start.
func (s *DeployService) resolveTaskExecutionPlan(task DeployTask) ([]deployExecutionStep, error) {
	snapshot, err := decodeExecutionSnapshot(task.ExecutionSnapshot)
	if err != nil {
		return nil, err
	}
	if err := validateRetireSnapshot(task, snapshot); err != nil {
		return nil, err
	}
	if snapshot.Kind == deploySnapshotMetadataOnly {
		return []deployExecutionStep{}, nil
	}
	if len(snapshot.Steps) == 0 {
		return nil, errors.New(errDeployTaskSnapshotMissing)
	}
	return executionSnapshotToPlan(snapshot), nil
}

const deploySnapshotMetadataOnly = "metadata_only"

func retireMetadataExecutionSnapshot(template *TemplateResponse) deployExecutionSnapshot {
	snapshot := deployExecutionSnapshot{Kind: deploySnapshotMetadataOnly, Steps: []deployStepSnapshot{}}
	if template != nil {
		snapshot.TemplateID, snapshot.TemplateName, snapshot.TemplateVersion = template.ID, template.Name, template.Version
	}
	return snapshot
}

func retireParamsHaveExecution(params map[string]any) bool {
	for _, key := range []string{"script", "platformScripts", "installCommand", "uninstallCommand", "precheckCommand", "postcheckCommand", "healthCheckCommand", "uninstallHealthCheckCommand"} {
		if value, exists := params[key]; exists && value != nil && strings.TrimSpace(anyToString(value)) != "" {
			return true
		}
	}
	return false
}

func validateRetireSnapshot(task DeployTask, snapshot deployExecutionSnapshot) error {
	if normalizeTaskAction(task.Action) == TaskActionRetire || snapshot.Kind != "" {
		if normalizeTaskAction(task.Action) != TaskActionRetire || task.ExecutorType != ExecutorTypeManual || task.ServiceID == 0 || task.ServiceInstanceID == 0 || snapshot.Kind != deploySnapshotMetadataOnly || snapshot.Steps == nil || len(snapshot.Steps) != 0 || retireParamsHaveExecution(decodeJSONMap(task.TemplateParams)) {
			return errors.New(errDeployTaskTemplateInvalid)
		}
		return nil
	}
	for _, step := range snapshot.Steps {
		if normalizeTaskAction(step.Action) == TaskActionRetire {
			return errors.New(errDeployTaskTemplateInvalid)
		}
	}
	return nil
}

func validateRetireTaskIntent(task DeployTask) error {
	snapshot, err := decodeExecutionSnapshot(task.ExecutionSnapshot)
	if err != nil {
		return err
	}
	return validateRetireSnapshot(task, snapshot)
}

// Metadata can reserve a host for manual coordination, but never claim a worker.
// Ordinary legacy tasks retain their existing missing-snapshot worker contract.
func validateRetireRemoteIntent(task DeployTask) error {
	if normalizeTaskAction(task.Action) == TaskActionRetire {
		return errors.New(errDeployTaskTemplateInvalid)
	}
	return validateRetireTaskIntent(task)
}

func validateRetireResult(task DeployTask, summary deployExecutionSummary) error {
	if err := validateRetireTaskIntent(task); err != nil {
		return err
	}
	if len(summary.InstalledComponents) != 0 || len(summary.RemovedComponentNames) != 0 {
		return errors.New(errDeployTaskTemplateInvalid)
	}
	return nil
}

// buildDeployExecutionSnapshot resolves the live package/template definition and
// serializes it as an immutable execution snapshot. It is called only at task
// creation and draft/pending update, never during execution.
func (s *DeployService) buildDeployExecutionSnapshot(pkg DeployPackage, template *TemplateResponse, action string, taskParams map[string]any) (deployExecutionSnapshot, error) {
	snapshot := deployExecutionSnapshot{}
	if template != nil {
		snapshot.TemplateID = template.ID
		snapshot.TemplateName = template.Name
		snapshot.TemplateVersion = template.Version
	}
	normalizedAction := normalizeTaskAction(action)
	if normalizedAction == TaskActionRetire {
		return deployExecutionSnapshot{}, errors.New(errDeployTaskTemplateInvalid)
	}
	if template == nil || template.ID == 0 {
		steps, err := s.defaultExecutionSnapshotSteps(pkg, deployStepSnapshotPackageDefault, pkg.Name, normalizedAction, taskParams)
		if err != nil {
			return deployExecutionSnapshot{}, err
		}
		snapshot.Steps = steps
		return snapshot, nil
	}
	if len(template.Steps) == 0 {
		steps, err := s.defaultExecutionSnapshotSteps(pkg, deployStepSnapshotTemplateDefault, template.Name, normalizedAction, taskParams)
		if err != nil {
			return deployExecutionSnapshot{}, err
		}
		snapshot.Steps = steps
		return snapshot, nil
	}
	cache := map[uint64]DeployPackage{}
	steps := make([]deployStepSnapshot, 0, len(template.Steps))
	for _, step := range template.Steps {
		snapshotStep, err := s.buildTemplateStepSnapshot(step, pkg, normalizedAction, taskParams, cache)
		if err != nil {
			return deployExecutionSnapshot{}, err
		}
		steps = append(steps, snapshotStep)
	}
	if err := validateDeploySnapshotDAG(steps); err != nil {
		return deployExecutionSnapshot{}, err
	}
	snapshot.Steps = steps
	return snapshot, nil
}

// Step codes of the fallback snapshots used when a task has no executable
// template steps: the package itself, then the template definition.
const (
	deployStepSnapshotPackageDefault  = "package_default"
	deployStepSnapshotTemplateDefault = "template_default"
)

// defaultExecutionSnapshotSteps builds the single fallback step and validates
// the request parameters against the resolved package.
func (s *DeployService) defaultExecutionSnapshotSteps(pkg DeployPackage, stepCode, stepName, normalizedAction string, taskParams map[string]any) ([]deployStepSnapshot, error) {
	// The task action is the effective action; parameter maps do not always
	// repeat it, so validate with it injected before freezing the snapshot.
	validationParams := cloneDeployConfig(taskParams)
	validationParams["action"] = normalizedAction
	if err := validateTemplateParams(pkg.ExecutionMode, pkg.TemplateCode, pkg.TemplateConfig, validationParams); err != nil {
		return nil, err
	}
	return []deployStepSnapshot{{
		StepCode:       stepCode,
		StepName:       stepName,
		StepType:       TemplateStepTypePackage,
		Action:         normalizedAction,
		Package:        packageToSnapshot(pkg),
		TemplateParams: taskParams,
	}}, nil
}

// buildTemplateStepSnapshot freezes a single template step: its type, effective
// action, resolved package and validated parameters.
func (s *DeployService) buildTemplateStepSnapshot(step TemplateStepResponse, pkg DeployPackage, normalizedAction string, taskParams map[string]any, cache map[uint64]DeployPackage) (deployStepSnapshot, error) {
	if normalizeTaskAction(step.Action) == TaskActionRetire || normalizedAction == TaskActionRetire {
		return deployStepSnapshot{}, errors.New(errDeployTaskTemplateInvalid)
	}
	stepType := strings.TrimSpace(step.StepType)
	if stepType == "" {
		stepType = TemplateStepTypePackage
	}
	if !validStepType(stepType) {
		return deployStepSnapshot{}, errors.New(errDeployTaskTemplateInvalid)
	}
	if err := validateStepConfigTypes(step.StepConfig); err != nil {
		return deployStepSnapshot{}, fmt.Errorf("%s: step %s: %v", errDeployTaskTemplateInvalid, step.StepCode, err)
	}
	action := normalizedAction
	if action == "" {
		action = normalizeTaskAction(step.Action)
	}
	params := mergeDeployTemplateParams(step.TemplateParams, taskParams)
	stepPackage, err := s.resolveStepSnapshotPackage(step, stepType, pkg, cache)
	if err != nil {
		return deployStepSnapshot{}, err
	}
	if err := validateStepSnapshotParams(stepType, stepPackage, params, action); err != nil {
		return deployStepSnapshot{}, err
	}
	return deployStepSnapshot{
		StepCode:              step.StepCode,
		StepName:              step.StepName,
		StepType:              stepType,
		Action:                action,
		ContinueOnHostFailure: step.ContinueOnHostFailure,
		Package:               packageToSnapshot(stepPackage),
		TemplateParams:        params,
		StepConfig:            step.StepConfig,
		Dependencies:          stringSliceConfig(step.StepConfig, "dependencies"),
		Condition:             mapConfig(step.StepConfig, "condition"),
		FailurePolicy:         effectiveFailurePolicy(stringConfig(step.StepConfig, "failurePolicy"), step.ContinueOnHostFailure),
	}, nil
}

// resolveStepSnapshotPackage returns the package a frozen step needs, reusing
// the per-plan lookup cache. A step that is neither a package nor a component
// type and carries no package reference keeps the zero-value package.
func (s *DeployService) resolveStepSnapshotPackage(step TemplateStepResponse, stepType string, pkg DeployPackage, cache map[uint64]DeployPackage) (DeployPackage, error) {
	if stepType != TemplateStepTypePackage && !isComponentType(stepType) && step.PackageID == 0 {
		return DeployPackage{}, nil
	}
	resolvedPackage, err := s.resolveExecutionPackage(step.PackageID, pkg, cache)
	if err != nil {
		return DeployPackage{}, err
	}
	cache[resolvedPackage.ID] = resolvedPackage
	return resolvedPackage, nil
}

// validateStepSnapshotParams applies the parameter contract of the step type:
// package steps validate against the resolved package, component steps against
// their fixed schema, other step types have no parameter contract.
func validateStepSnapshotParams(stepType string, stepPackage DeployPackage, params map[string]any, action string) error {
	if stepType == TemplateStepTypePackage {
		validationParams := cloneDeployConfig(params)
		validationParams["action"] = action
		return validateTemplateParams(stepPackage.ExecutionMode, stepPackage.TemplateCode, stepPackage.TemplateConfig, validationParams)
	}
	if isComponentType(stepType) {
		componentParams := cloneDeployConfig(params)
		componentParams["action"] = action
		return validateFixedTemplateParams(componentTypeToTemplateCode[stepType], componentParams)
	}
	return nil
}

func validateDeploySnapshotDAG(steps []deployStepSnapshot) error {
	nodes := make([]deployorchestrator.DAGNode, 0, len(steps))
	for index, step := range steps {
		stepKey := strings.TrimSpace(step.StepCode)
		if stepKey == "" {
			stepKey = fmt.Sprintf("step-%d", index+1)
		}
		condition := conditionType(step.Condition)
		if !validStepCondition(condition) {
			return fmt.Errorf("%s: step %s: condition.type is not supported", errDeployTaskTemplateInvalid, stepKey)
		}
		failurePolicy := strings.TrimSpace(step.FailurePolicy)
		if !validStepFailurePolicy(failurePolicy) {
			return fmt.Errorf("%s: step %s: failurePolicy is not supported", errDeployTaskTemplateInvalid, stepKey)
		}
		nodes = append(nodes, deployorchestrator.DAGNode{StepKey: stepKey, Dependencies: step.Dependencies, Condition: condition, FailurePolicy: failurePolicy, StepOrder: index})
	}
	validation := deployorchestrator.ValidateDAG(nodes)
	if !validation.Valid {
		return fmt.Errorf("%s: %s", errDeployTaskTemplateInvalid, strings.Join(validation.Errors, "; "))
	}
	return nil
}

func validStepCondition(condition string) bool {
	switch condition {
	case "", deployorchestrator.ConditionAlways, deployorchestrator.ConditionOnSuccess, deployorchestrator.ConditionOnFailure, deployorchestrator.ConditionParamEquals, deployorchestrator.ConditionOnChanged:
		return true
	}
	return false
}

func validStepFailurePolicy(policy string) bool {
	switch policy {
	case "", FailurePolicyFailFast, FailurePolicyContinueHosts, FailurePolicyContinueSteps:
		return true
	}
	return false
}

// validateStepConfigTypes rejects a stored step config whose dependencies,
// condition or failurePolicy carries the wrong JSON shape. Silently dropping a
// stringly-typed dependency would change the execution order, so the template
// is refused before a snapshot is frozen. Values are never echoed.
func validateStepConfigTypes(config map[string]any) error {
	if err := validateStepDependenciesType(config); err != nil {
		return err
	}
	if err := validateStepConditionType(config); err != nil {
		return err
	}
	if err := validateStepFailurePolicyType(config); err != nil {
		return err
	}
	return validateStepPlatformScriptsType(config)
}

func validateStepDependenciesType(config map[string]any) error {
	raw, ok := config["dependencies"]
	if !ok || raw == nil {
		return nil
	}
	if _, typedOK := raw.([]string); typedOK {
		return nil
	}
	values, listOK := raw.([]any)
	if !listOK {
		return errors.New("dependencies must be an array of strings")
	}
	for _, value := range values {
		if _, ok := value.(string); !ok {
			return errors.New("dependencies must be an array of strings")
		}
	}
	return nil
}

func validateStepConditionType(config map[string]any) error {
	raw, ok := config["condition"]
	if !ok || raw == nil {
		return nil
	}
	condition, objectOK := raw.(map[string]any)
	if !objectOK {
		return errors.New("condition must be an object")
	}
	rawType, present := condition["type"]
	if !present || rawType == nil {
		return nil
	}
	text, textOK := rawType.(string)
	if !textOK {
		return errors.New("condition.type must be a string")
	}
	if !validStepCondition(strings.TrimSpace(text)) {
		return errors.New("condition.type is not supported")
	}
	return nil
}

func validateStepFailurePolicyType(config map[string]any) error {
	raw, ok := config["failurePolicy"]
	if !ok || raw == nil {
		return nil
	}
	text, textOK := raw.(string)
	if !textOK {
		return errors.New("failurePolicy must be a string")
	}
	if !validStepFailurePolicy(strings.TrimSpace(text)) {
		return errors.New("failurePolicy is not supported")
	}
	return nil
}

func validateStepPlatformScriptsType(config map[string]any) error {
	raw, ok := config["platformScripts"]
	if !ok || raw == nil {
		return nil
	}
	if !validPlatformScripts(raw) {
		return errors.New("platformScripts must be an object mapping OS names to script strings")
	}
	return nil
}

// validPlatformScripts mirrors what execution can consume: a flat object of
// OS name -> script. Anything else would be silently dropped at run time.
func validPlatformScripts(raw any) bool {
	var values map[string]any
	switch typed := raw.(type) {
	case map[string]any:
		values = typed
	case map[string]string:
		for key, value := range typed {
			if !validPlatformScriptEntry(key, value) {
				return false
			}
		}
		return true
	default:
		return false
	}
	for key, value := range values {
		text, ok := value.(string)
		if !ok || !validPlatformScriptEntry(key, text) {
			return false
		}
	}
	return true
}

func validPlatformScriptEntry(key, value string) bool {
	key = strings.TrimSpace(key)
	return key != "" && key != "_invalid" && strings.TrimSpace(value) != ""
}

func stringConfig(config map[string]any, key string) string {
	value, _ := config[key].(string)
	return strings.TrimSpace(value)
}

func effectiveFailurePolicy(policy string, continueOnHostFailure bool) string {
	policy = strings.TrimSpace(policy)
	if continueOnHostFailure {
		return FailurePolicyContinueHosts
	}
	return policy
}

func stringSliceConfig(config map[string]any, key string) []string {
	values, ok := config[key].([]any)
	if !ok {
		if typed, typedOK := config[key].([]string); typedOK {
			return append([]string(nil), typed...)
		}
		return nil
	}
	result := make([]string, 0, len(values))
	for _, value := range values {
		if text, textOK := value.(string); textOK && strings.TrimSpace(text) != "" {
			result = append(result, strings.TrimSpace(text))
		}
	}
	return result
}

func mapConfig(config map[string]any, key string) map[string]any {
	value, _ := config[key].(map[string]any)
	return value
}

func decodeExecutionSnapshot(raw datatypes.JSON) (deployExecutionSnapshot, error) {
	if len(raw) == 0 {
		return deployExecutionSnapshot{}, nil
	}
	var snapshot deployExecutionSnapshot
	if err := json.Unmarshal(raw, &snapshot); err != nil {
		return deployExecutionSnapshot{}, err
	}
	return snapshot, nil
}

func executionSnapshotToPlan(snapshot deployExecutionSnapshot) []deployExecutionStep {
	plan := make([]deployExecutionStep, 0, len(snapshot.Steps))
	for index, step := range snapshot.Steps {
		plan = append(plan, deployExecutionStep{
			Index:                 index,
			StepCode:              step.StepCode,
			StepName:              step.StepName,
			StepType:              step.StepType,
			Action:                step.Action,
			ContinueOnHostFailure: step.ContinueOnHostFailure,
			Package:               snapshotToPackage(step.Package),
			TemplateParams:        step.TemplateParams,
			StepConfig:            step.StepConfig,
			Dependencies:          append([]string(nil), step.Dependencies...),
			Condition:             step.Condition,
			FailurePolicy:         step.FailurePolicy,
		})
	}
	return plan
}

func packageToSnapshot(pkg DeployPackage) deployPackageSnapshot {
	return deployPackageSnapshot{
		ID:               pkg.ID,
		Name:             pkg.Name,
		Version:          pkg.Version,
		InstallCommand:   pkg.InstallCommand,
		UninstallCommand: pkg.UninstallCommand,
		ExecutionMode:    pkg.ExecutionMode,
		TemplateCode:     pkg.TemplateCode,
		TemplateConfig:   decodeJSONMap(pkg.TemplateConfig),
		SourceObjectKey:  pkg.SourceObjectKey,
		SourceFileName:   pkg.SourceFileName,
		SourceURL:        pkg.SourceURL,
	}
}

func snapshotToPackage(snapshot deployPackageSnapshot) DeployPackage {
	templateConfigJSON, _ := json.Marshal(snapshot.TemplateConfig)
	return DeployPackage{
		ID:               snapshot.ID,
		Name:             snapshot.Name,
		Version:          snapshot.Version,
		InstallCommand:   snapshot.InstallCommand,
		UninstallCommand: snapshot.UninstallCommand,
		ExecutionMode:    snapshot.ExecutionMode,
		TemplateCode:     snapshot.TemplateCode,
		TemplateConfig:   datatypes.JSON(templateConfigJSON),
		SourceObjectKey:  snapshot.SourceObjectKey,
		SourceFileName:   snapshot.SourceFileName,
		SourceURL:        snapshot.SourceURL,
	}
}

func (s *DeployService) resolveExecutionPackage(packageID uint64, fallbackPackage DeployPackage, cache map[uint64]DeployPackage) (DeployPackage, error) {
	if packageID == 0 {
		if fallbackPackage.ID == 0 {
			return DeployPackage{}, errors.New("deploypackage.not_found")
		}
		if fallbackPackage.Status != PackageStatusEnabled {
			return DeployPackage{}, errors.New("deploypackage.disabled")
		}
		return fallbackPackage, nil
	}
	if cached, ok := cache[packageID]; ok {
		if cached.Status != PackageStatusEnabled {
			return DeployPackage{}, errors.New("deploypackage.disabled")
		}
		return cached, nil
	}
	var pkg DeployPackage
	if err := s.scoped(s.db).First(&pkg, packageID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return DeployPackage{}, errors.New("deploypackage.not_found")
		}
		return DeployPackage{}, err
	}
	if pkg.Status != PackageStatusEnabled {
		return DeployPackage{}, errors.New("deploypackage.disabled")
	}
	return pkg, nil
}

func mergeDeployTemplateParams(base, override map[string]any) map[string]any {
	result := make(map[string]any)
	for key, value := range base {
		result[key] = value
	}
	for key, value := range override {
		result[key] = value
	}
	return result
}

func (s *DeployService) renderTemplateStepScript(step deployExecutionStep, task DeployTask, host cmdbHostSnapshot) (string, error) {
	script := readDeployConfigString(step.StepConfig, "script")
	if platformScripts := deployPlatformScripts(step.StepConfig); len(platformScripts) > 0 {
		if selected := selectDeployPlatformScript(platformScripts, host.OS); selected != "" {
			script = selected
		}
	}
	if script == "" {
		return "", errors.New(errDeployTaskTemplateInvalid)
	}
	return renderTemplateSnippet(script, buildDeployRenderContext(step, task, host))
}

func (s *DeployService) renderComponentStepScript(step deployExecutionStep, task DeployTask, host cmdbHostSnapshot) (string, error) {
	plan, err := s.resolveComponentPlan(step, task, host)
	if err != nil {
		return "", err
	}
	if normalizeTaskAction(step.Action) == TaskActionUninstall {
		return plan.UninstallScript, nil
	}
	return plan.InstallScript, nil
}

func (s *DeployService) renderExecutionStepScript(step deployExecutionStep, task DeployTask, host cmdbHostSnapshot) (string, error) {
	if normalizeTaskAction(task.Action) == TaskActionRetire || normalizeTaskAction(step.Action) == TaskActionRetire {
		return "", errors.New(errDeployTaskTemplateInvalid)
	}
	if step.StepType == TemplateStepTypeScript {
		return s.renderTemplateStepScript(step, task, host)
	}
	if isComponentType(step.StepType) {
		return s.renderComponentStepScript(step, task, host)
	}
	if step.Package.ID == 0 {
		return "", errors.New(errDeployTaskTemplateInvalid)
	}
	// FZ-02: resolve secret reference sentinels from the encrypted store into
	// the in-memory render view. The resolved values never leave this process.
	renderParams := resolveStepParamsSecretSentinels(step.TemplateParams, s.renderSecrets(task.ID))
	paramsJSON, _ := json.Marshal(renderParams)
	stepTask := task
	stepTask.Action = step.Action
	stepTask.PackageID = step.Package.ID
	stepTask.PackageName = step.Package.Name
	stepTask.PackageVersion = step.Package.Version
	stepTask.TemplateParams = datatypes.JSON(paramsJSON)
	return s.resolveInstallScript(step.Package, stepTask)
}

func deployPlatformScripts(config map[string]any) map[string]string {
	value, ok := config["platformScripts"]
	if !ok {
		return nil
	}
	result := map[string]string{}
	if values, ok := value.(map[string]any); ok {
		for key, raw := range values {
			if text := strings.TrimSpace(anyToString(raw)); text != "" {
				result[strings.ToLower(strings.TrimSpace(key))] = text
			}
		}
	}
	return result
}

func selectDeployPlatformScript(scripts map[string]string, hostOS string) string {
	os := strings.ToLower(strings.TrimSpace(hostOS))
	for _, key := range []string{os, "linux"} {
		if value := strings.TrimSpace(scripts[key]); value != "" {
			return value
		}
	}
	for _, family := range []string{"ubuntu", "debian", "redhat", "centos", "rhel", "alpine", "windows"} {
		if strings.Contains(os, family) {
			if value := strings.TrimSpace(scripts[family]); value != "" {
				return value
			}
		}
	}
	return ""
}

// renderSecrets lazily loads the decrypted secret parameters for a task for
// render-time use. Load failures degrade to an empty map so rendering fails on
// the sentinel validation instead of leaking unhandled errors.
func (s *DeployService) renderSecrets(taskID uint64) map[string]string {
	secrets, err := s.loadDeployTaskSecrets(taskID)
	if err != nil {
		if s.ownership != nil {
			s.ownership.fail(err)
		}
		return map[string]string{}
	}
	return secrets
}

func renderTemplateSnippet(template string, context map[string]string) (string, error) {
	pattern := regexp.MustCompile(`\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}`)
	var renderErr error
	rendered := pattern.ReplaceAllStringFunc(template, func(token string) string {
		if renderErr != nil {
			return token
		}
		match := pattern.FindStringSubmatch(token)
		if len(match) != 2 {
			return token
		}
		key := strings.TrimSpace(match[1])
		value, ok := context[key]
		if !ok {
			renderErr = errors.New(errDeployTaskTemplateParamsInvalid)
			return token
		}
		return value
	})
	if renderErr != nil {
		return "", renderErr
	}
	return strings.TrimSpace(rendered), nil
}

func buildDeployRenderContext(step deployExecutionStep, task DeployTask, host cmdbHostSnapshot) map[string]string {
	context := map[string]string{}
	for key, value := range step.TemplateParams {
		context[key] = strings.TrimSpace(anyToString(value))
	}
	context["action"] = normalizeTaskAction(step.Action)
	context["stepCode"] = strings.TrimSpace(step.StepCode)
	context["stepName"] = strings.TrimSpace(step.StepName)
	context["stepType"] = strings.TrimSpace(step.StepType)
	context["taskName"] = strings.TrimSpace(task.Name)
	context["taskAction"] = normalizeTaskAction(task.Action)
	context["businessScopeName"] = strings.TrimSpace(task.BusinessScopeName)
	context["hostName"] = strings.TrimSpace(host.Hostname)
	context["hostIp"] = strings.TrimSpace(host.IP)
	context["hostOs"] = strings.TrimSpace(host.OS)
	context["hostStatus"] = strings.TrimSpace(host.Status)
	context["packageName"] = strings.TrimSpace(step.Package.Name)
	context["packageVersion"] = strings.TrimSpace(step.Package.Version)
	context["packageSourceUrl"] = strings.TrimSpace(step.Package.SourceURL)
	context["packageSourceFileName"] = strings.TrimSpace(step.Package.SourceFileName)
	context["task.name"] = context["taskName"]
	context["task.action"] = context["taskAction"]
	context["step.code"] = context["stepCode"]
	context["step.name"] = context["stepName"]
	context["step.type"] = context["stepType"]
	context["host.name"] = context["hostName"]
	context["host.ip"] = context["hostIp"]
	context["host.os"] = context["hostOs"]
	context["host.status"] = context["hostStatus"]
	context["package.name"] = context["packageName"]
	context["package.version"] = context["packageVersion"]
	context["package.sourceUrl"] = context["packageSourceUrl"]
	context["package.sourceFileName"] = context["packageSourceFileName"]
	return context
}

func renderDeployCheckSnippet(step deployExecutionStep, task DeployTask, host cmdbHostSnapshot, key string) (string, bool, error) {
	if normalizeTaskAction(task.Action) == TaskActionRetire || normalizeTaskAction(step.Action) == TaskActionRetire {
		return "", false, errors.New(errDeployTaskTemplateInvalid)
	}
	command := readDeployConfigString(step.StepConfig, key)
	if command == "" {
		return "", false, nil
	}
	rendered, err := renderTemplateSnippet(command, buildDeployRenderContext(step, task, host))
	if err != nil {
		return "", false, err
	}
	if rendered == "" {
		return "", false, nil
	}
	return "set -e\n" + rendered + "\n", true, nil
}

func readDeployConfigString(values map[string]any, key string) string {
	if values == nil {
		return ""
	}
	value, ok := values[key]
	if !ok || value == nil {
		return ""
	}
	return strings.TrimSpace(anyToString(value))
}

func buildDeployStepLabel(step deployExecutionStep) string {
	name := strings.TrimSpace(step.StepName)
	if name == "" {
		name = strings.TrimSpace(step.Package.Name)
	}
	if name == "" {
		name = strings.TrimSpace(step.StepCode)
	}
	return fmt.Sprintf("[%d] %s (%s)", step.Index+1, name, normalizeTaskAction(step.Action))
}

func decorateStepOutput(step deployExecutionStep, content string) string {
	return fmt.Sprintf("=== %s ===\n%s", buildDeployStepLabel(step), strings.TrimSpace(content))
}

func decorateStepPhaseOutput(step deployExecutionStep, phase, content string) string {
	phaseLabel := strings.TrimSpace(phase)
	if phaseLabel == "" {
		return decorateStepOutput(step, content)
	}
	return fmt.Sprintf("=== %s / %s ===\n%s", buildDeployStepLabel(step), phaseLabel, strings.TrimSpace(content))
}

func normalizeDeployStringValues(values []string) []string {
	result := make([]string, 0, len(values))
	seen := make(map[string]struct{}, len(values))
	for _, item := range values {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			continue
		}
		key := strings.ToLower(trimmed)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		result = append(result, trimmed)
	}
	return result
}

type deployPackageRef struct {
	name    string
	version string
}

func (s *DeployService) upsertHostInstalledComponent(hostID, taskID uint64, taskName, executorType string, pkg deployPackageRef, actor string, now time.Time) error {
	if strings.TrimSpace(pkg.name) == "" {
		return nil
	}
	if s.ownership != nil && (taskID != s.ownership.taskID || hostID != s.ownership.physicalHostID) {
		s.ownership.fail(errExecutionOwnership)
		return errExecutionOwnership
	}
	upsert := cmdb.InstalledComponentUpsert{Name: pkg.name, Version: pkg.version, DeployedAt: now, DeployTaskID: taskID, DeployTaskName: taskName, ExecutorType: executorType}
	if s.ownership != nil {
		return s.fencedTransaction(taskID, func(tx *gorm.DB, _ lockedDeployment) error {
			return s.writeInstalledComponentTx(tx, hostID, actor, upsert)
		})
	}
	return s.deploymentTransaction(func(tx *gorm.DB) error {
		return s.upsertUnownedInstalledComponentTx(tx, taskID, hostID, actor, upsert)
	})
}

func (s *DeployService) writeInstalledComponentTx(tx *gorm.DB, hostID uint64, actor string, upsert cmdb.InstalledComponentUpsert) error {
	provider, err := s.boundCMDB(tx, []uint64{hostID})
	if err != nil {
		return err
	}
	return provider.WriteDeployHostResult(cmdb.DeployHostWritebackRequest{
		Tenant:              s.TenantCtx,
		HostID:              hostID,
		Actor:               actor,
		InstalledComponents: []cmdb.InstalledComponentUpsert{upsert},
	})
}

func (s *DeployService) upsertUnownedInstalledComponentTx(tx *gorm.DB, taskID, hostID uint64, actor string, upsert cmdb.InstalledComponentUpsert) error {
	if err := lockHistoricalTaskForComponentUpsert(tx, taskID, hostID); err != nil {
		return err
	}
	if err := s.requireHostWriter(tx, taskID, 0); err != nil {
		return err
	}
	if err := verifyUnownedHostLeaseForComponentUpsert(tx, taskID, hostID); err != nil {
		return err
	}
	return s.writeInstalledComponentTx(tx, hostID, actor, upsert)
}

func lockHistoricalTaskForComponentUpsert(tx *gorm.DB, taskID, hostID uint64) error {
	// Retained legacy component reporting may reference a historical task
	// absent here. Present task rows precede all host/result locks.
	var tasks []DeployTask
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(idWhereClause, taskID).Find(&tasks).Error; err != nil {
		return err
	}
	if len(tasks) == 0 {
		return nil
	}
	state, err := lockDeployment(tx, taskID)
	if err != nil {
		return err
	}
	// Do not acquire a new, potentially lower physical key after the
	// task's ordered set. Legacy tasks without hosts use the single key.
	if len(state.hosts) > 0 && !taskHostsContainPhysicalHost(state.hosts, hostID) {
		return errExecutionOwnership
	}
	return nil
}

func taskHostsContainPhysicalHost(hosts []DeployTaskHost, physicalHostID uint64) bool {
	for _, h := range hosts {
		if h.HostID == physicalHostID {
			return true
		}
	}
	return false
}

func verifyUnownedHostLeaseForComponentUpsert(tx *gorm.DB, taskID, hostID uint64) error {
	// Even a missing historical task must serialize with new admissions on
	// the unique physical key before locking/projecting the CMDB host.
	now, err := databaseNow(tx)
	if err != nil {
		return err
	}
	if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&DeployHostLease{TenantID: resolveTaskTenantID(tx, taskID), HostID: hostID, ExpiresAt: now, CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		return err
	}
	var lease DeployHostLease
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(hostIDWhereClause, hostID).First(&lease).Error; err != nil {
		return err
	}
	now, err = databaseNow(tx)
	if err != nil {
		return err
	}
	if lease.RemoteAttemptID != 0 || (lease.ExpiresAt.After(now) && (lease.TaskID != taskID || lease.Owner != deployHostLeaseOwner(taskID))) {
		return errExecutionOwnership
	}
	return nil
}

type packageDeploymentStat struct {
	LatestDeployedAt   time.Time
	LatestTaskID       uint64
	LatestTaskName     string
	LatestTaskStatus   string
	LatestHostCount    int
	LatestSuccessCount int
}

func packageToResponse(item *DeployPackage, stat packageDeploymentStat) PackageResponse {
	var latestDeployedAt *time.Time
	if !stat.LatestDeployedAt.IsZero() {
		value := stat.LatestDeployedAt
		latestDeployedAt = &value
	}
	return PackageResponse{
		ID:                 item.ID,
		Name:               item.Name,
		Version:            item.Version,
		Description:        item.Description,
		InstallCommand:     item.InstallCommand,
		UninstallCommand:   item.UninstallCommand,
		ExecutionMode:      item.ExecutionMode,
		TemplateCode:       item.TemplateCode,
		TemplateConfig:     decodeJSONMap(item.TemplateConfig),
		SourceObjectKey:    item.SourceObjectKey,
		SourceFileName:     item.SourceFileName,
		SourceURL:          item.SourceURL,
		Status:             item.Status,
		LatestDeployedAt:   latestDeployedAt,
		LatestTaskID:       stat.LatestTaskID,
		LatestTaskName:     stat.LatestTaskName,
		LatestTaskStatus:   stat.LatestTaskStatus,
		LatestHostCount:    stat.LatestHostCount,
		LatestSuccessCount: stat.LatestSuccessCount,
		CreatedAt:          item.CreatedAt,
		UpdatedAt:          item.UpdatedAt,
		CreatedBy:          item.CreatedBy,
		UpdatedBy:          item.UpdatedBy,
	}
}

func taskToResponse(task *DeployTask, hosts []TaskHostResponse) TaskResponse {
	for i := range hosts {
		hosts[i].ExecutionVersion = taskExecutionVersion(task)
	}
	hostCount := len(hosts)
	successCount := 0
	failedCount := 0
	runningCount := 0
	skippedCount := 0
	for _, host := range hosts {
		switch host.Status {
		case TaskHostStatusSuccess:
			successCount++
		case TaskHostStatusFailed:
			failedCount++
		case TaskHostStatusRunning, TaskHostStatusPending:
			runningCount++
		case TaskHostStatusSkipped:
			skippedCount++
		}
	}
	durationSeconds := computeDurationSeconds(task.StartedAt, task.FinishedAt)

	// 计算是否可以回滚（与 createFrozenRollback 保持一致：仅 success/failed 可回滚，拒绝 canceled）
	canRollback := (task.Status == TaskStatusSuccess || task.Status == TaskStatusFailed) &&
		task.SourceTaskID == nil &&
		DetermineRollbackAction(task.Action) != ""

	var targetSnapshot deployTargetSnapshot
	_ = json.Unmarshal(task.TargetSnapshot, &targetSnapshot)
	return TaskResponse{
		TargetSelection: targetSnapshot.Selection, ScopeVersion: targetSnapshot.ScopeVersion,
		ID:                   task.ID,
		Name:                 task.Name,
		TemplateID:           task.TemplateID,
		TemplateName:         task.TemplateName,
		TemplateVersion:      task.TemplateVersion,
		PackageID:            task.PackageID,
		PackageName:          task.PackageName,
		PackageVersion:       task.PackageVersion,
		BusinessScopeID:      task.BusinessScopeID,
		BusinessScopeName:    task.BusinessScopeName,
		ServiceID:            task.ServiceID,
		ServiceInstanceID:    task.ServiceInstanceID,
		ServiceName:          task.ServiceName,
		ServiceInstanceName:  task.ServiceInstanceName,
		Action:               normalizeTaskAction(task.Action),
		TargetType:           task.TargetType,
		TargetIDs:            parseUint64JSON(task.TargetIDs),
		ExecutorType:         task.ExecutorType,
		ExecutionMode:        task.ExecutionMode,
		CredentialRefID:      task.CredentialRefID,
		CredentialRefVersion: task.CredentialRefVersion,
		TemplateParams:       decodeJSONMap(task.TemplateParams),
		Status:               task.Status,
		Remark:               task.Remark,
		ExternalTaskID:       task.ExternalTaskID,
		RollbackEnabled:      task.RollbackEnabled,
		RollbackTaskID:       task.RollbackTaskID,
		SourceTaskID:         task.SourceTaskID,
		RollbackStrategy:     task.RollbackStrategy,
		CanRollback:          canRollback,
		StartedAt:            task.StartedAt,
		FinishedAt:           task.FinishedAt,
		HostCount:            hostCount,
		SuccessCount:         successCount,
		FailedCount:          failedCount,
		RunningCount:         runningCount,
		SkippedCount:         skippedCount,
		DurationSeconds:      durationSeconds,
		CreatedAt:            task.CreatedAt,
		UpdatedAt:            task.UpdatedAt,
		CreatedBy:            task.CreatedBy,
		UpdatedBy:            task.UpdatedBy,
		Hosts:                hosts,
	}
}

func taskHostToResponse(host *DeployTaskHost) TaskHostResponse {
	var traceSteps []map[string]any
	if len(host.TraceSteps) > 0 {
		_ = json.Unmarshal(host.TraceSteps, &traceSteps)
	}
	return TaskHostResponse{
		ID:              host.ID,
		TaskID:          host.TaskID,
		HostID:          host.HostID,
		Hostname:        host.Hostname,
		HostIP:          host.HostIP,
		SSHPort:         host.SSHPort,
		OS:              host.OS,
		BusinessScopeID: host.BusinessScopeID,
		Status:          host.Status,
		Stdout:          host.Stdout,
		Stderr:          host.Stderr,
		ErrorMessage:    host.ErrorMessage,
		ExecutorID:      host.ExecutorID,
		ReportKey:       host.ReportKey,
		TraceSteps:      traceSteps,
		StartedAt:       host.StartedAt,
		FinishedAt:      host.FinishedAt,
		ReportedAt:      host.ReportedAt,
		ResolvedAt:      host.ResolvedAt,
		DurationSeconds: computeDurationSeconds(host.StartedAt, host.FinishedAt),
		UpdatedAt:       host.UpdatedAt,
		UpdatedBy:       host.UpdatedBy,
	}
}

func decodeJSONMap(raw datatypes.JSON) map[string]any {
	if len(raw) == 0 {
		return map[string]any{}
	}
	var result map[string]any
	if err := json.Unmarshal(raw, &result); err != nil || result == nil {
		return map[string]any{}
	}
	return result
}

func validateTemplateDefinition(executionMode, templateCode string, templateConfig map[string]any) error {
	mode := strings.TrimSpace(executionMode)
	code := strings.TrimSpace(templateCode)
	if mode == ExecutionModeOrchestrated {
		return nil
	}
	_ = templateConfig
	return validateFixedTemplateDefinition(code)
}

func validateTemplateParams(executionMode, templateCode string, templateConfigRaw datatypes.JSON, templateParams map[string]any) error {
	return validateTemplateParamsForCode(executionMode, templateCode, templateConfigRaw, templateParams)
}

func (s *DeployService) openHostSSHRunner(ctx context.Context, target cmdbHostSnapshot, req StartTaskRequest) (deploySSHRunner, error) {
	ownerCtx := s.ownerContext(ctx)
	resolvedTarget, err := s.ensureTargetSSHHostFingerprint(ownerCtx, target, strings.TrimSpace(req.HostFingerprint))
	if err != nil {
		return nil, err
	}
	runner, err := s.sshRunnerFactory(ctx, resolvedTarget, req)
	if err != nil {
		return nil, err
	}
	s.recordAutoPinnedHostFingerprint(ownerCtx, resolvedTarget.ID, runner)
	return runner, nil
}

func (s *DeployService) ensureTargetSSHHostFingerprint(ownerCtx context.Context, target cmdbHostSnapshot, fp string) (cmdbHostSnapshot, error) {
	if fp != deployAutoPinHostKeySentinel && fp != deployPinnedPerHostSentinel {
		return target, nil
	}
	if strings.TrimSpace(target.SSHHostFingerprint) == "" {
		if s.cmdbCapability == nil || target.ID == 0 {
			return target, errors.New(errDeployTaskSSHHostKeyRequired)
		}
		page, err := s.cmdbCapability.GetByIDs(ownerCtx, bizcap.HostIDsQuery{HostIDs: []uint64{target.ID}})
		if err != nil || len(page.Items) == 0 {
			return target, errors.New(errDeployTaskSSHHostKeyRequired)
		}
		target.SSHHostFingerprint = strings.TrimSpace(page.Items[0].SSHHostFingerprint)
	}
	if fp == deployPinnedPerHostSentinel && strings.TrimSpace(target.SSHHostFingerprint) == "" {
		return target, errors.New(errDeployTaskSSHHostKeyRequired)
	}
	return target, nil
}

func (s *DeployService) recordAutoPinnedHostFingerprint(ownerCtx context.Context, hostID uint64, runner deploySSHRunner) {
	pinned, ok := runner.(*deployPinnedSSHClient)
	if !ok || pinned.pinnedFingerprint == "" || hostID == 0 {
		return
	}
	if recorder, ok := s.cmdbCapability.(bizcap.CMDBHostFingerprintRecorder); ok {
		_ = recorder.RecordSSHHostFingerprint(ownerCtx, hostID, pinned.pinnedFingerprint)
	}
}

func validateDeploySSHStartRequest(req StartTaskRequest) error {
	fp := strings.TrimSpace(req.HostFingerprint)
	if fp == "" || (fp == deployAutoPinHostKeySentinel && !req.AutoPinHostKey) {
		return errors.New(errDeployTaskSSHHostKeyRequired)
	}
	if strings.TrimSpace(req.SSHUser) == "" {
		return errors.New(errDeployTaskSSHUserRequired)
	}
	if strings.TrimSpace(req.AuthMode) == "private_key" {
		if strings.TrimSpace(req.SSHPrivateKey) == "" {
			return errors.New(errDeployTaskSSHPrivateKeyRequired)
		}
		return nil
	}
	if strings.TrimSpace(req.SSHPassword) == "" {
		return errors.New(errDeployTaskSSHPasswordRequired)
	}
	return nil
}

func (s *DeployService) validateTaskExecutionPlan(task DeployTask, hosts []cmdbHostSnapshot) error {
	plan, err := s.resolveTaskExecutionPlan(task)
	if err != nil {
		return err
	}
	if len(hosts) == 0 {
		return nil
	}
	sampleHost := hosts[0]
	for _, step := range plan {
		if _, err := s.renderExecutionStepScript(step, task, sampleHost); err != nil {
			return err
		}
		if _, _, err := renderDeployCheckSnippet(step, task, sampleHost, "precheckCommand"); err != nil {
			return err
		}
		if _, _, err := renderDeployCheckSnippet(step, task, sampleHost, "postcheckCommand"); err != nil {
			return err
		}
	}
	return nil
}

func (s *DeployService) resolveInstallScript(pkg DeployPackage, task DeployTask) (string, error) {
	if normalizeTaskAction(task.Action) == TaskActionRetire {
		return "", errors.New(errDeployTaskTemplateInvalid)
	}
	if strings.TrimSpace(pkg.TemplateCode) != "" && pkg.ExecutionMode == ExecutionModeFixed {
		return renderFixedTemplateScript(pkg, task)
	}
	if normalizeTaskAction(task.Action) == TaskActionUninstall {
		if strings.TrimSpace(pkg.UninstallCommand) == "" {
			return "", errors.New(errDeployTaskUninstallCommandRequired)
		}
		return pkg.UninstallCommand, nil
	}
	if strings.TrimSpace(pkg.InstallCommand) == "" {
		return "", errors.New(errDeployTaskInstallCommandRequired)
	}
	return pkg.InstallCommand, nil
}

func nginxUninstallScript(serviceName, installRoot string) string {
	if serviceName == "" {
		serviceName = defaultNginxServiceName
	}
	if installRoot == "" {
		installRoot = defaultNginxInstallRoot
	}
	return fmt.Sprintf(`set -e
SERVICE_NAME="%s"
INSTALL_ROOT="%s"
systemctl stop "${SERVICE_NAME}" || true
systemctl disable "${SERVICE_NAME}" || true
rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
rm -rf "$INSTALL_ROOT"
id nginx >/dev/null 2>&1 && userdel nginx || true
echo "Uninstall completed for ${SERVICE_NAME}"
`, serviceName, installRoot)
}

func resolveNginxSourceDownload(sourceObjectKey, sourceURL string) (string, error) {
	if sourceObjectKey == "" && sourceURL == "" {
		return `if [ ! -f "$PKG_DIR/$TARBALL" ]; then
  curl -fsSL -o "$PKG_DIR/$TARBALL" -- "https://nginx.org/download/$TARBALL"
fi
`, nil
	}
	if sourceURL == "" {
		return "", errors.New(errDeployTaskPackageSourceMissing)
	}
	if err := validateDeploySourceURL(sourceURL); err != nil {
		return "", err
	}
	return fmt.Sprintf(`SOURCE_URL=%s
curl -fsSL -o "$PKG_DIR/$TARBALL" -- "$SOURCE_URL"
`, shellQuoteSingle(sourceURL)), nil
}

func renderNginxSystemdScript(pkg DeployPackage, task DeployTask) (string, error) {
	params := decodeJSONMap(task.TemplateParams)
	action := normalizeTaskAction(task.Action)
	installRoot := strings.TrimSpace(anyToString(params["installRoot"]))
	serviceName := strings.TrimSpace(anyToString(params["serviceName"]))
	sourceObjectKey := strings.TrimSpace(pkg.SourceObjectKey)
	sourceURL := strings.TrimSpace(pkg.SourceURL)
	if action != TaskActionUninstall && (installRoot == "" || serviceName == "") {
		return "", errors.New(errDeployTaskTemplateParamsInvalid)
	}
	if action == TaskActionUninstall {
		return nginxUninstallScript(serviceName, installRoot), nil
	}
	if action == TaskActionReinstall {
		action = TaskActionUpgrade
	}
	version := templateParamString(params, "version", pkg.Version)
	if version == "" {
		return "", errors.New(errDeployTaskTemplateInvalid)
	}
	sourceDownload, err := resolveNginxSourceDownload(sourceObjectKey, sourceURL)
	if err != nil {
		return "", err
	}
	script := fmt.Sprintf(`set -e
NGINX_VERSION="%s"
INSTALL_ROOT="%s"
SERVICE_NAME="%s"
PKG_DIR="/tmp/nginx-${NGINX_VERSION}"
TARBALL="nginx-${NGINX_VERSION}.tar.gz"
SRC_DIR="$PKG_DIR/nginx-${NGINX_VERSION}"
mkdir -p "$INSTALL_ROOT" "$PKG_DIR"
%s
rm -rf "$SRC_DIR"
tar -xzf "$PKG_DIR/$TARBALL" -C "$PKG_DIR"
cd "$SRC_DIR"
if ! id nginx >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /sbin/nologin nginx
fi
if command -v apt-get >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential libpcre3 libpcre3-dev zlib1g zlib1g-dev libssl-dev curl
elif command -v yum >/dev/null 2>&1; then
  yum install -y gcc make pcre pcre-devel zlib zlib-devel openssl openssl-devel curl
fi
./configure --prefix="$INSTALL_ROOT" --with-http_ssl_module --with-http_stub_status_module
make -j"$(nproc)"
make install
mkdir -p "$INSTALL_ROOT/conf/conf.d" "$INSTALL_ROOT/logs" "$INSTALL_ROOT/client_body_temp"
cat > /etc/systemd/system/${SERVICE_NAME}.service <<EOF
[Unit]
Description=nginx web server
After=network.target

[Service]
Type=forking
PIDFile=%s/logs/nginx.pid
ExecStartPre=%s/sbin/nginx -t
ExecStart=%s/sbin/nginx
ExecReload=%s/sbin/nginx -s reload
ExecStop=%s/sbin/nginx -s quit
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
if [ "%s" = "upgrade" ]; then
  systemctl stop "${SERVICE_NAME}" || true
fi
systemctl restart "${SERVICE_NAME}"
systemctl status "${SERVICE_NAME}" --no-pager
rm -rf "$PKG_DIR"
`, version, installRoot, serviceName, sourceDownload, installRoot, installRoot, installRoot, installRoot, installRoot, action)
	return script, nil
}

func (s *DeployService) appendTaskHostTrace(taskID, taskHostID uint64, steps []map[string]any) error {
	if s.ownership != nil && (taskID != s.ownership.taskID || taskHostID != s.ownership.taskHostID) {
		s.ownership.fail(errExecutionOwnership)
		return errExecutionOwnership
	}
	if len(steps) == 0 {
		return nil
	}
	return s.fencedTransaction(taskID, func(tx *gorm.DB, _ lockedDeployment) error {
		if err := s.requireHostWriter(tx, taskID, taskHostID); err != nil {
			return err
		}
		return appendHostTraceTx(tx, taskID, taskHostID, steps)
	})
}

func anyToString(value any) string {
	if value == nil {
		return ""
	}
	switch current := value.(type) {
	case string:
		return current
	default:
		return fmt.Sprint(current)
	}
}

func truncateDeployLog(value string, maxBytes int) string {
	if maxBytes <= 0 || len(value) <= maxBytes {
		return value
	}
	suffix := "\n...[truncated]"
	limit := maxBytes - len(suffix)
	if limit <= 0 {
		return suffix[:maxBytes]
	}
	return value[:limit] + suffix
}

func computeDurationSeconds(startedAt, finishedAt *time.Time) int64 {
	if startedAt == nil || finishedAt == nil {
		return 0
	}
	seconds := int64(finishedAt.Sub(*startedAt).Seconds())
	if seconds < 0 {
		return 0
	}
	return seconds
}

func extractTaskIDs(rows []DeployTask) []uint64 {
	ids := make([]uint64, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.ID)
	}
	return ids
}

func (s *DeployService) loadTaskHostsByTaskIDs(taskIDs []uint64, dataScope *common.DataScopeReq) (map[uint64][]TaskHostResponse, error) {
	result := make(map[uint64][]TaskHostResponse, len(taskIDs))
	if len(taskIDs) == 0 {
		return result, nil
	}
	var hosts []DeployTaskHost
	if err := s.db.Where("task_id IN ?", taskIDs).Order("task_id ASC, id ASC").Find(&hosts).Error; err != nil {
		return nil, err
	}
	// SEC-002: one task can contain hosts outside the caller's scope; never expose
	// their IP/stdout/stderr just because another host in the task is visible.
	visible, err := s.visibleTaskHosts(hosts, dataScope)
	if err != nil {
		return nil, err
	}
	for _, host := range visible {
		result[host.TaskID] = append(result[host.TaskID], taskHostToResponse(&host))
	}
	return result, nil
}

func (s *DeployService) loadPackageDeploymentStats(packageIDs []uint64) (map[uint64]packageDeploymentStat, error) {
	result := make(map[uint64]packageDeploymentStat, len(packageIDs))
	if len(packageIDs) == 0 {
		return result, nil
	}
	var tasks []DeployTask
	if err := s.scoped(s.db).Where("package_id IN ?", packageIDs).Order(idDescOrder).Find(&tasks).Error; err != nil {
		return nil, err
	}
	for _, task := range tasks {
		if _, exists := result[task.PackageID]; exists {
			continue
		}
		var hostRows []DeployTaskHost
		if err := s.db.Where(taskIDWhereClause, task.ID).Find(&hostRows).Error; err != nil {
			return nil, err
		}
		successCount := 0
		for _, host := range hostRows {
			if host.Status == TaskHostStatusSuccess {
				successCount++
			}
		}
		latestTime := task.FinishedAt
		if latestTime == nil {
			latestTime = task.StartedAt
		}
		stat := packageDeploymentStat{
			LatestTaskID:       task.ID,
			LatestTaskName:     task.Name,
			LatestTaskStatus:   task.Status,
			LatestHostCount:    len(hostRows),
			LatestSuccessCount: successCount,
		}
		if latestTime != nil {
			stat.LatestDeployedAt = *latestTime
		}
		result[task.PackageID] = stat
	}
	return result, nil
}
