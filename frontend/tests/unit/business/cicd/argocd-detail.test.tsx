import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import ArgoCDAppDetailDrawer from '../../../../src/modules/business/cicd/argocd/ArgoCDAppDetailDrawer';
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

    fireEvent.click(screen.getByText(/business\.cicd\.argocd\.detail\.tabResourceTree/));
    await waitFor(() => {
      expect(argoMocks.getArgoCDResourceTree).toHaveBeenCalledWith(7);
      expect(screen.getByText('checkout-api')).toBeTruthy();
    });
    expect(screen.getByText('business.cicd.argocd.detail.openK8sWorkload')).toBeTruthy();

    fireEvent.click(screen.getByText(/business\.cicd\.argocd\.detail\.tabManifestDiff/));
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
});
