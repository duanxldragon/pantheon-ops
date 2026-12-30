package k8s

import (
	"strings"
	"time"

	"gorm.io/gorm"
)

const (
	// Menu node keys referenced by both Key and ParentKey of the seed rows below.
	menuKeyCluster  = "k8s-cluster"
	menuKeyAccess   = "k8s-access"
	menuKeySync     = "k8s-sync"
	menuKeyWorkload = "k8s-workload"
	menuKeyRelease  = "k8s-release"
	menuKeyIngress  = "k8s-ingress"
	menuKeyStorage  = "k8s-storage"
	menuKeyBackup   = "k8s-backup"

	// Display texts reused across several k8s page groups.
	placeholderNamespaceZh = "输入命名空间"
	placeholderNamespaceEn = "Enter namespace"
	hintSelectClusterZh    = "请先选择集群"
	hintSelectClusterEn    = "Select a cluster first"
)

type menuSeed struct {
	Key        string
	ParentPath string
	ParentKey  string
	TitleKey   string
	Path       string
	Component  string
	PagePerm   string
	Perms      string
	Type       string
	Icon       string
	RouteName  string
	Module     string
	Sort       int
}

var seeds = []menuSeed{
	{
		Key:       "k8s",
		TitleKey:  businessK8sMenu,
		Path:      "/business/k8s",
		Type:      "M",
		Icon:      "cloud",
		RouteName: "k8s",
		Module:    k8sModuleKey,
		Sort:      6,
	},
	{
		Key:       menuKeyCluster,
		ParentKey: "k8s",
		TitleKey:  operationsK8sClusterMenu,
		Path:      "/business/k8s/cluster",
		Component: "business/k8s/cluster/ClusterList",
		PagePerm:  "business:k8s:cluster:list",
		Type:      "C",
		Icon:      "apps",
		RouteName: "k8s-cluster-list",
		Module:    k8sModuleKey,
		Sort:      1,
	},
	{
		Key:       menuKeyAccess,
		ParentKey: "k8s",
		TitleKey:  operationsK8sRbacMenu,
		Path:      "/business/k8s/access",
		Component: "business/k8s/rbac/K8sAccessPage",
		PagePerm:  "business:k8s:rbac:view",
		Type:      "C",
		Icon:      "safe",
		RouteName: "k8s-access-list",
		Module:    k8sModuleKey,
		Sort:      2,
	},
	{
		Key:       menuKeySync,
		ParentKey: "k8s",
		TitleKey:  operationsK8sSyncMenu,
		Path:      "/business/k8s/sync",
		Component: "business/k8s/sync/K8sSyncPage",
		PagePerm:  "business:k8s:sync:view",
		Type:      "C",
		Icon:      "sync",
		RouteName: "k8s-sync-list",
		Module:    k8sModuleKey,
		Sort:      3,
	},
	{
		Key:       "k8s-cluster-view",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sClusterPermViewKey,
		Perms:     "business:k8s:cluster:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      1,
	},
	{
		Key:       "k8s-cluster-create",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sClusterPermCreateKey,
		Perms:     "business:k8s:cluster:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      2,
	},
	{
		Key:       "k8s-cluster-update",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sClusterPermUpdateKey,
		Perms:     "business:k8s:cluster:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      3,
	},
	{
		Key:       "k8s-cluster-delete",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sClusterPermDeleteKey,
		Perms:     "business:k8s:cluster:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      4,
	},
	{
		Key:       menuKeyWorkload,
		ParentKey: "k8s",
		TitleKey:  operationsK8sWorkloadMenu,
		Path:      "/business/k8s/workload",
		Component: "business/k8s/workload/WorkloadList",
		PagePerm:  "business:k8s:workload:list",
		Type:      "C",
		Icon:      "storage",
		RouteName: "k8s-workload-list",
		Module:    k8sModuleKey,
		Sort:      4,
	},
	{
		Key:       "k8s-workload-view",
		ParentKey: menuKeyWorkload,
		TitleKey:  k8sWorkloadPermViewKey,
		Perms:     "business:k8s:workload:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      1,
	},
	{
		Key:       k8sServiceEntityKey,
		ParentKey: "k8s",
		TitleKey:  operationsK8sServiceMenu,
		Path:      "/business/k8s/service",
		Component: "business/k8s/service/ServiceList",
		PagePerm:  "business:k8s:service:list",
		Type:      "C",
		Icon:      "link",
		RouteName: "k8s-service-list",
		Module:    k8sModuleKey,
		Sort:      5,
	},
	{
		Key:       menuKeyRelease,
		ParentKey: "k8s",
		TitleKey:  operationsK8sReleaseMenu,
		Path:      "/business/k8s/release",
		Component: "business/k8s/release/ReleaseList",
		PagePerm:  "business:k8s:release:list",
		Type:      "C",
		Icon:      "code",
		RouteName: "k8s-release-list",
		Module:    k8sModuleKey,
		Sort:      6,
	},
	{
		Key:       "k8s-release-view",
		ParentKey: menuKeyRelease,
		TitleKey:  k8sReleasePermViewKey,
		Perms:     "business:k8s:release:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      1,
	},
	{
		Key:       "k8s-release-create",
		ParentKey: menuKeyRelease,
		TitleKey:  k8sReleasePermCreateKey,
		Perms:     "business:k8s:release:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      2,
	},
	{
		Key:       "k8s-release-rollback",
		ParentKey: menuKeyRelease,
		TitleKey:  k8sReleasePermRollbackKey,
		Perms:     "business:k8s:release:rollback",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      3,
	},
	{
		Key:       "k8s-release-reconcile",
		ParentKey: menuKeyRelease,
		TitleKey:  k8sReleasePermReconcileKey,
		Perms:     "business:k8s:release:reconcile",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      4,
	},
	{
		Key:       menuKeyIngress,
		ParentKey: "k8s",
		TitleKey:  operationsK8sIngressMenu,
		Path:      "/business/k8s/ingress",
		Component: "business/k8s/ingress/IngressList",
		PagePerm:  "business:k8s:ingress:list",
		Type:      "C",
		Icon:      "link",
		RouteName: "k8s-ingress-list",
		Module:    k8sModuleKey,
		Sort:      7,
	},
	{
		Key:       "k8s-ingress-view",
		ParentKey: menuKeyIngress,
		TitleKey:  k8sIngressPermViewKey,
		Perms:     "business:k8s:ingress:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      1,
	},
	{
		Key:       "k8s-ingress-update",
		ParentKey: menuKeyIngress,
		TitleKey:  k8sIngressPermUpdateKey,
		Perms:     "business:k8s:ingress:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      3,
	},
	{
		Key:       "k8s-ingress-delete",
		ParentKey: menuKeyIngress,
		TitleKey:  k8sIngressPermDeleteKey,
		Perms:     "business:k8s:ingress:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      4,
	},
	{
		Key:       menuKeyStorage,
		ParentKey: "k8s",
		TitleKey:  operationsK8sStorageMenu,
		Path:      "/business/k8s/storage",
		Component: "business/k8s/storage/StorageList",
		PagePerm:  "business:k8s:storage:list",
		Type:      "C",
		Icon:      "storage",
		RouteName: "k8s-storage-list",
		Module:    k8sModuleKey,
		Sort:      8,
	},
	{
		Key:       "k8s-storage-view",
		ParentKey: menuKeyStorage,
		TitleKey:  k8sStoragePermViewKey,
		Perms:     "business:k8s:storage:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      1,
	},
	{
		Key:       "k8s-storage-update",
		ParentKey: menuKeyStorage,
		TitleKey:  k8sStoragePermUpdateKey,
		Perms:     "business:k8s:storage:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      3,
	},
	{
		Key:       "k8s-storage-delete",
		ParentKey: menuKeyStorage,
		TitleKey:  k8sStoragePermDeleteKey,
		Perms:     "business:k8s:storage:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      4,
	},
	{
		Key:       menuKeyBackup,
		ParentKey: "k8s",
		TitleKey:  operationsK8sBackupMenu,
		Path:      "/business/k8s/backup",
		Component: "business/k8s/backup/BackupList",
		PagePerm:  "business:k8s:backup:list",
		Type:      "C",
		Icon:      "clock",
		RouteName: "k8s-backup-list",
		Module:    k8sModuleKey,
		Sort:      9,
	},
	{
		Key:       "k8s-backup-view",
		ParentKey: menuKeyBackup,
		TitleKey:  k8sBackupPermViewKey,
		Perms:     "business:k8s:backup:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      1,
	},
	{
		Key:       "k8s-backup-create",
		ParentKey: menuKeyBackup,
		TitleKey:  k8sBackupPermCreateKey,
		Perms:     "business:k8s:backup:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      2,
	},
	{
		Key:       "k8s-backup-update",
		ParentKey: menuKeyBackup,
		TitleKey:  k8sBackupPermUpdateKey,
		Perms:     "business:k8s:backup:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      3,
	},
	{
		Key:       "k8s-backup-delete",
		ParentKey: menuKeyBackup,
		TitleKey:  k8sBackupPermDeleteKey,
		Perms:     "business:k8s:backup:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      4,
	},
	// Action permissions. These used to be generated in init() with a runtime
	// titleKey, which made them invisible to the menu-contract sensor and gave
	// them keys no i18n catalogue carried.
	{
		Key:       "k8s-cluster-sync",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sClusterPermSyncKey,
		Perms:     "business:k8s:cluster:sync",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-cluster-nodes",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sClusterPermNodesKey,
		Perms:     "business:k8s:cluster:nodes",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-workload-scale",
		ParentKey: menuKeyWorkload,
		TitleKey:  k8sWorkloadPermScaleKey,
		Perms:     "business:k8s:workload:scale",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-workload-restart",
		ParentKey: menuKeyWorkload,
		TitleKey:  k8sWorkloadPermRestartKey,
		Perms:     "business:k8s:workload:restart",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-workload-logs",
		ParentKey: menuKeyWorkload,
		TitleKey:  k8sWorkloadPermLogsKey,
		Perms:     "business:k8s:workload:logs",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-namespace-view",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sNamespacePermViewKey,
		Perms:     "business:k8s:namespace:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-namespace-create",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sNamespacePermCreateKey,
		Perms:     "business:k8s:namespace:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-namespace-delete",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sNamespacePermDeleteKey,
		Perms:     "business:k8s:namespace:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-configmap-view",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sConfigMapPermViewKey,
		Perms:     "business:k8s:configmap:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-configmap-create",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sConfigMapPermCreateKey,
		Perms:     "business:k8s:configmap:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-configmap-delete",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sConfigMapPermDeleteKey,
		Perms:     "business:k8s:configmap:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-secret-view",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sSecretPermViewKey,
		Perms:     "business:k8s:secret:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-secret-create",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sSecretPermCreateKey,
		Perms:     "business:k8s:secret:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-secret-delete",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sSecretPermDeleteKey,
		Perms:     "business:k8s:secret:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-service-view",
		ParentKey: k8sServiceEntityKey,
		TitleKey:  k8sServicePermViewKey,
		Perms:     "business:k8s:service:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-service-create",
		ParentKey: k8sServiceEntityKey,
		TitleKey:  k8sServicePermCreateKey,
		Perms:     "business:k8s:service:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-service-update",
		ParentKey: k8sServiceEntityKey,
		TitleKey:  k8sServicePermUpdateKey,
		Perms:     "business:k8s:service:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	{
		Key:       "k8s-service-delete",
		ParentKey: k8sServiceEntityKey,
		TitleKey:  k8sServicePermDeleteKey,
		Perms:     "business:k8s:service:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      100,
	},
	// Previously bound-but-unseeded action permissions
	{
		Key:       "k8s-workload-update",
		ParentKey: menuKeyWorkload,
		TitleKey:  k8sWorkloadPermUpdateKey,
		Perms:     "business:k8s:workload:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      101,
	},
	{
		Key:       "k8s-configmap-update",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sConfigMapPermUpdateKey,
		Perms:     "business:k8s:configmap:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      102,
	},
	{
		Key:       "k8s-secret-update",
		ParentKey: menuKeyCluster,
		TitleKey:  k8sSecretPermUpdateKey,
		Perms:     "business:k8s:secret:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      103,
	},
	{
		Key:       "k8s-ingress-create",
		ParentKey: menuKeyIngress,
		TitleKey:  k8sIngressPermCreateKey,
		Perms:     "business:k8s:ingress:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      104,
	},
	{
		Key:       "k8s-storage-create",
		ParentKey: menuKeyStorage,
		TitleKey:  k8sStoragePermCreateKey,
		Perms:     "business:k8s:storage:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      105,
	},
	// Fine-grained K8s RBAC / OIDC / Unified Sync permissions
	{
		Key:       "k8s-rbac-create",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sRbacPermCreateKey,
		Perms:     "business:k8s:rbac:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      111,
	},
	{
		Key:       "k8s-rbac-update",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sRbacPermUpdateKey,
		Perms:     "business:k8s:rbac:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      112,
	},
	{
		Key:       "k8s-rbac-approve",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sRbacPermApproveKey,
		Perms:     "business:k8s:rbac:approve",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      113,
	},
	{
		Key:       "k8s-rbac-revoke",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sRbacPermRevokeKey,
		Perms:     "business:k8s:rbac:revoke",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      114,
	},
	{
		Key:       "k8s-rbac-delete",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sRbacPermDeleteKey,
		Perms:     "business:k8s:rbac:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      115,
	},
	{
		Key:       "k8s-rbac-reconcile",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sRbacPermReconcileKey,
		Perms:     "business:k8s:rbac:reconcile",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      116,
	},
	{
		Key:       "k8s-rbac-drift",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sRbacPermDriftKey,
		Perms:     "business:k8s:rbac:drift",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      117,
	},
	{
		Key:       "k8s-oidc-view",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sOidcPermViewKey,
		Perms:     "business:k8s:oidc:view",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      118,
	},
	{
		Key:       "k8s-oidc-update",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sOidcPermUpdateKey,
		Perms:     "business:k8s:oidc:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      119,
	},
	{
		Key:       "k8s-oidc-export",
		ParentKey: menuKeyAccess,
		TitleKey:  k8sOidcPermExportKey,
		Perms:     "business:k8s:oidc:export",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      120,
	},
	{
		Key:       "k8s-sync-create",
		ParentKey: menuKeySync,
		TitleKey:  k8sSyncPermCreateKey,
		Perms:     "business:k8s:sync:create",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      122,
	},
	{
		Key:       "k8s-sync-update",
		ParentKey: menuKeySync,
		TitleKey:  k8sSyncPermUpdateKey,
		Perms:     "business:k8s:sync:update",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      123,
	},
	{
		Key:       "k8s-sync-delete",
		ParentKey: menuKeySync,
		TitleKey:  k8sSyncPermDeleteKey,
		Perms:     "business:k8s:sync:delete",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      124,
	},
	{
		Key:       "k8s-sync-trigger",
		ParentKey: menuKeySync,
		TitleKey:  k8sSyncPermSyncKey,
		Perms:     "business:k8s:sync:sync",
		Type:      "F",
		Module:    k8sModuleKey,
		Sort:      125,
	},
}

