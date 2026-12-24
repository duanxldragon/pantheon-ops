import { getIntegrations, getModules } from '../modulegovernance/api';

export type K8sFeatureStatus =
  | 'available'
  | 'integration_disabled'
  | 'dependency_disabled'
  | 'external_not_configured'
  | 'init_failed';

export type K8sFeatureKey = 'remoteInstall' | 'vmDiscovery' | 'bizscopeScope';

export interface K8sFeatureState {
  key: K8sFeatureKey;
  status: K8sFeatureStatus;
}

const FEATURE_DEFS: ReadonlyArray<{
  key: K8sFeatureKey;
  integrationId: string;
  dependencyModule: string;
}> = [
  { key: 'remoteInstall', integrationId: 'k8s.cmdb.remote_install', dependencyModule: 'business.cmdb' },
  { key: 'vmDiscovery', integrationId: 'k8s.cmdb.vm_discovery', dependencyModule: 'business.cmdb' },
  { key: 'bizscopeScope', integrationId: 'k8s.bizscope.scope', dependencyModule: 'business.bizscope' },
];

interface ModuleLike {
  moduleId: string;
  desiredState: string;
}

interface IntegrationLike {
  integrationId: string;
  enabled: boolean;
}

export function resolveK8sFeatureStates(
  modules: ModuleLike[],
  integrations: IntegrationLike[],
): K8sFeatureState[] {
  return FEATURE_DEFS.map((def) => {
    const integration = integrations.find((item) => item.integrationId === def.integrationId);
    const dependency = modules.find((item) => item.moduleId === def.dependencyModule);
    const dependencyEnabled = !dependency || dependency.desiredState !== 'disabled';
    if (!dependencyEnabled) {
      return { key: def.key, status: 'dependency_disabled' as const };
    }
    if (integration && !integration.enabled) {
      return { key: def.key, status: 'integration_disabled' as const };
    }
    return { key: def.key, status: 'available' as const };
  });
}

export const DEFAULT_K8S_FEATURE_STATES: K8sFeatureState[] = FEATURE_DEFS.map((def) => ({
  key: def.key,
  status: 'available',
}));

export async function loadK8sFeatureStates(canReadGovernance: boolean): Promise<K8sFeatureState[]> {
  if (!canReadGovernance) {
    return DEFAULT_K8S_FEATURE_STATES;
  }
  try {
    const [modules, integrations] = await Promise.all([getModules(), getIntegrations()]);
    return resolveK8sFeatureStates(modules, integrations);
  } catch {
    return DEFAULT_K8S_FEATURE_STATES;
  }
}

export function k8sFeatureStatusColor(status: K8sFeatureStatus): string {
  switch (status) {
    case 'available':
      return 'green';
    case 'integration_disabled':
    case 'dependency_disabled':
      return 'orange';
    default:
      return 'red';
  }
}
