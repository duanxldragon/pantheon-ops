import { getIntegrations, getModules } from '../../modulegovernance/api';

export interface CmdbIntegrationState {
  ownershipEnabled: boolean;
  bizscopeModuleEnabled: boolean;
}

export const DEFAULT_CMDB_INTEGRATION_STATE: CmdbIntegrationState = {
  ownershipEnabled: true,
  bizscopeModuleEnabled: true,
};

interface ModuleLike {
  moduleId: string;
  desiredState: string;
}

interface IntegrationLike {
  integrationId: string;
  enabled: boolean;
}

export function resolveCmdbIntegrationState(
  modules: ModuleLike[],
  integrations: IntegrationLike[],
): CmdbIntegrationState {
  const bizscope = modules.find((item) => item.moduleId === 'business.bizscope');
  const bizscopeModuleEnabled = !bizscope || bizscope.desiredState !== 'disabled';
  const ownership = integrations.find((item) => item.integrationId === 'cmdb.bizscope.ownership');
  const ownershipEnabled = bizscopeModuleEnabled && (ownership ? ownership.enabled : true);
  return { ownershipEnabled, bizscopeModuleEnabled };
}

// Falls back to enabled when the caller cannot read governance state so CMDB
// keeps working; the API independently rejects disabled ownership writes.
export async function loadCmdbIntegrationState(
  canReadGovernance: boolean,
): Promise<CmdbIntegrationState> {
  if (!canReadGovernance) {
    return DEFAULT_CMDB_INTEGRATION_STATE;
  }
  try {
    const [modules, integrations] = await Promise.all([getModules(), getIntegrations()]);
    return resolveCmdbIntegrationState(modules, integrations);
  } catch {
    return DEFAULT_CMDB_INTEGRATION_STATE;
  }
}