type i18nSeed struct {
	Module string
	Locale string
	Group  string
	Key    string
	Value  string
}

var i18nSeeds = []i18nSeed{
	// K8s module container
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: businessK8sMenu, Value: "Kubernetes"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: businessK8sMenu, Value: "Kubernetes"},
	// Cluster menu & detail
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sClusterMenu, Value: "集群管理"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sClusterMenu, Value: "Clusters"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sRbacMenu, Value: "集群授权与联邦"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sRbacMenu, Value: "Cluster Access"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sSyncMenu, Value: "资源同步与漂移"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sSyncMenu, Value: "Sync & Drift"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.detail", Value: "集群详情"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.detail", Value: "Cluster Detail"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sWorkloadMenu, Value: "工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sWorkloadMenu, Value: "Workloads"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sReleaseMenu, Value: "应用发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sReleaseMenu, Value: "Releases"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sServiceMenu, Value: "服务与网络"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sServiceMenu, Value: "Services & Network"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sIngressMenu, Value: "Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sIngressMenu, Value: "Ingress"},
	// Fine-grained RBAC / OIDC / Sync permissions i18n
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermViewKey, Value: "查看 Kubernetes RBAC 授权"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermViewKey, Value: "View Kubernetes RBAC Grants"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermCreateKey, Value: "创建 Kubernetes RBAC 授权"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermCreateKey, Value: "Create Kubernetes RBAC Grants"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermUpdateKey, Value: "管理 Kubernetes RBAC 授权与租户上限"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermUpdateKey, Value: "Manage Kubernetes RBAC Grants & Ceilings"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermApproveKey, Value: "审批 Kubernetes RBAC 授权"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermApproveKey, Value: "Approve Kubernetes RBAC Grants"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermRevokeKey, Value: "撤销 Kubernetes RBAC 授权"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermRevokeKey, Value: "Revoke Kubernetes RBAC Grants"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermDeleteKey, Value: "删除租户集群授权上限"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermDeleteKey, Value: "Delete Tenant Cluster Grants"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermReconcileKey, Value: "触发 Kubernetes RBAC 同步对账"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermReconcileKey, Value: "Reconcile Kubernetes RBAC"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sRbacPermDriftKey, Value: "查看与确认 RBAC 漂移"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sRbacPermDriftKey, Value: "View & Acknowledge RBAC Drifts"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sOidcPermViewKey, Value: "查看与探测 Kubernetes OIDC 配置"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sOidcPermViewKey, Value: "View & Probe Kubernetes OIDC"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sOidcPermUpdateKey, Value: "管理 Kubernetes OIDC 联邦配置"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sOidcPermUpdateKey, Value: "Manage Kubernetes OIDC Federation"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sOidcPermExportKey, Value: "导出个人 OIDC Kubeconfig"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sOidcPermExportKey, Value: "Export Personal OIDC Kubeconfig"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSyncPermViewKey, Value: "查看统一同步中心"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSyncPermViewKey, Value: "View Unified Sync Center"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSyncPermCreateKey, Value: "创建同步源"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSyncPermCreateKey, Value: "Create Sync Sources"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSyncPermUpdateKey, Value: "管理同步源、归属与漂移"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSyncPermUpdateKey, Value: "Manage Sync Sources, Ownership & Drifts"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSyncPermDeleteKey, Value: "删除同步源"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSyncPermDeleteKey, Value: "Delete Sync Sources"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSyncPermSyncKey, Value: "触发同步任务"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSyncPermSyncKey, Value: "Trigger Sync Tasks"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sStorageMenu, Value: "存储管理"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sStorageMenu, Value: "Storage"},

	// Service routing forms
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.selectorUpdateHint", Value: "修改类型、端口和选择器；其他配置保持原样。若服务已变化，请关闭后刷新列表并重新编辑。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.selectorUpdateHint", Value: "Edit the type, ports and selector while keeping other settings. If the Service changes, close the editor, refresh the list and edit again."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.requiredFields", Value: "请填写服务名称和命名空间。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.requiredFields", Value: "Enter the Service name and namespace."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.selectorInvalid", Value: "选择器格式无效或键重复，请使用 key=value 并以逗号分隔。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.selectorInvalid", Value: "The selector is malformed or has duplicate keys. Use comma-separated key=value pairs."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.portsInvalid", Value: "请检查端口范围、名称和目标端口；多个端口必须使用互不重复的名称。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.portsInvalid", Value: "Check port ranges, names and target ports. Multiple ports must have unique names."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.selectorPlaceholder", Value: "app=example, component=api"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.selectorPlaceholder", Value: "app=example, component=api"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.selectorHint", Value: "使用逗号分隔 key=value；留空表示不使用选择器。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.selectorHint", Value: "Separate key=value pairs with commas. Leave blank for a selectorless Service."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.portsHint", Value: "目标端口可填写数字或容器端口名称，留空则使用服务端口。多个端口必须命名；节点端口留空可由集群分配。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.portsHint", Value: "Target ports accept numbers or container port names; blank uses the Service port. Name each port when using multiple ports. Leave node ports blank for cluster allocation."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.portNumber", Value: "端口 {{number}}"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.portNumber", Value: "Port {{number}}"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.removePortNumber", Value: "移除端口 {{number}}"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.removePortNumber", Value: "Remove port {{number}}"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.removePort", Value: "移除端口"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.removePort", Value: "Remove port"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.addPort", Value: "添加端口"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.addPort", Value: "Add port"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.field.portName", Value: "端口名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.field.portName", Value: "Port name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.service.field.nodePort", Value: "节点端口"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.service.field.nodePort", Value: "Node port"},

	// Ingress page i18n
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.hero.eyebrow", Value: "运维平台 / Ingress 管理"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.hero.eyebrow", Value: "Operations / Ingress Management"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.hero.title", Value: "管理集群中的 Ingress 路由规则、TLS 配置与负载均衡入口"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.hero.title", Value: "Manage Ingress routing rules, TLS configuration, and load balancer entries"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.hero.total", Value: "Ingress 总数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.hero.total", Value: "Total Ingresses"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.hero.active", Value: "活跃"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.hero.active", Value: "Active"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.field.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.field.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.field.namespace", Value: "命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.field.namespace", Value: "Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.field.hosts", Value: "域名"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.field.hosts", Value: "Hosts"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.field.ingressClass", Value: "Ingress Class"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.field.ingressClass", Value: "Ingress Class"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.field.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.field.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.field.cluster", Value: "集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.field.cluster", Value: "Cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.field.namespacePlaceholder", Value: placeholderNamespaceZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.field.namespacePlaceholder", Value: placeholderNamespaceEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.selectClusterHint", Value: hintSelectClusterZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.selectClusterHint", Value: hintSelectClusterEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.sync", Value: "同步"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.sync", Value: "Sync"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.syncAll", Value: "采集同步"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.syncAll", Value: "Collect now"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.syncSuccess", Value: "Ingress 同步成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.syncSuccess", Value: "Ingress synced successfully"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.syncFailed", Value: "Ingress 同步失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.syncFailed", Value: "Ingress sync failed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.deleteConfirm", Value: "确认删除 Ingress {{name}}？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.deleteConfirm", Value: "Delete Ingress {{name}}?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.deleteSuccess", Value: "Ingress 已删除"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.deleteSuccess", Value: "Ingress deleted"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.deleteFailed", Value: "删除 Ingress 失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.deleteFailed", Value: "Failed to delete Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.empty", Value: "暂无 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.empty", Value: "No Ingresses"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.permission.view", Value: "查看 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.permission.view", Value: "View Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.permission.create", Value: "创建 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.permission.create", Value: "Create Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.permission.update", Value: "编辑 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.permission.update", Value: "Update Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.ingress.permission.delete", Value: "删除 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.ingress.permission.delete", Value: "Delete Ingress"},

	// Storage page i18n
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.hero.eyebrow", Value: "运维平台 / 存储管理"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.hero.eyebrow", Value: "Operations / Storage Management"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.hero.title", Value: "管理 PersistentVolume、PersistentVolumeClaim 和 StorageClass"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.hero.title", Value: "Manage PersistentVolume, PersistentVolumeClaim, and StorageClass"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.field.cluster", Value: "集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.field.cluster", Value: "Cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.selectClusterHint", Value: hintSelectClusterZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.selectClusterHint", Value: hintSelectClusterEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sync", Value: "同步"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sync", Value: "Sync"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.syncSuccess", Value: "存储同步成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.syncSuccess", Value: "Storage synced successfully"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.syncFailed", Value: "存储同步失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.syncFailed", Value: "Storage sync failed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.deleteSuccess", Value: "存储资源已删除"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.deleteSuccess", Value: "Storage resource deleted"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.deleteFailed", Value: "删除存储资源失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.deleteFailed", Value: "Failed to delete storage resource"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.permission.view", Value: "查看存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.permission.view", Value: "View storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.permission.create", Value: "创建存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.permission.create", Value: "Create storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.permission.update", Value: "编辑存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.permission.update", Value: "Update storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.permission.delete", Value: "删除存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.permission.delete", Value: "Delete storage"},

	// PV i18n
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.field.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.field.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.field.capacity", Value: "容量"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.field.capacity", Value: "Capacity"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.field.storageClass", Value: "StorageClass"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.field.storageClass", Value: "StorageClass"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.field.accessModes", Value: "访问模式"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.field.accessModes", Value: "Access Modes"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.field.reclaimPolicy", Value: "回收策略"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.field.reclaimPolicy", Value: "Reclaim Policy"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.field.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.field.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.deleteConfirm", Value: "确认删除 PV {{name}}？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.deleteConfirm", Value: "Delete PV {{name}}?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pv.empty", Value: "暂无 PV"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pv.empty", Value: "No PVs"},

	// PVC i18n
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.field.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.field.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.field.namespace", Value: "命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.field.namespace", Value: "Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.field.pvName", Value: "PV 名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.field.pvName", Value: "PV Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.field.requestStorage", Value: "请求容量"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.field.requestStorage", Value: "Requested Storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.field.storageClass", Value: "StorageClass"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.field.storageClass", Value: "StorageClass"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.field.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.field.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.deleteConfirm", Value: "确认删除 PVC {{name}}？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.deleteConfirm", Value: "Delete PVC {{name}}?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.pvc.empty", Value: "暂无 PVC"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.pvc.empty", Value: "No PVCs"},

	// StorageClass i18n
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sc.field.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sc.field.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sc.field.provisioner", Value: "供应者"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sc.field.provisioner", Value: "Provisioner"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sc.field.reclaimPolicy", Value: "回收策略"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sc.field.reclaimPolicy", Value: "Reclaim Policy"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sc.field.volumeBindingMode", Value: "绑定模式"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sc.field.volumeBindingMode", Value: "Volume Binding Mode"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sc.field.allowVolumeExpansion", Value: "允许扩容"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sc.field.allowVolumeExpansion", Value: "Allow Volume Expansion"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sc.field.isDefault", Value: "默认"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sc.field.isDefault", Value: "Default"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.storage.sc.empty", Value: "暂无 StorageClass"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.storage.sc.empty", Value: "No StorageClasses"},

	// Cluster hero & fields
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.hero.eyebrow", Value: "运维平台 / Kubernetes 集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.hero.eyebrow", Value: "Operations / Kubernetes Clusters"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.hero.title", Value: "纳管多集群，统一管理容器资源"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.hero.title", Value: "Manage multiple clusters and container resources"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.hero.total", Value: "集群总数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.hero.total", Value: "Total Clusters"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.hero.healthy", Value: "健康集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.hero.healthy", Value: "Healthy"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.hero.nodes", Value: "节点总数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.hero.nodes", Value: "Nodes"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.code", Value: "集群编码"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.code", Value: "Cluster Code"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.codePlaceholder", Value: "请输入集群编码"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.codePlaceholder", Value: "Enter cluster code"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.name", Value: "集群名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.name", Value: "Cluster Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.namePlaceholder", Value: "请输入集群名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.namePlaceholder", Value: "Enter cluster name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.environment", Value: "环境"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.environment", Value: "Environment"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.environment.dev", Value: "开发"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.environment.dev", Value: "Development"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.environment.test", Value: "测试"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.environment.test", Value: "Testing"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.environment.prod", Value: "生产"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.environment.prod", Value: "Production"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.businessScope", Value: "业务域"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.businessScope", Value: "Business Scope"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.businessScopePlaceholder", Value: "请选择业务域"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.businessScopePlaceholder", Value: "Select business scope"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.version", Value: "版本"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.version", Value: "Version"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.nodes", Value: "节点"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.nodes", Value: "Nodes"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.pods", Value: "Pod"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.pods", Value: "Pods"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.status.healthy", Value: "健康"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.status.healthy", Value: "Healthy"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.status.unreachable", Value: "不可达"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.status.unreachable", Value: "Unreachable"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.status.unknown", Value: "未同步"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.status.unknown", Value: "Unknown"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.status.degraded", Value: "降级"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.status.degraded", Value: "Degraded"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.lastSyncedAt", Value: "最后同步时间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.lastSyncedAt", Value: "Last Synced"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.apiServer", Value: "API Server"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.apiServer", Value: "API Server"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.cpu", Value: "CPU"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.cpu", Value: "CPU"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.memory", Value: "内存"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.memory", Value: "Memory"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.kubeconfig", Value: "Kubeconfig"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.kubeconfig", Value: "Kubeconfig"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.kubeconfigPlaceholder", Value: "请粘贴 Kubeconfig 内容"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.kubeconfigPlaceholder", Value: "Paste kubeconfig content"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.kubeconfigUpdateHint", Value: "留空表示不修改"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.kubeconfigUpdateHint", Value: "Leave empty to keep unchanged"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.remark", Value: "备注"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.remark", Value: "Remark"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.field.keywordPlaceholder", Value: "搜索集群编码或名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.field.keywordPlaceholder", Value: "Search cluster code or name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.createTitle", Value: "注册集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.createTitle", Value: "Register Cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.editTitle", Value: "编辑集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.editTitle", Value: "Edit Cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.deleteConfirm", Value: "确认删除该集群？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.deleteConfirm", Value: "Delete this cluster?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.empty", Value: "暂无集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.empty", Value: "No clusters"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.sync", Value: "同步"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.sync", Value: "Sync"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.syncSuccess", Value: "集群同步成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.syncSuccess", Value: "Cluster synced"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.syncFailed", Value: "集群同步失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.syncFailed", Value: "Cluster sync failed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.summaryTitle", Value: "集群概览"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.summaryTitle", Value: "Cluster Overview"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.nodesTab", Value: "节点"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.nodesTab", Value: "Nodes"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.namespacesTab", Value: "命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.namespacesTab", Value: "Namespaces"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.name", Value: "节点名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.status.ready", Value: "就绪"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.status.ready", Value: "Ready"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.status.not_ready", Value: "未就绪"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.status.not_ready", Value: "Not Ready"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.ip", Value: "IP"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.ip", Value: "IP"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.os", Value: "操作系统"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.os", Value: "OS"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.kubelet", Value: "Kubelet"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.kubelet", Value: "Kubelet"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.cpu", Value: "CPU"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.cpu", Value: "CPU"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.memory", Value: "内存"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.memory", Value: "Memory"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.node.pods", Value: "Pod 数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.node.pods", Value: "Pods"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.nodesLoadFailed", Value: "节点列表加载失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.nodesLoadFailed", Value: "Failed to load nodes"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.nodesEmpty", Value: "暂无节点"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.nodesEmpty", Value: "No nodes"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.namespacesLoadFailed", Value: "命名空间列表加载失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.namespacesLoadFailed", Value: "Failed to load namespaces"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.namespacesEmpty", Value: "暂无命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.namespacesEmpty", Value: "No namespaces"},

	// Workload
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.hero.eyebrow", Value: "运维平台 / 工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.hero.eyebrow", Value: "Operations / Workloads"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.hero.title", Value: "查看和管理 Deployment、StatefulSet 与 DaemonSet"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.hero.title", Value: "View and manage Deployments, StatefulSets and DaemonSets"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.hero.total", Value: "工作负载总数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.hero.total", Value: "Total Workloads"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.hero.ready", Value: "就绪"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.hero.ready", Value: "Ready"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.hero.progressing", Value: "更新中"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.hero.progressing", Value: "Progressing"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.cluster", Value: "集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.cluster", Value: "Cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.kind", Value: "类型"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.kind", Value: "Kind"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.kind.deployment", Value: "Deployment"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.kind.deployment", Value: "Deployment"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.kind.statefulset", Value: "StatefulSet"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.kind.statefulset", Value: "StatefulSet"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.kind.daemonset", Value: "DaemonSet"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.kind.daemonset", Value: "DaemonSet"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.namespace", Value: "命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.namespace", Value: "Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.namespacePlaceholder", Value: placeholderNamespaceZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.namespacePlaceholder", Value: placeholderNamespaceEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.replicas", Value: "副本数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.replicas", Value: "Replicas"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.images", Value: "镜像"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.images", Value: "Images"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.status.ready", Value: "就绪"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.status.ready", Value: "Ready"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.status.progressing", Value: "更新中"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.status.progressing", Value: "Progressing"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.status.scaled_down", Value: "已缩容"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.status.scaled_down", Value: "Scaled Down"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.field.age", Value: "时长"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.field.age", Value: "Age"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.scale", Value: "扩缩容"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.scale", Value: "Scale"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.scaleTitle", Value: "扩缩容 {{name}}"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.scaleTitle", Value: "Scale {{name}}"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.scaleSuccess", Value: "扩缩容成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.scaleSuccess", Value: "Scaled successfully"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.restart", Value: "重启"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.restart", Value: "Restart"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.restartConfirm", Value: "确认重启该工作负载？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.restartConfirm", Value: "Restart this workload?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.restartSuccess", Value: "重启成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.restartSuccess", Value: "Restarted successfully"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.restartFailed", Value: "重启失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.restartFailed", Value: "Restart failed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.pods", Value: "Pod"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.pods", Value: "Pods"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.podsTitle", Value: "Pod 列表 - {{name}}"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.podsTitle", Value: "Pods - {{name}}"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.podsEmpty", Value: "暂无 Pod"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.podsEmpty", Value: "No pods"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.pod.name", Value: "Pod 名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.pod.name", Value: "Pod Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.pod.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.pod.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.pod.node", Value: "节点"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.pod.node", Value: "Node"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.pod.restarts", Value: "重启次数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.pod.restarts", Value: "Restarts"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.pod.createdAt", Value: "创建时间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.pod.createdAt", Value: "Created"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.selectClusterHint", Value: hintSelectClusterZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.selectClusterHint", Value: hintSelectClusterEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.empty", Value: "暂无工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.empty", Value: "No workloads"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.view", Value: "日志"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.view", Value: "Logs"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.title", Value: "日志 - {{name}}"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.title", Value: "Logs - {{name}}"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.connecting", Value: "连接中"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.connecting", Value: "Connecting"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.connected", Value: "已连接"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.connected", Value: "Connected"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.closed", Value: "已断开"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.closed", Value: "Closed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.error", Value: "连接错误"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.error", Value: "Error"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.reconnect", Value: "重连"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.reconnect", Value: "Reconnect"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.clear", Value: "清空"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.clear", Value: "Clear"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.workload.log.loading", Value: "正在加载日志..."},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.workload.log.loading", Value: "Loading logs..."},

	// Release
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.hero.eyebrow", Value: "运维平台 / 应用发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.hero.eyebrow", Value: "Operations / Releases"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.hero.title", Value: "管理应用镜像更新与回滚"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.hero.title", Value: "Manage application image updates and rollbacks"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.hero.total", Value: "发布总数"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.hero.total", Value: "Total Releases"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.hero.success", Value: "成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.hero.success", Value: "Succeeded"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.hero.failed", Value: "失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.hero.failed", Value: "Failed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.name", Value: "发布名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.name", Value: "Release Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.namePlaceholder", Value: "请输入发布名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.namePlaceholder", Value: "Enter release name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.cluster", Value: "集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.cluster", Value: "Cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.namespace", Value: "命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.namespace", Value: "Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.namespacePlaceholder", Value: placeholderNamespaceZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.namespacePlaceholder", Value: placeholderNamespaceEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.workloadType", Value: "工作负载类型"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.workloadType", Value: "Workload Type"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.workloadName", Value: "工作负载名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.workloadName", Value: "Workload Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.workloadNamePlaceholder", Value: "输入工作负载名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.workloadNamePlaceholder", Value: "Enter workload name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.containerName", Value: "容器名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.containerName", Value: "Container Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.containerNamePlaceholder", Value: "默认第一个容器"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.containerNamePlaceholder", Value: "Defaults to first container"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.image", Value: "目标镜像"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.image", Value: "Target Image"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.imagePlaceholder", Value: "如 nginx:1.25"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.imagePlaceholder", Value: "e.g. nginx:1.25"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.imageBefore", Value: "发布前镜像"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.imageBefore", Value: "Image Before"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.imageAfter", Value: "发布后镜像"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.imageAfter", Value: "Image After"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.workload", Value: "工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.workload", Value: "Workload"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.rollout", Value: "就绪副本"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.rollout", Value: "Ready Replicas"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.condition", Value: "Rollout 观测"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.condition", Value: "Rollout Observation"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.status.success", Value: "成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.status.success", Value: "Succeeded"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.status.succeeded", Value: "成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.status.succeeded", Value: "Succeeded"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.status.failed", Value: "失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.status.failed", Value: "Failed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.status.pending", Value: "进行中"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.status.pending", Value: "Pending"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.status.applying", Value: "应用中"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.status.applying", Value: "Applying"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.status.timed_out", Value: "观测超时"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.status.timed_out", Value: "Observation Timed Out"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.status.rollback_success", Value: "回滚成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.status.rollback_success", Value: "Rolled Back"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.field.createdAt", Value: "发布时间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.field.createdAt", Value: "Created"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.create", Value: "创建发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.create", Value: "Create Release"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.createTitle", Value: "创建发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.createTitle", Value: "Create Release"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.rollback", Value: "回滚"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.rollback", Value: "Rollback"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.rollbackConfirm", Value: "确认回滚到上一个版本？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.rollbackConfirm", Value: "Roll back to the previous version?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.rollbackSuccess", Value: "回滚成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.rollbackSuccess", Value: "Rolled back successfully"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.reconcile", Value: "重新观测"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.reconcile", Value: "Reconcile"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.reconcileSuccess", Value: "发布状态已重新观测"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.reconcileSuccess", Value: "Release state reconciled"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.release.empty", Value: "暂无发布记录"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.release.empty", Value: "No releases"},

	// Permissions
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sClusterPermViewKey, Value: "查看集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sClusterPermViewKey, Value: "View cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sClusterPermCreateKey, Value: "注册集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sClusterPermCreateKey, Value: "Create cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sClusterPermUpdateKey, Value: "编辑集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sClusterPermUpdateKey, Value: "Update cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sClusterPermDeleteKey, Value: "删除集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sClusterPermDeleteKey, Value: "Delete cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sWorkloadPermViewKey, Value: "查看工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sWorkloadPermViewKey, Value: "View workloads"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sWorkloadPermUpdateKey, Value: "管理工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sWorkloadPermUpdateKey, Value: "Manage workloads"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sReleasePermViewKey, Value: "查看发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sReleasePermViewKey, Value: "View releases"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sReleasePermCreateKey, Value: "创建发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sReleasePermCreateKey, Value: "Create release"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sReleasePermRollbackKey, Value: "回滚发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sReleasePermRollbackKey, Value: "Rollback release"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sReleasePermReconcileKey, Value: "重新观测发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sReleasePermReconcileKey, Value: "Reconcile release"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sIngressPermViewKey, Value: "查看 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sIngressPermViewKey, Value: "View Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sIngressPermCreateKey, Value: "创建 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sIngressPermCreateKey, Value: "Create Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sIngressPermUpdateKey, Value: "编辑 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sIngressPermUpdateKey, Value: "Update Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sIngressPermDeleteKey, Value: "删除 Ingress"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sIngressPermDeleteKey, Value: "Delete Ingress"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sStoragePermViewKey, Value: "查看存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sStoragePermViewKey, Value: "View storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sStoragePermCreateKey, Value: "创建存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sStoragePermCreateKey, Value: "Create storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sStoragePermUpdateKey, Value: "编辑存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sStoragePermUpdateKey, Value: "Update storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sStoragePermDeleteKey, Value: "删除存储"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sStoragePermDeleteKey, Value: "Delete storage"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sClusterPermSyncKey, Value: "同步集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sClusterPermSyncKey, Value: "Sync cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sClusterPermNodesKey, Value: "查看集群节点"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sClusterPermNodesKey, Value: "View cluster nodes"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sWorkloadPermScaleKey, Value: "工作负载扩缩容"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sWorkloadPermScaleKey, Value: "Scale workload"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sWorkloadPermRestartKey, Value: "重启工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sWorkloadPermRestartKey, Value: "Restart workload"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sWorkloadPermLogsKey, Value: "查看工作负载日志"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sWorkloadPermLogsKey, Value: "View workload logs"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sNamespacePermViewKey, Value: "查看命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sNamespacePermViewKey, Value: "View namespaces"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sNamespacePermCreateKey, Value: k8sNamespaceCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sNamespacePermCreateKey, Value: "Create namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sNamespacePermDeleteKey, Value: "删除命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sNamespacePermDeleteKey, Value: "Delete namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sConfigMapPermViewKey, Value: "查看 ConfigMap"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sConfigMapPermViewKey, Value: "View ConfigMaps"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sConfigMapPermCreateKey, Value: k8sConfigMapCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sConfigMapPermCreateKey, Value: k8sConfigMapCreateTitleEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sConfigMapPermUpdateKey, Value: "编辑 ConfigMap"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sConfigMapPermUpdateKey, Value: "Update ConfigMap"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sConfigMapPermDeleteKey, Value: "删除 ConfigMap"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sConfigMapPermDeleteKey, Value: "Delete ConfigMap"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSecretPermViewKey, Value: "查看 Secret"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSecretPermViewKey, Value: "View Secrets"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSecretPermCreateKey, Value: k8sSensitiveCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSecretPermCreateKey, Value: k8sSensitiveCreateTitleEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSecretPermUpdateKey, Value: "编辑 Secret"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSecretPermUpdateKey, Value: "Update Secret"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sSecretPermDeleteKey, Value: "删除 Secret"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sSecretPermDeleteKey, Value: "Delete Secret"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sServicePermViewKey, Value: "查看服务"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sServicePermViewKey, Value: "View services"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sServicePermCreateKey, Value: "创建服务"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sServicePermCreateKey, Value: "Create service"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sServicePermUpdateKey, Value: "编辑服务"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sServicePermUpdateKey, Value: "Update service"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sServicePermDeleteKey, Value: "删除服务"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sServicePermDeleteKey, Value: "Delete service"},

	// Backup menu & permissions
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "menu", Key: operationsK8sBackupMenu, Value: "Velero 备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "menu", Key: operationsK8sBackupMenu, Value: "Velero Backup"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sBackupPermViewKey, Value: "查看备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sBackupPermViewKey, Value: "View backup"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sBackupPermCreateKey, Value: "创建备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sBackupPermCreateKey, Value: "Create backup"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sBackupPermUpdateKey, Value: "编辑备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sBackupPermUpdateKey, Value: "Edit backup"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "permission", Key: k8sBackupPermDeleteKey, Value: "删除备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "permission", Key: k8sBackupPermDeleteKey, Value: "Delete backup"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.hero.eyebrow", Value: "运维平台 / Velero 备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.hero.eyebrow", Value: "Operations / Velero Backup"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.hero.title", Value: "管理集群备份、定时备份与恢复策略"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.hero.title", Value: "Manage cluster backups, scheduled backups, and restore policies"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.veleroStatus", Value: "Velero 状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.veleroStatus", Value: "Velero Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.selectClusterHint", Value: hintSelectClusterZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.selectClusterHint", Value: hintSelectClusterEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.tab.backups", Value: "备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.tab.backups", Value: "Backups"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.tab.schedules", Value: "定时备份"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.tab.schedules", Value: "Schedules"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.tab.restores", Value: "恢复"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.tab.restores", Value: "Restores"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.tab.locations", Value: "存储位置"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.tab.locations", Value: "Storage Locations"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.field.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.field.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.field.type", Value: "类型"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.field.type", Value: "Type"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.field.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.field.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.createSuccess", Value: "备份创建成功"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.createSuccess", Value: "Backup created successfully"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.deleteSuccess", Value: "备份已删除"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.deleteSuccess", Value: "Backup deleted"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.backup.empty", Value: "暂无备份记录"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.backup.empty", Value: "No backup records"},

	// Audit
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.service.audit.update", Value: "更新 Kubernetes Service"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.service.audit.update", Value: "Update Kubernetes Service"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.cluster.audit.create", Value: "注册集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.cluster.audit.create", Value: "Create cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.cluster.audit.update", Value: "编辑集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.cluster.audit.update", Value: "Update cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.cluster.audit.delete", Value: "删除集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.cluster.audit.delete", Value: "Delete cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.cluster.audit.sync", Value: "同步集群"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.cluster.audit.sync", Value: "Sync cluster"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.workload.audit.scale", Value: "工作负载扩缩容"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.workload.audit.scale", Value: "Scale workload"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.workload.audit.restart", Value: "重启工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.workload.audit.restart", Value: "Restart workload"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.release.audit.create", Value: "创建发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.release.audit.create", Value: "Create release"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "audit", Key: "k8s.release.audit.rollback", Value: "回滚发布"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "audit", Key: "k8s.release.audit.rollback", Value: "Rollback release"},

	// Cluster tabs & namespace
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.configmapsTab", Value: "ConfigMap"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.configmapsTab", Value: "ConfigMaps"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.cluster.secretsTab", Value: "Secret"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.cluster.secretsTab", Value: "Secrets"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.create", Value: k8sNamespaceCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.create", Value: "Create Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.createTitle", Value: k8sNamespaceCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.createTitle", Value: "Create Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.namePlaceholder", Value: "请输入命名空间名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.namePlaceholder", Value: "Enter namespace name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.deleteConfirm", Value: "确认删除命名空间 {{name}}？该操作会删除命名空间下所有资源。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.deleteConfirm", Value: "Delete namespace {{name}}? This removes all resources in it."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.status", Value: "状态"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.status", Value: "Status"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.createdAt", Value: "创建时间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.createdAt", Value: "Created At"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.ownership", Value: "归属"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.ownership", Value: "Ownership"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.ownershipMissing", Value: "集群未配置业务域或环境，无法创建受管命名空间。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.ownershipMissing", Value: "This cluster has no business scope or environment, so a managed namespace cannot be created."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.allowedActions", Value: "授权操作"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.allowedActions", Value: "Allowed Actions"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.allowedActionsHint", Value: "仅勾选实际需要的资源类别；命名空间只能执行被勾选的操作。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.allowedActionsHint", Value: "Select only the resource categories you need; the namespace can only perform selected operations."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.allowedActionsRequired", Value: "请至少选择一类授权操作"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.allowedActionsRequired", Value: "Select at least one allowed operation"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.action.configmap", Value: "ConfigMap"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.action.configmap", Value: "ConfigMaps"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.action.secret", Value: "Secret"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.action.secret", Value: "Secrets"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.action.service", Value: "Service"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.action.service", Value: "Services"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.namespace.action.workload", Value: "工作负载"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.namespace.action.workload", Value: "Workloads"},

	// ConfigMap
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.namespace", Value: "命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.namespace", Value: "Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.keyCount", Value: "键数量"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.keyCount", Value: "Keys"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.create", Value: k8sConfigMapCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.create", Value: k8sConfigMapCreateTitleEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.createTitle", Value: k8sConfigMapCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.createTitle", Value: k8sConfigMapCreateTitleEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.namePlaceholder", Value: "请输入 ConfigMap 名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.namePlaceholder", Value: "Enter ConfigMap name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.namespacePlaceholder", Value: "请输入命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.namespacePlaceholder", Value: placeholderNamespaceEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.data", Value: "数据"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.data", Value: "Data"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.dataHint", Value: "每行一个键值对，格式 key=value"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.dataHint", Value: "One key=value pair per line"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.dataPlaceholder", Value: "key1=value1\nkey2=value2"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.dataPlaceholder", Value: "key1=value1\nkey2=value2"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.deleteConfirm", Value: "确认删除 ConfigMap {{name}}？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.deleteConfirm", Value: "Delete ConfigMap {{name}}?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.loadFailed", Value: "ConfigMap 列表加载失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.loadFailed", Value: "Failed to load ConfigMaps"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.configmap.empty", Value: "暂无 ConfigMap"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.configmap.empty", Value: "No ConfigMaps"},

	// Secret
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.name", Value: "名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.name", Value: "Name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.namespace", Value: "命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.namespace", Value: "Namespace"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.type", Value: "类型"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.type", Value: "Type"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.keyCount", Value: "键数量"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.keyCount", Value: "Keys"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.create", Value: k8sSensitiveCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.create", Value: k8sSensitiveCreateTitleEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.createTitle", Value: k8sSensitiveCreateTitleZh},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.createTitle", Value: k8sSensitiveCreateTitleEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.namePlaceholder", Value: "请输入 Secret 名称"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.namePlaceholder", Value: "Enter Secret name"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.namespacePlaceholder", Value: "请输入命名空间"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.namespacePlaceholder", Value: placeholderNamespaceEn},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.data", Value: "数据"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.data", Value: "Data"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.dataHint", Value: "每行一个键值对，格式 key=value（值将加密存储于集群）"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.dataHint", Value: "One key=value pair per line (values stored encrypted in cluster)"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.dataPlaceholder", Value: "password=secret123"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.dataPlaceholder", Value: "password=secret123"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.deleteConfirm", Value: "确认删除 Secret {{name}}？"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.deleteConfirm", Value: "Delete Secret {{name}}?"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.loadFailed", Value: "Secret 列表加载失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.loadFailed", Value: "Failed to load Secrets"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "page", Key: "business.k8s.secret.empty", Value: "暂无 Secret"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "page", Key: "business.k8s.secret.empty", Value: "No Secrets"},

	// Errors
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.cluster.code_exists", Value: "集群编码已存在"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.cluster.code_exists", Value: "Cluster code already exists"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.cluster.not_found", Value: "集群不存在"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.cluster.not_found", Value: "Cluster does not exist"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.cluster.sync_failed", Value: "集群同步失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.cluster.sync_failed", Value: "Cluster sync failed"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.kubeconfig_invalid", Value: "Kubeconfig 无效"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.kubeconfig_invalid", Value: "Invalid kubeconfig"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.kubeconfig_key_missing", Value: "未配置 Kubernetes 加密密钥"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.kubeconfig_key_missing", Value: "Kubernetes encryption key not configured"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.workload.not_found", Value: "工作负载不存在"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.workload.not_found", Value: "Workload does not exist"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.service.resource_version_conflict", Value: "服务已变化，请刷新列表并重新核对后操作。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.service.resource_version_conflict", Value: "The Service has changed. Refresh the list and review it before trying again."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.service.resource_version_required", Value: "服务标识或资源版本不完整，请刷新列表后重试。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.service.resource_version_required", Value: "The Service identity or resource version is incomplete. Refresh the list and try again."},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.service.update_failed", Value: "Kubernetes Service 更新失败"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.service.update_failed", Value: "Failed to update the Kubernetes Service"},
	{Module: k8sModuleKey, Locale: "zh-CN", Group: "error", Key: "k8s.namespace.binding_invalid", Value: "命名空间绑定与集群的业务域或环境不匹配。"},
	{Module: k8sModuleKey, Locale: "en-US", Group: "error", Key: "k8s.namespace.binding_invalid", Value: "The namespace binding does not match the cluster business scope or environment."},
}

