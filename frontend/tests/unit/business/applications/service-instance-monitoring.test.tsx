import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Message } from '@arco-design/web-react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ServiceInstanceDetails from '../../../../src/modules/business/applications/ServiceInstanceDetails';

const mocks = vi.hoisted(() => ({
  hasPerm: vi.fn<(perm: string) => boolean>(() => true),
  getServiceInstance: vi.fn(),
  getService: vi.fn(),
  getHostDetail: vi.fn(),
  getDeployTaskList: vi.fn(),
  getMonitoringTargetList: vi.fn(),
  createMonitoringTarget: vi.fn(),
  probeMonitoringTarget: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'status' in opts ? `${key}:${String(opts.status)}` : key,
  }),
}));

vi.mock('@duanxldragon/pantheon-base-ui', () => ({
  usePermission: () => ({ hasPerm: mocks.hasPerm }),
}));

vi.mock('../../../../src/modules/business/applications/api', () => ({
  getServiceInstance: mocks.getServiceInstance,
  getService: mocks.getService,
}));

vi.mock('../../../../src/modules/business/cmdb/host/api', () => ({
  getHostDetail: mocks.getHostDetail,
}));

vi.mock('../../../../src/modules/business/deploy/api', () => ({
  getDeployTaskList: mocks.getDeployTaskList,
}));

vi.mock('../../../../src/modules/business/observability/api', () => ({
  getMonitoringTargetList: mocks.getMonitoringTargetList,
  createMonitoringTarget: mocks.createMonitoringTarget,
  probeMonitoringTarget: mocks.probeMonitoringTarget,
}));

const baseVmInstance = {
  id: 19,
  serviceId: 7,
  applicationId: 2,
  businessScopeId: 41,
  deptId: 1,
  environment: 'prod',
  targetType: 'vm',
  hostId: 12,
  k8sClusterId: 0,
  namespace: '',
  workloadKind: '',
  workloadName: '',
  desiredVersion: '1.4.0',
  currentVersion: '1.4.0',
  rollbackVersion: '',
  desiredState: 'running',
  observedState: 'running',
  healthState: 'healthy',
  healthMessage: '',
  healthRevision: 'r1',
  lifecycleVersion: 3,
  lastTransitionId: 't1',
  status: 'active',
};

