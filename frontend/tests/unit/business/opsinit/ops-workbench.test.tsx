import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OpsWorkbench from '../../../../src/modules/business/opsinit/OpsWorkbench';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  getFailedDeployTasks: vi.fn(),
  getOverviewServices: vi.fn(),
  getOverviewInstances: vi.fn(),
  getOverviewMonitoringTargets: vi.fn(),
  getOverviewFiringAlerts: vi.fn(),
  allowedPerms: new Set<string>(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      key === 'business.opsinit.overview.sourceUpdated' && params
        ? `${key}:${String(params.source)}:${String(params.time)}`
        : key,
  }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.navigate,
  Link: ({ to, children, className }: { to: string; children?: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

vi.mock('@duanxldragon/pantheon-base-ui', () => ({
  PageContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  PageEmpty: ({ description }: { description?: ReactNode }) => <div data-testid="empty">{description}</div>,
  PageLoading: () => <div data-testid="loading" />,
  PageRequestError: ({ description, onRetry }: { description?: ReactNode; onRetry?: () => void }) => (
    <div data-testid="request-error">
      <span>{description}</span>
      <button type="button" onClick={onRetry}>
        retry
      </button>
    </div>
  ),
  Status: ({ label }: { label?: ReactNode }) => <span data-testid="status">{label}</span>,
  usePermission: () => ({ hasPerm: (key: string) => mocks.allowedPerms.has(key) }),
  formatDateTime: (value: string) => value,
}));

vi.mock('@arco-design/web-react/icon', () => ({
  IconApps: () => null,
  IconArrowRight: () => null,
  IconBranch: () => null,
  IconExclamationCircle: () => null,
  IconRefresh: () => null,
  IconTool: () => null,
  IconDesktop: () => null,
}));

vi.mock('@arco-design/web-react', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Grid = {
    Row: Box,
    Col: Box,
  };
  return {
    Button: ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
    Card: ({ children, title, extra }: { children?: ReactNode; title?: ReactNode; extra?: ReactNode }) => (
      <section>
        <div>{title}</div>
        <div>{extra}</div>
        {children}
      </section>
    ),
    Grid,
    Space: Box,
    Typography: {
      Text: Box,
      Title: Box,
    },
  };
});

vi.mock('../../../../src/modules/business/opsinit/api', () => ({
  getFailedDeployTasks: mocks.getFailedDeployTasks,
  getOverviewServices: mocks.getOverviewServices,
  getOverviewInstances: mocks.getOverviewInstances,
  getOverviewMonitoringTargets: mocks.getOverviewMonitoringTargets,
  getOverviewFiringAlerts: mocks.getOverviewFiringAlerts,
}));

function paged<T>(items: T[]) {
  return { items, total: items.length, page: 1, pageSize: 100 };
}

function serviceRow(id: number) {
  return {
    id,
    applicationId: 1,
    applicationCode: 'app',
    applicationName: 'app-name',
    businessScopeId: 41,
    code: `svc-${id}`,
    name: `service-${id}`,
    runtimeType: 'vm',
    description: '',
    status: 'active',
    instanceCount: 1,
    createdAt: '2026-12-28T01:00:00Z',
    updatedAt: '2026-12-28T01:00:00Z',
  };
}

function instanceRow(id: number, serviceId: number, overrides: Record<string, unknown> = {}) {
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
    hostId: 100 + id,
    hostName: `host-${100 + id}`,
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
    healthObservedAt: '2026-12-28T02:00:00Z',
    healthMessage: '',
    healthRevision: '',
    lifecycleVersion: 1,
    status: 'active',
    updatedAt: '2026-12-28T02:00:00Z',
    ...overrides,
  };
}

