import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ArgoCDAppDetailDrawer from '../../../../src/modules/business/cicd/argocd/ArgoCDAppDetailDrawer';
import { useAuthStore } from '../../../../src/store/useAuthStore';
import type { ArgoCDApplicationRow } from '../../../../src/modules/business/cicd/argocd/api';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const argoMocks = vi.hoisted(() => ({
  getArgoCDResourceTree: vi.fn(),
  getArgoCDApplicationDiff: vi.fn(),
  getArgoCDSyncHistory: vi.fn(),
  getArgoCDSyncStatus: vi.fn(),
  syncArgoCDApplication: vi.fn(),
  rollbackArgoCDApplication: vi.fn(),
}));

vi.mock('../../../../src/modules/business/cicd/argocd/api', () => argoMocks);

const sampleApp: ArgoCDApplicationRow = {
  id: 7,
  serverId: 1,
  name: 'checkout-prod',
  project: 'core',
  sourceRepoUrl: 'https://git.internal/checkout.git',
  sourcePath: 'k8s/prod',
  sourceTargetRev: 'main',
  destinationServer: 'https://kubernetes.default.svc',
  destinationNamespace: 'checkout',
  status: 'OutOfSync',
  syncStatus: 'OutOfSync',
  healthStatus: 'Healthy',
  createdAt: '2026-12-01T00:00:00Z',
  createdBy: 'admin',
};

