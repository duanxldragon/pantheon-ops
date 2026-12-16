import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DeployTaskDetail from '../../../../src/modules/business/deploy/task/DeployTaskDetail';
import { getDeployTaskDetail, type DeployTaskRow } from '../../../../src/modules/business/deploy/api';
import { RequestError } from '../../../../src/api/request';

const permissions = vi.hoisted(() => ({ allowed: true }));
vi.mock('../../../../src/hooks/usePermission', () => ({ usePermission: () => ({ hasPerm: () => permissions.allowed }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../src/modules/business/deploy/api', () => ({
  getDeployTaskDetail: vi.fn(),
  getDeployTaskEventStreamUrl: (id: number) => `/stream/${id}`,
  getDeployRollbackTask: vi.fn(async () => null),
}));
vi.mock('../../../../src/modules/business/observability/api', () => ({
  getMonitoringTargetList: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 100 })),
  createMonitoringTarget: vi.fn(),
  probeMonitoringTarget: vi.fn(),
}));
vi.mock('../../../../src/modules/business/deploy/task/DeployExecutionWorkbench', () => ({ default: ({ task }: { task: DeployTaskRow }) => <div>{task.name}-logs</div> }));
vi.mock('../../../../src/components', () => ({
  Status: ({ label }: { label: React.ReactNode }) => <span className="app-status">{label}</span>,
  AppModal: () => null,
  PageLoading: () => <div>loading</div>, PageForbidden: () => <div>forbidden</div>,
  PageNotFound: () => <div>not-found</div>, PageEmpty: () => <div>empty</div>,
  PageError: () => <div>error</div>, PageRequestError: () => <div>request-error</div>,
  buildStandardPagination: () => ({}),
}));
vi.mock('../../../../src/components/data-display/AppTable', () => ({ default: () => null }));
vi.mock('../../../../src/components/patterns/layout/PageContainer', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('../../../../src/modules/business/shared/BusinessPageHeader', () => ({ default: ({ title, extra }: { title: string; extra: React.ReactNode }) => <div>{title}{extra}</div> }));

class Source {
  static instances: Source[] = [];
  listeners: Record<string, () => void> = {};
  closed = false;
  onopen?: () => void;
  onerror?: () => void;
  constructor() { Source.instances.push(this); }
  addEventListener(name: string, callback: () => void) { this.listeners[name] = callback; }
  close() { this.closed = true; }
}
const flush = () => act(async () => { await Promise.resolve(); });
async function setup(status: string, overrides: Partial<DeployTaskRow> = {}) {
  vi.stubGlobal('EventSource', Source);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: () => {}, removeListener: () => {} }));
  vi.mocked(getDeployTaskDetail).mockResolvedValue({ id: 7, name: 'visible-task', status, executorType: 'manual', hosts: [], templateParams: {}, ...overrides } as unknown as DeployTaskRow);
  render(<MemoryRouter initialEntries={['/task/7']}><Routes><Route path="/task/:id" element={<DeployTaskDetail />} /></Routes></MemoryRouter>);
  await flush();
}
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); Source.instances = []; permissions.allowed = true; });
describe('rendered deployment detail controls and read freshness', () => {
  it.each([
    ['draft', 'start'],
    ['paused', 'resume'],
    ['failed', 'retry'],
  ])('keeps a legacy agent task readable in %s without offering %s', async (status, action) => {
    await setup(status, { executorType: 'agent' });
    expect(screen.getByText('business.deploy.task.executorType.unsupported')).toBeTruthy();
    expect(screen.queryByRole('button', { name: `business.deploy.task.${action}` })).toBeNull();
  });
  it('links the associated instance directly from the task detail', async () => {
    await setup('success', { serviceId: 8, serviceName: 'api', serviceInstanceId: 29, serviceInstanceName: 'production VM' });
    expect(screen.getByRole('link', { name: 'production VM' }).getAttribute('href')).toBe('/business/service-catalog/instances?serviceId=8&instanceId=29');
  });
  for (const status of ['paused', 'pause_requested', 'cancel_requested']) {
    it(`exposes supported manual cancellation in ${status}`, async () => {
      await setup(status);
      expect(screen.getByRole('button', { name: 'business.deploy.task.cancel' })).toBeTruthy();
    });
  }
  it('does not expose controls without permission and offers rollback draft only on supported terminal states', async () => {
    permissions.allowed = false; await setup('paused');
    expect(screen.queryByRole('button', { name: 'business.deploy.task.cancel' })).toBeNull();
    cleanup(); permissions.allowed = true; await setup('failed');
    expect(screen.getByRole('button', { name: 'business.deploy.task.rollbackDraft' })).toBeTruthy();
  });
  it('shows forbidden and removes task/log content when a connected stream is denied', async () => {
    await setup('running'); const source = Source.instances[0];
    expect(screen.getByText('visible-task-logs')).toBeTruthy();
    act(() => { source.listeners.forbidden(); }); await flush();
    expect(screen.getByText('forbidden')).toBeTruthy();
    expect(screen.queryByText('visible-task-logs')).toBeNull(); expect(source.closed).toBe(true);
  });
  it('marks a connected silent refresh stale and resumes recoverable polling', async () => {
    vi.useFakeTimers(); await setup('running'); const source = Source.instances[0];
    act(() => { source.onopen?.(); });
    vi.mocked(getDeployTaskDetail).mockRejectedValueOnce(new Error('offline'));
    act(() => { source.listeners.task(); }); await flush();
    expect(screen.getByText('business.deploy.task.refreshStale')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.queryByText('business.deploy.task.refreshStale')).toBeNull();
    expect(getDeployTaskDetail).toHaveBeenCalledTimes(3);
  });
  it('reads the terminal result when the last connected SSE event arrives during an older running request', async () => {
    vi.useFakeTimers(); await setup('running'); const source = Source.instances[0];
    act(() => { source.onopen?.(); });
    const capturedRunning = await vi.mocked(getDeployTaskDetail).mock.results[0].value as DeployTaskRow;
    let resolveRunning: ((value: DeployTaskRow) => void) | undefined;
    vi.mocked(getDeployTaskDetail)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRunning = resolve; }))
      .mockResolvedValueOnce({ ...capturedRunning, status: 'success' });
    act(() => { source.listeners.task(); }); await flush();
    expect(getDeployTaskDetail).toHaveBeenCalledTimes(2);
    // The server completes after this request captured running; no later SSE or polling follows.
    act(() => { source.listeners.task(); }); await flush();
    expect(getDeployTaskDetail).toHaveBeenCalledTimes(2);
    await act(async () => { resolveRunning?.(capturedRunning); }); await flush();
    expect(getDeployTaskDetail).toHaveBeenCalledTimes(3);
    expect(screen.getAllByText('business.deploy.task.status.success').some((element) => element.closest('.arco-tag'))).toBe(true);
    expect(screen.queryByText('business.deploy.task.refreshStale')).toBeNull();
    expect(source.closed).toBe(true);
  });
  it('clears the task on silent detail denial', async () => {
    await setup('running');
    vi.mocked(getDeployTaskDetail).mockRejectedValueOnce(new RequestError({ kind: 'forbidden', status: 403 }));
    act(() => { Source.instances[0].listeners.task(); }); await flush();
    expect(screen.getByText('forbidden')).toBeTruthy();
    expect(screen.queryByText('visible-task-logs')).toBeNull();
  });
  it('distinguishes accepted, success with host return, conditional service link, and partial failure log jump', async () => {
    await setup('pending');
    expect(screen.getByText('business.deploy.result.outcome.acceptedTitle')).toBeTruthy();
    cleanup();

    await setup('success', {
      hosts: [{ id: 101, hostId: 55, hostname: 'web-prod-01', hostIp: '10.0.0.5', status: 'success' } as never],
      serviceId: 0,
      serviceInstanceId: 0,
    });
    expect(screen.getByText('business.deploy.result.outcome.successTitle')).toBeTruthy();
    expect(
      screen.getAllByRole('link').some((link) => link.getAttribute('href') === '/business/cmdb/host/55'),
    ).toBe(true);
    expect(screen.queryByText('business.deploy.result.openServiceInstance')).toBeNull();
    cleanup();

    await setup('failed', {
      hosts: [
        { id: 101, hostId: 55, hostname: 'web-prod-01', hostIp: '10.0.0.5', status: 'success' } as never,
        { id: 102, hostId: 56, hostname: 'web-prod-02', hostIp: '10.0.0.6', status: 'failed', errorMessage: 'business.deploy.task.sshConnectFailed' } as never,
      ],
      steps: [
        { id: 901, taskHostId: 102, stepKey: 'postcheck', stepOrder: 2, status: 'failed', attemptNo: 2, stateVersion: 1 },
      ],
    });
    expect(screen.getByText('business.deploy.result.outcome.partialFailureTitle')).toBeTruthy();
    expect(screen.getByText('business.deploy.result.failureSummaryTitle')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'business.deploy.result.locateFailureLog' })).toBeTruthy();
    cleanup();

    await setup('failed', {
      hosts: [
        { id: 103, hostId: 57, hostname: 'web-prod-03', hostIp: '10.0.0.7', status: 'failed', remoteAttemptId: 88 } as never,
      ],
    });
    expect(screen.getByText('business.deploy.result.outcome.unknownTitle')).toBeTruthy();
  });
});