describe('OpsWorkbench', () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.getFailedDeployTasks.mockReset();
    mocks.getOverviewServices.mockReset();
    mocks.getOverviewInstances.mockReset();
    mocks.getOverviewMonitoringTargets.mockReset();
    mocks.getOverviewFiringAlerts.mockReset();
    mocks.allowedPerms.clear();
    mocks.getOverviewServices.mockResolvedValue(paged([]));
    mocks.getOverviewInstances.mockResolvedValue(paged([]));
    mocks.getOverviewMonitoringTargets.mockResolvedValue(paged([]));
    mocks.getOverviewFiringAlerts.mockResolvedValue(paged([]));
  });

  afterEach(() => {
    cleanup();
  });

  it('does not load failed deployments or service overview without permissions', async () => {
    render(<OpsWorkbench />);

    await waitFor(() => {
      expect(screen.getByTestId('empty')).toBeTruthy();
    });
    expect(mocks.getFailedDeployTasks).not.toHaveBeenCalled();
    expect(mocks.getOverviewServices).not.toHaveBeenCalled();
    expect(mocks.getOverviewInstances).not.toHaveBeenCalled();
    expect(mocks.getOverviewMonitoringTargets).not.toHaveBeenCalled();
    expect(mocks.getOverviewFiringAlerts).not.toHaveBeenCalled();
    expect(screen.queryByText('business.opsinit.overview.title')).toBeNull();
    expect(screen.getByText('business.opsinit.workbench.emptyEntries')).toBeTruthy();
  });

  it('renders authorized entries and opens a failed deployment task', async () => {
    mocks.allowedPerms.add('business:deploy:task:view');
    mocks.allowedPerms.add('business:deploy:task:detail');
    mocks.allowedPerms.add('business:k8s:workload:list');
    mocks.getFailedDeployTasks.mockResolvedValue({
      items: [
        {
          id: 42,
          name: 'task-alpha',
          status: 'failed',
          serviceName: 'service-a',
          businessScopeName: 'scope-a',
          createdAt: '2026-12-16 10:00:00',
        },
      ],
      total: 1,
    });

    render(<OpsWorkbench />);

    const taskButton = await screen.findByRole('button', { name: /task-alpha/ }, { timeout: 3000 });
    expect(taskButton).toBeTruthy();
    expect(screen.getByText('business.opsinit.entry.deploy')).toBeTruthy();
    expect(screen.getByText('business.opsinit.entry.k8s')).toBeTruthy();
    expect(screen.queryByText('business.opsinit.entry.alerts')).toBeNull();
    expect(screen.getAllByTestId('status').some((node) => node.textContent === 'business.opsinit.workbench.failedBadge')).toBe(true);

    fireEvent.click(taskButton);
    expect(mocks.navigate).toHaveBeenCalledWith('/business/deploy/task/42');
  });

  it('renders failed tasks read-only without deploy task detail permission', async () => {
    mocks.allowedPerms.add('business:deploy:task:view');
    mocks.getFailedDeployTasks.mockResolvedValue({
      items: [{ id: 7, name: 'task-beta', status: 'failed' }],
      total: 1,
    });

    render(<OpsWorkbench />);

    await waitFor(() => {
      expect(screen.getByText(/#7 task-beta/)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /task-beta/ })).toBeNull();
    expect(screen.queryByText('business.opsinit.workbench.openTask')).toBeNull();
  });

  it('renders service overview with permission-gated deep links and source labels', async () => {
    mocks.allowedPerms.add('business:opsinit:workbench:view');
    mocks.allowedPerms.add('business:service:view');
    mocks.allowedPerms.add('business:deploy:task:view');
    mocks.allowedPerms.add('business:observability:metric_source:view');
    mocks.allowedPerms.add('business:observability:alert_rule:view');
    mocks.allowedPerms.add('business:observability:alert_record:view');
    mocks.allowedPerms.add('business:observability:logs:view');
    mocks.allowedPerms.add('business:observability:traces:view');
    mocks.allowedPerms.add('business:cmdb:host:view');
    mocks.allowedPerms.add('business:k8s:workload:list');
    mocks.getOverviewServices.mockResolvedValue({ items: [serviceRow(1)], total: 1, page: 1, pageSize: 50 });
    mocks.getOverviewInstances.mockResolvedValue(paged([instanceRow(1, 1)]));
    mocks.getOverviewMonitoringTargets.mockResolvedValue(
      paged([
        {
          id: 1,
          businessScopeId: 41,
          hostId: 101,
          hostName: 'host-101',
          deptId: 1,
          targetType: 'host',
          targetName: 'host-101',
          endpoint: '127.0.0.1:9100',
          metricsPath: '/metrics',
          enabled: true,
          status: 'active',
          healthStatus: 'up',
          lastProbeAt: '2026-12-28T03:00:00Z',
          createdAt: '2026-12-28T01:00:00Z',
          updatedAt: '2026-12-28T03:00:00Z',
        },
      ]),
    );
    mocks.getOverviewFiringAlerts.mockResolvedValue(
      paged([
        {
          id: 1,
          ruleId: 1,
          ruleName: 'svc-1 latency high',
          severity: 'critical',
          status: 'firing',
          value: 1,
          labels: { service: 'svc-1' },
          firedAt: '2026-12-28T04:00:00Z',
        },
      ]),
    );

    render(<OpsWorkbench />);

    await waitFor(() => {
      expect(screen.getByText('business.opsinit.overview.title')).toBeTruthy();
    });
    expect(await screen.findByText('service-1')).toBeTruthy();
    expect(screen.getAllByText(/business.opsinit.overview.sourceUpdated:business.opsinit.overview.sourceHealth:/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/business.opsinit.overview.sourceUpdated:business.opsinit.overview.sourceVersion:/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/business.opsinit.overview.sourceUpdated:business.opsinit.overview.sourceMonitoring:/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/business.opsinit.overview.sourceUpdated:business.opsinit.overview.sourceAlerts:/).length).toBeGreaterThan(0);
    expect(screen.getByText('business.opsinit.overview.healthHealthy')).toBeTruthy();
    expect(screen.getByText('business.opsinit.overview.monitoringHealthy')).toBeTruthy();
    expect(screen.getByText('business.opsinit.overview.alertFiring')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'service-1' }).getAttribute('href')).toBe(
      '/business/service-catalog/instances?serviceId=1',
    );
    expect(screen.getByRole('link', { name: 'business.opsinit.overview.linkDeploy' }).getAttribute('href')).toBe(
      '/business/deploy/task?linkedServiceId=1',
    );
    expect(screen.getByRole('link', { name: 'business.opsinit.overview.linkMonitoring' }).getAttribute('href')).toContain(
      'serviceId=1',
    );
    expect(screen.getByRole('link', { name: 'business.opsinit.overview.linkLogs' }).getAttribute('href')).toContain(
      'service=svc-1',
    );
    expect(screen.getByRole('link', { name: 'business.opsinit.overview.linkTraces' }).getAttribute('href')).toContain(
      'service=svc-1',
    );
    expect(screen.getByRole('link', { name: 'business.opsinit.overview.linkAlerts' }).getAttribute('href')).toContain(
      'keyword=svc-1',
    );
    expect(screen.getByRole('link', { name: 'host-101' }).getAttribute('href')).toBe('/business/cmdb/host/101');
  });

  it('skips restricted observability requests and shows field-level no-permission state', async () => {
    mocks.allowedPerms.add('business:service:list');
    mocks.getOverviewServices.mockResolvedValue({ items: [serviceRow(1)], total: 1, page: 1, pageSize: 50 });
    mocks.getOverviewInstances.mockResolvedValue(paged([instanceRow(1, 1)]));

    render(<OpsWorkbench />);

    expect(await screen.findByText('service-1')).toBeTruthy();
    expect(mocks.getOverviewMonitoringTargets).not.toHaveBeenCalled();
    expect(mocks.getOverviewFiringAlerts).not.toHaveBeenCalled();
    expect(screen.getAllByText('business.opsinit.overview.noPermission').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('link', { name: 'business.opsinit.overview.linkDeploy' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'business.opsinit.overview.linkMonitoring' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'business.opsinit.overview.linkLogs' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'business.opsinit.overview.linkTraces' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'business.opsinit.overview.linkAlerts' })).toBeNull();
  });

  it('shows partial-source warning while keeping service rows when instances fail', async () => {
    mocks.allowedPerms.add('business:service:list');
    mocks.getOverviewServices.mockResolvedValue({ items: [serviceRow(1)], total: 1, page: 1, pageSize: 50 });
    mocks.getOverviewInstances.mockRejectedValue(new Error('instances down'));

    render(<OpsWorkbench />);

    expect(await screen.findByText('service-1')).toBeTruthy();
    expect(screen.getByText('business.opsinit.overview.partialError')).toBeTruthy();
    expect(screen.getAllByText('business.opsinit.overview.sourceUnavailable').length).toBeGreaterThan(0);
  });

  it('shows load error and retries the service source', async () => {
    mocks.allowedPerms.add('business:service:view');
    mocks.getOverviewServices.mockRejectedValueOnce(new Error('service down'));
    mocks.getOverviewInstances.mockResolvedValue(paged([]));

    render(<OpsWorkbench />);

    const retry = await screen.findByRole('button', { name: 'retry' });
    expect(screen.getByText('business.opsinit.overview.loadError')).toBeTruthy();
    mocks.getOverviewServices.mockResolvedValueOnce({ items: [serviceRow(1)], total: 1, page: 1, pageSize: 50 });
    fireEvent.click(retry);
    expect(await screen.findByText('service-1')).toBeTruthy();
    expect(mocks.getOverviewServices).toHaveBeenCalledTimes(2);
  });

  it('shows empty service overview with a catalog link', async () => {
    mocks.allowedPerms.add('business:service:list');

    render(<OpsWorkbench />);

    expect(await screen.findByText('business.opsinit.overview.empty')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'business.opsinit.overview.openCatalog' }).getAttribute('href')).toBe(
      '/business/service-catalog',
    );
  });
});
