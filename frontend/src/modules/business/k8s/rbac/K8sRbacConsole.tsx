import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Form,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Tabs,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconCheck, IconDelete, IconPlus, IconRefresh, IconSync } from '@arco-design/web-react/icon';
import { AppModal, AppTable, PageEmpty, PageLoading } from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import {
  acknowledgeK8sRbacDrift,
  approveK8sRbacGrant,
  createK8sRbacGrant,
  createK8sTenantClusterGrant,
  deleteK8sTenantClusterGrant,
  getK8sRbacDrifts,
  getK8sRbacGrants,
  getK8sRbacTemplates,
  getK8sTenantClusterGrants,
  reconcileK8sRbacGrants,
  retryK8sRbacGrant,
  revokeK8sRbacGrant,
  type K8sClusterRow,
  type K8sRbacDriftRow,
  type K8sRbacGrantRow,
  type K8sRbacRoleTemplate,
  type K8sTenantClusterGrantRow,
} from '../api';

export interface K8sRbacConsoleProps {
  readonly clusters: K8sClusterRow[];
  readonly canManage?: boolean;
}

const DEFAULT_ROLE_TEMPLATES: K8sRbacRoleTemplate[] = [
  { code: 'k8s_viewer', name: 'k8s_viewer', scope: 'namespace', nonClusterAdmin: true },
  { code: 'k8s_operator', name: 'k8s_operator', scope: 'namespace', nonClusterAdmin: true },
  { code: 'k8s_namespace_admin', name: 'k8s_namespace_admin', scope: 'namespace', nonClusterAdmin: true },
  { code: 'k8s_cluster_admin', name: 'k8s_cluster_admin', scope: 'cluster', nonClusterAdmin: true },
];

const GRANT_STATUS_COLORS: Record<string, string> = {
  Pending: 'orange',
  Active: 'green',
  Updating: 'arcoblue',
  Revoking: 'gold',
  Revoked: 'gray',
  Failed: 'red',
  Drifted: 'magenta',
};

