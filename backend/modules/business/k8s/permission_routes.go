package k8s

import "github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"

const (
	routeClusterByID            = "/api/v1/business/k8s/clusters/:id"
	routeClusterConfigMapByName = "/api/v1/business/k8s/clusters/:id/configmaps/:name"
	routeClusterSecretByName    = "/api/v1/business/k8s/clusters/:id/secrets/:name"
	routeClusterServiceByName   = "/api/v1/business/k8s/clusters/:id/services/:name"
	routeIngressByID            = "/api/v1/business/k8s/ingresses/:id"
	routeBackupLocationByID     = "/api/v1/business/k8s/backup/locations/:id"
	routeBackupScheduleByID     = "/api/v1/business/k8s/backup/schedules/:id"
	routeSyncSourceByID         = "/api/v1/business/k8s/sync/sources/:id"
)

// registerK8sPermissionRoutes declares the K8s action bindings used by scoped
// roles. Only assigned keys grant policies; a read key never includes mutation
// verbs. Routes stay unregistered where no permission key owns them (cluster
// credential metadata/rotation, Helm and install), so those remain admin-only.
//
// The released keyMatch2 matcher lets a `GET /clusters/:id` policy match a
// static sibling at the same depth. K8s read routes are either static siblings
// or sole `:param` routes at their depth, so this registry only binds the
// routes whose depth has no static/parameter sibling. Detail read routes that
// would widen another action stay unbound until Base's static-route guard is
// released and consumed.
func registerK8sPermissionRoutes() error {
	clusterDetail := []permissionroutes.Route{
		{Method: "GET", Path: routeClusterByID},
	}
	namespaceRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/namespaces"},
	}
	workloadRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/workloads"},
	}
	workloadPods := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/workloads/:namespace/:kind/:name/pods"},
		{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/workloads/:namespace/:kind/:name/events"},
		{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/workloads/:namespace/:kind/:name/yaml"},
	}
	configMapRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/configmaps"},
		{Method: "GET", Path: routeClusterConfigMapByName},
	}
	secretRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/secrets"},
		{Method: "GET", Path: routeClusterSecretByName},
	}
	serviceRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/services"},
		{Method: "GET", Path: routeClusterServiceByName},
	}
	releaseRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/releases"},
	}
	ingressRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/ingresses"},
		{Method: "GET", Path: routeIngressByID},
	}
	storageRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/storage/pvs"},
		{Method: "GET", Path: "/api/v1/business/k8s/storage/pvcs"},
		{Method: "GET", Path: "/api/v1/business/k8s/storage/storage-classes"},
	}
	backupRead := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/k8s/backup/velero/status"},
		{Method: "GET", Path: "/api/v1/business/k8s/backup/locations"},
		{Method: "GET", Path: routeBackupLocationByID},
		{Method: "GET", Path: "/api/v1/business/k8s/backup/backups"},
		{Method: "GET", Path: "/api/v1/business/k8s/backup/backups/:id"},
		{Method: "GET", Path: "/api/v1/business/k8s/backup/schedules"},
		{Method: "GET", Path: routeBackupScheduleByID},
		{Method: "GET", Path: "/api/v1/business/k8s/backup/restores"},
		{Method: "GET", Path: "/api/v1/business/k8s/backup/restores/:id"},
	}
	backupCreate := []permissionroutes.Route{
		{Method: "POST", Path: "/api/v1/business/k8s/backup/sync"},
		{Method: "POST", Path: "/api/v1/business/k8s/backup/locations"},
		{Method: "POST", Path: "/api/v1/business/k8s/backup/backups"},
		{Method: "POST", Path: "/api/v1/business/k8s/backup/schedules"},
		{Method: "POST", Path: "/api/v1/business/k8s/backup/restores"},
	}
	backupUpdate := []permissionroutes.Route{
		{Method: "PUT", Path: routeBackupLocationByID},
		{Method: "PUT", Path: routeBackupScheduleByID},
		{Method: "POST", Path: "/api/v1/business/k8s/backup/schedules/:id/pause"},
		{Method: "POST", Path: "/api/v1/business/k8s/backup/schedules/:id/resume"},
	}
	backupDelete := []permissionroutes.Route{
		{Method: "DELETE", Path: routeBackupLocationByID},
		{Method: "DELETE", Path: "/api/v1/business/k8s/backup/backups/:id"},
		{Method: "DELETE", Path: routeBackupScheduleByID},
		{Method: "DELETE", Path: "/api/v1/business/k8s/backup/restores/:id"},
	}

	return permissionroutes.Register("business:k8s", []permissionroutes.Binding{
		{Permission: "business:k8s:cluster:list", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/k8s/clusters"},
		}},
		{Permission: "business:k8s:cluster:view", Routes: clusterDetail},
		{Permission: "business:k8s:cluster:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters"},
		}},
		{Permission: "business:k8s:cluster:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: routeClusterByID},
		}},
		{Permission: "business:k8s:cluster:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: routeClusterByID},
		}},
		{Permission: "business:k8s:cluster:sync", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters/:id/sync"},
		}},
		{Permission: "business:k8s:cluster:nodes", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/nodes"},
		}},
		{Permission: "business:k8s:namespace:view", Routes: namespaceRead},
		{Permission: "business:k8s:namespace:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters/:id/namespaces"},
		}},
		{Permission: "business:k8s:namespace:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: "/api/v1/business/k8s/clusters/:id/namespaces/:name"},
		}},
		{Permission: "business:k8s:workload:list", Routes: workloadRead},
		{Permission: "business:k8s:workload:view", Routes: workloadPods},
		{Permission: "business:k8s:workload:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: "/api/v1/business/k8s/clusters/:id/workloads/:namespace/:kind/:name/yaml"},
		}},
		{Permission: "business:k8s:workload:scale", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters/:id/workloads/:namespace/:kind/:name/scale"},
		}},
		{Permission: "business:k8s:workload:restart", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters/:id/workloads/:namespace/:kind/:name/restart"},
		}},
		{Permission: "business:k8s:workload:logs", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/k8s/clusters/:id/pods/:namespace/:podName/logs"},
		}},
		{Permission: "business:k8s:configmap:view", Routes: configMapRead},
		{Permission: "business:k8s:configmap:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters/:id/configmaps"},
		}},
		{Permission: "business:k8s:configmap:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: routeClusterConfigMapByName},
		}},
		{Permission: "business:k8s:configmap:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: routeClusterConfigMapByName},
		}},
		{Permission: "business:k8s:secret:view", Routes: secretRead},
		{Permission: "business:k8s:secret:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters/:id/secrets"},
		}},
		{Permission: "business:k8s:secret:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: routeClusterSecretByName},
		}},
		{Permission: "business:k8s:secret:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: routeClusterSecretByName},
		}},
		{Permission: "business:k8s:service:list", Routes: serviceRead},
		{Permission: "business:k8s:service:view", Routes: serviceRead},
		{Permission: "business:k8s:service:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/clusters/:id/services"},
		}},
		{Permission: "business:k8s:service:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: routeClusterServiceByName},
		}},
		{Permission: "business:k8s:service:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: routeClusterServiceByName},
		}},
		{Permission: "business:k8s:release:list", Routes: releaseRead},
		{Permission: "business:k8s:release:view", Routes: releaseRead},
		{Permission: "business:k8s:release:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/releases"},
			{Method: "POST", Path: "/api/v1/business/k8s/releases/preview"},
		}},
		{Permission: "business:k8s:release:rollback", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/releases/:id/rollback"},
		}},
		{Permission: "business:k8s:release:reconcile", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/releases/:id/reconcile"},
		}},
		{Permission: "business:k8s:ingress:list", Routes: ingressRead},
		{Permission: "business:k8s:ingress:view", Routes: ingressRead},
		{Permission: "business:k8s:ingress:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/ingresses"},
		}},
		{Permission: "business:k8s:ingress:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: routeIngressByID},
			{Method: "POST", Path: "/api/v1/business/k8s/ingresses/sync"},
			{Method: "POST", Path: "/api/v1/business/k8s/ingresses/:id/sync"},
		}},
		{Permission: "business:k8s:ingress:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: routeIngressByID},
		}},
		{Permission: "business:k8s:storage:list", Routes: storageRead},
		{Permission: "business:k8s:storage:view", Routes: storageRead},
		{Permission: "business:k8s:storage:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/storage/pvcs"},
		}},
		{Permission: "business:k8s:storage:update", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/storage/pvs/sync"},
			{Method: "POST", Path: "/api/v1/business/k8s/storage/pvcs/sync"},
			{Method: "POST", Path: "/api/v1/business/k8s/storage/storage-classes/sync"},
		}},
		{Permission: "business:k8s:storage:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: "/api/v1/business/k8s/storage/pvs/:id"},
			{Method: "DELETE", Path: "/api/v1/business/k8s/storage/pvcs/:id"},
		}},
		{Permission: "business:k8s:backup:list", Routes: backupRead},
		{Permission: "business:k8s:backup:view", Routes: backupRead},
		{Permission: "business:k8s:backup:create", Routes: backupCreate},
		{Permission: "business:k8s:backup:update", Routes: backupUpdate},
		{Permission: "business:k8s:backup:delete", Routes: backupDelete},
		// K8s RBAC fine-grained governance permissions
		{Permission: "business:k8s:rbac:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/k8s/rbac/templates"},
			{Method: "GET", Path: "/api/v1/business/k8s/rbac/tenant-grants"},
			{Method: "GET", Path: "/api/v1/business/k8s/rbac/grants"},
			{Method: "GET", Path: "/api/v1/business/k8s/rbac/grants/:id"},
		}},
		{Permission: "business:k8s:rbac:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/grants"},
		}},
		{Permission: "business:k8s:rbac:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: "/api/v1/business/k8s/rbac/grants/:id"},
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/grants/:id/retry"},
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/tenant-grants"},
		}},
		{Permission: "business:k8s:rbac:approve", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/grants/:id/approve"},
		}},
		{Permission: "business:k8s:rbac:revoke", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/grants/:id/revoke"},
		}},
		{Permission: "business:k8s:rbac:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: "/api/v1/business/k8s/rbac/tenant-grants/:id"},
		}},
		{Permission: "business:k8s:rbac:reconcile", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/grants/reconcile"},
		}},
		{Permission: "business:k8s:rbac:drift", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/k8s/rbac/drifts"},
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/drifts/:id/acknowledge"},
		}},
		// K8s OIDC federation permissions
		{Permission: "business:k8s:oidc:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/k8s/rbac/oidc/config/:clusterId"},
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/oidc/probe"},
		}},
		{Permission: "business:k8s:oidc:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: "/api/v1/business/k8s/rbac/oidc/config"},
		}},
		{Permission: "business:k8s:oidc:export", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/rbac/oidc/kubeconfig"},
		}},
		// Unified Sync Center permissions
		{Permission: "business:k8s:sync:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/k8s/sync/health"},
			{Method: "GET", Path: "/api/v1/business/k8s/sync/sources"},
			{Method: "GET", Path: routeSyncSourceByID},
			{Method: "GET", Path: "/api/v1/business/k8s/sync/tasks"},
			{Method: "GET", Path: "/api/v1/business/k8s/sync/resources"},
			{Method: "GET", Path: "/api/v1/business/k8s/sync/drifts"},
			{Method: "GET", Path: "/api/v1/business/k8s/sync/lineage"},
		}},
		{Permission: "business:k8s:sync:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/sync/sources"},
		}},
		{Permission: "business:k8s:sync:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: routeSyncSourceByID},
			{Method: "PUT", Path: "/api/v1/business/k8s/sync/resources/:id/ownership"},
			{Method: "POST", Path: "/api/v1/business/k8s/sync/drifts/:id/acknowledge"},
			{Method: "POST", Path: "/api/v1/business/k8s/sync/drifts/:id/resolve"},
		}},
		{Permission: "business:k8s:sync:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: routeSyncSourceByID},
		}},
		{Permission: "business:k8s:sync:sync", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/k8s/sync/sources/:id/trigger"},
		}},
	})
}