func seedMenus(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("system_menu") {
		return nil
	}
	return db.Transaction(func(tx *gorm.DB) error {
		keyToID := make(map[string]uint64, len(seeds))
		for _, seed := range seeds {
			if _, err := ensureMenuSeed(tx, keyToID, seed); err != nil {
				return err
			}
		}
		return nil
	})
}

func ensureMenuSeed(tx *gorm.DB, keyToID map[string]uint64, seed menuSeed) (uint64, error) {
	menuID, err := findMenuSeedID(tx, seed)
	if err != nil {
		return 0, err
	}

	parentID, err := resolveMenuSeedParentID(tx, keyToID, seed)
	if err != nil {
		return 0, err
	}

	payload := map[string]interface{}{
		"parent_id":  parentID,
		"title_key":  seed.TitleKey,
		"path":       seed.Path,
		"component":  seed.Component,
		"page_perm":  seed.PagePerm,
		"perms":      seed.Perms,
		"type":       seed.Type,
		"icon":       seed.Icon,
		"route_name": seed.RouteName,
		"module":     seed.Module,
		"sort":       seed.Sort,
		"is_visible": 1,
		"is_cache":   0,
		"updated_at": time.Now(),
	}

	if menuID == 0 {
		payload["created_at"] = time.Now()
		if err := tx.Table("system_menu").Create(payload).Error; err != nil {
			return 0, err
		}
		if menuID, err = findMenuSeedID(tx, seed); err != nil {
			return 0, err
		}
	} else if err := tx.Table("system_menu").Where("id = ?", menuID).Updates(payload).Error; err != nil {
		return 0, err
	}

	if seed.Key != "" {
		keyToID[seed.Key] = menuID
	}
	if err := bindAdmin(tx, menuID, seed); err != nil {
		return 0, err
	}
	return menuID, nil
}

