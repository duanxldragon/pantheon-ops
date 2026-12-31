// Package opsinit is the Ops business overlay composition root. It replaces
// the historical hand-edited business_overlay_registry.go: the rebuild
// generator emits a single opsinit.Init(r, db) call and this file owns all
// cross-module wiring. Business idempotency middleware is mounted by the deploy module
// after its authentication/tenant/authorization group chain.
package opsinit

import (
	"context"
	"time"

	opsapplications "github.com/duanxldragon/pantheon-base/backend/modules/business/applications"
	bizscope "github.com/duanxldragon/pantheon-base/backend/modules/business/bizscope"
	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	cicd "github.com/duanxldragon/pantheon-base/backend/modules/business/cicd"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cicd/argocd"
	cmdb "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	cmdbremote "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/credential"
	deploy "github.com/duanxldragon/pantheon-base/backend/modules/business/deploy"
	filedist "github.com/duanxldragon/pantheon-base/backend/modules/business/filedist"
	k8s "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/modulegovernance"
	observability "github.com/duanxldragon/pantheon-base/backend/modules/business/observability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Preflight is the read-only startup adapter registered by the canonical
// overlay generator before Base business retirement cleanup can have effects.
func Preflight(db *gorm.DB) error {
	_, err := observability.QueryWorkspaceMaintenanceReady(db)
	return err
}

func bootstrapObservability(db *gorm.DB, enabled bool) {
	if !enabled {
		return
	}
	if err := Preflight(db); err != nil {
		panic(err)
	}
	if err := observability.RegisterQueryPolicies(); err != nil {
		panic(err)
	}
	if database.ShouldAutoMigrate() {
		if err := observability.BootstrapQueryWorkspaceDevelopment(db); err != nil {
			panic(err)
		}
	}
	if err := observability.QueryWorkspaceReady(db); err != nil {
		panic(err)
	}
}

// observabilityDesiredEnabled reads the persisted governance intent without
// initializing the governance routes. A missing table/row means the module is
// enabled, matching the pre-governance default.
func observabilityDesiredEnabled(db *gorm.DB) bool {
	if db == nil || !db.Migrator().HasTable("biz_ops_module_state") {
		return true
	}
	service := modulegovernance.NewService(db)
	desired, _, err := service.DesiredStates(context.Background())
	if err != nil {
		return true
	}
	return modulegovernance.EnabledSet(desired)[moduleObservability]
}

func initGovernancePlan(r *gin.RouterGroup, db *gorm.DB) (*modulegovernance.Service, *ModulePlan) {
	governance, err := modulegovernance.InitModule(r, db)
	if err != nil {
		panic(err)
	}
	plan, err := BuildModulePlan(context.Background(), governance)
	if err != nil {
		panic(err)
	}
	governance.SetPlanSnapshot(plan)
	if err := hideDisabledModuleMenus(db, plan); err != nil {
		panic(err)
	}
	return governance, plan
}

func newInitLifecycle(governance *modulegovernance.Service) *LifecycleManager {
	lifecycle := NewLifecycleManager(defaultBackgroundStopTimeout)
	lifecycle.SetOnChange(func(statuses []BackgroundTaskStatus) {
		tasks := make([]modulegovernance.BackgroundTaskState, 0, len(statuses))
		for _, item := range statuses {
			tasks = append(tasks, modulegovernance.BackgroundTaskState{
				Name:      item.Name,
				ModuleID:  item.ModuleID,
				Running:   item.Running,
				LastError: item.LastError,
			})
		}
		governance.SetBackgroundTasks(tasks)
	})
	return lifecycle
}

// Shared CMDB capability: created before BizScope because BizScope consumes
// host ownership operations, but only exposed to modules when CMDB is
// enabled in the plan.
func initCMDBShared(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan) (cmdb.DeployCMDBCapability, *bizscope.Service, func(string) bool) {
	cmdbConcrete := cmdb.NewDeployCMDBCapability(db)
	cmdbIntegration := func(integrationID string) bool {
		if !plan.IntegrationEnabled(integrationID) {
			return false
		}
		if integrationID == "cmdb.bizscope.ownership" {
			return plan.ModuleEnabled(moduleBizScope)
		}
		return true
	}
	cmdbConcrete.SetIntegrationEnabledChecker(cmdbIntegration)
	var cmdbCapability cmdb.DeployCMDBCapability
	if plan.ModuleEnabled(moduleCMDB) {
		cmdbCapability = cmdbConcrete
	}
	var bizScopeService *bizscope.Service
	if plan.ModuleEnabled(moduleBizScope) {
		deps := bizscope.ServiceDependencies{}
		if cmdbCapability != nil {
			deps.HostReader = cmdbCapability
			deps.OwnershipCommand = cmdbCapability
		}
		bizScopeService = bizscope.InitBizScopeModule(r, db, deps)
	}
	if bizScopeService != nil {
		cmdbConcrete.SetBizScopeReader(bizScopeService)
	}
	return cmdbCapability, bizScopeService, cmdbIntegration
}

func initHostService(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan, cmdbIntegration func(string) bool, bizScopeService *bizscope.Service) *host.HostService {
	if !plan.ModuleEnabled(moduleCMDB) {
		return nil
	}
	var hostService *host.HostService
	if bizScopeService != nil {
		hostService = cmdb.InitCmdbModule(r, db, bizScopeService)
	} else {
		hostService = cmdb.InitCmdbModule(r, db)
	}
	hostService.SetIntegrationEnabledChecker(cmdbIntegration)
	return hostService
}

func initCredentialAndRemote(r *gin.RouterGroup, db *gorm.DB, hostService *host.HostService, bizScopeService *bizscope.Service, lifecycle *LifecycleManager) {
	var credentialService *credential.Service
	if bizScopeService != nil {
		credentialService = credential.NewService(db, bizScopeService)
	} else {
		credentialService = credential.NewService(db)
	}
	if err := credentialService.Migrate(); err != nil {
		panic(err)
	}
	if hostService != nil {
		credentialAdapter := newCMDBCredentialAdapter(credentialService)
		if credentialAdapter != nil {
			hostService.SetCredentialResolver(credentialAdapter)
			recorder := cmdbremote.NewRecorder(db)
			if err := cmdb.InitCmdbRemoteAccess(r, db, hostService, credentialAdapter, recorder, remoteaccess.DefaultLimits(), lifecycle); err != nil {
				panic(err)
			}
		}
	}
}

func k8sIntegrationChecker(plan *ModulePlan) func(string) bool {
	return func(integrationID string) bool {
		if !plan.IntegrationEnabled(integrationID) {
			return false
		}
		switch integrationID {
		case "k8s.cmdb.remote_install", "k8s.cmdb.vm_discovery":
			return plan.ModuleEnabled(moduleCMDB)
		case "k8s.bizscope.scope":
			return plan.ModuleEnabled(moduleBizScope)
		default:
			return true
		}
	}
}

func initK8sModule(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan, hostService *host.HostService, cmdbCapability cmdb.DeployCMDBCapability, bizScopeService *bizscope.Service, lifecycle *LifecycleManager) bizcap.K8sTargetReader {
	if !plan.ModuleEnabled(moduleK8s) {
		return nil
	}
	k8sOptions := k8s.Options{
		IntegrationEnabled: k8sIntegrationChecker(plan),
		Lifecycle:          lifecycle,
	}
	if hostDiscovery, ok := cmdbCapability.(bizcap.CMDBHostDiscoveryCapability); ok {
		k8sOptions.HostDiscovery = hostDiscovery
	}
	var hostLookup bizcap.HostLookupReader
	if hostService != nil {
		hostLookup = hostService
	}
	if bizScopeService != nil {
		return k8s.InitK8sModuleWithOptions(r, db, hostLookup, k8sOptions, bizScopeService)
	}
	return k8s.InitK8sModuleWithOptions(r, db, hostLookup, k8sOptions)
}

func serviceIntegrationChecker(plan *ModulePlan) func(string) bool {
	return func(integrationID string) bool {
		if !plan.IntegrationEnabled(integrationID) {
			return false
		}
		switch integrationID {
		case "applications.cmdb.host", "service.cmdb.host":
			return plan.ModuleEnabled(moduleCMDB)
		case "applications.k8s.target", "service.k8s.target":
			return plan.ModuleEnabled(moduleK8s)
		case "applications.bizscope.scope", "service.bizscope.scope":
			return plan.ModuleEnabled(moduleBizScope)
		default:
			return true
		}
	}
}

func initApplicationsModule(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan, bizScopeService *bizscope.Service, cmdbCapability cmdb.DeployCMDBCapability, k8sReader bizcap.K8sTargetReader) opsapplications.Reader {
	if !plan.ModuleEnabled(moduleApplications) {
		return nil
	}
	deps := opsapplications.Dependencies{}
	if bizScopeService != nil {
		deps.BizScopeReader = bizScopeService
		deps.EnvironmentReader = bizScopeService
	}
	if cmdbCapability != nil {
		deps.CMDBReader = cmdbCapability
	}
	if k8sReader != nil {
		deps.K8sReader = k8sReader
	}
	serviceReader := opsapplications.InitApplicationsModule(r, db, deps)
	if manager, ok := serviceReader.(*opsapplications.Manager); ok && manager != nil {
		manager.SetIntegrationEnabledChecker(serviceIntegrationChecker(plan))
	}
	return serviceReader
}

func deployIntegrationChecker(plan *ModulePlan) func(string) bool {
	return func(integrationID string) bool {
		if !plan.IntegrationEnabled(integrationID) {
			return false
		}
		switch integrationID {
		case "deploy.cmdb.hosts":
			return plan.ModuleEnabled(moduleCMDB)
		case "deploy.bizscope.scope":
			return plan.ModuleEnabled(moduleBizScope)
		case "deploy.applications.state", "deploy.service.state":
			return plan.ModuleEnabled(moduleApplications)
		default:
			return true
		}
	}
}

func initDeployModule(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan, cmdbCapability cmdb.DeployCMDBCapability, serviceReader opsapplications.Reader, bizScopeService *bizscope.Service) *deploy.DeployService {
	if !plan.ModuleEnabled(moduleDeploy) || serviceReader == nil || cmdbCapability == nil {
		return nil
	}
	var bizScopeReaders []bizcap.BizScopeReader
	if bizScopeService != nil {
		bizScopeReaders = append(bizScopeReaders, bizScopeService)
	}
	var deployService *deploy.DeployService
	if manager, ok := serviceReader.(*opsapplications.Manager); ok && manager != nil {
		deployService = deploy.InitDeployModuleWithServiceOwner(r, db, cmdbCapability, serviceReader, manager, manager.WithServiceInstanceStateTransaction, bizScopeReaders...)
	} else if stateApplier, ok := serviceReader.(bizcap.ServiceInstanceStateApplier); ok {
		deployService = deploy.InitDeployModuleWithServiceOwner(r, db, cmdbCapability, serviceReader, stateApplier, nil, bizScopeReaders...)
	} else {
		deployService = deploy.InitDeployModuleWithServiceOwner(r, db, cmdbCapability, serviceReader, nil, nil, bizScopeReaders...)
	}
	deployService.SetIntegrationEnabledChecker(deployIntegrationChecker(plan))
	return deployService
}

func wireHostServiceReference(hostService *host.HostService, serviceReader opsapplications.Reader, db *gorm.DB) {
	if hostService == nil {
		return
	}
	if referenceReader, ok := serviceReader.(bizcap.ServiceInstanceReferenceReader); ok {
		hostService.SetServiceInstanceReferenceReader(referenceReader)
		return
	}
	// Service is disabled (or unavailable): keep host reference
	// protection active against historical service instance rows.
	hostService.SetServiceInstanceReferenceReader(disabledServiceReferenceGuard{db: db})
}

func wireBizScopeReferenceReaders(bizScopeService *bizscope.Service, serviceReader opsapplications.Reader, k8sReader bizcap.K8sTargetReader, deployService *deploy.DeployService) {
	if bizScopeService == nil {
		return
	}
	readers := make([]bizcap.BizScopeReferenceReader, 0, 3)
	if reader, ok := serviceReader.(bizcap.BizScopeReferenceReader); ok {
		readers = append(readers, reader)
	}
	if reader, ok := k8sReader.(bizcap.BizScopeReferenceReader); ok {
		readers = append(readers, reader)
	}
	if deployService != nil {
		readers = append(readers, deployService)
	}
	bizScopeService.SetReferenceReaders(readers...)
}

func observabilityIntegrationChecker(plan *ModulePlan) func(string) bool {
	return func(integrationID string) bool {
		if !plan.IntegrationEnabled(integrationID) {
			return false
		}
		switch integrationID {
		case "observability.bizscope.filter":
			return plan.ModuleEnabled(moduleBizScope)
		case "observability.cmdb.host_target":
			return plan.ModuleEnabled(moduleCMDB)
		default:
			return true
		}
	}
}

func initObservabilityModule(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan, bizScopeService *bizscope.Service, cmdbCapability cmdb.DeployCMDBCapability, lifecycle *LifecycleManager) *observability.ObservabilityModule {
	if !plan.ModuleEnabled(moduleObservability) {
		return nil
	}
	observabilityModule := observability.InitObservabilityModule(r, db)
	if cmdbCapability != nil {
		observabilityModule.SetHostReader(cmdbCapability)
	}
	if bizScopeService != nil {
		observabilityModule.SetBizScopeReader(bizScopeService)
	}
	if err := observabilityModule.Migrate(db); err != nil {
		panic(err)
	}
	observabilityModule.RegisterRoutes(r)
	observabilityModule.SetIntegrationEnabledChecker(observabilityIntegrationChecker(plan))
	lifecycle.AddStarter("observability-alert-evaluator", moduleObservability, func(ctx context.Context) error {
		observabilityModule.StartBackground(ctx)
		return nil
	}, observabilityModule.StopBackground)
	return observabilityModule
}

// ArgoCD (CICD) module: v1.2 real integration is active — the client wires
// create/sync/rollback/delete to the ArgoCD API, credentials are encrypted,
// and routes run under the DataScopedGroup authz chain.
func initCICDModule(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan, lifecycle *LifecycleManager) *argocd.ArgoCDService {
	if !plan.ModuleEnabled(moduleCICD) {
		return nil
	}
	argocdService := cicd.InitCICDModule(r, db)
	if !plan.IntegrationEnabled("cicd.argocd.reconcile") {
		return argocdService
	}
	reconciler := argocd.NewReconciler(db, 30*time.Second)
	lifecycle.AddRunner("argocd-reconciler", moduleCICD, func(ctx context.Context) {
		reconciler.Start(ctx)
	}, reconciler.Stop)
	return argocdService
}

func initFileDistModule(r *gin.RouterGroup, db *gorm.DB, plan *ModulePlan, cmdbCapability cmdb.DeployCMDBCapability, lifecycle *LifecycleManager) *filedist.FileDistModule {
	if !plan.ModuleEnabled(moduleFileDist) {
		return nil
	}
	fileDistModule := filedist.InitFileDistModule(r, db, resolveFileDistUploadDir())
	if plan.IntegrationEnabled("filedist.cmdb.targets") {
		if provider, ok := cmdbCapability.(cmdb.TargetSelectionCapability); ok {
			fileDistModule.SetTargetSelectionCapability(provider)
		}
	}
	if jobAuthorizer, err := contracts.RegisteredBusinessJobAuthorizationReader(); err == nil && jobAuthorizer != nil {
		fileDistModule.SetFileDistributionAuthorizer(newFileDistJobAuthorizer(db, jobAuthorizer))
	}
	if err := fileDistModule.Migrate(db); err != nil {
		panic(err)
	}
	fileDistModule.RegisterRoutes(r)
	lifecycle.AddStarter("filedist-runtime", moduleFileDist, fileDistModule.Start, fileDistModule.Stop)
	return fileDistModule
}

func startLifecycle(lifecycle *LifecycleManager) {
	if err := lifecycle.Start(context.Background()); err != nil {
		_ = lifecycle.Stop(context.Background())
		panic(err)
	}
	contracts.RegisterShutdownHook("ops-background-loops", func(shutdownCtx context.Context) error {
		return lifecycle.Stop(shutdownCtx)
	})
}

func applyRuntimeStates(governance *modulegovernance.Service, plan *ModulePlan) {
	now := time.Now()
	for _, descriptor := range modulegovernance.Catalog() {
		if plan.ModuleEnabled(descriptor.ID) {
			governance.SetRuntimeState(descriptor.ID, modulegovernance.RuntimeActive, "", plan.ConfigVersion(descriptor.ID), &now)
		} else {
			governance.SetRuntimeState(descriptor.ID, modulegovernance.RuntimeDisabled, "", plan.ConfigVersion(descriptor.ID), nil)
		}
	}
}

// Init wires all Ops business modules into the business router group.
//
// Startup phases follow the module governance design: preflight, governance
// migration + plan validation, capability creation, module initialization in
// dependency order, route registration, background task start and the unified
// shutdown hook. Default configuration enables every visible module, keeping
// the pre-governance behavior unchanged.
func Init(r *gin.RouterGroup, db *gorm.DB) {
	bootstrapObservability(db, observabilityDesiredEnabled(db))
	governance, plan := initGovernancePlan(r, db)
	r.Use(modulegovernance.DisabledModuleWriteGuard(DisabledModuleRoutePrefixes(plan)))
	lifecycle := newInitLifecycle(governance)
	cmdbCapability, bizScopeService, cmdbIntegration := initCMDBShared(r, db, plan)
	hostService := initHostService(r, db, plan, cmdbIntegration, bizScopeService)
	initCredentialAndRemote(r, db, hostService, bizScopeService, lifecycle)
	k8sReader := initK8sModule(r, db, plan, hostService, cmdbCapability, bizScopeService, lifecycle)
	serviceReader := initApplicationsModule(r, db, plan, bizScopeService, cmdbCapability, k8sReader)
	deployService := initDeployModule(r, db, plan, cmdbCapability, serviceReader, bizScopeService)
	wireHostServiceReference(hostService, serviceReader, db)
	wireBizScopeReferenceReaders(bizScopeService, serviceReader, k8sReader, deployService)
	observabilityModule := initObservabilityModule(r, db, plan, bizScopeService, cmdbCapability, lifecycle)
	argocdService := initCICDModule(r, db, plan, lifecycle)
	fileDistModule := initFileDistModule(r, db, plan, cmdbCapability, lifecycle)
	if deployService != nil {
		lifecycle.AddRunner("deploy-queue-reconciler", moduleDeploy, func(ctx context.Context) {
			deployService.RunQueueReconciler(ctx)
		}, nil)
	}
	contracts.RegisterDashboardSectionProvider(newOpsDashboardProvider(db, observabilityModule, k8sReader, deployService, fileDistModule, argocdService))
	registerOpsInitModule(r, db)
	startLifecycle(lifecycle)
	applyRuntimeStates(governance, plan)
}
