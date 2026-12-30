import { describe, expect, it } from 'vitest';
import { buildServiceOverview } from '../../../../src/modules/business/opsinit/serviceOverviewModel';
import type { ServiceInstanceRow, ServiceRow } from '../../../../src/modules/business/applications/api';
import type { AlertEventRow, MonitoringTargetRow } from '../../../../src/modules/business/observability/api';

function service(id: number, overrides: Partial<ServiceRow> = {}): ServiceRow {
  return {
    id,
    applicationId: 1,
    applicationCode: 'app',
    applicationName: 'application',
    businessScopeId: 41,
    code: `svc-${id}`,
    name: `service-${id}`,
    runtimeType: 'vm',
    description: '',
    status: 'active',
    instanceCount: 1,
    createdAt: '2026-12-28T01:00:00Z',
    updatedAt: '2026-12-28T01:00:00Z',
    ...overrides,
  };
}

function instance(id: number, serviceId: number, overrides: Partial<ServiceInstanceRow> = {}): ServiceInstanceRow {
  return {
    id,
    serviceId,
    serviceCode: `svc-${serviceId}`,
    serviceName: `service-${serviceId}`,
    applicationId: 1,
    applicationCode: 'app',
    businessScopeId: 41,
    environment: 'prod',
    targetType: 'vm',
    hostId: 10 + id,
    k8sClusterId: 0,
    namespace: '',
    workloadKind: '',
    workloadName: '',
    desiredVersion: '1.2.0',
    currentVersion: '1.2.0',
    rollbackVersion: '',
    desiredState: 'running',
    observedState: 'running',
    healthState: 'healthy',
    healthMessage: '',
    healthRevision: '',
    lifecycleVersion: 1,
    status: 'active',
    ...overrides,
  };
}

function target(id: number, hostId: number, overrides: Partial<MonitoringTargetRow> = {}): MonitoringTargetRow {
  return {
    id,
    businessScopeId: 41,
    hostId,
    hostName: `host-${hostId}`,
    deptId: 1,
    targetType: 'host',
    targetName: `host-${hostId}`,
    endpoint: '127.0.0.1:9100',
    metricsPath: '/metrics',
    enabled: true,
    status: 'active',
    healthStatus: 'up',
    lastProbeAt: '2026-12-28T02:00:00Z',
    createdAt: '2026-12-28T01:00:00Z',
    updatedAt: '2026-12-28T02:00:00Z',
    ...overrides,
  };
}

function alert(id: number, overrides: Partial<AlertEventRow> = {}): AlertEventRow {
  return {
    id,
    ruleId: 1,
    ruleName: 'high error rate',
    severity: 'critical',
    status: 'firing',
    value: 1,
    firedAt: '2026-12-28T03:00:00Z',
    ...overrides,
  };
}