func findMenuSeedID(tx *gorm.DB, seed menuSeed) (uint64, error) {
	var menuID uint64
	if seed.Path != "" {
		if err := tx.Table("system_menu").Select("id").Where(menuPathWhereClause, seed.Path).Limit(1).Pluck("id", &menuID).Error; err != nil {
			return 0, err
		}
	} else if seed.Perms != "" {
		if err := tx.Table("system_menu").Select("id").Where("perms = ?", seed.Perms).Limit(1).Pluck("id", &menuID).Error; err != nil {
			return 0, err
		}
	}
	return menuID, nil
}

func resolveMenuSeedParentID(tx *gorm.DB, keyToID map[string]uint64, seed menuSeed) (uint64, error) {
	parentID := uint64(0)
	if seed.ParentKey != "" {
		parentID = keyToID[seed.ParentKey]
	}
	if parentID == 0 && seed.ParentPath != "" {
		if err := tx.Table("system_menu").Select("id").Where(menuPathWhereClause, seed.ParentPath).Limit(1).Pluck("id", &parentID).Error; err != nil {
			return 0, err
		}
	}
	return parentID, nil
}

func bindAdmin(tx *gorm.DB, menuID uint64, seed menuSeed) error {
	if menuID == 0 || !tx.Migrator().HasTable("system_role") {
		return nil
	}
	var adminRoleID uint64
	if err := tx.Table("system_role").Select("id").Where("role_key = ?", "admin").Limit(1).Pluck("id", &adminRoleID).Error; err != nil {
		return err
	}
	if adminRoleID == 0 {
		return nil
	}
	if err := bindAdminMenu(tx, adminRoleID, menuID, seed); err != nil {
		return err
	}
	return bindAdminPermission(tx, adminRoleID, seed)
}

