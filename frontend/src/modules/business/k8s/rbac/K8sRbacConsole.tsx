import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Message,
  Popconfirm,
  Select,
  Space,
  Tabs,
  Tag,
  Tooltip,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconCheck, IconDelete, IconPlus, IconRefresh, IconSync } from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  ListHeaderActions,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  SubmitBar,
  buildStandardPagination,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import StatusBadge, { type StatusTone } from '../../shared/StatusBadge';
import '../../shared/ops-shared.css';
import {
  acknowledgeK8sRbacDrift,
  approveK8sRbacGrant,
  createK8sRbacGrant,
  createK8sTenantClusterGrant,
  deleteK8sTenantClusterGrant,
  getK8sClusterList,
  getK8sNamespaces,
  getK8sRbacDrifts,
  getK8sRbacGrants,
  getK8sRbacTemplates,
  getK8sTenantClusterGrants,
  reconcileK8sRbacGrants,
  retryK8sRbacGrant,
  revokeK8sRbacGrant,
  type K8sClusterRow,
  type K8sNamespaceRow,
  type K8sRbacDriftRow,
  type K8sRbacGrantRow,
  type K8sRbacRoleTemplate,
  type K8sTenantClusterGrantRow,
} from '../api';

export interface K8sRbacConsoleProps {
  readonly clusters?: K8sClusterRow[];
  readonly canManage?: boolean;
  readonly initialClusterId?: number;
  readonly onClusterChange?: (clusterId: number | undefined) => void;
}

function RbacClusterQuickLinks({ clusterId }: { readonly clusterId: number }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const canViewCluster = hasPerm('business:k8s:cluster:view');
  const canViewWorkloads = hasPerm('business:k8s:workload:list');

  return (
    <Space size={6} wrap>
      {canViewCluster ? (
        <Button size="mini" onClick={() => navigate(`/business/k8s/cluster/${clusterId}`)}>
          {t('business.k8s.contextBar.viewClusterScope')}
        </Button>
      ) : null}
      {canViewWorkloads ? (
        <Button size="mini" onClick={() => navigate(`/business/k8s/workload?clusterId=${clusterId}`)}>
          {t('business.k8s.cluster.openWorkloads')}
        </Button>
      ) : null}
    </Space>
  );
}

const DEFAULT_ROLE_TEMPLATES: K8sRbacRoleTemplate[] = [
  { name: 'k8s_viewer', displayName: 'Kubernetes Viewer (Read-Only)', allowedScopes: ['namespace', 'cluster'], rank: 1 },
  { name: 'k8s_operator', displayName: 'Kubernetes Operator', allowedScopes: ['namespace'], rank: 2 },
  { name: 'k8s_namespace_admin', displayName: 'Kubernetes Namespace Admin', allowedScopes: ['namespace'], rank: 3 },
  { name: 'k8s_cluster_admin', displayName: 'Kubernetes Controlled Cluster Ops Admin', allowedScopes: ['cluster'], rank: 4 },
];

const GRANT_STATUS_TONE: Record<string, StatusTone> = {
  Pending: 'warning',
  Active: 'success',
  Updating: 'running',
  Revoking: 'warning',
  Revoked: 'neutral',
  Failed: 'danger',
  Drifted: 'danger',
};

type ArcoFormInstance = ReturnType<typeof Form.useForm>[0];
type TranslateFn = TFunction;
type RbacSubTab = 'grants' | 'tenantGrants' | 'drifts';

function splitList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function templateKey(tpl: K8sRbacRoleTemplate): string {
  return tpl.code || tpl.name || '';
}

function templateScopesLabel(tpl: K8sRbacRoleTemplate): string {
  if (tpl.allowedScopes && tpl.allowedScopes.length > 0) {
    return tpl.allowedScopes.join('/');
  }
  return tpl.scope || 'namespace';
}

function roleTemplateTagColor(roleTemplate: string): string {
  if (roleTemplate === 'k8s_cluster_admin') return 'red';
  if (roleTemplate === 'k8s_namespace_admin') return 'orange';
  return 'arcoblue';
}

function normalizePositiveClusterId(id?: number): number | undefined {
  return id && id > 0 ? id : undefined;
}

function resolveInitialRbacClusterId(initialClusterId?: number): number | undefined {
  const explicit = normalizePositiveClusterId(initialClusterId);
  if (explicit) return explicit;
  if (globalThis.window === undefined) return undefined;
  return normalizePositiveClusterId(
    Number(new URLSearchParams(globalThis.window.location.search).get('clusterId')),
  );
}

interface RbacConsoleSnapshot {
  templates: K8sRbacRoleTemplate[];
  grants: K8sRbacGrantRow[];
  grantTotal: number;
  tenantGrants: K8sTenantClusterGrantRow[];
  drifts: K8sRbacDriftRow[];
}