function splitList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function K8sRbacConsole({ clusters, canManage = false }: K8sRbacConsoleProps) {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<'grants' | 'tenantGrants' | 'drifts'>('grants');
  const [clusterId, setClusterId] = useState<number | undefined>();
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [templates, setTemplates] = useState<K8sRbacRoleTemplate[]>(DEFAULT_ROLE_TEMPLATES);
  const [grants, setGrants] = useState<K8sRbacGrantRow[]>([]);
  const [tenantGrants, setTenantGrants] = useState<K8sTenantClusterGrantRow[]>([]);
  const [drifts, setDrifts] = useState<K8sRbacDriftRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [reconciling, setReconciling] = useState(false);

  const [grantModalOpen, setGrantModalOpen] = useState(false);
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [grantForm] = Form.useForm();
  const [tenantForm] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, grantRes, tenantRes, driftRes] = await Promise.all([
        getK8sRbacTemplates().catch(() => DEFAULT_ROLE_TEMPLATES),
        getK8sRbacGrants({
          clusterId,
          status: statusFilter || undefined,
          page: 1,
          pageSize: 100,
        }).catch(() => ({ items: [] })),
        getK8sTenantClusterGrants({ clusterId }).catch(() => ({ items: [] })),
        getK8sRbacDrifts({ clusterId }).catch(() => ({ items: [] })),
      ]);
      const tplList = Array.isArray(tplRes) ? tplRes : tplRes?.items;
      setTemplates(tplList && tplList.length > 0 ? tplList : DEFAULT_ROLE_TEMPLATES);
      setGrants(grantRes.items ?? []);
      setTenantGrants(tenantRes.items ?? []);
      setDrifts(driftRes.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [clusterId, statusFilter]);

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
      await createK8sRbacGrant({
        clusterId: Number(values.clusterId),
        username: values.username?.trim() || undefined,
        subjectName: values.subjectName?.trim() || values.username?.trim() || undefined,
        roleTemplate: values.roleTemplate,
        namespaces: splitList(values.namespaces),
        reason: values.reason?.trim() || undefined,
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
        businessScopeId: values.businessScopeId ? Number(values.businessScopeId) : undefined,
        allowedNamespaces: splitList(values.allowedNamespaces),
        allowedRoleTemplates: values.allowedRoleTemplates ?? [],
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
        dataIndex: 'subjectName',
        width: 160,
        render: (_: unknown, row) => row.subjectName || row.username || (row.userId ? `user:${row.userId}` : '-'),
      },
      {
        title: t('business.k8s.rbac.field.roleTemplate'),
        dataIndex: 'roleTemplate',
        width: 180,
        render: (val: string) => <Tag color="arcoblue">{val}</Tag>,
      },
      {
        title: t('business.k8s.rbac.field.namespaces'),
        dataIndex: 'namespaces',
        width: 200,
        render: (val?: string[]) =>
          val && val.length > 0 ? (
            <Space size={4} wrap>
              {val.map((ns) => (
                <Tag key={ns} size="small">{ns}</Tag>
              ))}
            </Space>
          ) : (
            <Tag size="small" color="gray">*</Tag>
          ),
      },
      {
        title: t('business.k8s.rbac.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (status: string) => (
          <Tag color={GRANT_STATUS_COLORS[status] || 'gray'}>
            {t(`business.k8s.rbac.status.${status}`, { defaultValue: status })}
          </Tag>
        ),
      },
      {
        title: t('business.k8s.rbac.field.lastReconciledAt'),
        dataIndex: 'lastReconciledAt',
        width: 170,
        render: (val?: string) => (val ? formatDateTime(val) : '-'),
      },
      {
        title: t('common.action'),
        width: 240,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canManage && row.status === 'Pending' ? (
              <Button
                type="text"
                size="small"
                icon={<IconCheck />}
                onClick={async () => {
                  await approveK8sRbacGrant(row.id);
                  Message.success(t('business.k8s.rbac.approveSuccess'));
                  await loadData();
                }}
              >
                {t('business.k8s.rbac.approve')}
              </Button>
            ) : null}
            {canManage && (row.status === 'Failed' || row.status === 'Drifted') ? (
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
            {canManage && row.status !== 'Revoked' && row.status !== 'Revoking' ? (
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
    [canManage, clusterNameMap, loadData, t],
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
        title: t('business.k8s.rbac.field.businessScope'),
        dataIndex: 'businessScopeName',
        width: 160,
        render: (_: unknown, row) => row.businessScopeName || (row.businessScopeId ? `#${row.businessScopeId}` : '-'),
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
        dataIndex: 'allowedRoleTemplates',
        render: (val?: string[]) => (
          <Space size={4} wrap>
            {(val ?? []).map((tpl) => (
              <Tag key={tpl} size="small" color="arcoblue">{tpl}</Tag>
            ))}
          </Space>
        ),
      },
      {
        title: t('common.action'),
        width: 110,
        fixed: 'right',
        render: (_: unknown, row) =>
          canManage ? (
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
    [canManage, clusterNameMap, loadData, t],
  );

  const driftColumns = useMemo<ColumnProps<K8sRbacDriftRow>[]>(
    () => [
      { title: t('business.k8s.rbac.field.resource'), dataIndex: 'resourceName', width: 200 },
      { title: t('business.k8s.rbac.field.namespaces'), dataIndex: 'namespace', width: 140 },
      { title: t('business.k8s.rbac.field.summary'), dataIndex: 'summary' },
      {
        title: t('business.k8s.rbac.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (status: string) => <Tag color={status === 'acknowledged' ? 'green' : 'red'}>{status}</Tag>,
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
          canManage && row.status !== 'acknowledged' ? (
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
    [canManage, loadData, t],
  );

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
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
          placeholder={t('business.k8s.rbac.field.status')}
          value={statusFilter || undefined}
          onChange={(val) => setStatusFilter(String(val ?? ''))}
          style={{ width: 160 }}
        >
          {Object.keys(GRANT_STATUS_COLORS).map((status) => (
            <Select.Option key={status} value={status}>
              {t(`business.k8s.rbac.status.${status}`, { defaultValue: status })}
            </Select.Option>
          ))}
        </Select>
        <Button icon={<IconRefresh />} loading={loading} onClick={() => void loadData()}>
          {t('common.refresh')}
        </Button>
        {canManage ? (
          <>
            <Button icon={<IconSync />} loading={reconciling} onClick={() => void handleReconcile()}>
              {t('business.k8s.rbac.reconcile')}
            </Button>
            <Button
              type="primary"
              icon={<IconPlus />}
              onClick={() => {
                grantForm.setFieldsValue({
                  clusterId: clusterId ?? clusters[0]?.id,
                  roleTemplate: templates[0]?.code ?? 'k8s_viewer',
                });
                setGrantModalOpen(true);
              }}
            >
              {t('business.k8s.rbac.createGrant')}
            </Button>
            <Button
              icon={<IconPlus />}
              onClick={() => {
                tenantForm.setFieldsValue({
                  clusterId: clusterId ?? clusters[0]?.id,
                  allowedRoleTemplates: ['k8s_viewer', 'k8s_operator'],
                });
                setTenantModalOpen(true);
              }}
            >
              {t('business.k8s.rbac.createTenantGrant')}
            </Button>
          </>
        ) : null}
      </Space>

      <Space wrap size={8}>
        {templates.map((tpl) => (
          <Tag key={tpl.code} color="arcoblue">
            {`${tpl.code} (${tpl.scope})`}
          </Tag>
        ))}
      </Space>

      <Tabs activeTab={subTab} onChange={(key) => setSubTab(key as 'grants' | 'tenantGrants' | 'drifts')}>
        <Tabs.TabPane key="grants" title={`${t('business.k8s.rbac.tab.grants')} (${grants.length})`}>
          {loading ? <PageLoading /> : null}
          {!loading && grants.length === 0 ? <PageEmpty description={t('business.k8s.rbac.emptyGrants')} /> : null}
          {!loading && grants.length > 0 ? (
            <AppTable rowKey="id" columns={grantColumns} data={grants} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Tabs.TabPane>
        <Tabs.TabPane key="tenantGrants" title={`${t('business.k8s.rbac.tab.tenantGrants')} (${tenantGrants.length})`}>
          {loading ? <PageLoading /> : null}
          {!loading && tenantGrants.length === 0 ? <PageEmpty description={t('business.k8s.rbac.emptyTenantGrants')} /> : null}
          {!loading && tenantGrants.length > 0 ? (
            <AppTable rowKey="id" columns={tenantColumns} data={tenantGrants} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Tabs.TabPane>
        <Tabs.TabPane key="drifts" title={`${t('business.k8s.rbac.tab.drifts')} (${drifts.length})`}>
          {loading ? <PageLoading /> : null}
          {!loading && drifts.length === 0 ? <PageEmpty description={t('business.k8s.rbac.emptyDrifts')} /> : null}
          {!loading && drifts.length > 0 ? (
            <AppTable rowKey="id" columns={driftColumns} data={drifts} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Tabs.TabPane>
      </Tabs>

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
          <Form.Item field="username" label={t('business.k8s.rbac.field.subject')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="alice@example.com" />
          </Form.Item>
          <Form.Item field="roleTemplate" label={t('business.k8s.rbac.field.roleTemplate')} rules={[{ required: true, message: t('common.required') }]}>
            <Select>
              {templates.map((tpl) => (
                <Select.Option key={tpl.code} value={tpl.code}>
                  {`${tpl.code} — ${tpl.description || tpl.scope}`}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item field="namespaces" label={t('business.k8s.rbac.field.namespaces')}>
            <Input placeholder="default,prod-app" />
          </Form.Item>
          <Form.Item field="reason" label={t('business.k8s.rbac.field.reason')}>
            <Input placeholder={t('business.k8s.rbac.field.reasonPlaceholder')} />
          </Form.Item>
          <Space>
            <Button onClick={() => setGrantModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleCreateGrant()}>
              {t('common.create')}
            </Button>
          </Space>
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
          <Form.Item field="businessScopeId" label={t('business.k8s.rbac.field.businessScopeId')}>
            <Input type="number" placeholder="1" />
          </Form.Item>
          <Form.Item field="allowedNamespaces" label={t('business.k8s.rbac.field.namespaces')}>
            <Input placeholder="default,payments" />
          </Form.Item>
          <Form.Item field="allowedRoleTemplates" label={t('business.k8s.rbac.field.allowedTemplates')}>
            <Select mode="multiple">
              {templates.map((tpl) => (
                <Select.Option key={tpl.code} value={tpl.code}>{tpl.code}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item field="remark" label={t('business.k8s.cluster.field.remark')}>
            <Input />
          </Form.Item>
          <Space>
            <Button onClick={() => setTenantModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleCreateTenantGrant()}>
              {t('common.create')}
            </Button>
          </Space>
        </Form>
      </AppModal>
    </Space>
  );
}
