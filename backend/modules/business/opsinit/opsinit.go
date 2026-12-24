// Package opsinit is the Ops business overlay composition root. It replaces
// the historical hand-edited business_overlay_registry.go: the rebuild
// generator emits a single opsinit.Init(r, db) call and this file owns all
// cross-module wiring, including the business-scoped idempotency middleware
// that used to be registered globally in the (base-owned) server main.go.
package opsinit

import (
	"context"
	"time"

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
	opsservice "github.com/duanxldragon/pantheon-base/backend/modules/business/service"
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

// Init wires all Ops business modules into the business router group.
//
// Startup phases follow the module governance design: preflight, governance
// migration + plan validation, capability creation, module initialization in
// dependency order, route registration, background task start and the unified
// shutdown hook. Default configuration enables every visible module, keeping
// the pre-governance behavior unchanged.
func Init(r *gin.RouterGroup, db *gorm.DB) {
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

	// Idempotency protection for business write endpoints. Scoped to the
	// business router group (migrated from the former global main.go
	// registration); requests without X-Idempotency-Key pass through.
	if database.RDB != nil {
		r.Use(NewIdempotencyMiddleware(database.RDB).Handle())
	}

	// Shared CMDB capability: created before BizScope because BizScope consumes
	// host ownership operations, but only exposed to modules when CMDB is
	// enabled in the plan.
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

	var hostService *host.HostService
	if plan.ModuleEnabled(moduleCMDB) {
		if bizScopeService != nil {
			hostService = cmdb.InitCmdbModule(r, db, bizScopeService)
		} else {
			hostService = cmdb.InitCmdbModule(r, db)
		}
		hostService.SetIntegrationEnabledChecker(cmdbIntegration)
	}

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

	var k8sReader bizcap.K8sTargetReader
	if plan.ModuleEnabled(moduleK8s) {
		k8sOptions := k8s.Options{
			IntegrationEnabled: func(integrationID string) bool {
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
			},
			Lifecycle: lifecycle,
		}
		if hostDiscovery, ok := cmdbCapability.(bizcap.CMDBHostDiscoveryCapability); ok {
			k8sOptions.HostDiscovery = hostDiscovery
		}
		if bizScopeService != nil {
			k8sReader = k8s.InitK8sModuleWithOptions(r, db, hostService, k8sOptions, bizScopeService)
		} else {
			k8sReader = k8s.InitK8sModuleWithOptions(r, db, hostService, k8sOptions)
		}
	}

	var serviceReader opsservice.Reader
	if plan.ModuleEnabled(moduleService) {
		deps := opsservice.Dependencies{}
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
		serviceReader = opsservice.InitServiceModule(r, db, deps)
		if manager, ok := serviceReader.(*opsservice.Manager); ok && manager != nil {
			manager.SetIntegrationEnabledChecker(func(integrationID string) bool {
				if !plan.IntegrationEnabled(integrationID) {
					return false
				}
				switch integrationID {
				case "service.cmdb.host":
					return plan.ModuleEnabled(moduleCMDB)
				case "service.k8s.target":
					return plan.ModuleEnabled(moduleK8s)
				case "service.bizscope.scope":
					return plan.ModuleEnabled(moduleBizScope)
				default:
					return true
				}
			})
		}
	}

	var deployService *deploy.DeployService
	if plan.ModuleEnabled(moduleDeploy) && serviceReader != nil && cmdbCapability != nil {
		var bizScopeReaders []bizcap.BizScopeReader
		if bizScopeService != nil {
			bizScopeReaders = append(bizScopeReaders, bizScopeService)
		}
		if manager, ok := serviceReader.(*opsservice.Manager); ok && manager != nil {
			deployService = deploy.InitDeployModuleWithServiceOwner(r, db, cmdbCapability, serviceReader, manager, manager.WithServiceInstanceStateTransaction, bizScopeReaders...)
		} else if stateApplier, ok := serviceReader.(bizcap.ServiceInstanceStateApplier); ok {
			deployService = deploy.InitDeployModuleWithServiceOwner(r, db, cmdbCapability, serviceReader, stateApplier, nil, bizScopeReaders...)
		} else {
			deployService = deploy.InitDeployModuleWithServiceOwner(r, db, cmdbCapability, serviceReader, nil, nil, bizScopeReaders...)
		}
		deployService.SetIntegrationEnabledChecker(func(integrationID string) bool {
			if !plan.IntegrationEnabled(integrationID) {
				return false
			}
			switch integrationID {
			case "deploy.cmdb.hosts":
				return plan.ModuleEnabled(moduleCMDB)
			case "deploy.bizscope.scope":
				return plan.ModuleEnabled(moduleBizScope)
			case "deploy.service.state":
				return plan.ModuleEnabled(moduleService)
			default:
				return true
			}
		})
	}
	if hostService != nil {
		if referenceReader, ok := serviceReader.(bizcap.ServiceInstanceReferenceReader); ok {
			hostService.SetServiceInstanceReferenceReader(referenceReader)
		} else {
			// Service is disabled (or unavailable): keep host reference
			// protection active against historical service instance rows.
			hostService.SetServiceInstanceReferenceReader(disabledServiceReferenceGuard{db: db})
		}
	}

	var observabilityModule *observability.ObservabilityModule
	if plan.ModuleEnabled(moduleObservability) {
		observabilityModule = observability.InitObservabilityModule(r, db, bizScopeService)
		if err := observabilityModule.Migrate(db); err != nil {
			panic(err)
		}
		observabilityModule.RegisterRoutes(r)
		observabilityModule.SetIntegrationEnabledChecker(func(integrationID string) bool {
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
		})
		lifecycle.AddStarter("observability-alert-evaluator", moduleObservability, func(ctx context.Context) error {
			observabilityModule.StartBackground(ctx)
			return nil
		}, observabilityModule.StopBackground)
	}

	// ArgoCD (CICD) module: v1.2 real integration is active — the client wires
	// create/sync/rollback/delete to the ArgoCD API, credentials are encrypted,
	// and routes run under the DataScopedGroup authz chain.
	if plan.ModuleEnabled(moduleCICD) {
		_ = cicd.InitCICDModule(r, db)
		if plan.IntegrationEnabled("cicd.argocd.reconcile") {
			reconciler := argocd.NewReconciler(db, 30*time.Second)
			lifecycle.AddRunner("argocd-reconciler", moduleCICD, func(ctx context.Context) {
				reconciler.Start(ctx)
			}, reconciler.Stop)
		}
	}

	if plan.ModuleEnabled(moduleFileDist) {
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
	}

	if deployService != nil {
		lifecycle.AddRunner("deploy-queue-reconciler", moduleDeploy, func(ctx context.Context) {
			deployService.RunQueueReconciler(ctx)
		}, nil)
	}

	contracts.RegisterDashboardSectionProvider(newOpsDashboardProvider(db))
	registerOpsInitModule(r, db)

	if err := lifecycle.Start(context.Background()); err != nil {
		_ = lifecycle.Stop(context.Background())
		panic(err)
	}
	contracts.RegisterShutdownHook("ops-background-loops", func(shutdownCtx context.Context) error {
		return lifecycle.Stop(shutdownCtx)
	})

	now := time.Now()
	for _, descriptor := range modulegovernance.Catalog() {
		if plan.ModuleEnabled(descriptor.ID) {
			governance.SetRuntimeState(descriptor.ID, modulegovernance.RuntimeActive, "", plan.ConfigVersion(descriptor.ID), &now)
		} else {
			governance.SetRuntimeState(descriptor.ID, modulegovernance.RuntimeDisabled, "", plan.ConfigVersion(descriptor.ID), nil)
		}
	}
}