async function fetchRbacConsoleSnapshot(opts: {
  clusterId: number | undefined;
  statusFilter: string;
  grantPage: number;
  grantPageSize: number;
  canAckDrift: boolean;
}): Promise<RbacConsoleSnapshot> {
  const [tplRes, grantRes, tenantRes, driftRes] = await Promise.all([
    getK8sRbacTemplates(),
    getK8sRbacGrants({
      clusterId: opts.clusterId,
      status: opts.statusFilter || undefined,
      page: opts.grantPage,
      pageSize: opts.grantPageSize,
    }),
    getK8sTenantClusterGrants({ clusterId: opts.clusterId }),
    opts.canAckDrift ? getK8sRbacDrifts({ clusterId: opts.clusterId }) : Promise.resolve({ items: [] }),
  ]);
  const tplList = Array.isArray(tplRes) ? tplRes : tplRes?.items;
  const grants = grantRes.items ?? [];
  return {
    templates: tplList && tplList.length > 0 ? tplList : DEFAULT_ROLE_TEMPLATES,
    grants,
    grantTotal: grantRes.total ?? grants.length,
    tenantGrants: tenantRes.items ?? [],
    drifts: driftRes.items ?? [],
  };
}

function buildCreateRbacGrantPayload(values: Record<string, unknown>) {
  const scopeType =
    typeof values.scopeType === 'string' && values.scopeType ? values.scopeType : 'namespace';
  const roleTemplate = typeof values.roleTemplate === 'string' ? values.roleTemplate : '';
  const rawUsername = typeof values.username === 'string' ? values.username.trim() : '';
  const rawRemark = typeof values.remark === 'string' ? values.remark.trim() : '';
  const rawNs = typeof values.namespace === 'string' ? values.namespace.trim() : '';
  return {
    clusterId: Number(values.clusterId),
    userId: Number(values.userId),
    username: rawUsername || undefined,
    scopeType,
    namespace: scopeType === 'namespace' ? rawNs : '',
    roleTemplate,
    remark: rawRemark || undefined,
  };
}

function useFetchedRbacClusters(propClusters?: K8sClusterRow[]): K8sClusterRow[] {
  const [fetchedClusters, setFetchedClusters] = useState<K8sClusterRow[]>([]);
  useEffect(() => {
    if (propClusters) return;
    let active = true;
    void fetchRbacClustersSafe().then((items) => {
      if (active) setFetchedClusters(items);
    });
    return () => {
      active = false;
    };
  }, [propClusters]);
  return propClusters ?? fetchedClusters;
}

function useGrantModalNamespaces(
  grantModalOpen: boolean,
  watchedGrantCluster: number | undefined,
): K8sNamespaceRow[] {
  const [modalNamespaces, setModalNamespaces] = useState<K8sNamespaceRow[]>([]);
  useEffect(() => {
    if (!grantModalOpen || !watchedGrantCluster) {
      queueMicrotask(() => setModalNamespaces([]));
      return;
    }
    let active = true;
    void fetchRbacNamespacesSafe(Number(watchedGrantCluster)).then((items) => {
      if (active) setModalNamespaces(items);
    });
    return () => {
      active = false;
    };
  }, [grantModalOpen, watchedGrantCluster]);
  return modalNamespaces;
}

function resolveRbacPermissions(
  propCanManage: boolean | undefined,
  hasPerm: (code: string) => boolean,
) {
  return {
    canCreateGrant: propCanManage ?? hasPerm('business:k8s:rbac:create'),
    canUpdateGrant: propCanManage ?? hasPerm('business:k8s:rbac:update'),
    canApproveGrant: propCanManage ?? hasPerm('business:k8s:rbac:approve'),
    canRevokeGrant: propCanManage ?? hasPerm('business:k8s:rbac:revoke'),
    canDeleteTenantGrant: propCanManage ?? hasPerm('business:k8s:rbac:delete'),
    canReconcile: propCanManage ?? hasPerm('business:k8s:rbac:reconcile'),
    canAckDrift: propCanManage ?? hasPerm('business:k8s:rbac:drift'),
  };
}

async function fetchRbacClustersSafe(): Promise<K8sClusterRow[]> {
  try {
    const res = await getK8sClusterList({ page: 1, pageSize: 100 });
    return res.items ?? [];
  } catch {
    return [];
  }
}

async function fetchRbacNamespacesSafe(clusterId: number): Promise<K8sNamespaceRow[]> {
  try {
    const res = await getK8sNamespaces(clusterId, true);
    return res.items ?? [];
  } catch {
    return [];
  }
}

function filterRbacGrants(grants: K8sRbacGrantRow[], keyword: string): K8sRbacGrantRow[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return grants;
  return grants.filter((g) =>
    [g.username, g.k8sSubjectName, g.subjectName, g.roleTemplate, g.namespace, g.scopeType]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q)),
  );
}

function renderGrantSubjectCell(row: K8sRbacGrantRow) {
  const fallbackUser = row.userId ? `user #${row.userId}` : '-';
  return (
    <Space direction="vertical" size={2}>
      <span>{row.username || fallbackUser}</span>
      <code className="ops-home-widget__row-detail">
        {row.k8sSubjectName || row.subjectName || '-'}
      </code>
    </Space>
  );
}

function renderGrantNamespacesCell(row: K8sRbacGrantRow) {
  if (row.scopeType === 'cluster') {
    return <Tag size="small" color="purple">Cluster</Tag>;
  }
  const nsList = row.namespace ? [row.namespace] : row.namespaces ?? [];
  if (nsList.length === 0) {
    return <Tag size="small" color="gray">-</Tag>;
  }
  return (
    <Space size={4} wrap>
      {nsList.map((ns) => (
        <Tag key={ns} size="small">{ns}</Tag>
      ))}
    </Space>
  );
}

