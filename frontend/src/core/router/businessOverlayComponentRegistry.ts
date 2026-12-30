import { lazy, type LazyExoticComponent, type ComponentType } from 'react';

type ComponentLoader = () => Promise<{ default: ComponentType }>;

interface RegistryEntry {
  component: LazyExoticComponent<ComponentType>;
  preload: ComponentLoader;
}

function defineRegistryEntry(loader: ComponentLoader): RegistryEntry {
  return { component: lazy(loader), preload: loader };
}

export const businessOverlayComponentRegistry = {
  'business/bizscope/BizScopeList': defineRegistryEntry(() => import('../../modules/business/bizscope/BizScopeList')),
  'business/bizscope/BizScopeDetail': defineRegistryEntry(() => import('../../modules/business/bizscope/BizScopeDetail')),
  'business/bizscope/HostBinding': defineRegistryEntry(() => import('../../modules/business/bizscope/HostBinding')),
  'business/bizscope/EnvironmentList': defineRegistryEntry(() => import('../../modules/business/bizscope/EnvironmentList')),
  'business/cmdb/host/CmdbHostList': defineRegistryEntry(() => import('../../modules/business/cmdb/host/CmdbHostList')),
  'business/cmdb/host/CmdbHostDetail': defineRegistryEntry(() => import('../../modules/business/cmdb/host/CmdbHostDetail')),
  'business/cmdb/group/CmdbGroupList': defineRegistryEntry(() => import('../../modules/business/cmdb/group/CmdbGroupList')),
  'business/cmdb/label/CmdbLabelSchemaList': defineRegistryEntry(() => import('../../modules/business/cmdb/label/CmdbLabelSchemaList')),
  'business/cmdb/script/CmdbScriptList': defineRegistryEntry(() => import('../../modules/business/cmdb/script/CmdbScriptList')),
  'business/cmdb/schedule/CmdbScheduleList': defineRegistryEntry(() => import('../../modules/business/cmdb/schedule/CmdbScheduleList')),
  'business/cmdb/agent/CmdbAgentList': defineRegistryEntry(() => import('../../modules/business/cmdb/agent/CmdbAgentList')),
  'business/modulegovernance/ModuleGovernancePage': defineRegistryEntry(() => import('../../modules/business/modulegovernance/ModuleGovernancePage')),
  'business/deploy/package/DeployPackageList': defineRegistryEntry(() => import('../../modules/business/deploy/package/DeployPackageList')),
  'business/deploy/template/DeployTemplateList': defineRegistryEntry(() => import('../../modules/business/deploy/template/DeployTemplateList')),
  'business/deploy/credential/DeployCredentialList': defineRegistryEntry(() => import('../../modules/business/deploy/credential/DeployCredentialList')),
  'business/deploy/task/DeployTaskList': defineRegistryEntry(() => import('../../modules/business/deploy/task/DeployTaskList')),
  'business/deploy/task/DeployTaskDetail': defineRegistryEntry(() => import('../../modules/business/deploy/task/DeployTaskDetail')),
  'business/k8s/cluster/ClusterList': defineRegistryEntry(() => import('../../modules/business/k8s/cluster/ClusterList')),
  'business/k8s/cluster/ClusterDetail': defineRegistryEntry(() => import('../../modules/business/k8s/cluster/ClusterDetail')),
  'business/k8s/rbac/K8sAccessPage': defineRegistryEntry(() => import('../../modules/business/k8s/rbac/K8sAccessPage')),
  'business/k8s/sync/K8sSyncPage': defineRegistryEntry(() => import('../../modules/business/k8s/sync/K8sSyncPage')),
  'business/k8s/workload/WorkloadList': defineRegistryEntry(() => import('../../modules/business/k8s/workload/WorkloadList')),
  'business/k8s/service/ServiceList': defineRegistryEntry(() => import('../../modules/business/k8s/service/ServiceList')),
  'business/k8s/release/ReleaseList': defineRegistryEntry(() => import('../../modules/business/k8s/release/ReleaseList')),
  'business/k8s/ingress/IngressList': defineRegistryEntry(() => import('../../modules/business/k8s/ingress/IngressList')),
  'business/k8s/storage/StorageList': defineRegistryEntry(() => import('../../modules/business/k8s/storage/StorageList')),
  'business/k8s/backup/BackupList': defineRegistryEntry(() => import('../../modules/business/k8s/backup/BackupList')),
  'business/applications/ServiceCatalog': defineRegistryEntry(() => import('../../modules/business/applications/ServiceCatalog')),
  // Legacy menu rows may still carry the old component key during migration.
  'business/service/ServiceCatalog': defineRegistryEntry(() => import('../../modules/business/applications/ServiceCatalog')),
  'business/observability/MonitoringCenter': defineRegistryEntry(() => import('../../modules/business/observability/MonitoringCenter')),
  'business/observability/AlertCenter': defineRegistryEntry(() => import('../../modules/business/observability/AlertCenter')),
  'business/observability/LogExplorer': defineRegistryEntry(() => import('../../modules/business/observability/LogExplorer')),
  'business/observability/TraceExplorer': defineRegistryEntry(() => import('../../modules/business/observability/TraceExplorer')),
  'business/filedist/FileLibraryPage': defineRegistryEntry(() => import('../../modules/business/filedist/FileLibraryPage')),
  'business/filedist/DistributionTaskList': defineRegistryEntry(() => import('../../modules/business/filedist/DistributionTaskList')),
  'business/filedist/FiledistDetail': defineRegistryEntry(() => import('../../modules/business/filedist/FiledistDetail')),
  'business/cicd/argocd/ArgoCDList': defineRegistryEntry(() => import('../../modules/business/cicd/argocd/ArgoCDList')),
  'business/opsinit/OpsWorkbench': defineRegistryEntry(() => import('../../modules/business/opsinit/OpsWorkbench')),
} satisfies Record<string, RegistryEntry>;
