import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import K8sContextBar from '../../../../src/modules/business/k8s/components/K8sContextBar';
import K8sAccessPage from '../../../../src/modules/business/k8s/rbac/K8sAccessPage';
import K8sRbacConsole from '../../../../src/modules/business/k8s/rbac/K8sRbacConsole';
import K8sSyncCenter from '../../../../src/modules/business/k8s/sync/K8sSyncCenter';
import K8sOidcWorkbench from '../../../../src/modules/business/k8s/rbac/K8sOidcWorkbench';
import { clearOpsContext } from '../../../../src/modules/business/shared/opsContextStore';
import { useAuthStore } from '../../../../src/store/useAuthStore';
import type { K8sClusterRow } from '../../../../src/modules/business/k8s/api';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const k8sApiMocks = vi.hoisted(() => ({
  getK8sClusterList: vi.fn(),
  getK8sNamespaces: vi.fn(),
  getK8sRbacTemplates: vi.fn(),
  getK8sRbacGrants: vi.fn(),
  getK8sTenantClusterGrants: vi.fn(),
  getK8sRbacDrifts: vi.fn(),
  getK8sSyncHealth: vi.fn(),
  getK8sSyncSources: vi.fn(),
  getK8sSyncTasks: vi.fn(),
  getK8sSyncResources: vi.fn(),
  getK8sSyncDrifts: vi.fn(),
  getK8sSyncLineage: vi.fn(),
  getK8sOidcConfig: vi.fn(),
  saveK8sOidcConfig: vi.fn(),
  probeK8sOidc: vi.fn(),
  generateK8sOidcKubeconfig: vi.fn(),
}));

vi.mock('../../../../src/modules/business/k8s/api', () => ({
  ...k8sApiMocks,
  approveK8sRbacGrant: vi.fn(),
  revokeK8sRbacGrant: vi.fn(),
  retryK8sRbacGrant: vi.fn(),
  reconcileK8sRbacGrants: vi.fn(),
  createK8sRbacGrant: vi.fn(),
  createK8sTenantClusterGrant: vi.fn(),
  deleteK8sTenantClusterGrant: vi.fn(),
  acknowledgeK8sRbacDrift: vi.fn(),
  createK8sSyncSource: vi.fn(),
  deleteK8sSyncSource: vi.fn(),
  triggerK8sSyncSource: vi.fn(),
  updateK8sSyncResourceOwnership: vi.fn(),
  acknowledgeK8sSyncDrift: vi.fn(),
  resolveK8sSyncDrift: vi.fn(),
}));

const sampleClusters: K8sClusterRow[] = [
  {
    id: 1,
    code: 'prod-01',
    name: 'Prod Cluster',
    environment: 'prod',
    businessScopeId: 1,
    businessScopeName: 'Core',
    deptId: 1,
    apiServer: 'https://k8s.prod.local:6443',
    version: '1.29.0',
    status: 'healthy',
    totalNodes: 3,
    readyNodes: 3,
    totalPods: 50,
    runningPods: 50,
    cpuCapacity: 12,
    cpuAllocatable: 11,
    memoryCapacity: 48,
    memoryAllocatable: 44,
    lastSyncedAt: '2026-12-04T10:00:00Z',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-04T10:00:00Z',
    createdBy: 'admin',
    updatedBy: 'admin',
  },
];