function renderGrantStatusCell(row: K8sRbacGrantRow, t: TranslateFn) {
  const truncatedError =
    row.lastError && row.lastError.length > 32
      ? `${row.lastError.slice(0, 32)}…`
      : row.lastError;
  return (
    <Space direction="vertical" size={2}>
      <StatusBadge
        tone={GRANT_STATUS_TONE[row.status] || 'neutral'}
        label={t(`business.k8s.rbac.status.${row.status}`, { defaultValue: row.status })}
      />
      {row.approvalStatus ? (
        <Tag size="small" color={row.approvalStatus === 'approved' ? 'green' : 'orange'}>
          {row.approvalStatus}
        </Tag>
      ) : null}
      {row.lastError ? (
        <Tooltip content={row.lastError}>
          <Tag size="small" color="red">{truncatedError}</Tag>
        </Tooltip>
      ) : null}
    </Space>
  );
}

function GrantRowActions({
  row,
  canApproveGrant,
  canUpdateGrant,
  canRevokeGrant,
  onReload,
}: Readonly<{
  row: K8sRbacGrantRow;
  canApproveGrant: boolean;
  canUpdateGrant: boolean;
  canRevokeGrant: boolean;
  onReload: () => Promise<void>;
}>) {
  const { t } = useTranslation();
  const showApprove = canApproveGrant && row.approvalStatus !== 'approved' && row.status === 'Pending';
  const showRetry = canUpdateGrant && (row.status === 'Failed' || row.status === 'Drifted');
  const showRevoke = canRevokeGrant && row.status !== 'Revoked' && row.status !== 'Revoking';

  return (
    <Space className="system-list__actions">
      {showApprove ? (
        <Popconfirm
          title={t('business.k8s.rbac.approve')}
          onOk={async () => {
            await approveK8sRbacGrant(row.id);
            Message.success(t('business.k8s.rbac.approveSuccess'));
            await onReload();
          }}
        >
          <Button type="text" size="small" icon={<IconCheck />}>
            {t('business.k8s.rbac.approve')}
          </Button>
        </Popconfirm>
      ) : null}
      {showRetry ? (
        <Button
          type="text"
          size="small"
          icon={<IconRefresh />}
          onClick={async () => {
            await retryK8sRbacGrant(row.id);
            Message.success(t('business.k8s.rbac.retrySuccess'));
            await onReload();
          }}
        >
          {t('common.retry')}
        </Button>
      ) : null}
      {showRevoke ? (
        <Popconfirm
          title={t('business.k8s.rbac.revokeConfirm')}
          onOk={async () => {
            await revokeK8sRbacGrant(row.id, 'revoked via console');
            Message.success(t('business.k8s.rbac.revokeSuccess'));
            await onReload();
          }}
        >
          <Button type="text" size="small" status="danger">
            {t('business.k8s.rbac.revoke')}
          </Button>
        </Popconfirm>
      ) : null}
    </Space>
  );
}

function buildRbacGrantColumns(opts: {
  t: TranslateFn;
  clusterNameMap: Map<number, string>;
  canApproveGrant: boolean;
  canUpdateGrant: boolean;
  canRevokeGrant: boolean;
  loadData: () => Promise<void>;
}): ColumnProps<K8sRbacGrantRow>[] {
  const { t, clusterNameMap, canApproveGrant, canUpdateGrant, canRevokeGrant, loadData } = opts;
  return [
    {
      title: t('business.k8s.rbac.field.cluster'),
      dataIndex: 'clusterId',
      width: 150,
      render: (_: unknown, row) => row.clusterName || clusterNameMap.get(row.clusterId) || `#${row.clusterId}`,
    },
    {
      title: t('business.k8s.rbac.field.subject'),
      dataIndex: 'username',
      width: 150,
      render: (_: unknown, row) => renderGrantSubjectCell(row),
    },
    {
      title: t('business.k8s.rbac.field.roleTemplate'),
      dataIndex: 'roleTemplate',
      width: 190,
      render: (val: string) => (
        <Space size={4}>
          <Tag color={roleTemplateTagColor(val)}>{val}</Tag>
        </Space>
      ),
    },
    {
      title: t('business.k8s.rbac.field.namespaces'),
      dataIndex: 'namespace',
      width: 170,
      render: (_: unknown, row) => renderGrantNamespacesCell(row),
    },
    {
      title: t('business.k8s.rbac.field.status'),
      dataIndex: 'status',
      width: 180,
      render: (_: unknown, row) => renderGrantStatusCell(row, t),
    },
    {
      title: t('business.k8s.rbac.field.lastReconciledAt'),
      dataIndex: 'lastSyncedAt',
      width: 170,
      render: (_: unknown, row) => {
        const ts = row.lastSyncedAt || row.lastReconciledAt;
        return ts ? formatDateTime(ts) : '-';
      },
    },
    {
      title: t('common.action'),
      width: 240,
      fixed: 'right',
      render: (_: unknown, row) => (
        <GrantRowActions
          row={row}
          canApproveGrant={canApproveGrant}
          canUpdateGrant={canUpdateGrant}
          canRevokeGrant={canRevokeGrant}
          onReload={loadData}
        />
      ),
    },
  ];
}

