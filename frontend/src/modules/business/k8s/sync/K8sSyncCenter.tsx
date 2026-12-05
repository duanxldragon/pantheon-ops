import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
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
import { AppModal, AppTable, PageEmpty, PageLoading } from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import {
  acknowledgeK8sSyncDrift,
  createK8sSyncSource,
  deleteK8sSyncSource,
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
  type K8sSyncLineageResp,
  type K8sSyncResourceRow,
  type K8sSyncSourceRow,
  type K8sSyncTaskRow,
} from '../api';

export interface K8sSyncCenterProps {
  readonly clusters: K8sClusterRow[];
  readonly canManage?: boolean;
}

const LIFECYCLE_COLORS: Record<string, string> = {
  Discovered: 'arcoblue',
  Managed: 'green',
  Drifted: 'orange',
  Unreachable: 'red',
  Deleted: 'gray',
};

const TASK_STATUS_COLORS: Record<string, string> = {
  completed: 'green',
  success: 'green',
  running: 'arcoblue',
  pending: 'orange',
  failed: 'red',
};

export default function K8sSyncCenter({ clusters, canManage = false }: K8sSyncCenterProps) {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<'sources' | 'resources' | 'tasks' | 'drifts' | 'lineage'>('sources');
  const [clusterId, setClusterId] = useState<number | undefined>();
  const [lifecycleFilter, setLifecycleFilter] = useState<string>('');
  const [health, setHealth] = useState<K8sSyncHealthResp | null>(null);
  const [sources, setSources] = useState<K8sSyncSourceRow[]>([]);
  const [tasks, setTasks] = useState<K8sSyncTaskRow[]>([]);
  const [resources, setResources] = useState<K8sSyncResourceRow[]>([]);
  const [drifts, setDrifts] = useState<K8sSyncDriftRow[]>([]);
  const [lineage, setLineage] = useState<K8sSyncLineageResp>({ nodes: [], edges: [] });
  const [loading, setLoading] = useState(false);
  const [triggeringId, setTriggeringId] = useState<number | null>(null);

  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [ownershipTarget, setOwnershipTarget] = useState<K8sSyncResourceRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sourceForm] = Form.useForm();
  const [ownershipForm] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [healthRes, sourceRes, taskRes, resourceRes, driftRes, lineageRes] = await Promise.all([
        getK8sSyncHealth().catch(() => null),
        getK8sSyncSources({ clusterId }).catch(() => ({ items: [] })),
        getK8sSyncTasks({ page: 1, pageSize: 50 }).catch(() => ({ items: [] })),
        getK8sSyncResources({ clusterId, lifecycleState: lifecycleFilter || undefined }).catch(() => ({ items: [] })),
        getK8sSyncDrifts({ clusterId }).catch(() => ({ items: [] })),
        getK8sSyncLineage({ clusterId }).catch(() => ({ nodes: [], edges: [] })),
      ]);
      setHealth(healthRes);
      setSources(sourceRes.items ?? []);
      setTasks(taskRes.items ?? []);
      setResources(resourceRes.items ?? []);
      setDrifts(driftRes.items ?? []);
      setLineage(lineageRes ?? { nodes: [], edges: [] });
    } finally {
      setLoading(false);
    }
  }, [clusterId, lifecycleFilter]);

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
        clusterId: values.clusterId ? Number(values.clusterId) : undefined,
        endpoint: values.endpoint?.trim() || undefined,
        intervalSeconds: Number(values.intervalSeconds) || 300,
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
        ownerTeam: values.ownerTeam?.trim() || undefined,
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

  const sourceColumns = useMemo<ColumnProps<K8sSyncSourceRow>[]>(
    () => [
      { title: t('business.k8s.sync.field.name'), dataIndex: 'name', width: 180 },
      { title: t('business.k8s.sync.field.sourceType'), dataIndex: 'sourceType', width: 120, render: (v: string) => <Tag color="arcoblue">{v}</Tag> },
      { title: t('business.k8s.sync.field.endpoint'), dataIndex: 'endpoint', width: 220, render: (v?: string) => v || '-' },
      {
        title: t('business.k8s.sync.field.health'),
        dataIndex: 'healthStatus',
        width: 110,
        render: (val?: string) => <Tag color={val === 'healthy' ? 'green' : 'orange'}>{val || 'unknown'}</Tag>,
      },
      {
        title: t('business.k8s.sync.field.lastSyncedAt'),
        dataIndex: 'lastSyncedAt',
        width: 170,
        render: (val?: string) => (val ? formatDateTime(val) : '-'),
      },
      {
        title: t('common.action'),
        width: 200,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canManage ? (
              <>
                <Button
                  type="text"
                  size="small"
                  icon={<IconPlayArrow />}
                  loading={triggeringId === row.id}
                  onClick={() => void handleTrigger(row.id)}
                >
                  {t('business.k8s.sync.triggerNow')}
                </Button>
                <Popconfirm
                  title={t('business.k8s.sync.deleteSourceConfirm')}
                  onOk={async () => {
                    await deleteK8sSyncSource(row.id);
                    Message.success(t('common.deleteSuccess'));
                    await loadData();
                  }}
                >
                  <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                    {t('common.delete')}
                  </Button>
                </Popconfirm>
              </>
            ) : null}
          </Space>
        ),
      },
    ],
    [canManage, handleTrigger, loadData, t, triggeringId],
  );

  const resourceColumns = useMemo<ColumnProps<K8sSyncResourceRow>[]>(
    () => [
      { title: t('business.k8s.sync.field.kind'), dataIndex: 'resourceKind', width: 130, render: (v: string) => <Tag color="arcoblue">{v}</Tag> },
      { title: t('business.k8s.sync.field.name'), dataIndex: 'resourceName', width: 200 },
      { title: t('business.k8s.sync.field.namespace'), dataIndex: 'namespace', width: 140, render: (v?: string) => v || '-' },
      {
        title: t('business.k8s.sync.field.lifecycle'),
        dataIndex: 'lifecycleState',
        width: 130,
        render: (state: string) => (
          <Tag color={LIFECYCLE_COLORS[state] || 'gray'}>
            {t(`business.k8s.sync.lifecycle.${state}`, { defaultValue: state })}
          </Tag>
        ),
      },
      { title: t('business.k8s.sync.field.appName'), dataIndex: 'appName', width: 140, render: (v?: string) => v || '-' },
      { title: t('business.k8s.sync.field.ownerTeam'), dataIndex: 'ownerTeam', width: 140, render: (v?: string) => v || '-' },
      {
        title: t('common.action'),
        width: 120,
        fixed: 'right',
        render: (_: unknown, row) =>
          canManage ? (
            <Button
              type="text"
              size="small"
              icon={<IconEdit />}
              onClick={() => {
                setOwnershipTarget(row);
                ownershipForm.setFieldsValue({
                  businessScopeId: row.businessScopeId,
                  ownerTeam: row.ownerTeam || '',
                  appName: row.appName || '',
                });
              }}
            >
              {t('business.k8s.sync.editOwnership')}
            </Button>
          ) : null,
      },
    ],
    [canManage, ownershipForm, t],
  );

  const taskColumns = useMemo<ColumnProps<K8sSyncTaskRow>[]>(
    () => [
      { title: 'ID', dataIndex: 'id', width: 80 },
      { title: t('business.k8s.sync.field.source'), dataIndex: 'sourceName', width: 160, render: (_: unknown, row) => row.sourceName || `#${row.sourceId}` },
      {
        title: t('business.k8s.sync.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (val: string) => <Tag color={TASK_STATUS_COLORS[val.toLowerCase()] || 'gray'}>{val}</Tag>,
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
    ],
    [t],
  );

  const driftColumns = useMemo<ColumnProps<K8sSyncDriftRow>[]>(
    () => [
      { title: t('business.k8s.sync.field.kind'), dataIndex: 'resourceKind', width: 120 },
      { title: t('business.k8s.sync.field.name'), dataIndex: 'resourceName', width: 180 },
      { title: t('business.k8s.sync.field.severity'), dataIndex: 'severity', width: 100, render: (v?: string) => <Tag color={v === 'critical' ? 'red' : 'orange'}>{v || 'info'}</Tag> },
      { title: t('business.k8s.sync.field.status'), dataIndex: 'status', width: 120, render: (v: string) => <Tag>{v}</Tag> },
      { title: t('business.k8s.sync.field.diffSummary'), dataIndex: 'diffSummary' },
      {
        title: t('common.action'),
        width: 200,
        fixed: 'right',
        render: (_: unknown, row) =>
          canManage ? (
            <Space className="system-list__actions">
              {row.status === 'open' ? (
                <Button
                  type="text"
                  size="small"
                  icon={<IconCheck />}
                  onClick={async () => {
                    await acknowledgeK8sSyncDrift(row.id);
                    Message.success(t('business.k8s.sync.driftAckSuccess'));
                    await loadData();
                  }}
                >
                  {t('business.k8s.rbac.acknowledge')}
                </Button>
              ) : null}
              {row.status !== 'resolved' ? (
                <Button
                  type="text"
                  size="small"
                  onClick={async () => {
                    await resolveK8sSyncDrift(row.id);
                    Message.success(t('business.k8s.sync.driftResolveSuccess'));
                    await loadData();
                  }}
                >
                  {t('business.k8s.sync.resolve')}
                </Button>
              ) : null}
            </Space>
          ) : null,
      },
    ],
    [canManage, loadData, t],
  );

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {health ? (
        <Descriptions
          column={4}
          data={[
            { label: t('business.k8s.sync.health.sources'), value: `${health.healthySources}/${health.totalSources}` },
            { label: t('business.k8s.sync.health.unreachable'), value: String(health.unreachableSources) },
            { label: t('business.k8s.sync.health.openDrifts'), value: String(health.openDrifts) },
            { label: t('business.k8s.sync.health.criticalDrifts'), value: String(health.criticalOpenDrifts) },
          ]}
        />
      ) : null}

      <Space wrap size={12}>
        <Select
          allowClear
          placeholder={t('business.k8s.rbac.field.cluster')}
          value={clusterId}
          onChange={(val) => setClusterId(val)}
          style={{ width: 200 }}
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
          style={{ width: 160 }}
        >
          {Object.keys(LIFECYCLE_COLORS).map((state) => (
            <Select.Option key={state} value={state}>
              {t(`business.k8s.sync.lifecycle.${state}`, { defaultValue: state })}
            </Select.Option>
          ))}
        </Select>
        <Button icon={<IconRefresh />} loading={loading} onClick={() => void loadData()}>
          {t('common.refresh')}
        </Button>
        {canManage ? (
          <Button
            type="primary"
            icon={<IconPlus />}
            onClick={() => {
              sourceForm.setFieldsValue({ sourceType: 'k8s', intervalSeconds: 300, enabled: true, clusterId });
              setSourceModalOpen(true);
            }}
          >
            {t('business.k8s.sync.createSource')}
          </Button>
        ) : null}
      </Space>

      <Tabs activeTab={subTab} onChange={(key) => setSubTab(key as typeof subTab)}>
        <Tabs.TabPane key="sources" title={`${t('business.k8s.sync.tab.sources')} (${sources.length})`}>
          {loading ? <PageLoading /> : null}
          {!loading && sources.length === 0 ? <PageEmpty description={t('business.k8s.sync.emptySources')} /> : null}
          {!loading && sources.length > 0 ? (
            <AppTable rowKey="id" columns={sourceColumns} data={sources} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Tabs.TabPane>
        <Tabs.TabPane key="resources" title={`${t('business.k8s.sync.tab.resources')} (${resources.length})`}>
          {loading ? <PageLoading /> : null}
          {!loading && resources.length === 0 ? <PageEmpty description={t('business.k8s.sync.emptyResources')} /> : null}
          {!loading && resources.length > 0 ? (
            <AppTable rowKey="id" columns={resourceColumns} data={resources} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Tabs.TabPane>
        <Tabs.TabPane key="tasks" title={`${t('business.k8s.sync.tab.tasks')} (${tasks.length})`}>
          {loading ? <PageLoading /> : null}
          {!loading && tasks.length === 0 ? <PageEmpty description={t('business.k8s.sync.emptyTasks')} /> : null}
          {!loading && tasks.length > 0 ? (
            <AppTable rowKey="id" columns={taskColumns} data={tasks} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Tabs.TabPane>
        <Tabs.TabPane key="drifts" title={`${t('business.k8s.sync.tab.drifts')} (${drifts.length})`}>
          {loading ? <PageLoading /> : null}
          {!loading && drifts.length === 0 ? <PageEmpty description={t('business.k8s.sync.emptyDrifts')} /> : null}
          {!loading && drifts.length > 0 ? (
            <AppTable rowKey="id" columns={driftColumns} data={drifts} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Tabs.TabPane>
        <Tabs.TabPane key="lineage" title={`${t('business.k8s.sync.tab.lineage')} (${lineage.nodes.length})`}>
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Alert type="info" content={t('business.k8s.sync.lineageHint')} />
            {lineage.nodes.length === 0 ? (
              <PageEmpty description={t('business.k8s.sync.emptyLineage')} />
            ) : (
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                <Space wrap size={8}>
                  {lineage.nodes.map((node) => (
                    <Card key={node.id} size="small" style={{ minWidth: 180 }}>
                      <Space direction="vertical" size={4}>
                        <Tag color="arcoblue">{node.kind}</Tag>
                        <strong>{node.name}</strong>
                        {node.lifecycleState ? (
                          <Tag size="small" color={LIFECYCLE_COLORS[node.lifecycleState] || 'gray'}>
                            {node.lifecycleState}
                          </Tag>
                        ) : null}
                      </Space>
                    </Card>
                  ))}
                </Space>
                {lineage.edges.length > 0 ? (
                  <Space direction="vertical" size={4}>
                    {lineage.edges.map((edge, idx) => (
                      <div key={`${edge.from}-${edge.to}-${idx}`}>
                        <code>{edge.from}</code>
                        {` --[${edge.relation || 'links'}]--> `}
                        <code>{edge.to}</code>
                      </div>
                    ))}
                  </Space>
                ) : null}
              </Space>
            )}
          </Space>
        </Tabs.TabPane>
      </Tabs>

      <AppModal
        visible={sourceModalOpen}
        footer={null}
        title={t('business.k8s.sync.createSourceTitle')}
        onCancel={() => setSourceModalOpen(false)}
      >
        <Form form={sourceForm} layout="vertical">
          <Form.Item field="name" label={t('business.k8s.sync.field.name')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="prod-k8s-sync" />
          </Form.Item>
          <Form.Item field="sourceType" label={t('business.k8s.sync.field.sourceType')} rules={[{ required: true, message: t('common.required') }]}>
            <Select>
              <Select.Option value="k8s">Kubernetes</Select.Option>
              <Select.Option value="argocd">ArgoCD</Select.Option>
              <Select.Option value="cmdb">CMDB</Select.Option>
              <Select.Option value="cloud">Cloud</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item field="clusterId" label={t('business.k8s.rbac.field.cluster')}>
            <Select allowClear>
              {clusters.map((cluster) => (
                <Select.Option key={cluster.id} value={cluster.id}>{cluster.name}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item field="endpoint" label={t('business.k8s.sync.field.endpoint')}>
            <Input placeholder="https://k8s.internal:6443" />
          </Form.Item>
          <Form.Item field="intervalSeconds" label={t('business.k8s.sync.field.intervalSeconds')}>
            <Input type="number" />
          </Form.Item>
          <Form.Item field="enabled" label={t('common.enabled')} triggerPropName="checked">
            <Switch />
          </Form.Item>
          <Space>
            <Button onClick={() => setSourceModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleCreateSource()}>
              {t('common.create')}
            </Button>
          </Space>
        </Form>
      </AppModal>

      <AppModal
        visible={Boolean(ownershipTarget)}
        footer={null}
        title={t('business.k8s.sync.editOwnershipTitle', { name: ownershipTarget?.resourceName ?? '' })}
        onCancel={() => setOwnershipTarget(null)}
      >
        <Form form={ownershipForm} layout="vertical">
          <Form.Item field="businessScopeId" label={t('business.k8s.rbac.field.businessScopeId')}>
            <Input type="number" />
          </Form.Item>
          <Form.Item field="appName" label={t('business.k8s.sync.field.appName')}>
            <Input />
          </Form.Item>
          <Form.Item field="ownerTeam" label={t('business.k8s.sync.field.ownerTeam')}>
            <Input />
          </Form.Item>
          <Space>
            <Button onClick={() => setOwnershipTarget(null)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleSaveOwnership()}>
              {t('common.save')}
            </Button>
          </Space>
        </Form>
      </AppModal>
    </Space>
  );
}
