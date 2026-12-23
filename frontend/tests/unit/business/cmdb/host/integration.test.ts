import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CMDB_INTEGRATION_STATE,
  resolveCmdbIntegrationState,
} from '../../../../../src/modules/business/cmdb/host/integration';

describe('resolveCmdbIntegrationState', () => {
  it('enables ownership when bizscope module and integration are enabled', () => {
    const state = resolveCmdbIntegrationState(
      [{ moduleId: 'business.bizscope', desiredState: 'enabled' }],
      [{ integrationId: 'cmdb.bizscope.ownership', enabled: true }],
    );
    expect(state).toEqual({ ownershipEnabled: true, bizscopeModuleEnabled: true });
  });

  it('disables ownership when integration switch is off', () => {
    const state = resolveCmdbIntegrationState(
      [{ moduleId: 'business.bizscope', desiredState: 'enabled' }],
      [{ integrationId: 'cmdb.bizscope.ownership', enabled: false }],
    );
    expect(state.ownershipEnabled).toBe(false);
  });

  it('disables ownership when bizscope module is disabled', () => {
    const state = resolveCmdbIntegrationState(
      [{ moduleId: 'business.bizscope', desiredState: 'disabled' }],
      [{ integrationId: 'cmdb.bizscope.ownership', enabled: true }],
    );
    expect(state).toEqual({ ownershipEnabled: false, bizscopeModuleEnabled: false });
  });

  it('keeps default enabled when governance data is missing', () => {
    expect(resolveCmdbIntegrationState([], [])).toEqual(DEFAULT_CMDB_INTEGRATION_STATE);
  });
});