function renderAllowedTenantTemplates(row: K8sTenantClusterGrantRow) {
  if (row.maxRoleTemplate) {
    return (
      <Tag size="small" color={row.maxRoleTemplate === 'k8s_cluster_admin' ? 'red' : 'arcoblue'}>
        {row.maxRoleTemplate}
      </Tag>
    );
  }
  return (
    <Space size={4} wrap>
      {(row.allowedRoleTemplates ?? []).map((tpl) => (
        <Tag key={tpl} size="small" color="arcoblue">{tpl}</Tag>
      ))}
    </Space>
  );
}

function buildRbacTenantColumns(opts: {
  t: TranslateFn;
  clusterNameMap: Map<number, string>;
  canDeleteTenantGrant: boolean;
  loadData: () => Promise<void>;
}): ColumnProps<K8sTenantClusterGrantRow>[] {
  const { t, clusterNameMap, canDeleteTenantGrant, loadData } = opts;
  return [
    {
      title: t('business.k8s.rbac.field.cluster'),
      dataIndex: 'clusterId',
      width: 160,
      render: (_: unknown, row) => row.clusterName || clusterNameMap.get(row.clusterId) || `#${row.clusterId}`,
    },
    {
      title: t('business.k8s.rbac.field.namespaces'),
      dataIndex: 'allowedNamespaces',
      render: (val?: string[]) => (
        <Space size={4} wrap>
          {(val ?? []).map((ns) => (
            <Tag key={ns} size="small">{ns}</Tag>
          ))}
        </Space>
      ),
    },
    {
      title: t('business.k8s.rbac.field.allowedTemplates'),
      dataIndex: 'maxRoleTemplate',
      width: 200,
      render: (_: unknown, row) => renderAllowedTenantTemplates(row),
    },
    {
      title: t('business.k8s.rbac.field.status'),
      dataIndex: 'enabled',
      width: 110,
      render: (enabled?: boolean) => (
        <StatusBadge
          tone={enabled === false ? 'neutral' : 'success'}
          label={enabled === false ? t('common.disabled') : t('common.enabled')}
        />
      ),
    },
    {
      title: t('common.action'),
      width: 110,
      fixed: 'right',
      render: (_: unknown, row) =>
        canDeleteTenantGrant ? (
          <Popconfirm
            title={t('business.k8s.rbac.deleteTenantConfirm')}
            onOk={async () => {
              await deleteK8sTenantClusterGrant(row.id);
              Message.success(t('common.deleteSuccess'));
              await loadData();
            }}
          >
            <Button type="text" size="small" status="danger" icon={<IconDelete />}>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        ) : null,
    },
  ];
}

function buildRbacDriftColumns(opts: {
  t: TranslateFn;
  canAckDrift: boolean;
  loadData: () => Promise<void>;
}): ColumnProps<K8sRbacDriftRow>[] {
  const { t, canAckDrift, loadData } = opts;
  return [
    {
      title: t('business.k8s.rbac.field.resource'),
      dataIndex: 'bindingName',
      width: 220,
      render: (_: unknown, row) => `${row.bindingKind || row.resourceKind || 'Binding'}/${row.bindingName || row.resourceName || '-'}`,
    },
    { title: t('business.k8s.rbac.field.namespaces'), dataIndex: 'namespace', width: 140, render: (v?: string) => v || '-' },
    {
      title: t('business.k8s.rbac.field.summary'),
      dataIndex: 'details',
      render: (_: unknown, row) => row.details || row.summary || '-',
    },
    {
      title: t('business.k8s.rbac.field.status'),
      dataIndex: 'status',
      width: 120,
      render: (status: string) => (
        <StatusBadge
          tone={status === 'resolved' || status === 'acknowledged' ? 'success' : 'danger'}
          label={status}
        />
      ),
    },
    {
      title: t('business.k8s.rbac.field.detectedAt'),
      dataIndex: 'detectedAt',
      width: 170,
      render: (val?: string) => (val ? formatDateTime(val) : '-'),
    },
    {
      title: t('common.action'),
      width: 130,
      fixed: 'right',
      render: (_: unknown, row) =>
        canAckDrift && row.status === 'open' ? (
          <Button
            type="text"
            size="small"
            icon={<IconCheck />}
            onClick={async () => {
              await acknowledgeK8sRbacDrift(row.id);
              Message.success(t('business.k8s.rbac.driftAckSuccess'));
              await loadData();
            }}
          >
            {t('business.k8s.rbac.acknowledge')}
          </Button>
        ) : null,
    },
  ];
}