describe('K8s ContextBar, RBAC Console, Sync Center & OIDC Workbench', () => {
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
    window.localStorage.clear();
    clearOpsContext();
    useAuthStore.setState({ userInfo: null });
    k8sApiMocks.getK8sClusterList.mockResolvedValue({ items: sampleClusters, total: 1, page: 1, pageSize: 100 });
    k8sApiMocks.getK8sNamespaces.mockResolvedValue({ items: [{ name: 'default', status: 'Active', labels: {}, creationTimestamp: '' }], total: 1 });
    k8sApiMocks.getK8sRbacTemplates.mockResolvedValue([
      { code: 'k8s_viewer', name: 'Viewer', scope: 'namespace', nonClusterAdmin: true },
      { code: 'k8s_operator', name: 'Operator', scope: 'namespace', nonClusterAdmin: true },
      { code: 'k8s_namespace_admin', name: 'NS Admin', scope: 'namespace', nonClusterAdmin: true },
      { code: 'k8s_cluster_admin', name: 'Cluster Admin', scope: 'cluster', nonClusterAdmin: true },
    ]);
    k8sApiMocks.getK8sRbacGrants.mockResolvedValue({
      items: [
        { id: 10, clusterId: 1, subjectName: 'alice', roleTemplate: 'k8s_operator', namespaces: ['prod'], status: 'Drifted' },
        { id: 11, clusterId: 1, subjectName: 'bob', roleTemplate: 'k8s_viewer', namespaces: ['default'], status: 'Active' },
      ],
    });
    k8sApiMocks.getK8sTenantClusterGrants.mockResolvedValue({ items: [] });
    k8sApiMocks.getK8sRbacDrifts.mockResolvedValue({ items: [] });
    k8sApiMocks.getK8sSyncHealth.mockResolvedValue({
      totalSources: 2,
      healthySources: 2,
      unreachableSources: 0,
      openDrifts: 1,
      criticalOpenDrifts: 0,
    });
    k8sApiMocks.getK8sSyncSources.mockResolvedValue({
      items: [{ id: 1, name: 'prod-k8s', sourceType: 'k8s', clusterId: 1, enabled: true, healthStatus: 'healthy' }],
    });
    k8sApiMocks.getK8sSyncTasks.mockResolvedValue({ items: [] });
    k8sApiMocks.getK8sSyncResources.mockResolvedValue({
      items: [{ id: 100, resourceKind: 'Deployment', resourceName: 'checkout-api', namespace: 'prod', lifecycleState: 'Discovered' }],
    });
    k8sApiMocks.getK8sSyncDrifts.mockResolvedValue({ items: [] });
    k8sApiMocks.getK8sSyncLineage.mockResolvedValue({
      nodes: [
        { id: 'scope:1', kind: 'BizScope', name: 'Core' },
        { id: 'dep:checkout', kind: 'Deployment', name: 'checkout-api' },
      ],
      edges: [{ from: 'scope:1', to: 'dep:checkout', relation: 'owns' }],
    });
    k8sApiMocks.getK8sOidcConfig.mockResolvedValue({
      clusterId: 1,
      issuerUrl: 'https://idp.local/realms/ops',
      clientId: 'pantheon-kubectl',
      enabled: true,
    });
  });

  it('loads clusters and namespaces in K8sContextBar', async () => {
    render(<K8sContextBar clusterId={1} />);
    await waitFor(() => {
      expect(k8sApiMocks.getK8sClusterList).toHaveBeenCalled();
      expect(k8sApiMocks.getK8sNamespaces).toHaveBeenCalledWith(1, true);
    });
    expect(screen.getByRole('region', { name: 'business.k8s.contextBar.ariaLabel' })).toBeTruthy();
  });

  it('renders 4 predefined non-cluster-admin role templates and grants in K8sRbacConsole', async () => {
    render(<K8sRbacConsole clusters={sampleClusters} canManage />);
    await waitFor(() => {
      expect(screen.getByText('alice')).toBeTruthy();
    });
    expect(screen.getByText('k8s_viewer (namespace)')).toBeTruthy();
    expect(screen.getByText('k8s_operator (namespace)')).toBeTruthy();
    expect(screen.getByText('k8s_namespace_admin (namespace)')).toBeTruthy();
    expect(screen.getByText('k8s_cluster_admin (cluster)')).toBeTruthy();
    expect(screen.getByText('business.k8s.rbac.status.Drifted')).toBeTruthy();
  });

  it('renders health summary and sources in K8sSyncCenter', async () => {
    render(<K8sSyncCenter clusters={sampleClusters} canManage />);
    await waitFor(() => {
      expect(screen.getByText('prod-k8s')).toBeTruthy();
    });
    expect(screen.getByText('2/2')).toBeTruthy();
  });

  it('loads OIDC config for selected cluster and probes read-only with canonical contract', async () => {
    k8sApiMocks.probeK8sOidc.mockResolvedValue({
      reachable: true,
      apiServerCompatible: true,
      issuer: 'https://idp.local/realms/ops',
      recommendedFlags: ['--oidc-username-claim=sub', '--oidc-username-prefix=pantheon:'],
    });
    render(<K8sOidcWorkbench clusters={sampleClusters} canManage />);
    await waitFor(() => {
      expect(k8sApiMocks.getK8sOidcConfig).toHaveBeenCalledWith(1);
    });
    fireEvent.click(screen.getByText('business.k8s.oidc.probe'));
    await waitFor(() => {
      expect(k8sApiMocks.probeK8sOidc).toHaveBeenCalledWith({ clusterId: 1 });
    });
    expect(k8sApiMocks.saveK8sOidcConfig).not.toHaveBeenCalled();
    expect(screen.getByText('business.k8s.oidc.compatible')).toBeTruthy();
    expect(screen.getByText('https://idp.local/realms/ops')).toBeTruthy();
  });

  it('shows active cluster scope badges and permission-gated quick links in K8sContextBar', async () => {
    useAuthStore.setState({
      userInfo: {
        id: 1,
        username: 'cluster-admin',
        roles: [],
        perms: ['business:k8s:cluster:view', 'business:k8s:rbac:view'],
      } as never,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/business/k8s/workload']}>
        <K8sContextBar clusterId={1} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/business\.k8s\.contextBar\.scope: Core/)).toBeTruthy();
    });
    expect(screen.getByText('business.k8s.contextBar.viewClusterScope')).toBeTruthy();
    expect(screen.getByText('business.k8s.contextBar.verifyPermissions')).toBeTruthy();
    unmount();

    // Without RBAC/OIDC permission, verifyPermissions quick action stays hidden
    useAuthStore.setState({
      userInfo: {
        id: 2,
        username: 'dev-viewer',
        roles: [],
        perms: ['business:k8s:workload:list'],
      } as never,
    });
    render(
      <MemoryRouter initialEntries={['/business/k8s/workload']}>
        <K8sContextBar clusterId={1} />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/business\.k8s\.contextBar\.scope: Core/)).toBeTruthy();
    });
    expect(screen.queryByText('business.k8s.contextBar.verifyPermissions')).toBeNull();
    expect(screen.queryByText('business.k8s.contextBar.viewClusterScope')).toBeNull();
  });

  it('hydrates clusterId from URL in K8sAccessPage, resets on undefined, and gates drift/OIDC fetches by permission', async () => {
    const twoClusters: K8sClusterRow[] = [
      ...sampleClusters,
      {
        ...sampleClusters[0],
        id: 2,
        code: 'stage-02',
        name: 'Stage Cluster',
        environment: 'test',
        businessScopeName: 'Edge',
      },
    ];
    k8sApiMocks.getK8sClusterList.mockResolvedValue({
      items: twoClusters,
      total: 2,
      page: 1,
      pageSize: 100,
    });
    // Minimal RBAC viewer without business:k8s:rbac:drift or business:k8s:oidc:view
    useAuthStore.setState({
      userInfo: {
        id: 3,
        username: 'rbac-viewer',
        roles: [],
        perms: ['business:k8s:rbac:view'],
      } as never,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/business/k8s/access?clusterId=2&tab=oidc']}>
        <K8sAccessPage />
      </MemoryRouter>,
    );

    // OIDC tab renders forbidden notice without firing unauthorized getK8sOidcConfig
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'business.k8s.cluster.tab.rbac' })).toBeTruthy();
    });
    expect(k8sApiMocks.getK8sOidcConfig).not.toHaveBeenCalled();

    // Switching to RBAC tab hydrates clusterId=2 from URL and skips drift fetch without drift permission
    fireEvent.click(screen.getByRole('tab', { name: 'business.k8s.cluster.tab.rbac' }));
    await waitFor(() => {
      expect(k8sApiMocks.getK8sRbacGrants).toHaveBeenCalledWith(
        expect.objectContaining({ clusterId: 2 }),
      );
      expect(screen.getByText('Stage Cluster (test)')).toBeTruthy();
    });
    expect(k8sApiMocks.getK8sRbacDrifts).not.toHaveBeenCalled();
    expect(k8sApiMocks.getK8sOidcConfig).not.toHaveBeenCalled();
    expect(
      screen.getByRole('region', { name: 'business.k8s.rbac.scopeSummaryTitle' }),
    ).toBeTruthy();
    unmount();

    // Verify K8sRbacConsole clears clusterId when initialClusterId transitions from 2 -> undefined
    const { rerender } = render(<K8sRbacConsole clusters={twoClusters} canManage initialClusterId={2} />);
    await waitFor(() => {
      expect(screen.getByText('Stage Cluster (test)')).toBeTruthy();
    });
    rerender(<K8sRbacConsole clusters={twoClusters} canManage initialClusterId={undefined} />);
    await waitFor(() => {
      expect(k8sApiMocks.getK8sRbacGrants).toHaveBeenLastCalledWith(
        expect.objectContaining({ clusterId: undefined }),
      );
    });
  });
});
