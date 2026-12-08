import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Message } from '@arco-design/web-react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WorkloadList from '../../../../src/modules/business/k8s/workload/WorkloadList';
import { clearOpsContext } from '../../../../src/modules/business/shared/opsContextStore';
import { useAuthStore } from '../../../../src/store/useAuthStore';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: Record<string, unknown>) =>
      opts && 'count' in opts ? `${k}:${String(opts.count)}` : k,
  }),
}));

vi.mock('../../../../src/modules/business/k8s/workload/PodLogViewer', () => ({
  default: ({ podName, namespace }: { podName: string; namespace: string }) => (
    <div data-testid="pod-log-viewer">{`${namespace}/${podName}`}</div>
  ),
}));

const k8sMocks = vi.hoisted(() => ({
  getK8sClusterList: vi.fn(),
  getK8sNamespaces: vi.fn(),
  getK8sWorkloadList: vi.fn(),
  getK8sWorkloadPods: vi.fn(),
  getK8sWorkloadEvents: vi.fn(),
  getK8sWorkloadYAML: vi.fn(),
  updateK8sWorkloadYAML: vi.fn(),
  scaleK8sWorkload: vi.fn(),
  restartK8sWorkload: vi.fn(),
}));

vi.mock('../../../../src/modules/business/k8s/api', () => k8sMocks);

describe('WorkloadList & WorkloadDetailDrawer developer anomaly triage', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Message, 'error').mockImplementation(() => (() => undefined) as never);
    vi.spyOn(Message, 'success').mockImplementation(() => (() => undefined) as never);
    window.localStorage.clear();
    clearOpsContext();
    useAuthStore.setState({
      userInfo: {
        id: 1,
        username: 'dev-user',
        nickname: 'Dev',
        roles: [],
        perms: ['business:k8s:workload:list'],
      } as never,
    });

    k8sMocks.getK8sClusterList.mockResolvedValue({
      items: [
        {
          id: 1,
          code: 'k3s-dev',
          name: 'Dev k3s',
          environment: 'dev',
          businessScopeName: 'OrderCore',
          status: 'healthy',
          totalNodes: 1,
          readyNodes: 1,
          totalPods: 8,
          runningPods: 7,
        },
      ],
      total: 1,
      page: 1,
      pageSize: 100,
    });
    k8sMocks.getK8sNamespaces.mockResolvedValue({
      items: [{ name: 'orders', status: 'Active', labels: {}, creationTimestamp: '' }],
      total: 1,
    });
    k8sMocks.getK8sWorkloadList.mockResolvedValue({
      items: [
        {
          kind: 'Deployment',
          name: 'order-gateway',
          namespace: 'orders',
          replicas: 2,
          readyReplicas: 2,
          images: ['gateway:v1'],
          status: 'ready',
          age: '3d',
        },
        {
          kind: 'Deployment',
          name: 'archive-cleaner',
          namespace: 'orders',
          replicas: 0,
          readyReplicas: 0,
          images: ['cleaner:v1'],
          status: 'scaled_down',
          age: '7d',
        },
        {
          kind: 'Deployment',
          name: 'payment-worker',
          namespace: 'orders',
          replicas: 3,
          readyReplicas: 1,
          images: ['payment:v2'],
          status: 'degraded',
          age: '1h',
        },
      ],
      total: 3,
      continueToken: '',
    });
    k8sMocks.getK8sWorkloadPods.mockResolvedValue({
      items: [
        {
          name: 'payment-worker-healthy-01',
          namespace: 'orders',
          status: 'Running',
          nodeName: 'node-1',
          restarts: 0,
        },
        {
          name: 'payment-worker-crash-02',
          namespace: 'orders',
          status: 'CrashLoopBackOff',
          nodeName: 'node-1',
          restarts: 5,
        },
      ],
      total: 2,
    });
    k8sMocks.getK8sWorkloadEvents.mockResolvedValue({
      items: [
        {
          type: 'Warning',
          reason: 'BackOff',
          message: 'Back-off restarting failed container payment',
          count: 5,
          lastSeen: '1m',
          object: 'Pod/payment-worker-crash-02',
        },
      ],
      total: 1,
    });
  });

  it('filters abnormal workloads in namespace and auto-selects anomalous pod logs from triage summary', async () => {
    render(
      <MemoryRouter initialEntries={['/business/k8s/workload?clusterId=1&namespace=orders']}>
        <WorkloadList />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('order-gateway')).toBeTruthy();
      expect(screen.getByText('archive-cleaner')).toBeTruthy();
      expect(screen.getByText('payment-worker')).toBeTruthy();
    });

    // Opening intentionally scaled_down (0/0) workload does NOT render false anomaly alert
    k8sMocks.getK8sWorkloadPods.mockResolvedValueOnce({ items: [], total: 0 });
    k8sMocks.getK8sWorkloadEvents.mockResolvedValueOnce({ items: [], total: 0 });
    fireEvent.click(screen.getByText('archive-cleaner'));
    await waitFor(() => {
      expect(screen.getByText('Deployment: orders/archive-cleaner')).toBeTruthy();
    });
    expect(screen.queryByRole('region', { name: 'business.k8s.workload.triage.title' })).toBeNull();
    const closeBtn = document.querySelector('.arco-drawer-close-icon');
    if (closeBtn) {
      fireEvent.click(closeBtn);
    }

    // Replica shortfall cue rendered on degraded workload
    expect(screen.getByText(/1\/3 · business\.k8s\.workload\.replicaShortfall/)).toBeTruthy();

    // Quick toggle filters down to abnormal workloads only (excluding ready AND scaled_down 0/0)
    fireEvent.click(screen.getByText('business.k8s.workload.filter.abnormalQuick (1)'));
    await waitFor(() => {
      expect(screen.queryByText('order-gateway')).toBeNull();
      expect(screen.getByText('payment-worker')).toBeTruthy();
    });

    // Click inline triage action on abnormal row
    fireEvent.click(screen.getByText('business.k8s.workload.action.triage'));

    await waitFor(() => {
      expect(
        screen.getByRole('region', { name: 'business.k8s.workload.triage.title' }),
      ).toBeTruthy();
      expect(screen.getByText(/\[BackOff\] Back-off restarting failed container payment/)).toBeTruthy();
    });

    // One-click jump to abnormal pod logs selects the crashing pod (index 1), not healthy index 0
    fireEvent.click(screen.getByText('business.k8s.workload.triage.openAbnormalPodLogs'));
    await waitFor(() => {
      expect(screen.getByTestId('pod-log-viewer').textContent).toBe(
        'orders/payment-worker-crash-02',
      );
    });
  }, 15000);
});