function RbacScopeSummarySection({
  activeCluster,
  totalClusters,
  activeGrantCount,
  tenantGrantCount,
  attentionGrantCount,
  openDriftCount,
  subTab,
  inRouter,
  clusterId,
  onOpenDrifts,
}: Readonly<{
  activeCluster: K8sClusterRow | undefined;
  totalClusters: number;
  activeGrantCount: number;
  tenantGrantCount: number;
  attentionGrantCount: number;
  openDriftCount: number;
  subTab: RbacSubTab;
  inRouter: boolean;
  clusterId: number | undefined;
  onOpenDrifts: () => void;
}>) {
  const { t } = useTranslation();
  const attentionTotal = attentionGrantCount + openDriftCount;
  const scopeLabel = activeCluster
    ? `${activeCluster.name} (${activeCluster.environment})`
    : t('business.k8s.rbac.allClustersScope', { count: totalClusters });

  return (
    <section aria-label={t('business.k8s.rbac.scopeSummaryTitle')}>
      <Alert
        type={attentionTotal > 0 ? 'warning' : 'info'}
        title={t('business.k8s.rbac.scopeSummaryTitle')}
        content={
          <Space direction="vertical" size={6} className="ops-full-width">
            <Space size={8} wrap>
              <Tag color="arcoblue" size="small">{scopeLabel}</Tag>
              {activeCluster?.businessScopeName ? (
                <Tag size="small">
                  {`${t('business.k8s.contextBar.scope')}: ${activeCluster.businessScopeName}`}
                </Tag>
              ) : null}
              <Tag color="green" size="small">
                {t('business.k8s.rbac.summaryActiveGrants', { count: activeGrantCount })}
              </Tag>
              <Tag size="small">
                {t('business.k8s.rbac.summaryTenantBoundaries', { count: tenantGrantCount })}
              </Tag>
              <Tag color={attentionTotal > 0 ? 'orange' : 'gray'} size="small">
                {t('business.k8s.rbac.summaryAttentionItems', { count: attentionTotal })}
              </Tag>
            </Space>
            <Space size={8} wrap>
              {openDriftCount > 0 && subTab !== 'drifts' ? (
                <Button size="mini" onClick={onOpenDrifts}>
                  {t('business.k8s.rbac.openDriftsTab', { count: openDriftCount })}
                </Button>
              ) : null}
              {inRouter && clusterId ? <RbacClusterQuickLinks clusterId={clusterId} /> : null}
            </Space>
          </Space>
        }
      />
    </section>
  );
}

function RbacTablePanel<T extends { id: number }>({
  loading,
  emptyDescription,
  columns,
  data,
  pagination = false,
}: Readonly<{
  loading: boolean;
  emptyDescription: string;
  columns: ColumnProps<T>[];
  data: T[];
  pagination?: ReturnType<typeof buildStandardPagination> | false;
}>) {
  if (loading) {
    return <PageLoading />;
  }
  if (data.length === 0) {
    return <PageEmpty description={emptyDescription} />;
  }
  return (
    <AppTable
      className="system-list__table"
      rowKey="id"
      columns={columns}
      data={data}
      pagination={pagination}
      scroll={{ x: 'max-content' }}
    />
  );
}

