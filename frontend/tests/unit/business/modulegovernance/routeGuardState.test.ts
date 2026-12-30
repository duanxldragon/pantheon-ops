import { describe, expect, it } from 'vitest';
import {
  moduleHasVisibleMenu,
  resolveGovernanceModuleId,
} from '../../../../src/modules/business/modulegovernance/routeGuardState';

describe('routeGuardState', () => {
  it('maps business route paths to catalog module IDs', () => {
    expect(resolveGovernanceModuleId('/business/cmdb/host')).toBe('business.cmdb');
    expect(resolveGovernanceModuleId('business/service-catalog')).toBe('business.applications');
    expect(resolveGovernanceModuleId('/business/k8s/cluster/1')).toBe('business.k8s');
    expect(resolveGovernanceModuleId('/business/module-governance')).toBeUndefined();
    expect(resolveGovernanceModuleId('/system/user')).toBeUndefined();
  });

  it('treats a module as visible only when a menu path exists under its prefix', () => {
    const menu = [
      { path: '/business/cmdb/host', children: [{ path: '/business/cmdb/agent' }] },
      { path: '/business/service-catalog' },
    ];
    expect(moduleHasVisibleMenu(menu, 'business.cmdb')).toBe(true);
    expect(moduleHasVisibleMenu(menu, 'business.applications')).toBe(true);
    expect(moduleHasVisibleMenu(menu, 'business.k8s')).toBe(false);
    expect(moduleHasVisibleMenu([], 'business.cmdb')).toBe(false);
    expect(moduleHasVisibleMenu(menu, 'business.module_governance')).toBe(true);
  });
});