describe('ServiceInstanceDetails monitoring linkage and boundary states', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    vi.spyOn(Message, 'success').mockImplementation(() => (() => undefined) as never);
    vi.spyOn(Message, 'info').mockImplementation(() => (() => undefined) as never);
    vi.spyOn(Message, 'error').mockImplementation(() => (() => undefined) as never);
    mocks.hasPerm.mockReturnValue(true);
    mocks.getServiceInstance.mockResolvedValue(baseVmInstance);
    mocks.getService.mockResolvedValue({ id: 7, name: 'order-api' });
    mocks.getHostDetail.mockResolvedValue({
      id: 12,
      hostname: 'prod-order-01',
      ip: '10.20.30.40',
      businessScopeId: 41,
    });
    mocks.getDeployTaskList.mockResolvedValue({ items: [], total: 0 });
    mocks.getMonitoringTargetList.mockResolvedValue({ items: [], total: 0 });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('links an enrolled healthy VM instance to the exact same instance metrics and target views', async () => {
    mocks.getMonitoringTargetList.mockResolvedValue({
      items: [
        {
          id: 88,
          businessScopeId: 41,
          hostId: 12,
          hostName: 'prod-order-01',
          hostIp: '10.20.30.40',
          targetType: 'host',
          targetName: 'prod-order-01',
          endpoint: 'http://10.20.30.40:9100',
          metricsPath: '/metrics',
          enabled: true,
          status: 'up',
          healthStatus: 'up',
          lastProbeAt: '2026-12-08T01:00:00Z',
        },
      ],
      total: 1,
    });

    render(
      <MemoryRouter>
        <ServiceInstanceDetails id={19} serviceName="order-api" onClose={() => undefined} />
      </MemoryRouter>,
    );

    await screen.findByText(/http:\/\/10\.20\.30\.40:9100\/metrics · up/);
    expect(screen.queryByText('business.service.instance.monitoringProbePendingHint')).toBeNull();

    const metricsButton = screen.getByRole('button', { name: 'business.service.instance.openMetrics' });
    const metricsLink = metricsButton.closest('a');
    expect(metricsLink?.getAttribute('href')).toContain('/business/observability/monitoring?');
    expect(metricsLink?.getAttribute('href')).toContain('tab=queries');
    expect(metricsLink?.getAttribute('href')).toContain('hostId=12');
    expect(metricsLink?.getAttribute('href')).toContain('ip=10.20.30.40');
    expect(metricsLink?.getAttribute('href')).toContain('host=prod-order-01');
    expect(metricsLink?.getAttribute('href')).toContain('serviceInstanceId=19');

    const targetsButton = screen.getByRole('button', { name: 'business.service.instance.openTargets' });
    const targetsLink = targetsButton.closest('a');
    expect(targetsLink?.getAttribute('href')).toContain('tab=targets');
    expect(targetsLink?.getAttribute('href')).toContain('hostId=12');
    expect(targetsLink?.getAttribute('href')).toContain('keyword=10.20.30.40');
    expect(targetsLink?.getAttribute('href')).toContain('serviceInstanceId=19');
  });

  it('shows not-enrolled guidance when no monitoring target exists and supports one-click enrollment', async () => {
    mocks.getMonitoringTargetList
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({
        items: [
          {
            id: 91,
            businessScopeId: 41,
            hostId: 12,
            targetType: 'host',
            targetName: 'prod-order-01',
            endpoint: 'http://10.20.30.40:9100',
            metricsPath: '/metrics',
            enabled: true,
            status: 'down',
            healthStatus: 'down',
          },
        ],
        total: 1,
      });
    mocks.createMonitoringTarget.mockResolvedValue({ id: 91 });
    mocks.probeMonitoringTarget.mockResolvedValue({ id: 91, status: 'down', healthStatus: 'down' });

    render(
      <MemoryRouter>
        <ServiceInstanceDetails id={19} serviceName="order-api" onClose={() => undefined} />
      </MemoryRouter>,
    );

    await screen.findByText('business.service.instance.monitoringNotEnrolledHint');
    const enrollBtn = screen.getByRole('button', {
      name: 'business.cmdb.host.monitoringEnrollOneClick',
    });
    fireEvent.click(enrollBtn);

    await waitFor(() =>
      expect(mocks.createMonitoringTarget).toHaveBeenCalledWith({
        hostId: 12,
        businessScopeId: 41,
        targetType: 'host',
        metricsPath: '/metrics',
      }),
    );
    await waitFor(() => expect(mocks.probeMonitoringTarget).toHaveBeenCalledWith(91));
    await screen.findByText('business.service.instance.monitoringProbePendingHint');
  });

  it('handles unbound targets without issuing monitoring target queries', async () => {
    mocks.getServiceInstance.mockResolvedValue({ ...baseVmInstance, hostId: 0 });

    render(
      <MemoryRouter>
        <ServiceInstanceDetails id={19} serviceName="order-api" onClose={() => undefined} />
      </MemoryRouter>,
    );

    await screen.findByText('business.service.instance.monitoringUnbound');
    expect(mocks.getMonitoringTargetList).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'business.service.instance.openMetrics' })).toBeNull();
  });

  it('does not call monitoring APIs and hides monitoring jumps when monitoring view permission is absent', async () => {
    mocks.hasPerm.mockImplementation(
      (perm) =>
        perm === 'business:service:list' ||
        perm === 'business:cmdb:host:detail' ||
        perm === 'business:observability:alert_record:view',
    );
    mocks.getHostDetail.mockResolvedValue({ id: 12, hostname: 'ops-12', ip: '10.0.0.12' });

    render(
      <MemoryRouter>
        <ServiceInstanceDetails id={19} serviceName="order-api" onClose={() => undefined} />
      </MemoryRouter>,
    );

    await screen.findByText('business.service.instance.monitoringNoPermission');
    expect(mocks.getMonitoringTargetList).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'business.service.instance.openMetrics' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'business.service.instance.openTargets' })).toBeNull();
    // alert_record:view alone (without alert_rule:view) must NOT render the Alert Center jump
    expect(screen.queryByRole('button', { name: 'operations.observability.alertCenter.menu' })).toBeNull();
  });

  it('builds namespace and workload deep links for K8s service instances', async () => {
    mocks.getServiceInstance.mockResolvedValue({
      ...baseVmInstance,
      targetType: 'k8s',
      hostId: 0,
      k8sClusterId: 3,
      namespace: 'prod-ns',
      workloadKind: 'Deployment',
      workloadName: 'order-api-deploy',
    });

    render(
      <MemoryRouter>
        <ServiceInstanceDetails id={19} serviceName="order-api" onClose={() => undefined} />
      </MemoryRouter>,
    );

    await screen.findByText('business.service.instance.monitoringK8sHint');
    expect(mocks.getMonitoringTargetList).not.toHaveBeenCalled();
    const metricsLink = screen
      .getByRole('button', { name: 'business.service.instance.openMetrics' })
      .closest('a');
    expect(metricsLink?.getAttribute('href')).toContain('namespace=prod-ns');
    expect(metricsLink?.getAttribute('href')).toContain('workload=order-api-deploy');
    expect(metricsLink?.getAttribute('href')).toContain('serviceInstanceId=19');
  });
});
