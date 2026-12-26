package k8s

import (
	"context"
	"strconv"
	"sync/atomic"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/backup"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/configmap"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/helm"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/ingress"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/install"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/rbac"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/release"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/secret"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/service"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/storage"
	k8ssync "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/sync"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/workload"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/logging"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

const (
	k8sModuleKey               = "business.k8s"
	businessK8sMenu            = "business.k8s.menu"
	operationsK8sClusterMenu   = "operations.k8s.cluster.menu"
	operationsK8sWorkloadMenu  = "operations.k8s.workload.menu"
	operationsK8sReleaseMenu   = "operations.k8s.release.menu"
	operationsK8sServiceMenu   = "operations.k8s.service.menu"
	k8sClusterPermViewKey      = "business.k8s.cluster.permission.view"
	k8sClusterPermCreateKey    = "business.k8s.cluster.permission.create"
	k8sClusterPermUpdateKey    = "business.k8s.cluster.permission.update"
	k8sClusterPermDeleteKey    = "business.k8s.cluster.permission.delete"
	k8sClusterPermSyncKey      = "business.k8s.cluster.permission.sync"
	k8sClusterPermNodesKey     = "business.k8s.cluster.permission.nodes"
	k8sWorkloadPermViewKey     = "business.k8s.workload.permission.view"
	k8sWorkloadPermUpdateKey   = "business.k8s.workload.permission.update"
	k8sWorkloadPermScaleKey    = "business.k8s.workload.permission.scale"
	k8sWorkloadPermRestartKey  = "business.k8s.workload.permission.restart"
	k8sWorkloadPermLogsKey     = "business.k8s.workload.permission.logs"
	k8sNamespacePermViewKey    = "business.k8s.namespace.permission.view"
	k8sNamespacePermCreateKey  = "business.k8s.namespace.permission.create"
	k8sNamespacePermDeleteKey  = "business.k8s.namespace.permission.delete"
	k8sConfigMapPermViewKey    = "business.k8s.configmap.permission.view"
	k8sConfigMapPermCreateKey  = "business.k8s.configmap.permission.create"
	k8sConfigMapPermUpdateKey  = "business.k8s.configmap.permission.update"
	k8sConfigMapPermDeleteKey  = "business.k8s.configmap.permission.delete"
	k8sSecretPermViewKey       = "business.k8s.secret.permission.view"   //nolint:gosec // permission key, not secret material
	k8sSecretPermCreateKey     = "business.k8s.secret.permission.create" //nolint:gosec // permission key, not secret material
	k8sSecretPermUpdateKey     = "business.k8s.secret.permission.update" //nolint:gosec // permission key, not secret material
	k8sSecretPermDeleteKey     = "business.k8s.secret.permission.delete" //nolint:gosec // permission key, not secret material
	k8sReleasePermViewKey      = "business.k8s.release.permission.view"
	k8sReleasePermCreateKey    = "business.k8s.release.permission.create"
	k8sReleasePermRollbackKey  = "business.k8s.release.permission.rollback"
	k8sReleasePermReconcileKey = "business.k8s.release.permission.reconcile"
	operationsK8sIngressMenu   = "operations.k8s.ingress.menu"
	k8sIngressPermViewKey      = "business.k8s.ingress.permission.view"
	k8sIngressPermCreateKey    = "business.k8s.ingress.permission.create"
	k8sIngressPermUpdateKey    = "business.k8s.ingress.permission.update"
	k8sIngressPermDeleteKey    = "business.k8s.ingress.permission.delete"
	operationsK8sStorageMenu   = "operations.k8s.storage.menu"
	k8sStoragePermViewKey      = "business.k8s.storage.permission.view"
	k8sStoragePermCreateKey    = "business.k8s.storage.permission.create"
	k8sStoragePermUpdateKey    = "business.k8s.storage.permission.update"
	k8sStoragePermDeleteKey    = "business.k8s.storage.permission.delete"
	k8sServicePermViewKey      = "business.k8s.service.permission.view"
	k8sServicePermCreateKey    = "business.k8s.service.permission.create"
	k8sServicePermUpdateKey    = "business.k8s.service.permission.update"
	k8sServicePermDeleteKey    = "business.k8s.service.permission.delete"
	k8sServiceEntityKey        = "k8s-service"
	k8sNamespaceCreateTitleZh  = "创建命名空间"
	k8sConfigMapCreateTitleZh  = "创建 ConfigMap"
	k8sConfigMapCreateTitleEn  = "Create ConfigMap"
	// gosec G101 reads a high-entropy CJK literal bound to a "Secret"-named
	// constant as a hardcoded credential, so the display constants use the
	// "sensitive" wording; the values stay plain literals for the static sensor.
	k8sSensitiveCreateTitleZh = "创建 Secret"
	k8sSensitiveCreateTitleEn = "Create Secret"
	// Velero backup module is disabled in v1.0; the menu/permission keys are
	// retained as constants for the v1.2 re-enablement (unused in v1.0).
	operationsK8sBackupMenu = "operations.k8s.backup.menu"
	k8sBackupPermViewKey    = "business.k8s.backup.permission.view"
	k8sBackupPermCreateKey  = "business.k8s.backup.permission.create"
	k8sBackupPermUpdateKey  = "business.k8s.backup.permission.update"
	k8sBackupPermDeleteKey  = "business.k8s.backup.permission.delete"
	operationsK8sRbacMenu   = "operations.k8s.rbac.menu"
	operationsK8sSyncMenu   = "operations.k8s.sync.menu"
	operationsK8sOidcMenu   = "operations.k8s.oidc.menu"
	k8sRbacPermViewKey      = "business.k8s.rbac.permission.view"
	k8sRbacPermCreateKey    = "business.k8s.rbac.permission.create"
	k8sRbacPermUpdateKey    = "business.k8s.rbac.permission.update"
	k8sRbacPermApproveKey   = "business.k8s.rbac.permission.approve"
	k8sRbacPermRevokeKey    = "business.k8s.rbac.permission.revoke"
	k8sRbacPermDeleteKey    = "business.k8s.rbac.permission.delete"
	k8sRbacPermReconcileKey = "business.k8s.rbac.permission.reconcile"
	k8sRbacPermDriftKey     = "business.k8s.rbac.permission.drift"
	k8sOidcPermViewKey      = "business.k8s.oidc.permission.view"
	k8sOidcPermUpdateKey    = "business.k8s.oidc.permission.update"
	k8sOidcPermExportKey    = "business.k8s.oidc.permission.export"
	k8sSyncPermViewKey      = "business.k8s.sync.permission.view"
	k8sSyncPermCreateKey    = "business.k8s.sync.permission.create"
	k8sSyncPermUpdateKey    = "business.k8s.sync.permission.update"
	k8sSyncPermDeleteKey    = "business.k8s.sync.permission.delete"
	k8sSyncPermSyncKey      = "business.k8s.sync.permission.sync"
	menuPathWhereClause     = "path = ?"
)

const k8sRoutePath = "/business/k8s"

var fallbackHookSeq atomic.Uint64

// BackgroundLifecycle lets the composition root own K8s background task
// lifecycle (start, reverse-order stop, timeout and diagnostics).
type BackgroundLifecycle interface {
	AddStarter(name, moduleID string, start func(context.Context) error, stop func())
	AddRunner(name, moduleID string, run func(context.Context), stop func())
}

// Options carries optional composition-root seams for the K8s module.
type Options struct {
	// IntegrationEnabled reports whether an optional cross-module integration
	// is enabled. Nil means enabled.
	IntegrationEnabled func(string) bool
	// Lifecycle receives background tasks instead of module-local hooks when set.
	Lifecycle BackgroundLifecycle
	// HostDiscovery lets the VM discovery adapter and lineage match hosts through
	// the CMDB capability instead of reading CMDB tables directly.
	HostDiscovery bizcap.CMDBHostDiscoveryCapability
}

// InitK8sModule registers Kubernetes business modules and returns target capabilities.
func InitK8sModule(r *gin.RouterGroup, db *gorm.DB, hostService *host.HostService, readers ...bizcap.BizScopeReader) bizcap.K8sTargetReader {
	return InitK8sModuleWithOptions(r, db, hostService, Options{}, readers...)
}

// InitK8sModuleWithOptions is InitK8sModule with explicit optional seams.
// hostService is optional: when nil (CMDB disabled), K8s core still starts and
// the install sub-feature returns integration_disabled.
func initFallbackBackgroundContext(options Options) context.Context {
	if options.Lifecycle != nil {
		return nil
	}
	fallback := newFallbackBackgroundContext()
	ctx := fallback.ctx()
	hookName := "k8s-background-context-" + strconv.FormatUint(fallbackHookSeq.Add(1), 10)
	contracts.RegisterShutdownHook(hookName, func(context.Context) error {
		fallback.stop()
		return nil
	})
	return ctx
}

func initInstallService(r *gin.RouterGroup, db *gorm.DB, hostService *host.HostService, options Options, clusterSvc *cluster.ClusterService) *install.InstallService {
	// Initialize K8s Install module: canonical routes live under
	// /api/v1/business/k8s/installs (registered below), while retaining the
	// legacy /api/v1/install group for backward compatibility.
	installGroup, err := contracts.TenantScopedBusinessGroup(r, "/install", contracts.BusinessTenantGroupOptions{DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true})
	if err != nil {
		panic(err)
	}
	installGroup.Use(k8sIdentityAndSecurityMiddleware())
	installSvc := install.InitInstallModule(installGroup, db, hostService)
	installSvc.SetClusterService(clusterSvc)
	if options.IntegrationEnabled != nil {
		installSvc.SetIntegrationEnabledChecker(options.IntegrationEnabled)
	}
	return installSvc
}

func initBackupService(r *gin.RouterGroup, db *gorm.DB, options Options, fallbackCtx context.Context, clusterSvc *cluster.ClusterService, namespaceSvc *namespace.NamespaceService) {
	// Velero Backup module (v1.2 real integration: CRD create/delete, status
	// reconciler, tenant + data scope on reads). Routes use the same
	// fail-closed tenant group as the rest of the k8s module.
	backupGroup, err := contracts.TenantScopedBusinessGroup(r, k8sRoutePath, contracts.BusinessTenantGroupOptions{DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true})
	if err != nil {
		panic(err)
	}
	backupGroup.Use(k8sIdentityAndSecurityMiddleware())
	backup.InitBackupModule(backupGroup, db, clusterSvc, namespaceSvc)
	if options.Lifecycle != nil {
		backupRuntime := backup.NewBackgroundRuntime(db, clusterSvc)
		options.Lifecycle.AddStarter("k8s-backup-reconciler", k8sModuleKey,
			func(ctx context.Context) error { backupRuntime.Start(ctx); return nil },
			func() {
				ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
				defer cancel()
				_ = backupRuntime.Stop(ctx)
			})
		return
	}
	backupRuntime := backup.StartBackground(fallbackCtx, db, clusterSvc)
	contracts.RegisterShutdownHook("k8s-backup-reconciler", backupRuntime.Stop)
}

func registerRBACHooks(rbacSvc *rbac.K8sRBACService, db *gorm.DB) {
	if ownerReader, oErr := contracts.RegisteredBusinessOwnerLifecycleReader(); oErr == nil && ownerReader != nil {
		rbacSvc.Controller().SetOwnerLifecycleReader(ownerReader)
	}
	rbacSvc.Controller().SetUserActiveChecker(newDBOwnerActiveChecker(db))
	rbacSvc.Controller().SetAlertHandler(func(_ context.Context, ev rbac.RBACDriftEvent) {
		logging.Warn("k8s rbac security drift/revoke alert",
			zap.Uint64("tenantId", ev.TenantID),
			zap.Uint64("clusterId", ev.ClusterID),
			zap.Uint64("grantId", ev.GrantID),
			zap.String("driftType", ev.DriftType),
			zap.String("severity", ev.Severity),
			zap.String("binding", ev.BindingName),
			zap.String("details", ev.Details))
	})
	userHook := rbacSvc.UserStatusChangeHook()
	contracts.RegisterUserStatusChangeHook("k8s-rbac-revoke", func(ctx context.Context, evt contracts.UserStatusChangeEvent) {
		if err := userHook(ctx, evt.TenantID, evt.UserID, evt.Action); err != nil {
			logging.Warn("k8s rbac user status revocation hook failed",
				zap.Uint64("tenantId", evt.TenantID),
				zap.Uint64("userId", evt.UserID),
				zap.String("action", evt.Action),
				zap.Error(err))
		}
	})
}

func wireRBACLifecycle(rbacSvc *rbac.K8sRBACService, options Options) {
	if options.Lifecycle != nil {
		options.Lifecycle.AddStarter("k8s-rbac-sync", k8sModuleKey,
			func(ctx context.Context) error { rbacSvc.Start(ctx); return nil },
			func() {
				ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
				defer cancel()
				_ = rbacSvc.Stop(ctx)
			})
		return
	}
	contracts.RegisterShutdownHook("k8s-rbac-sync", rbacSvc.Stop)
}

func initSyncCenter(db *gorm.DB, clusterSvc *cluster.ClusterService, options Options, readers []bizcap.BizScopeReader) *k8ssync.SyncEngine {
	syncEngine := k8ssync.InitSyncCenterModule(db, database.RDB, clusterSvc)
	if options.HostDiscovery != nil {
		syncEngine.SetHostDiscoveryCapability(options.HostDiscovery)
	}
	if len(readers) > 0 && readers[0] != nil {
		syncEngine.SetBizScopeReader(readers[0])
	}
	if options.IntegrationEnabled != nil {
		syncEngine.SetIntegrationEnabledChecker(options.IntegrationEnabled)
	}
	return syncEngine
}

func wireSyncLifecycle(syncEngine *k8ssync.SyncEngine, options Options) {
	if options.Lifecycle != nil {
		options.Lifecycle.AddStarter("k8s-sync-center", k8sModuleKey,
			func(ctx context.Context) error { syncEngine.Start(ctx); return nil },
			func() {
				ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
				defer cancel()
				_ = syncEngine.Stop(ctx)
			})
		return
	}
	contracts.RegisterShutdownHook("k8s-sync-center", syncEngine.Stop)
}

func InitK8sModuleWithOptions(r *gin.RouterGroup, db *gorm.DB, hostService *host.HostService, options Options, readers ...bizcap.BizScopeReader) bizcap.K8sTargetReader {
	if err := registerK8sPermissionRoutes(); err != nil {
		panic(err)
	}
	fallbackCtx := initFallbackBackgroundContext(options)
	clusterSvc := cluster.NewClusterService(db, readers...)
	if options.IntegrationEnabled != nil {
		clusterSvc.SetIntegrationEnabledChecker(options.IntegrationEnabled)
	}
	clusterHandler := cluster.NewClusterHandler(clusterSvc)
	namespaceSvc := namespace.NewNamespaceService(clusterSvc, db)
	namespaceHandler := namespace.NewNamespaceHandler(namespaceSvc)
	workloadSvc := workload.NewWorkloadService(clusterSvc, namespaceSvc)
	releaseSvc := release.NewReleaseService(db, clusterSvc, namespaceSvc)
	clusterSvc.SetReferenceChecker(releaseSvc)
	releaseHandler := release.NewReleaseHandler(releaseSvc)
	configMapSvc := configmap.NewConfigMapService(clusterSvc, namespaceSvc)
	secretSvc := secret.NewSecretService(clusterSvc, namespaceSvc)
	serviceSvc := service.NewServiceService(clusterSvc, namespaceSvc)

	helmSvc := helm.NewHelmService(db)
	helmSvc.SetK8sServices(clusterSvc, namespaceSvc)
	helmHandler := helm.NewHelmHandler(helmSvc)

	ingressSvc := ingress.NewIngressService(db, clusterSvc, namespaceSvc)
	storageSvc := storage.NewStorageService(db, clusterSvc, namespaceSvc)

	installSvc := initInstallService(r, db, hostService, options, clusterSvc)
	initBackupService(r, db, options, fallbackCtx, clusterSvc, namespaceSvc)

	// Initialize RBAC module (Stage 1/2/4) and wire Base lifecycle + user revocation hooks.
	rbacSvc := rbac.InitK8sRBACModule(r, db, clusterSvc)
	registerRBACHooks(rbacSvc, db)
	wireRBACLifecycle(rbacSvc, options)

	// Initialize Unified Sync Center module (Stage 3/5).
	syncEngine := initSyncCenter(db, clusterSvc, options, readers)
	wireSyncLifecycle(syncEngine, options)

	workloadHandler := workload.NewWorkloadHandler(workloadSvc, rbacSvc)
	configMapHandler := configmap.NewConfigMapHandler(configMapSvc, rbacSvc)
	secretHandler := secret.NewSecretHandler(secretSvc, rbacSvc)
	serviceHandler := service.NewServiceHandler(serviceSvc, rbacSvc)
	ingressHandler := ingress.NewIngressHandler(ingressSvc, rbacSvc)
	storageHandler := storage.NewStorageHandler(storageSvc, rbacSvc)

	contracts.RegisterBackendModules(r, db, contracts.FuncModule{
		ModuleName: k8sModuleKey,
		MigrateFunc: func(_ *gorm.DB) error {
			if err := migrateAll(db, clusterSvc, namespaceSvc, releaseSvc, helmSvc, ingressSvc, storageSvc, rbacSvc, installSvc, syncEngine); err != nil {
				return err
			}
			if options.Lifecycle == nil {
				rbacSvc.Start(fallbackCtx)
				syncEngine.Start(fallbackCtx)
			}
			return nil
		},
		BootstrapFunc: func(_ *gorm.DB) error {
			if err := migrateAll(db, clusterSvc, namespaceSvc, releaseSvc, helmSvc, ingressSvc, storageSvc, rbacSvc, installSvc, syncEngine); err != nil {
				return err
			}
			if options.Lifecycle == nil {
				rbacSvc.Start(fallbackCtx)
				syncEngine.Start(fallbackCtx)
			}
			return nil
		},
		SeedMenusFunc: seedMenus,
		SeedI18nFunc:  seedI18n,
		Register: func(r *gin.RouterGroup) {
			k8s, err := contracts.TenantScopedBusinessGroup(r, k8sRoutePath, contracts.BusinessTenantGroupOptions{DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true})
			if err != nil {
				panic(err)
			}
			k8s.Use(k8sIdentityAndSecurityMiddleware())

			clusterHandler.RegisterRoutes(k8s)
			namespaceHandler.RegisterRoutes(k8s)
			workloadHandler.RegisterRoutes(k8s)
			releaseHandler.RegisterRoutes(k8s)
			configMapHandler.RegisterRoutes(k8s)
			secretHandler.RegisterRoutes(k8s)
			serviceHandler.RegisterRoutes(k8s)
			helmHandler.RegisterRoutes(k8s)
			ingressHandler.RegisterRoutes(k8s)
			storageHandler.RegisterRoutes(k8s)
			installSvc.RegisterRoutes(k8s)
			rbacSvc.RegisterRoutes(k8s)
			syncEngine.RegisterRoutes(k8s)
		},
	})
	return NewTargetReader(clusterSvc)
}

func migrateAll(db *gorm.DB, services ...interface{ Migrate() error }) error {
	for _, svc := range services {
		if err := svc.Migrate(); err != nil {
			return err
		}
	}
	return nil
}

// k8sIdentityAndSecurityMiddleware enforces fail-closed impersonation header
// spoofing protection across ALL K8s routes, derives the canonical server-side
// K8s ImpersonationIdentity from the authenticated Ops session, and attaches a
// DualIdentityAuditRecorder so every user-initiated K8s API call logs both the
// real Ops actor and the effective K8s impersonated subject/groups.
func k8sIdentityAndSecurityMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if err := k8spkg.RejectSpoofedImpersonationHeaders(c.Request.Header); err != nil {
			common.FailWithError(c, common.CodeForbidden, err, err.Error())
			c.Abort()
			return
		}
		userID := common.GetUserID(c)
		if userID > 0 {
			tenantID := uint64(0)
			if tc := tenant.FromGin(c); tc != nil {
				tenantID = tc.TenantID
			}
			identity := k8spkg.ImpersonationIdentity{
				TenantID: tenantID,
				UserID:   userID,
				Username: c.GetString("username"),
			}
			ctx := k8spkg.WithImpersonationIdentity(c.Request.Context(), identity)
			ctx = k8spkg.WithDualIdentityAuditRecorder(ctx, func(audit k8spkg.DualIdentityAudit) {
				c.Set("k8s_dual_identity_audit", audit.ToAuditJSON())
				logging.Info("k8s dual-identity api access",
					zap.Uint64("clusterId", audit.ClusterID),
					zap.Uint64("tenantId", audit.TenantID),
					zap.Uint64("userId", audit.UserID),
					zap.String("opsUsername", audit.Username),
					zap.String("proxyIdentity", audit.ProxyIdentity),
					zap.String("impersonatedSubject", audit.ImpersonatedSubject),
					zap.Strings("impersonatedGroups", audit.ImpersonatedGroups))
			})
			c.Request = c.Request.WithContext(ctx)
		}
		c.Next()
	}
}