describe('buildServiceOverview', () => {
  it('aggregates health, version, resources, monitoring, and alert state per field with source timestamps', () => {
    const rows = buildServiceOverview({
      services: [service(1), service(2)],
      instances: [
        {
          ...instance(1, 1, {
            currentVersion: '1.2.0',
            healthState: 'healthy',
            hostId: 101,
            ...({
              hostName: 'vm-101',
              healthObservedAt: '2026-12-28T04:00:00Z',
              updatedAt: '2026-12-28T04:00:00Z',
            } as Record<string, unknown>),
          }),
          k8sClusterId: 0,
        } as ServiceInstanceRow,
        instance(2, 2, {
          targetType: 'k8s',
          hostId: 0,
          k8sClusterId: 7,
          namespace: 'prod',
          workloadKind: 'Deployment',
          workloadName: 'gateway',
          healthState: 'unhealthy',
          currentVersion: '2.0.0',
          desiredVersion: '2.1.0',
        }),
      ],
      targets: [
        target(1, 101, { healthStatus: 'up', lastProbeAt: '2026-12-28T05:00:00Z' }),
        target(2, 999, { healthStatus: 'down' }),
      ],
      alerts: [
        alert(1, {
          ruleName: 'svc-1 down',
          labels: { service: 'svc-1' },
          annotations: { summary: 'service-1 unavailable' },
        }),
        alert(2, { ruleName: 'unrelated', labels: { service: 'other' } }),
        alert(3, { ruleName: 'svc-2 firing' }),
        alert(4, { ruleName: 'svc-2 resolved', status: 'resolved' }),
      ],
      instancesAvailable: true,
      monitoringAvailable: true,
      alertsAvailable: true,
    });

    expect(rows.map((row) => row.service.id)).toEqual([2, 1]);

    const unhealthy = rows[0];
    expect(unhealthy.healthState).toBe('unhealthy');
    expect(unhealthy.healthCounts).toMatchObject({ total: 1, unhealthy: 1 });
    expect(unhealthy.versionValue).toBe('2.0.0');
    expect(unhealthy.resources).toEqual([
      {
        key: 'k8s:7:prod:Deployment:gateway',
        kind: 'k8s',
        clusterId: 7,
        namespace: 'prod',
        workloadKind: 'Deployment',
        workloadName: 'gateway',
      },
    ]);
    expect(unhealthy.monitoringState).toBe('none');
    expect(unhealthy.alertState).toBe('firing');
    expect(unhealthy.alertCount).toBe(1);
    expect(unhealthy.alertObservedAt).toBe('2026-12-28T03:00:00Z');

    const healthy = rows[1];
    expect(healthy.healthState).toBe('healthy');
    expect(healthy.healthObservedAt).toBe('2026-12-28T04:00:00Z');
    expect(healthy.versionValue).toBe('1.2.0');
    expect(healthy.resources).toEqual([
      { key: 'host:101', kind: 'host', hostId: 101, hostName: 'vm-101' },
    ]);
    expect(healthy.monitoringState).toBe('healthy');
    expect(healthy.monitoringCounts).toEqual({ total: 1, up: 1, down: 0, unknown: 0 });
    expect(healthy.monitoringObservedAt).toBe('2026-12-28T05:00:00Z');
    expect(healthy.alertState).toBe('firing');
    expect(healthy.alertCount).toBe(1);
  });

  it('does not merge missing source state with healthy and marks unavailable sources', () => {
    const rows = buildServiceOverview({
      services: [service(1), service(2)],
      instances: [],
      targets: [],
      alerts: [],
      instancesAvailable: true,
      monitoringAvailable: false,
      alertsAvailable: false,
    });

    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.healthState).toBe('none');
      expect(row.versionValue).toBe('');
      expect(row.monitoringState).toBe('unavailable');
      expect(row.alertState).toBe('unavailable');
    }

    const degraded = buildServiceOverview({
      services: [service(1)],
      instances: [
        instance(1, 1, { healthState: 'healthy' }),
        instance(2, 1, { healthState: 'degraded', currentVersion: '1.3.0' }),
      ],
      targets: [],
      alerts: [],
      instancesAvailable: true,
      monitoringAvailable: true,
      alertsAvailable: true,
    });
    expect(degraded[0].healthState).toBe('degraded');
    expect(degraded[0].healthCounts).toEqual({ total: 2, healthy: 1, degraded: 1, unhealthy: 0, unknown: 0 });
    expect(degraded[0].versionValue).toBe('1.2.0 +1');
    expect(degraded[0].alertState).toBe('clear');
  });

  it('applies limit after risk-first sorting', () => {
    const services = Array.from({ length: 10 }, (_, index) => service(index + 1));
    const instances = [
      instance(1, 10, { healthState: 'unhealthy' }),
      ...Array.from({ length: 9 }, (_, index) => instance(index + 2, index + 1, { healthState: 'healthy' })),
    ];
    const rows = buildServiceOverview({
      services,
      instances,
      targets: [],
      alerts: [],
      instancesAvailable: true,
      monitoringAvailable: true,
      alertsAvailable: true,
      limit: 3,
    });
    expect(rows).toHaveLength(3);
    expect(rows[0].service.id).toBe(10);
    expect(rows.slice(1).map((row) => row.service.id)).toEqual([1, 2]);
  });
});