func bindAdminMenu(tx *gorm.DB, adminRoleID, menuID uint64, seed menuSeed) error {
	if (seed.Type != "M" && seed.Type != "C") || !tx.Migrator().HasTable("system_role_menu") {
		return nil
	}
	var count int64
	if err := tx.Table("system_role_menu").Where("role_id = ? AND menu_id = ?", adminRoleID, menuID).Count(&count).Error; err != nil {
		return err
	}
	if count != 0 {
		return nil
	}
	return tx.Exec("INSERT INTO system_role_menu (role_id, menu_id) VALUES (?, ?)", adminRoleID, menuID).Error
}

func bindAdminPermission(tx *gorm.DB, adminRoleID uint64, seed menuSeed) error {
	if !tx.Migrator().HasTable("system_role_permission") {
		return nil
	}
	for _, permissionKey := range []string{strings.TrimSpace(seed.PagePerm), strings.TrimSpace(seed.Perms)} {
		if permissionKey == "" {
			continue
		}
		var count int64
		if err := tx.Table("system_role_permission").Where("role_id = ? AND permission_key = ?", adminRoleID, permissionKey).Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			if err := tx.Exec("INSERT INTO system_role_permission (role_id, permission_key) VALUES (?, ?)", adminRoleID, permissionKey).Error; err != nil {
				return err
			}
		}
	}
	return nil
}