type dbOwnerActiveChecker struct {
	db *gorm.DB
}

func newDBOwnerActiveChecker(db *gorm.DB) *dbOwnerActiveChecker {
	return &dbOwnerActiveChecker{db: db}
}

// fallbackBackgroundContext owns the cancelable context used by background
// loops when the composition root did not supply an external lifecycle.
type fallbackBackgroundContext struct {
	ctxFn  func() context.Context
	cancel context.CancelFunc
}

func newFallbackBackgroundContext() *fallbackBackgroundContext {
	ctx, cancel := context.WithCancel(context.Background())
	return &fallbackBackgroundContext{ctxFn: func() context.Context { return ctx }, cancel: cancel}
}

func (f *fallbackBackgroundContext) ctx() context.Context {
	if f == nil || f.ctxFn == nil {
		return context.Background()
	}
	return f.ctxFn()
}

func (f *fallbackBackgroundContext) stop() {
	if f != nil && f.cancel != nil {
		f.cancel()
	}
}

// IsOwnerActive checks live enabled status in system_user and system_tenant
// (status=1 for active user, status='active' for active tenant) so single-user
// disable, delete, and tenant suspension always revoke K8s access cleanly.
func (c *dbOwnerActiveChecker) IsOwnerActive(ctx context.Context, tenantID, userID uint64) (bool, bool, error) {
	if c == nil || c.db == nil || userID == 0 {
		return true, true, nil
	}
	db := c.db.Session(&gorm.Session{Logger: logger.Discard}).WithContext(ctx)
	if !db.Migrator().HasTable("system_user") {
		return true, true, nil
	}
	var userActiveCount int64
	if err := db.Table("system_user").
		Where("id = ? AND deleted_at IS NULL AND status = 1", userID).
		Count(&userActiveCount).Error; err != nil {
		return false, false, err
	}
	tenantActive := true
	if tenantID > 0 && db.Migrator().HasTable(&tenant.Tenant{}) {
		var tenantActiveCount int64
		if err := db.Model(&tenant.Tenant{}).
			Where("id = ? AND status = ?", tenantID, tenant.TenantStatusActive).
			Count(&tenantActiveCount).Error; err != nil {
			return false, false, err
		}
		tenantActive = tenantActiveCount > 0
	}
	return tenantActive, userActiveCount > 0, nil
}
