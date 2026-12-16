import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconCheck, IconDelete, IconEdit, IconPlayArrow, IconPlus, IconRefresh } from '@arco-design/web-react/icon';
import type { EChartsCoreOption } from 'echarts/core';
import {
  AppModal,
  AppTable,
  ChartBox,
  ListHeaderActions,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  SubmitBar,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { primitiveTokens } from '../../../../core/theme';
import { usePermission } from '../../../../hooks/usePermission';
import MetricCardGrid from '../../shared/MetricCardGrid';
import StatusBadge, { type StatusTone } from '../../shared/StatusBadge';
import '../../shared/ops-shared.css';
import {
  acknowledgeK8sSyncDrift,
  createK8sSyncSource,
  deleteK8sSyncSource,
  getK8sClusterList,
  getK8sSyncDrifts,
  getK8sSyncHealth,
  getK8sSyncLineage,
  getK8sSyncResources,
  getK8sSyncSources,
  getK8sSyncTasks,
  resolveK8sSyncDrift,
  triggerK8sSyncSource,
  updateK8sSyncResourceOwnership,
  type K8sClusterRow,
  type K8sSyncDriftRow,
  type K8sSyncHealthResp,
  type K8sSyncLineageNode,
  type K8sSyncLineageResp,
  type K8sSyncResourceRow,
  type K8sSyncSourceRow,
  type K8sSyncTaskRow,
} from '../api';

export interface K8sSyncCenterProps {
  readonly clusters?: K8sClusterRow[];
  readonly canManage?: boolean;
}

const LIFECYCLE_TONES: Record<string, StatusTone> = {
  Discovered: 'running',
  Managed: 'success',
  Drifted: 'warning',
  Unreachable: 'danger',
  Deleted: 'neutral',
};

const LIFECYCLE_FALLBACK_COLORS = {
  Managed: primitiveTokens.color.green[500],
  Discovered: primitiveTokens.color.info[500],
  Drifted: primitiveTokens.color.orange[500],
  Unreachable: primitiveTokens.color.red[500],
  Deleted: primitiveTokens.color.gray[400],
  fallback: primitiveTokens.color.blue[600],
} as const;

function readLifecycleNodeColors(): Record<string, string> {
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') {
    return { ...LIFECYCLE_FALLBACK_COLORS };
  }
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    Managed: token('--ds-status-success', LIFECYCLE_FALLBACK_COLORS.Managed),
    Discovered: token('--ds-status-info', LIFECYCLE_FALLBACK_COLORS.Discovered),
    Drifted: token('--ds-status-warning', LIFECYCLE_FALLBACK_COLORS.Drifted),
    Unreachable: token('--ds-status-error', LIFECYCLE_FALLBACK_COLORS.Unreachable),
    Deleted: token('--ds-text-tertiary', LIFECYCLE_FALLBACK_COLORS.Deleted),
    fallback: token('--ds-action-primary', LIFECYCLE_FALLBACK_COLORS.fallback),
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

type ArcoFormInstance = ReturnType<typeof Form.useForm>[0];
type TranslateFn = TFunction;

const TASK_STATUS_TONES: Record<string, StatusTone> = {
  completed: 'success',
  success: 'success',
  running: 'running',
  pending: 'warning',
  failed: 'danger',
};

function resolveSyncSourceTone(status: string): StatusTone {
  if (status === 'healthy') return 'success';
  if (status === 'unreachable') return 'danger';
  return 'warning';
}

function resolveLineageNodeSize(kind?: string): number {
  if (kind === 'Node') return 38;
  if (kind === 'App') return 32;
  return 26;
}

function buildLineageChartOption(lineage: K8sSyncLineageResp): EChartsCoreOption | null {
  if (lineage.nodes.length === 0) return null;
  const nodeColors = readLifecycleNodeColors();
  const kinds = Array.from(new Set(lineage.nodes.map((n) => n.kind || 'Resource')));
  return {
    tooltip: {
      trigger: 'item',
    },
    legend: {
      data: kinds,
      top: 4,
    },
    series: [
      {
        type: 'graph',
        layout: 'force',
        roam: true,
        draggable: true,
        edgeSymbol: ['none', 'arrow'],
        edgeSymbolSize: [4, 8],
        force: {
          repulsion: 420,
          edgeLength: [95, 180],
          gravity: 0.08,
          layoutAnimation: !prefersReducedMotion(),
        },
        emphasis: {
          focus: 'adjacency',
          edgeLabel: {
            show: true,
            fontSize: 12,
          },
          lineStyle: {
            width: 2.5,
          },
        },
        categories: kinds.map((k) => ({ name: k })),
        data: lineage.nodes.map((n) => ({
          id: n.id,
          name: `${n.kind}: ${n.name}`,
          category: kinds.indexOf(n.kind || 'Resource'),
          symbolSize: resolveLineageNodeSize(n.kind),
          itemStyle: {
            color: nodeColors[n.lifecycleState || ''] || nodeColors.fallback,
          },
          label: {
            show: true,
            position: 'bottom',
            fontSize: 12,
            formatter: n.name.length > 22 ? `${n.name.slice(0, 20)}…` : n.name,
          },
          rawNode: n,
        })),
        links: lineage.edges.map((e) => ({
          source: e.from,
          target: e.to,
          value: e.relation || '',
          label: {
            show: false,
            formatter: e.relation || '',
            fontSize: 10,
          },
          lineStyle: { curveness: 0.14, opacity: 0.65 },
        })),
      },
    ],
  };
}

function formatSyncDriftSummary(row: K8sSyncDriftRow): string {
  if (row.diffSummary) return row.diffSummary;
  if (!row.fieldPath) return '-';
  return `${row.fieldPath}: ${row.expectedValue ?? '-'} → ${row.observedValue ?? '-'}`;
}

function buildSyncSourceColumns(opts: {
  t: TranslateFn;
  canTriggerSync: boolean;
  canDeleteSource: boolean;
  triggeringId: number | null;
  onTrigger: (sourceId: number) => void;
  onDelete: (sourceId: number) => Promise<void>;
}): ColumnProps<K8sSyncSourceRow>[] {
  const { t, canTriggerSync, canDeleteSource, triggeringId, onTrigger, onDelete } = opts;
  return [
    { title: t('business.k8s.sync.field.name'), dataIndex: 'name', width: 180 },
    { title: t('business.k8s.sync.field.sourceType'), dataIndex: 'sourceType', width: 130, render: (v: string) => <Tag color="arcoblue">{v}</Tag> },
    { title: t('business.k8s.rbac.field.cluster'), dataIndex: 'targetRefId', width: 120, render: (_: unknown, row) => row.targetRefId || row.clusterId || '-' },
    {
      title: t('business.k8s.sync.field.health'),
      dataIndex: 'status',
      width: 120,
      render: (_: unknown, row) => {
        const val = row.status || row.healthStatus || 'unknown';
        return <StatusBadge tone={resolveSyncSourceTone(val)} label={val} />;
      },
    },
    {
      title: t('business.k8s.sync.field.lastSyncedAt'),
      dataIndex: 'lastSyncAt',
      width: 170,
      render: (_: unknown, row) => {
        const ts = row.lastSyncAt || row.lastSyncedAt;
        return ts ? formatDateTime(ts) : '-';
      },
    },
    {
      title: t('common.action'),
      width: 200,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          {canTriggerSync ? (
            <Button
              type="text"
              size="small"
              icon={<IconPlayArrow />}
              loading={triggeringId === row.id}
              onClick={() => onTrigger(row.id)}
            >
              {t('business.k8s.sync.triggerNow')}
            </Button>
          ) : null}
          {canDeleteSource ? (
            <Popconfirm
              title={t('business.k8s.sync.deleteSourceConfirm')}
              onOk={() => onDelete(row.id)}
            >
              <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];
}

function buildSyncResourceColumns(opts: {
  t: TranslateFn;
  canUpdateSync: boolean;
  onEditOwnership: (row: K8sSyncResourceRow) => void;
}): ColumnProps<K8sSyncResourceRow>[] {
  const { t, canUpdateSync, onEditOwnership } = opts;
  return [
    {
      title: t('business.k8s.sync.field.kind'),
      dataIndex: 'kind',
      width: 130,
      render: (_: unknown, row) => <Tag color="arcoblue">{row.kind || row.resourceKind || '-'}</Tag>,
    },
    {
      title: t('business.k8s.sync.field.name'),
      dataIndex: 'name',
      width: 200,
      render: (_: unknown, row) => row.name || row.resourceName || '-',
    },
    { title: t('business.k8s.sync.field.namespace'), dataIndex: 'namespace', width: 140, render: (v?: string) => v || '-' },
    {
      title: t('business.k8s.sync.field.lifecycle'),
      dataIndex: 'lifecycleState',
      width: 130,
      render: (state: string) => (
        <StatusBadge
          tone={LIFECYCLE_TONES[state] || 'neutral'}
          label={t(`business.k8s.sync.lifecycle.${state}`, { defaultValue: state })}
        />
      ),
    },
    { title: t('business.k8s.sync.field.appName'), dataIndex: 'appName', width: 140, render: (v?: string) => v || '-' },
    {
      title: t('business.k8s.sync.field.ownerTeam'),
      dataIndex: 'owner',
      width: 140,
      render: (_: unknown, row) => row.owner || row.ownerTeam || '-',
    },
    {
      title: t('common.action'),
      width: 120,
      fixed: 'right',
      render: (_: unknown, row) =>
        canUpdateSync ? (
          <Button
            type="text"
            size="small"
            icon={<IconEdit />}
            onClick={() => onEditOwnership(row)}
          >
            {t('business.k8s.sync.editOwnership')}
          </Button>
        ) : null,
    },
  ];
}

function buildSyncTaskColumns(t: TranslateFn): ColumnProps<K8sSyncTaskRow>[] {
  return [
    { title: t('business.k8s.sync.field.id'), dataIndex: 'id', width: 80 },
    { title: t('business.k8s.sync.field.source'), dataIndex: 'sourceName', width: 160, render: (_: unknown, row) => row.sourceName || `#${row.sourceId}` },
    {
      title: t('business.k8s.sync.field.status'),
      dataIndex: 'status',
      width: 120,
      render: (val: string) => <StatusBadge tone={TASK_STATUS_TONES[val.toLowerCase()] || 'neutral'} label={val} />,
    },
    { title: t('business.k8s.sync.field.discovered'), dataIndex: 'discoveredCount', width: 100 },
    { title: t('business.k8s.sync.field.drifted'), dataIndex: 'driftedCount', width: 100 },
    {
      title: t('business.k8s.sync.field.startedAt'),
      dataIndex: 'startedAt',
      width: 170,
      render: (val?: string) => (val ? formatDateTime(val) : '-'),
    },
    { title: t('business.k8s.sync.field.error'), dataIndex: 'errorMessage', render: (val?: string) => val || '-' },
  ];
}

function buildSyncDriftColumns(opts: {
  t: TranslateFn;
  canUpdateSync: boolean;
  onAcknowledge: (driftId: number) => Promise<void>;
  onResolve: (driftId: number) => Promise<void>;
}): ColumnProps<K8sSyncDriftRow>[] {
  const { t, canUpdateSync, onAcknowledge, onResolve } = opts;
  return [
    { title: t('business.k8s.sync.field.kind'), dataIndex: 'resourceKind', width: 120, render: (v?: string) => v || '-' },
    { title: t('business.k8s.sync.field.name'), dataIndex: 'resourceName', width: 180, render: (v?: string) => v || '-' },
    {
      title: t('business.k8s.sync.field.severity'),
      dataIndex: 'severity',
      width: 100,
      render: (v?: string) => <StatusBadge tone={v === 'critical' ? 'danger' : 'warning'} label={v || 'info'} />,
    },
    { title: t('business.k8s.sync.field.status'), dataIndex: 'status', width: 120, render: (v: string) => <Tag>{v}</Tag> },
    {
      title: t('business.k8s.sync.field.diffSummary'),
      dataIndex: 'fieldPath',
      render: (_: unknown, row) => formatSyncDriftSummary(row),
    },
    {
      title: t('common.action'),
      width: 200,
      fixed: 'right',
      render: (_: unknown, row) =>
        canUpdateSync ? (
          <Space className="system-list__actions">
            {row.status === 'open' ? (
              <Button
                type="text"
                size="small"
                icon={<IconCheck />}
                onClick={() => void onAcknowledge(row.id)}
              >
                {t('business.k8s.rbac.acknowledge')}
              </Button>
            ) : null}
            {row.status !== 'resolved' ? (
              <Button
                type="text"
                size="small"
                onClick={() => void onResolve(row.id)}
              >
                {t('business.k8s.sync.resolve')}
              </Button>
            ) : null}
          </Space>
        ) : null,
    },
  ];
}

function SyncEntityTablePanel<T extends { id: number }>({
  loading,
  emptyDescription,
  columns,
  data,
}: Readonly<{
  loading: boolean;
  emptyDescription: string;
  columns: ColumnProps<T>[];
  data: T[];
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
      pagination={false}
      scroll={{ x: 'max-content' }}
    />
  );
}

function SyncLineageTabPanel({
  lineage,
  lineageChartOption,
  selectedLineageNode,
  onSelectNode,
}: Readonly<{
  lineage: K8sSyncLineageResp;
  lineageChartOption: EChartsCoreOption | null;
  selectedLineageNode: K8sSyncLineageNode | null;
  onSelectNode: (node: K8sSyncLineageNode) => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={12} className="system-page-template">
      <Alert type="info" content={t('business.k8s.sync.lineageHint')} />
      <ChartBox
        option={lineageChartOption}
        empty={lineage.nodes.length === 0}
        emptyDescription={t('business.k8s.sync.emptyLineage')}
        height={380}
        ariaLabel={t('business.k8s.sync.tab.lineage')}
        summary={`${lineage.nodes.length} nodes, ${lineage.edges.length} edges`}
        onNodeClick={(params) => {
          const p = params as { data?: { rawNode?: K8sSyncLineageNode } };
          if (p?.data?.rawNode) {
            onSelectNode(p.data.rawNode);
          }
        }}
      />
      {selectedLineageNode ? (
        <Card size="small" title={`${selectedLineageNode.kind} / ${selectedLineageNode.name}`}>
          <Descriptions
            column={3}
            data={[
              { label: 'ID', value: selectedLineageNode.id },
              { label: t('business.k8s.sync.field.namespace'), value: selectedLineageNode.namespace || '-' },
              { label: t('business.k8s.sync.field.lifecycle'), value: selectedLineageNode.lifecycleState || '-' },
            ]}
          />
        </Card>
      ) : null}
    </Space>
  );
}

function SyncSourceCreateModal({
  visible,
  clusters,
  form,
  submitting,
  onClose,
  onSubmit,
}: Readonly<{
  visible: boolean;
  clusters: K8sClusterRow[];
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
      title={t('business.k8s.sync.createSourceTitle')}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <Form.Item field="name" label={t('business.k8s.sync.field.name')} rules={[{ required: true, message: t('common.required') }]}>
          <Input placeholder="prod-k8s-sync" />
        </Form.Item>
        <Form.Item field="sourceType" label={t('business.k8s.sync.field.sourceType')} rules={[{ required: true, message: t('common.required') }]}>
          <Select>
            <Select.Option value="k8s_cluster">Kubernetes Cluster</Select.Option>
            <Select.Option value="vm_host">VM Host</Select.Option>
            <Select.Option value="mysql">MySQL</Select.Option>
            <Select.Option value="redis">Redis</Select.Option>
          </Select>
        </Form.Item>
        <Form.Item field="targetRefId" label={t('business.k8s.rbac.field.cluster')}>
          <Select allowClear>
            {clusters.map((cluster) => (
              <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item field="syncIntervalSec" label={t('business.k8s.sync.field.intervalSeconds')}>
          <InputNumber min={30} max={86400} className="ops-full-width" />
        </Form.Item>
        <Form.Item field="enabled" label={t('common.enabled')} triggerPropName="checked">
          <Switch />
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

function SyncOwnershipModal({
  ownershipTarget,
  form,
  submitting,
  onClose,
  onSubmit,
}: Readonly<{
  ownershipTarget: K8sSyncResourceRow | null;
  form: ArcoFormInstance;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}>) {
  const { t } = useTranslation();
  const targetName = ownershipTarget?.name || ownershipTarget?.resourceName || '';
  return (
    <AppModal
      visible={Boolean(ownershipTarget)}
      footer={null}
      title={t('business.k8s.sync.editOwnershipTitle', { name: targetName })}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <Form.Item field="businessScopeId" label={t('business.k8s.rbac.field.businessScopeId')}>
          <InputNumber min={0} className="ops-full-width" />
        </Form.Item>
        <Form.Item field="appName" label={t('business.k8s.sync.field.appName')}>
          <Input />
        </Form.Item>
        <Form.Item field="owner" label={t('business.k8s.sync.field.ownerTeam')}>
          <Input />
        </Form.Item>
        <SubmitBar
          onCancel={onClose}
          onSubmit={onSubmit}
          submitText={t('common.save')}
          loading={submitting}
        />
      </Form>
    </AppModal>
  );
}

export default function K8sSyncCenter({ clusters: propClusters, canManage: propCanManage }: K8sSyncCenterProps) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canCreateSource = propCanManage ?? hasPerm('business:k8s:sync:create');
  const canUpdateSync = propCanManage ?? hasPerm('business:k8s:sync:update');
  const canDeleteSource = propCanManage ?? hasPerm('business:k8s:sync:delete');
  const canTriggerSync = propCanManage ?? hasPerm('business:k8s:sync:sync');

  const [fetchedClusters, setFetchedClusters] = useState<K8sClusterRow[]>([]);
  const clusters = propClusters ?? fetchedClusters;

  const [subTab, setSubTab] = useState<'sources' | 'resources' | 'tasks' | 'drifts' | 'lineage'>('sources');
  const [clusterId, setClusterId] = useState<number | undefined>();
  const [lifecycleFilter, setLifecycleFilter] = useState<string>('');
  const [appNameFilter, setAppNameFilter] = useState<string>('');
  const [health, setHealth] = useState<K8sSyncHealthResp | null>(null);
  const [sources, setSources] = useState<K8sSyncSourceRow[]>([]);
  const [tasks, setTasks] = useState<K8sSyncTaskRow[]>([]);
  const [resources, setResources] = useState<K8sSyncResourceRow[]>([]);
  const [drifts, setDrifts] = useState<K8sSyncDriftRow[]>([]);
  const [lineage, setLineage] = useState<K8sSyncLineageResp>({ nodes: [], edges: [] });
  const [selectedLineageNode, setSelectedLineageNode] = useState<K8sSyncLineageNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [triggeringId, setTriggeringId] = useState<number | null>(null);

  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [ownershipTarget, setOwnershipTarget] = useState<K8sSyncResourceRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sourceForm] = Form.useForm();
  const [ownershipForm] = Form.useForm();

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [healthRes, sourceRes, taskRes, resourceRes, driftRes, lineageRes] = await Promise.all([
        getK8sSyncHealth().catch(() => null),
        getK8sSyncSources({ clusterId }),
        getK8sSyncTasks({ page: 1, pageSize: 50 }),
        getK8sSyncResources({ clusterId, lifecycleState: lifecycleFilter || undefined }),
        getK8sSyncDrifts({ clusterId }),
        getK8sSyncLineage({ clusterId, appName: appNameFilter.trim() || undefined }),
      ]);
      setHealth(healthRes);
      setSources(sourceRes.items ?? []);
      setTasks(taskRes.items ?? []);
      setResources(resourceRes.items ?? []);
      setDrifts(driftRes.items ?? []);
      setLineage(lineageRes ?? { nodes: [], edges: [] });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [appNameFilter, clusterId, lifecycleFilter, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handleTrigger = useCallback(async (sourceId: number) => {
    setTriggeringId(sourceId);
    try {
      await triggerK8sSyncSource(sourceId);
      Message.success(t('business.k8s.sync.triggerSuccess'));
      await loadData();
    } catch {
      Message.error(t('business.k8s.sync.triggerFailed'));
    } finally {
      setTriggeringId(null);
    }
  }, [loadData, t]);

  const handleCreateSource = useCallback(async () => {
    setSubmitting(true);
    try {
      const values = await sourceForm.validate();
      await createK8sSyncSource({
        name: values.name,
        sourceType: values.sourceType,
        targetRefId: values.targetRefId ? Number(values.targetRefId) : undefined,
        syncIntervalSec: Number(values.syncIntervalSec) || 300,
        enabled: values.enabled ?? true,
      });
      Message.success(t('common.createSuccess'));
      setSourceModalOpen(false);
      sourceForm.resetFields();
      await loadData();
    } catch {
      Message.error(t('common.createFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [loadData, sourceForm, t]);

  const handleSaveOwnership = useCallback(async () => {
    if (!ownershipTarget) return;
    setSubmitting(true);
    try {
      const values = await ownershipForm.validate();
      await updateK8sSyncResourceOwnership(ownershipTarget.id, {
        businessScopeId: values.businessScopeId ? Number(values.businessScopeId) : undefined,
        owner: values.owner?.trim() || undefined,
        appName: values.appName?.trim() || undefined,
      });
      Message.success(t('common.updateSuccess'));
      setOwnershipTarget(null);
      await loadData();
    } catch {
      Message.error(t('common.updateFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [loadData, ownershipForm, ownershipTarget, t]);

  const lineageChartOption = useMemo<EChartsCoreOption | null>(
    () => buildLineageChartOption(lineage),
    [lineage],
  );

  const sourceColumns = useMemo<ColumnProps<K8sSyncSourceRow>[]>(
    () =>
      buildSyncSourceColumns({
        t,
        canTriggerSync,
        canDeleteSource,
        triggeringId,
        onTrigger: (sourceId) => void handleTrigger(sourceId),
        onDelete: async (sourceId) => {
          await deleteK8sSyncSource(sourceId);
          Message.success(t('common.deleteSuccess'));
          await loadData();
        },
      }),
    [canDeleteSource, canTriggerSync, handleTrigger, loadData, t, triggeringId],
  );

  const resourceColumns = useMemo<ColumnProps<K8sSyncResourceRow>[]>(
    () =>
      buildSyncResourceColumns({
        t,
        canUpdateSync,
        onEditOwnership: (row) => {
          setOwnershipTarget(row);
          ownershipForm.setFieldsValue({
            businessScopeId: row.businessScopeId,
            owner: row.owner || row.ownerTeam || '',
            appName: row.appName || '',
          });
        },
      }),
    [canUpdateSync, ownershipForm, t],
  );

  const taskColumns = useMemo<ColumnProps<K8sSyncTaskRow>[]>(
    () => buildSyncTaskColumns(t),
    [t],
  );

  const driftColumns = useMemo<ColumnProps<K8sSyncDriftRow>[]>(
    () =>
      buildSyncDriftColumns({
        t,
        canUpdateSync,
        onAcknowledge: async (driftId) => {
          await acknowledgeK8sSyncDrift(driftId);
          Message.success(t('business.k8s.sync.driftAckSuccess'));
          await loadData();
        },
        onResolve: async (driftId) => {
          await resolveK8sSyncDrift(driftId);
          Message.success(t('business.k8s.sync.driftResolveSuccess'));
          await loadData();
        },
      }),
    [canUpdateSync, loadData, t],
  );

  return (
    <Space direction="vertical" size={16} className="system-page-template">
      {health ? (
        <MetricCardGrid
          items={[
            { key: 'sources', label: t('business.k8s.sync.health.sources'), value: `${health.healthySources}/${health.totalSources}` },
            { key: 'unreachable', label: t('business.k8s.sync.health.unreachable'), value: health.unreachableSources },
            { key: 'openDrifts', label: t('business.k8s.sync.health.openDrifts'), value: health.openDrifts },
            { key: 'criticalDrifts', label: t('business.k8s.sync.health.criticalDrifts'), value: health.criticalOpenDrifts },
          ]}
        />
      ) : null}

      <SearchToolbar
        keyword={appNameFilter}
        onKeywordChange={setAppNameFilter}
        keywordPlaceholder={t('business.k8s.sync.field.appName')}
        onClearAll={() => {
          setAppNameFilter('');
          setClusterId(undefined);
          setLifecycleFilter('');
        }}
        inlineFilters={
          <>
            <Select
              allowClear
              placeholder={t('business.k8s.rbac.field.cluster')}
              value={clusterId}
              onChange={(val) => setClusterId(val)}
              className="ops-select-200"
            >
              {clusters.map((cluster) => (
                <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
              ))}
            </Select>
            <Select
              allowClear
              placeholder={t('business.k8s.sync.field.lifecycle')}
              value={lifecycleFilter || undefined}
              onChange={(val) => setLifecycleFilter(String(val ?? ''))}
              className="ops-select-160"
            >
              {Object.keys(LIFECYCLE_TONES).map((state) => (
                <Select.Option key={state} value={state}>
                  {t(`business.k8s.sync.lifecycle.${state}`, { defaultValue: state })}
                </Select.Option>
              ))}
            </Select>
          </>
        }
      />

      <ListHeaderActions
        primary={
          canCreateSource ? (
            <Button
              type="primary"
              icon={<IconPlus />}
              onClick={() => {
                sourceForm.setFieldsValue({ sourceType: 'k8s_cluster', syncIntervalSec: 300, enabled: true, targetRefId: clusterId });
                setSourceModalOpen(true);
              }}
            >
              {t('business.k8s.sync.createSource')}
            </Button>
          ) : null
        }
        utility={
          <Button icon={<IconRefresh />} loading={loading} onClick={() => void loadData()}>
            {t('common.refresh')}
          </Button>
        }
      />

      {loadError ? (
        <PageError description={loadError} onRetry={() => void loadData()} />
      ) : (
        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={subTab} onChange={(key) => setSubTab(key as typeof subTab)}>
            <Tabs.TabPane key="sources" title={`${t('business.k8s.sync.tab.sources')} (${sources.length})`}>
              <SyncEntityTablePanel
                loading={loading}
                emptyDescription={t('business.k8s.sync.emptySources')}
                columns={sourceColumns}
                data={sources}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="resources" title={`${t('business.k8s.sync.tab.resources')} (${resources.length})`}>
              <SyncEntityTablePanel
                loading={loading}
                emptyDescription={t('business.k8s.sync.emptyResources')}
                columns={resourceColumns}
                data={resources}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="tasks" title={`${t('business.k8s.sync.tab.tasks')} (${tasks.length})`}>
              <SyncEntityTablePanel
                loading={loading}
                emptyDescription={t('business.k8s.sync.emptyTasks')}
                columns={taskColumns}
                data={tasks}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="drifts" title={`${t('business.k8s.sync.tab.drifts')} (${drifts.length})`}>
              <SyncEntityTablePanel
                loading={loading}
                emptyDescription={t('business.k8s.sync.emptyDrifts')}
                columns={driftColumns}
                data={drifts}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="lineage" title={`${t('business.k8s.sync.tab.lineage')} (${lineage.nodes.length})`}>
              <SyncLineageTabPanel
                lineage={lineage}
                lineageChartOption={lineageChartOption}
                selectedLineageNode={selectedLineageNode}
                onSelectNode={setSelectedLineageNode}
              />
            </Tabs.TabPane>
          </Tabs>
        </Card>
      )}

      <SyncSourceCreateModal
        visible={sourceModalOpen}
        clusters={clusters}
        form={sourceForm}
        submitting={submitting}
        onClose={() => setSourceModalOpen(false)}
        onSubmit={() => void handleCreateSource()}
      />

      <SyncOwnershipModal
        ownershipTarget={ownershipTarget}
        form={ownershipForm}
        submitting={submitting}
        onClose={() => setOwnershipTarget(null)}
        onSubmit={() => void handleSaveOwnership()}
      />
    </Space>
  );
}