// seedI18n applies system default translations without overwriting customer overrides.
//
// Rows written dynamically through admin UI/API/Import carry a non-empty
// updated_by (see system/i18n SystemI18n.UpdatedBy). Those rows belong to the
// customer and are never touched by seed sync. System-owned rows (updated_by
// NULL or empty) are updated only when their value/group/status actually differ,
// so repeat startups produce zero UPDATE statements and leave updated_at stable.
func seedI18n(db *gorm.DB) error {
	if db == nil || !db.Migrator().HasTable("system_i18n") {
		return nil
	}
	return db.Transaction(func(tx *gorm.DB) error {
		// i18nSeeds appends override entries for keys already defined earlier;
		// deduplicate with last-wins semantics so one run never updates the same
		// row twice between superseded and current default values.
		deduped := make([]i18nSeed, 0, len(i18nSeeds))
		indexBySeed := make(map[string]int, len(i18nSeeds))
		for _, seed := range i18nSeeds {
			id := seed.Module + "\x00" + seed.Locale + "\x00" + seed.Key
			if idx, ok := indexBySeed[id]; ok {
				deduped[idx] = seed
				continue
			}
			indexBySeed[id] = len(deduped)
			deduped = append(deduped, seed)
		}
		for _, seed := range deduped {
			var rows []struct {
				ID        uint64  `gorm:"column:id"`
				Value     string  `gorm:"column:value"`
				Group     string  `gorm:"column:group_name"`
				Status    string  `gorm:"column:lifecycle_status"`
				UpdatedBy *string `gorm:"column:updated_by"`
			}
			if err := tx.Table("system_i18n").
				Select("id", "value", "group_name", "lifecycle_status", "updated_by").
				Where("module = ? AND locale = ? AND `key` = ?", seed.Module, seed.Locale, seed.Key).
				Limit(1).
				Find(&rows).Error; err != nil {
				return err
			}
			if len(rows) == 0 {
				now := time.Now()
				if err := tx.Table("system_i18n").Create(map[string]interface{}{
					"module":           seed.Module,
					"group_name":       seed.Group,
					"key":              seed.Key,
					"locale":           seed.Locale,
					"value":            seed.Value,
					"lifecycle_status": "active",
					"created_at":       now,
					"updated_at":       now,
				}).Error; err != nil {
					return err
				}
				continue
			}
			row := rows[0]
			if row.UpdatedBy != nil && strings.TrimSpace(*row.UpdatedBy) != "" {
				continue
			}
			if row.Value == seed.Value && row.Group == seed.Group && row.Status == "active" {
				continue
			}
			if err := tx.Table("system_i18n").Where("id = ?", row.ID).Updates(map[string]interface{}{
				"group_name":       seed.Group,
				"value":            seed.Value,
				"lifecycle_status": "active",
				"updated_at":       time.Now(),
			}).Error; err != nil {
				return err
			}
		}
		return nil
	})
}
