import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  { name: 'k8s_viewer', displayName: 'K8s Viewer (Read-Only)', allowedScopes: ['namespace', 'cluster'], rank: 1 },
  { name: 'k8s_operator', displayName: 'K8s Operator', allowedScopes: ['namespace'], rank: 2 },
  { name: 'k8s_namespace_admin', displayName: 'K8s Namespace Admin', allowedScopes: ['namespace'], rank: 3 },
  { name: 'k8s_cluster_admin', displayName: 'K8s Controlled Cluster Ops Admin', allowedScopes: ['cluster'], rank: 4 },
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

export default function K8sRbacConsole({
  clusters: propClusters,
  canManage: propCanManage,
  initialClusterId,
  onClusterChange,
}: K8sRbacConsoleProps) {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const { hasPerm } = usePermission();

  const canCreateGrant = propCanManage ?? hasPerm('business:k8s:rbac:create');
  const canUpdateGrant = propCanManage ?? hasPerm('business:k8s:rbac:update');
  const canApproveGrant = propCanManage ?? hasPerm('business:k8s:rbac:approve');
  const canRevokeGrant = propCanManage ?? hasPerm('business:k8s:rbac:revoke');
  const canDeleteTenantGrant = propCanManage ?? hasPerm('business:k8s:rbac:delete');
  const canReconcile = propCanManage ?? hasPerm('business:k8s:rbac:reconcile');
  const canAckDrift = propCanManage ?? hasPerm('business:k8s:rbac:drift');

  const [fetchedClusters, setFetchedClusters] = useState<K8sClusterRow[]>([]);
  const clusters = propClusters ?? fetchedClusters;

  const [subTab, setSubTab] = useState<'grants' | 'tenantGrants' | 'drifts'>('grants');
  const [clusterId, setClusterId] = useState<number | undefined>(() => {
    if (initialClusterId && initialClusterId > 0) return initialClusterId;
    if (typeof globalThis.window === 'undefined') return undefined;
    const fromQuery = Number(new URLSearchParams(globalThis.window.location.search).get('clusterId'));
    return fromQuery > 0 ? fromQuery : undefined;
  });

  const prevInitialClusterIdRef = useRef(initialClusterId);
  useEffect(() => {
    if (prevInitialClusterIdRef.current === initialClusterId) return;
    prevInitialClusterIdRef.current = initialClusterId;
    queueMicrotask(() => {
      setClusterId(initialClusterId && initialClusterId > 0 ? initialClusterId : undefined);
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
  const [modalNamespaces, setModalNamespaces] = useState<K8sNamespaceRow[]>([]);
  const [grantForm] = Form.useForm();
  const [tenantForm] = Form.useForm();

  const watchedGrantCluster = Form.useWatch('clusterId', grantForm) as number | undefined;
  const watchedGrantRole = Form.useWatch('roleTemplate', grantForm) as string | undefined;
  const watchedGrantScope = Form.useWatch('scopeType', grantForm) as string | undefined;

  useEffect(() => {
    if (propClusters) return;
    let active = true;
    void getK8sClusterList({ page: 1, pageSize: 100 })
      .then((res) => {
        if (active) setFetchedClusters(res.items ?? []);
      })
      .catch(() => {
        if (active) setFetchedClusters([]);
      });
    return () => {
      active = false;
    };
  }, [propClusters]);

  useEffect(() => {
    if (!grantModalOpen || !watchedGrantCluster) {
      queueMicrotask(() => setModalNamespaces([]));
      return;
    }
    let active = true;
    void getK8sNamespaces(Number(watchedGrantCluster), true)
      .then((res) => {
        if (active) setModalNamespaces(res.items ?? []);
      })
      .catch(() => {
        if (active) setModalNamespaces([]);
      });
    return () => {
      active = false;
    };
  }, [grantModalOpen, watchedGrantCluster]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [tplRes, grantRes, tenantRes, driftRes] = await Promise.all([
        getK8sRbacTemplates(),
        getK8sRbacGrants({
          clusterId,
          status: statusFilter || undefined,
          page: grantPage,
          pageSize: grantPageSize,
        }),
        getK8sTenantClusterGrants({ clusterId }),
        canAckDrift ? getK8sRbacDrifts({ clusterId }) : Promise.resolve({ items: [] }),
      ]);
      const tplList = Array.isArray(tplRes) ? tplRes : tplRes?.items;
      setTemplates(tplList && tplList.length > 0 ? tplList : DEFAULT_ROLE_TEMPLATES);
      setGrants(grantRes.items ?? []);
      setGrantTotal(grantRes.total ?? (grantRes.items ?? []).length);
      setTenantGrants(tenantRes.items ?? []);
      setDrifts(driftRes.items ?? []);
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
      const values = await grantForm.validate();
      const scopeType = String(values.scopeType || 'namespace');
      await createK8sRbacGrant({
        clusterId: Number(values.clusterId),
        userId: Number(values.userId),
        username: values.username?.trim() || undefined,
        scopeType,
        namespace: scopeType === 'namespace' ? String(values.namespace || '').trim() : '',
        roleTemplate: String(values.roleTemplate),
        remark: values.remark?.trim() || undefined,
      });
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
    () => (clusterId ? clusters.find((c) => c.id === clusterId) : undefined),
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

  const filteredGrants = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return grants;
    return grants.filter((g) =>
      [g.username, g.k8sSubjectName, g.subjectName, g.roleTemplate, g.namespace, g.scopeType]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [grants, keyword]);

  const grantColumns = useMemo<ColumnProps<K8sRbacGrantRow>[]>(
    () => [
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
        render: (_: unknown, row) => (
          <Space direction="vertical" size={2}>
            <span>{row.username || (row.userId ? `user #${row.userId}` : '-')}</span>
            <code className="ops-home-widget__row-detail">
              {row.k8sSubjectName || row.subjectName || '-'}
            </code>
          </Space>
        ),
      },
      {
        title: t('business.k8s.rbac.field.roleTemplate'),
        dataIndex: 'roleTemplate',
        width: 190,
        render: (val: string) => (
          <Space size={4}>
            <Tag color={val === 'k8s_cluster_admin' ? 'red' : val === 'k8s_namespace_admin' ? 'orange' : 'arcoblue'}>
              {val}
            </Tag>
          </Space>
        ),
      },
      {
        title: t('business.k8s.rbac.field.namespaces'),
        dataIndex: 'namespace',
        width: 170,
        render: (_: unknown, row) => {
          if (row.scopeType === 'cluster') {
            return <Tag size="small" color="purple">Cluster</Tag>;
          }
          const nsList = row.namespace ? [row.namespace] : row.namespaces ?? [];
          return nsList.length > 0 ? (
            <Space size={4} wrap>
              {nsList.map((ns) => (
                <Tag key={ns} size="small">{ns}</Tag>
              ))}
            </Space>
          ) : (
            <Tag size="small" color="gray">-</Tag>
          );
        },
      },
      {
        title: t('business.k8s.rbac.field.status'),
        dataIndex: 'status',
        width: 180,
        render: (_: unknown, row) => (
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
                <Tag size="small" color="red">
                  {row.lastError.length > 32 ? `${row.lastError.slice(0, 32)}…` : row.lastError}
                </Tag>
              </Tooltip>
            ) : null}
          </Space>
        ),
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
          <Space className="system-list__actions">
            {canApproveGrant && row.approvalStatus !== 'approved' && row.status === 'Pending' ? (
              <Popconfirm
                title={t('business.k8s.rbac.approve')}
                onOk={async () => {
                  await approveK8sRbacGrant(row.id);
                  Message.success(t('business.k8s.rbac.approveSuccess'));
                  await loadData();
                }}
              >
                <Button type="text" size="small" icon={<IconCheck />}>
                  {t('business.k8s.rbac.approve')}
                </Button>
              </Popconfirm>
            ) : null}
            {canUpdateGrant && (row.status === 'Failed' || row.status === 'Drifted') ? (
              <Button
                type="text"
                size="small"
                icon={<IconRefresh />}
                onClick={async () => {
                  await retryK8sRbacGrant(row.id);
                  Message.success(t('business.k8s.rbac.retrySuccess'));
                  await loadData();
                }}
              >
                {t('common.retry')}
              </Button>
            ) : null}
            {canRevokeGrant && row.status !== 'Revoked' && row.status !== 'Revoking' ? (
              <Popconfirm
                title={t('business.k8s.rbac.revokeConfirm')}
                onOk={async () => {
                  await revokeK8sRbacGrant(row.id, 'revoked via console');
                  Message.success(t('business.k8s.rbac.revokeSuccess'));
                  await loadData();
                }}
              >
                <Button type="text" size="small" status="danger">
                  {t('business.k8s.rbac.revoke')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canApproveGrant, canRevokeGrant, canUpdateGrant, clusterNameMap, loadData, t],
  );

  const tenantColumns = useMemo<ColumnProps<K8sTenantClusterGrantRow>[]>(
    () => [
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
        render: (_: unknown, row) => {
          const maxTpl = row.maxRoleTemplate;
          if (maxTpl) {
            return <Tag size="small" color={maxTpl === 'k8s_cluster_admin' ? 'red' : 'arcoblue'}>{maxTpl}</Tag>;
          }
          return (
            <Space size={4} wrap>
              {(row.allowedRoleTemplates ?? []).map((tpl) => (
                <Tag key={tpl} size="small" color="arcoblue">{tpl}</Tag>
              ))}
            </Space>
          );
        },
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
    ],
    [canDeleteTenantGrant, clusterNameMap, loadData, t],
  );

  const driftColumns = useMemo<ColumnProps<K8sRbacDriftRow>[]>(
    () => [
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
    ],
    [canAckDrift, loadData, t],
  );

  return (
    <Space direction="vertical" size={16} className="system-page-template">
      <section role="region" aria-label={t('business.k8s.rbac.scopeSummaryTitle')}>
        <Alert
          type={attentionGrantCount > 0 || openDriftCount > 0 ? 'warning' : 'info'}
          title={t('business.k8s.rbac.scopeSummaryTitle')}
          content={
            <Space direction="vertical" size={6} className="ops-full-width">
              <Space size={8} wrap>
                <Tag color="arcoblue" size="small">
                  {activeCluster
                    ? `${activeCluster.name} (${activeCluster.environment})`
                    : t('business.k8s.rbac.allClustersScope', { count: clusters.length })}
                </Tag>
                {activeCluster?.businessScopeName ? (
                  <Tag size="small">
                    {`${t('business.k8s.contextBar.scope')}: ${activeCluster.businessScopeName}`}
                  </Tag>
                ) : null}
                <Tag color="green" size="small">
                  {t('business.k8s.rbac.summaryActiveGrants', { count: activeGrantCount })}
                </Tag>
                <Tag size="small">
                  {t('business.k8s.rbac.summaryTenantBoundaries', { count: tenantGrants.length })}
                </Tag>
                <Tag color={attentionGrantCount + openDriftCount > 0 ? 'orange' : 'gray'} size="small">
                  {t('business.k8s.rbac.summaryAttentionItems', {
                    count: attentionGrantCount + openDriftCount,
                  })}
                </Tag>
              </Space>
              <Space size={8} wrap>
                {openDriftCount > 0 && subTab !== 'drifts' ? (
                  <Button size="mini" onClick={() => setSubTab('drifts')}>
                    {t('business.k8s.rbac.openDriftsTab', { count: openDriftCount })}
                  </Button>
                ) : null}
                {inRouter && clusterId ? <RbacClusterQuickLinks clusterId={clusterId} /> : null}
              </Space>
            </Space>
          }
        />
      </section>

      <SearchToolbar
        keyword={keyword}
        onKeywordChange={setKeyword}
        keywordPlaceholder={t('business.k8s.rbac.field.subject')}
        hasActiveFilters={Boolean(keyword || clusterId || statusFilter)}
        onClearAll={() => {
          setKeyword('');
          setClusterId(undefined);
          onClusterChange?.(undefined);
          setStatusFilter('');
          setGrantPage(1);
        }}
        inlineFilters={
          <>
            <Select
              allowClear
              aria-label={t('business.k8s.rbac.field.cluster')}
              placeholder={t('business.k8s.rbac.field.cluster')}
              value={clusterId}
              onChange={(val) => {
                setClusterId(val);
                onClusterChange?.(val);
                setGrantPage(1);
              }}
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
              onChange={(val) => {
                setStatusFilter(String(val ?? ''));
                setGrantPage(1);
              }}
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
              <Button
                type="primary"
                icon={<IconPlus />}
                onClick={() => {
                  grantForm.setFieldsValue({
                    clusterId: clusterId ?? clusters[0]?.id,
                    roleTemplate: templateKey(templates[0]) || 'k8s_viewer',
                    scopeType: 'namespace',
                  });
                  setGrantModalOpen(true);
                }}
              >
                {t('business.k8s.rbac.createGrant')}
              </Button>
            ) : null}
            {canUpdateGrant ? (
              <Button
                icon={<IconPlus />}
                onClick={() => {
                  tenantForm.setFieldsValue({
                    clusterId: clusterId ?? clusters[0]?.id,
                    maxRoleTemplate: 'k8s_operator',
                  });
                  setTenantModalOpen(true);
                }}
              >
                {t('business.k8s.rbac.createTenantGrant')}
              </Button>
            ) : null}
          </Space>
        }
        utility={
          <Space size={8}>
            {canReconcile ? (
              <Button icon={<IconSync />} loading={reconciling} onClick={() => void handleReconcile()}>
                {t('business.k8s.rbac.reconcile')}
              </Button>
            ) : null}
            <Button icon={<IconRefresh />} loading={loading} onClick={() => void loadData()}>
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

      {loadError ? (
        <PageError description={loadError} onRetry={() => void loadData()} />
      ) : (
        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={subTab} onChange={(key) => setSubTab(key as 'grants' | 'tenantGrants' | 'drifts')}>
            <Tabs.TabPane key="grants" title={`${t('business.k8s.rbac.tab.grants')} (${grantTotal})`}>
              {loading ? <PageLoading /> : null}
              {!loading && filteredGrants.length === 0 ? <PageEmpty description={t('business.k8s.rbac.emptyGrants')} /> : null}
              {!loading && filteredGrants.length > 0 ? (
                <AppTable
                  className="system-list__table"
                  rowKey="id"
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
                  scroll={{ x: 'max-content' }}
                />
              ) : null}
            </Tabs.TabPane>
            <Tabs.TabPane key="tenantGrants" title={`${t('business.k8s.rbac.tab.tenantGrants')} (${tenantGrants.length})`}>
              {loading ? <PageLoading /> : null}
              {!loading && tenantGrants.length === 0 ? <PageEmpty description={t('business.k8s.rbac.emptyTenantGrants')} /> : null}
              {!loading && tenantGrants.length > 0 ? (
                <AppTable
                  className="system-list__table"
                  rowKey="id"
                  columns={tenantColumns}
                  data={tenantGrants}
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                />
              ) : null}
            </Tabs.TabPane>
            <Tabs.TabPane key="drifts" title={`${t('business.k8s.rbac.tab.drifts')} (${drifts.length})`}>
              {loading ? <PageLoading /> : null}
              {!loading && drifts.length === 0 ? <PageEmpty description={t('business.k8s.rbac.emptyDrifts')} /> : null}
              {!loading && drifts.length > 0 ? (
                <AppTable
                  className="system-list__table"
                  rowKey="id"
                  columns={driftColumns}
                  data={drifts}
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                />
              ) : null}
            </Tabs.TabPane>
          </Tabs>
        </Card>
      )}

      <AppModal
        visible={grantModalOpen}
        footer={null}
        title={t('business.k8s.rbac.createGrantTitle')}
        onCancel={() => setGrantModalOpen(false)}
      >
        <Form form={grantForm} layout="vertical">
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
                  grantForm.setFieldValue('scopeType', 'cluster');
                  grantForm.setFieldValue('namespace', '');
                } else if (val === 'k8s_namespace_admin' || val === 'k8s_operator') {
                  grantForm.setFieldValue('scopeType', 'namespace');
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
          {watchedGrantRole === 'k8s_cluster_admin' ? (
            <Alert
              type="warning"
              content="k8s_cluster_admin requires explicit second-person approval and never binds native cluster-admin."
            />
          ) : null}
          <Form.Item field="scopeType" label="Scope" rules={[{ required: true, message: t('common.required') }]}>
            <Select>
              <Select.Option value="namespace" disabled={watchedGrantRole === 'k8s_cluster_admin'}>namespace</Select.Option>
              <Select.Option value="cluster" disabled={watchedGrantRole === 'k8s_namespace_admin' || watchedGrantRole === 'k8s_operator'}>cluster</Select.Option>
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
            onCancel={() => setGrantModalOpen(false)}
            onSubmit={() => void handleCreateGrant()}
            submitText={t('common.create')}
            loading={submitting}
          />
        </Form>
      </AppModal>

      <AppModal
        visible={tenantModalOpen}
        footer={null}
        title={t('business.k8s.rbac.createTenantGrantTitle')}
        onCancel={() => setTenantModalOpen(false)}
      >
        <Form form={tenantForm} layout="vertical">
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
            onCancel={() => setTenantModalOpen(false)}
            onSubmit={() => void handleCreateTenantGrant()}
            submitText={t('common.create')}
            loading={submitting}
          />
        </Form>
      </AppModal>
    </Space>
  );
}
