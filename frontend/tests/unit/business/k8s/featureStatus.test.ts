import { describe, expect, it } from 'vitest';
import {
  k8sFeatureStatusColor,
  resolveK8sFeatureStates,
} from '../../../../src/modules/business/k8s/featureStatus';

describe('resolveK8sFeatureStates', () => {
  it('marks features available when dependencies and integrations are enabled', () => {
    const states = resolveK8sFeatureStates(
      [
        { moduleId: 'business.cmdb', desiredState: 'enabled' },
        { moduleId: 'business.bizscope', desiredState: 'enabled' },
      ],
      [
        { integrationId: 'k8s.cmdb.remote_install', enabled: true },
        { integrationId: 'k8s.cmdb.vm_discovery', enabled: true },
        { integrationId: 'k8s.bizscope.scope', enabled: true },
      ],
    );
    expect(states.every((item) => item.status === 'available')).toBe(true);
  });

  it('reports dependency_disabled before integration_disabled', () => {
    const states = resolveK8sFeatureStates(
      [{ moduleId: 'business.cmdb', desiredState: 'disabled' }],
      [
        { integrationId: 'k8s.cmdb.remote_install', enabled: false },
        { integrationId: 'k8s.cmdb.vm_discovery', enabled: true },
      ],
    );
    const byKey = Object.fromEntries(states.map((item) => [item.key, item.status]));
    expect(byKey.remoteInstall).toBe('dependency_disabled');
    expect(byKey.vmDiscovery).toBe('dependency_disabled');
    expect(byKey.bizscopeScope).toBe('available');
  });

  it('reports integration_disabled when the integration switch is off', () => {
    const states = resolveK8sFeatureStates(
      [{ moduleId: 'business.cmdb', desiredState: 'enabled' }],
      [{ integrationId: 'k8s.cmdb.remote_install', enabled: false }],
    );
    expect(states.find((item) => item.key === 'remoteInstall')?.status).toBe('integration_disabled');
    expect(k8sFeatureStatusColor('integration_disabled')).toBe('orange');
    expect(k8sFeatureStatusColor('available')).toBe('green');
  });
});
