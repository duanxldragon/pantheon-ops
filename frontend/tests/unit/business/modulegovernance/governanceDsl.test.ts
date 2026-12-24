import { describe, expect, it } from 'vitest';
import {
  integrationCanToggle,
  integrationStatusLabelKey,
  integrationStatusTone,
  moduleDependencyOk,
  moduleDesiredLabelKey,
  moduleRuntimeLabelKey,
  moduleStatusTone,
} from '../../../../src/modules/business/modulegovernance/governanceDsl';
import type { IntegrationRow, ModuleStateRow } from '../../../../src/modules/business/modulegovernance/api';
describe('modulegovernance governanceDsl', () => {
  it('maps runtime states to status tones and labels', () => {
    expect(moduleStatusTone('active')).toBe('success');
    expect(moduleStatusTone('failed')).toBe('error');
    expect(moduleStatusTone('blocked')).toBe('error');
    expect(moduleStatusTone('restart_required')).toBe('warning');
    expect(moduleStatusTone('disabled')).toBe('neutral');
    expect(moduleRuntimeLabelKey('restart_required')).toBe(
      'business.module_governance.runtime.restart_required',
    );
    expect(moduleDesiredLabelKey('disabled')).toBe('business.module_governance.desired.disabled');
  });

  it('detects dependency status', () => {
    const ok = { dependencyStatus: 'ok' } as ModuleStateRow;
    const missing = { dependencyStatus: 'missing:business.service' } as ModuleStateRow;
    expect(moduleDependencyOk(ok)).toBe(true);
    expect(moduleDependencyOk(missing)).toBe(false);
  });

  it('keeps required integrations locked', () => {
    const required = {
      integrationId: 'deploy.service.state',
      enabled: true,
      required: true,
    } as IntegrationRow;
    const optional = {
      integrationId: 'filedist.cmdb.targets',
      enabled: false,
      required: false,
    } as IntegrationRow;
    expect(integrationCanToggle(required)).toBe(false);
    expect(integrationCanToggle(optional)).toBe(true);
    expect(integrationStatusLabelKey(optional)).toBe('business.module_governance.integration.disabled');
    expect(integrationStatusTone(required)).toBe('info');
    expect(integrationStatusTone(optional)).toBe('neutral');
  });
});