function RbacCreateGrantModal({
  visible,
  clusters,
  templates,
  modalNamespaces,
  form,
  watchedGrantRole,
  watchedGrantScope,
  submitting,
  onClose,
  onSubmit,
}: Readonly<{
  visible: boolean;
  clusters: K8sClusterRow[];
  templates: K8sRbacRoleTemplate[];
  modalNamespaces: K8sNamespaceRow[];
  form: ArcoFormInstance;
  watchedGrantRole: string | undefined;
  watchedGrantScope: string | undefined;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}>) {
  const { t } = useTranslation();
  const isClusterAdminRole = watchedGrantRole === 'k8s_cluster_admin';
  const isNamespaceOnlyRole =
    watchedGrantRole === 'k8s_namespace_admin' || watchedGrantRole === 'k8s_operator';

  return (
    <AppModal
      visible={visible}
      footer={null}
      title={t('business.k8s.rbac.createGrantTitle')}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <Form.Item field="clusterId" label={t('business.k8s.rbac.field.cluster')} rules={[{ required: true, message: t('common.required') }]}>
          <Select>
            {clusters.map((cluster) => (
              <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item field="userId" label="Ops User ID" rules={[{ required: true, message: t('common.required') }]}>
          <InputNumber min={1} placeholder="1" className="ops-full-width" />
        </Form.Item>
        <Form.Item field="username" label={t('business.k8s.rbac.field.subject')}>
          <Input placeholder="alice" />
        </Form.Item>
        <Form.Item field="roleTemplate" label={t('business.k8s.rbac.field.roleTemplate')} rules={[{ required: true, message: t('common.required') }]}>
          <Select
            onChange={(val) => {
              if (val === 'k8s_cluster_admin') {
                form.setFieldValue('scopeType', 'cluster');
                form.setFieldValue('namespace', '');
              } else if (val === 'k8s_namespace_admin' || val === 'k8s_operator') {
                form.setFieldValue('scopeType', 'namespace');
              }
            }}
          >
            {templates.map((tpl) => {
              const id = templateKey(tpl);
              return (
                <Select.Option key={id} value={id}>
                  {`${id} — ${tpl.description || templateScopesLabel(tpl)}`}
                </Select.Option>
              );
            })}
          </Select>
        </Form.Item>
        {isClusterAdminRole ? (
          <Alert
            type="warning"
            content="k8s_cluster_admin requires explicit second-person approval and never binds native cluster-admin."
          />
        ) : null}
        <Form.Item field="scopeType" label="Scope" rules={[{ required: true, message: t('common.required') }]}>
          <Select>
            <Select.Option value="namespace" disabled={isClusterAdminRole}>namespace</Select.Option>
            <Select.Option value="cluster" disabled={isNamespaceOnlyRole}>cluster</Select.Option>
          </Select>
        </Form.Item>
        {watchedGrantScope !== 'cluster' ? (
          <Form.Item field="namespace" label={t('business.k8s.rbac.field.namespaces')} rules={[{ required: true, message: t('common.required') }]}>
            <Select allowCreate showSearch placeholder="default">
              {modalNamespaces.map((ns) => (
                <Select.Option key={ns.name} value={ns.name}>{ns.name}</Select.Option>
              ))}
            </Select>
          </Form.Item>
        ) : null}
        <Form.Item field="remark" label={t('business.k8s.rbac.field.reason')}>
          <Input placeholder={t('business.k8s.rbac.field.reasonPlaceholder')} />
        </Form.Item>
        <SubmitBar
          onCancel={onClose}
          onSubmit={onSubmit}
          submitText={t('common.create')}
          loading={submitting}
        />
      </Form>
    </AppModal>
  );
}

function RbacCreateTenantModal({
  visible,
  clusters,
  templates,
  form,
  submitting,
  onClose,
  onSubmit,
}: Readonly<{
  visible: boolean;
  clusters: K8sClusterRow[];
  templates: K8sRbacRoleTemplate[];
  form: ArcoFormInstance;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <AppModal
      visible={visible}
      footer={null}
      title={t('business.k8s.rbac.createTenantGrantTitle')}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <Form.Item field="clusterId" label={t('business.k8s.rbac.field.cluster')} rules={[{ required: true, message: t('common.required') }]}>
          <Select>
            {clusters.map((cluster) => (
              <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item field="allowedNamespaces" label={t('business.k8s.rbac.field.namespaces')} rules={[{ required: true, message: t('common.required') }]}>
          <Input placeholder="default,payments or *" />
        </Form.Item>
        <Form.Item field="maxRoleTemplate" label={t('business.k8s.rbac.field.allowedTemplates')} rules={[{ required: true, message: t('common.required') }]}>
          <Select>
            {templates.map((tpl) => {
              const id = templateKey(tpl);
              return <Select.Option key={id} value={id}>{id}</Select.Option>;
            })}
          </Select>
        </Form.Item>
        <Form.Item field="remark" label={t('business.k8s.cluster.field.remark')}>
          <Input />
        </Form.Item>
        <SubmitBar
          onCancel={onClose}
          onSubmit={onSubmit}
          submitText={t('common.create')}
          loading={submitting}
        />
      </Form>
    </AppModal>
  );
}

function RbacFilterHeader({
  keyword,
  clusterId,
  statusFilter,
  clusters,
  templates,
  canCreateGrant,
  canUpdateGrant,
  canReconcile,
  reconciling,
  loading,
  onKeywordChange,
  onClusterSelect,
  onStatusSelect,
  onClearAll,
  onOpenCreateGrant,
  onOpenCreateTenantGrant,
  onReconcile,
  onRefresh,
}: Readonly<{
  keyword: string;
  clusterId: number | undefined;
  statusFilter: string;
  clusters: K8sClusterRow[];
  templates: K8sRbacRoleTemplate[];
  canCreateGrant: boolean;
  canUpdateGrant: boolean;
  canReconcile: boolean;
  reconciling: boolean;
  loading: boolean;
  onKeywordChange: (val: string) => void;
  onClusterSelect: (val: number | undefined) => void;
  onStatusSelect: (val: string) => void;
  onClearAll: () => void;
  onOpenCreateGrant: () => void;
  onOpenCreateTenantGrant: () => void;
  onReconcile: () => void;
  onRefresh: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <>
      <SearchToolbar
        keyword={keyword}
        onKeywordChange={onKeywordChange}
        keywordPlaceholder={t('business.k8s.rbac.field.subject')}
        hasActiveFilters={Boolean(keyword || clusterId || statusFilter)}
        onClearAll={onClearAll}
        inlineFilters={
          <>
            <Select
              allowClear
              aria-label={t('business.k8s.rbac.field.cluster')}
              placeholder={t('business.k8s.rbac.field.cluster')}
              value={clusterId}
              onChange={onClusterSelect}
              className="ops-select-200"
            >
              {clusters.map((cluster) => (
                <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
              ))}
            </Select>
            <Select
              allowClear
              placeholder={t('business.k8s.rbac.field.status')}
              value={statusFilter || undefined}
              onChange={(val) => onStatusSelect(String(val ?? ''))}
              className="ops-select-160"
            >
              {Object.keys(GRANT_STATUS_TONE).map((status) => (
                <Select.Option key={status} value={status}>
                  {t(`business.k8s.rbac.status.${status}`, { defaultValue: status })}
                </Select.Option>
              ))}
            </Select>
          </>
        }
      />

      <ListHeaderActions
        primary={
          <Space size={8} wrap>
            {canCreateGrant ? (
              <Button type="primary" icon={<IconPlus />} onClick={onOpenCreateGrant}>
                {t('business.k8s.rbac.createGrant')}
              </Button>
            ) : null}
            {canUpdateGrant ? (
              <Button icon={<IconPlus />} onClick={onOpenCreateTenantGrant}>
                {t('business.k8s.rbac.createTenantGrant')}
              </Button>
            ) : null}
          </Space>
        }
        utility={
          <Space size={8}>
            {canReconcile ? (
              <Button icon={<IconSync />} loading={reconciling} onClick={onReconcile}>
                {t('business.k8s.rbac.reconcile')}
              </Button>
            ) : null}
            <Button icon={<IconRefresh />} loading={loading} onClick={onRefresh}>
              {t('common.refresh')}
            </Button>
          </Space>
        }
      />

      <Space wrap size={8}>
        {templates.map((tpl) => {
          const id = templateKey(tpl);
          return (
            <Tag key={id} color={id === 'k8s_cluster_admin' ? 'red' : 'arcoblue'}>
              {`${id} (${templateScopesLabel(tpl)})`}
            </Tag>
          );
        })}
      </Space>
    </>
  );
}

export default function K8sRbacConsole({
  clusters: propClusters,
  canManage: propCanManage,
  initialClusterId,
  onClusterChange,
}: K8sRbacConsoleProps) {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const { hasPerm } = usePermission();

  const {
    canCreateGrant,
    canUpdateGrant,
    canApproveGrant,
    canRevokeGrant,
    canDeleteTenantGrant,
    canReconcile,
    canAckDrift,
  } = resolveRbacPermissions(propCanManage, hasPerm);

  const clusters = useFetchedRbacClusters(propClusters);

  const [subTab, setSubTab] = useState<RbacSubTab>('grants');
  const [clusterId, setClusterId] = useState<number | undefined>(() =>
    resolveInitialRbacClusterId(initialClusterId),
  );

  const prevInitialClusterIdRef = useRef(initialClusterId);
  useEffect(() => {
    if (prevInitialClusterIdRef.current === initialClusterId) return;
    prevInitialClusterIdRef.current = initialClusterId;
    queueMicrotask(() => {
      setClusterId(normalizePositiveClusterId(initialClusterId));
    });
  }, [initialClusterId]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [grantPage, setGrantPage] = useState(1);
  const [grantPageSize, setGrantPageSize] = useState(20);
  const [grantTotal, setGrantTotal] = useState(0);

  const [templates, setTemplates] = useState<K8sRbacRoleTemplate[]>(DEFAULT_ROLE_TEMPLATES);
  const [grants, setGrants] = useState<K8sRbacGrantRow[]>([]);
  const [tenantGrants, setTenantGrants] = useState<K8sTenantClusterGrantRow[]>([]);
  const [drifts, setDrifts] = useState<K8sRbacDriftRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);

  const [grantModalOpen, setGrantModalOpen] = useState(false);
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [grantForm] = Form.useForm();
  const [tenantForm] = Form.useForm();

  const watchedGrantCluster = Form.useWatch('clusterId', grantForm) as number | undefined;
  const watchedGrantRole = Form.useWatch('roleTemplate', grantForm) as string | undefined;
  const watchedGrantScope = Form.useWatch('scopeType', grantForm) as string | undefined;
  const modalNamespaces = useGrantModalNamespaces(grantModalOpen, watchedGrantCluster);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const snap = await fetchRbacConsoleSnapshot({
        clusterId,
        statusFilter,
        grantPage,
        grantPageSize,
        canAckDrift,
      });
      setTemplates(snap.templates);
      setGrants(snap.grants);
      setGrantTotal(snap.grantTotal);
      setTenantGrants(snap.tenantGrants);
      setDrifts(snap.drifts);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [canAckDrift, clusterId, grantPage, grantPageSize, statusFilter, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handleReconcile = useCallback(async () => {
    setReconciling(true);
    try {
      await reconcileK8sRbacGrants(clusterId);
      Message.success(t('business.k8s.rbac.reconcileSuccess'));
      await loadData();
    } catch {
      Message.error(t('business.k8s.rbac.reconcileFailed'));
    } finally {
      setReconciling(false);
    }
  }, [clusterId, loadData, t]);

  const handleCreateGrant = useCallback(async () => {
    setSubmitting(true);
    try {
      const values = (await grantForm.validate()) as Record<string, unknown>;
      await createK8sRbacGrant(buildCreateRbacGrantPayload(values));
      Message.success(t('common.createSuccess'));
      setGrantModalOpen(false);
      grantForm.resetFields();
      await loadData();
    } catch {
      Message.error(t('common.createFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [grantForm, loadData, t]);

  const handleCreateTenantGrant = useCallback(async () => {
    setSubmitting(true);
    try {
      const values = await tenantForm.validate();
      await createK8sTenantClusterGrant({
        clusterId: Number(values.clusterId),
        allowedNamespaces: splitList(values.allowedNamespaces),
        maxRoleTemplate: String(values.maxRoleTemplate),
        enabled: true,
        remark: values.remark?.trim() || undefined,
      });
      Message.success(t('common.createSuccess'));
      setTenantModalOpen(false);
      tenantForm.resetFields();
      await loadData();
    } catch {
      Message.error(t('common.createFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [loadData, t, tenantForm]);

  const clusterNameMap = useMemo(() => {
    const map = new Map<number, string>();
    clusters.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [clusters]);

  const activeCluster = useMemo(
    () => clusters.find((c) => c.id === clusterId),
    [clusterId, clusters],
  );
  const activeGrantCount = useMemo(
    () => grants.filter((g) => g.status === 'Active').length,
    [grants],
  );
  const attentionGrantCount = useMemo(
    () => grants.filter((g) => g.status === 'Drifted' || g.status === 'Failed').length,
    [grants],
  );
  const openDriftCount = useMemo(
    () => drifts.filter((d) => d.status === 'open').length,
    [drifts],
  );

  const filteredGrants = useMemo(
    () => filterRbacGrants(grants, keyword),
    [grants, keyword],
  );

  const grantColumns = useMemo<ColumnProps<K8sRbacGrantRow>[]>(
    () =>
      buildRbacGrantColumns({
        t,
        clusterNameMap,
        canApproveGrant,
        canUpdateGrant,
        canRevokeGrant,
        loadData,
      }),
    [canApproveGrant, canRevokeGrant, canUpdateGrant, clusterNameMap, loadData, t],
  );

  const tenantColumns = useMemo<ColumnProps<K8sTenantClusterGrantRow>[]>(
    () =>
      buildRbacTenantColumns({
        t,
        clusterNameMap,
        canDeleteTenantGrant,
        loadData,
      }),
    [canDeleteTenantGrant, clusterNameMap, loadData, t],
  );

  const driftColumns = useMemo<ColumnProps<K8sRbacDriftRow>[]>(
    () =>
      buildRbacDriftColumns({
        t,
        canAckDrift,
        loadData,
      }),
    [canAckDrift, loadData, t],
  );

  return (
    <Space direction="vertical" size={16} className="system-page-template">
      <RbacScopeSummarySection
        activeCluster={activeCluster}
        totalClusters={clusters.length}
        activeGrantCount={activeGrantCount}
        tenantGrantCount={tenantGrants.length}
        attentionGrantCount={attentionGrantCount}
        openDriftCount={openDriftCount}
        subTab={subTab}
        inRouter={inRouter}
        clusterId={clusterId}
        onOpenDrifts={() => setSubTab('drifts')}
      />

      <RbacFilterHeader
        keyword={keyword}
        clusterId={clusterId}
        statusFilter={statusFilter}
        clusters={clusters}
        templates={templates}
        canCreateGrant={canCreateGrant}
        canUpdateGrant={canUpdateGrant}
        canReconcile={canReconcile}
        reconciling={reconciling}
        loading={loading}
        onKeywordChange={setKeyword}
        onClusterSelect={(val) => {
          setClusterId(val);
          onClusterChange?.(val);
          setGrantPage(1);
        }}
        onStatusSelect={(val) => {
          setStatusFilter(val);
          setGrantPage(1);
        }}
        onClearAll={() => {
          setKeyword('');
          setClusterId(undefined);
          onClusterChange?.(undefined);
          setStatusFilter('');
          setGrantPage(1);
        }}
        onOpenCreateGrant={() => {
          grantForm.setFieldsValue({
            clusterId: clusterId ?? clusters[0]?.id,
            roleTemplate: templateKey(templates[0]) || 'k8s_viewer',
            scopeType: 'namespace',
          });
          setGrantModalOpen(true);
        }}
        onOpenCreateTenantGrant={() => {
          tenantForm.setFieldsValue({
            clusterId: clusterId ?? clusters[0]?.id,
            maxRoleTemplate: 'k8s_operator',
          });
          setTenantModalOpen(true);
        }}
        onReconcile={() => void handleReconcile()}
        onRefresh={() => void loadData()}
      />

      {loadError ? (
        <PageError description={loadError} onRetry={() => void loadData()} />
      ) : (
        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={subTab} onChange={(key) => setSubTab(key as RbacSubTab)}>
            <Tabs.TabPane key="grants" title={`${t('business.k8s.rbac.tab.grants')} (${grantTotal})`}>
              <RbacTablePanel
                loading={loading}
                emptyDescription={t('business.k8s.rbac.emptyGrants')}
                columns={grantColumns}
                data={filteredGrants}
                pagination={buildStandardPagination(t, {
                  current: grantPage,
                  pageSize: grantPageSize,
                  total: grantTotal,
                  onChange: (p, ps) => {
                    setGrantPage(p);
                    setGrantPageSize(ps);
                  },
                })}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="tenantGrants" title={`${t('business.k8s.rbac.tab.tenantGrants')} (${tenantGrants.length})`}>
              <RbacTablePanel
                loading={loading}
                emptyDescription={t('business.k8s.rbac.emptyTenantGrants')}
                columns={tenantColumns}
                data={tenantGrants}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="drifts" title={`${t('business.k8s.rbac.tab.drifts')} (${drifts.length})`}>
              <RbacTablePanel
                loading={loading}
                emptyDescription={t('business.k8s.rbac.emptyDrifts')}
                columns={driftColumns}
                data={drifts}
              />
            </Tabs.TabPane>
          </Tabs>
        </Card>
      )}

      <RbacCreateGrantModal
        visible={grantModalOpen}
        clusters={clusters}
        templates={templates}
        modalNamespaces={modalNamespaces}
        form={grantForm}
        watchedGrantRole={watchedGrantRole}
        watchedGrantScope={watchedGrantScope}
        submitting={submitting}
        onClose={() => setGrantModalOpen(false)}
        onSubmit={() => void handleCreateGrant()}
      />

      <RbacCreateTenantModal
        visible={tenantModalOpen}
        clusters={clusters}
        templates={templates}
        form={tenantForm}
        submitting={submitting}
        onClose={() => setTenantModalOpen(false)}
        onSubmit={() => void handleCreateTenantGrant()}
      />
    </Space>
  );
}