describe('ArgoCDAppDetailDrawer', () => {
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
    useAuthStore.setState({
      userInfo: {
        id: 1,
        username: 'argo-k8s-op',
        roles: [],
        perms: ['business:k8s:workload:list'],
      } as never,
    });
    argoMocks.getArgoCDResourceTree.mockResolvedValue({
      nodes: [
        {
          kind: 'Deployment',
          namespace: 'checkout',
          name: 'checkout-api',
          uid: 'u1',
          health: { status: 'Healthy' },
          syncStatus: 'OutOfSync',
        },
        {
          kind: 'Service',
          namespace: 'checkout',
          name: 'checkout-svc',
          uid: 'u2',
          health: { status: 'Healthy' },
          syncStatus: 'Synced',
        },
        {
          kind: 'ReplicaSet',
          namespace: 'checkout',
          name: 'checkout-api-6d8f9c',
          uid: 'u3',
          parentRefs: [{ kind: 'Deployment', name: 'checkout-api', uid: 'u1' }],
          health: { status: 'Healthy' },
          syncStatus: 'Synced',
        },
        {
          kind: 'Pod',
          namespace: 'checkout',
          name: 'checkout-api-6d8f9c-x9k2p',
          uid: 'u4',
          parentRefs: [{ kind: 'ReplicaSet', name: 'checkout-api-6d8f9c', uid: 'u3' }],
          health: { status: 'Healthy' },
          syncStatus: 'Synced',
        },
      ],
    });
    argoMocks.getArgoCDApplicationDiff.mockResolvedValue({
      applicationName: 'checkout-prod',
      items: [
        {
          kind: 'Deployment',
          namespace: 'checkout',
          name: 'checkout-api',
          liveState: '{"spec":{"replicas":2}}',
          targetState: '{"spec":{"replicas":3}}',
          modified: true,
        },
      ],
    });
    argoMocks.getArgoCDSyncHistory.mockResolvedValue([
      { id: 1, revision: 'abc1234', status: 'Succeeded', startedAt: '2026-12-04T08:00:00Z' },
    ]);
    argoMocks.syncArgoCDApplication.mockResolvedValue({ id: 7, status: 'Syncing' });
    argoMocks.getArgoCDSyncStatus.mockResolvedValue({
      applicationId: 7,
      syncStatus: 'Synced',
      healthStatus: 'Healthy',
      operationPhase: 'Succeeded',
    });
  });

  it('renders overview, resource tree with K8s link, manifest diff and history rollback', async () => {
    render(
      <MemoryRouter>
        <ArgoCDAppDetailDrawer app={sampleApp} serverName="prod-argo" canManage onClose={() => undefined} />
      </MemoryRouter>,
    );

    expect(screen.getByText('checkout-prod')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'business.cicd.argocd.flow.pipelineTitle' })).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.flow.stageSource')).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.flow.stageController')).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.flow.stageTarget')).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.flow.stageState')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /business\.cicd\.argocd\.detail\.tabResourceTree/ }));
    await waitFor(() => {
      expect(argoMocks.getArgoCDResourceTree).toHaveBeenCalledWith(7);
      expect(screen.getByText('checkout-api')).toBeTruthy();
    });
    expect(screen.getByText('business.cicd.argocd.flow.stageApp')).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.flow.stageRootResources')).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.flow.stageControllers')).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.flow.stagePods')).toBeTruthy();
    expect(screen.getByText('checkout-svc')).toBeTruthy();
    expect(screen.getByText('checkout-api-6d8f9c-x9k2p')).toBeTruthy();
    expect(screen.getByText('business.cicd.argocd.detail.openK8sWorkload')).toBeTruthy();

    // Switching to hierarchical tree fallback keeps resources visible
    fireEvent.click(screen.getByText('business.cicd.argocd.flow.modeTree'));
    expect(screen.getByText('checkout-api')).toBeTruthy();
    fireEvent.click(screen.getByText('business.cicd.argocd.flow.modeGraph'));

    // Clicking a node in the flowchart jumps straight to Manifest Diff
    fireEvent.click(screen.getByText('checkout-api'));
    await waitFor(() => {
      expect(argoMocks.getArgoCDApplicationDiff).toHaveBeenCalledWith(7);
    });

    fireEvent.click(screen.getByText(/business\.cicd\.argocd\.detail\.tabHistory/));
    await waitFor(() => {
      expect(argoMocks.getArgoCDSyncHistory).toHaveBeenCalledWith(7);
      expect(screen.getByText('abc1234')).toBeTruthy();
    });
    expect(screen.getByText('business.cicd.argocd.detail.rollbackToRevision')).toBeTruthy();
  });

  it('surfaces release outcome feedback for OutOfSync diff and Degraded failure states', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <ArgoCDAppDetailDrawer app={sampleApp} serverName="prod-argo" canManage onClose={() => undefined} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('region', { name: 'business.cicd.argocd.feedback.title' }),
      ).toBeTruthy();
      expect(screen.getByText('business.cicd.argocd.feedback.headline.outofsync')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('business.cicd.argocd.feedback.viewDiff'));
    await waitFor(() => {
      expect(screen.getByText(/Deployment checkout\/checkout-api/)).toBeTruthy();
    });

    const degradedApp: ArgoCDApplicationRow = {
      ...sampleApp,
      id: 8,
      name: 'checkout-canary',
      syncStatus: 'Error',
      healthStatus: 'Degraded',
      lastError: 'ComparisonError: rpc error: manifest parse failed',
    };

    rerender(
      <MemoryRouter>
        <ArgoCDAppDetailDrawer app={degradedApp} serverName="prod-argo" canManage onClose={() => undefined} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('business.cicd.argocd.feedback.headline.failed')).toBeTruthy();
      expect(
        screen.getByText('ComparisonError: rpc error: manifest parse failed'),
      ).toBeTruthy();
    });
    expect(screen.getByText('business.cicd.argocd.feedback.openNamespaceWorkloads')).toBeTruthy();

    // Without business:k8s:workload:list, workload jump links stay hidden even when canManage is true
    useAuthStore.setState({
      userInfo: {
        id: 2,
        username: 'argo-only-op',
        roles: [],
        perms: ['business:cicd:argocd:create'],
      } as never,
    });
    rerender(
      <MemoryRouter>
        <ArgoCDAppDetailDrawer app={degradedApp} serverName="prod-argo" canManage onClose={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.queryByText('business.cicd.argocd.feedback.openNamespaceWorkloads')).toBeNull();
  }, 15000);
});
