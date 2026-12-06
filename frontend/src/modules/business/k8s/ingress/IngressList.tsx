import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Descriptions,
  Divider,
  Form,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconDelete, IconEdit, IconEye, IconPlus, IconSync } from '@arco-design/web-react/icon';
import {
  AppDrawer,
  AppModal,
  AppTable,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import { useOpsContext } from '../../shared/opsContextStore';
import StatusBadge from '../../shared/StatusBadge';
import {
  createK8sIngress,
  deleteK8sIngress,
  getK8sIngressDetail,
  getK8sIngressList,
  syncK8sIngress,
  syncK8sIngresses,
  updateK8sIngress,
  type K8sIngressDetail,
  type K8sIngressRow,
  type K8sIngressRule,
  type K8sIngressTLS,
  type K8sNamespaceRow,
} from '../api';
import K8sContextBar from '../components/K8sContextBar';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';

interface IngressPathFormItem {
  path: string;
  pathType: string;
  serviceName: string;
  servicePort: number;
}

interface IngressRuleFormItem {
  host: string;
  paths: IngressPathFormItem[];
}

interface IngressTlsFormItem {
  secretName: string;
  hosts: string;
}

interface IngressFormValues {
  name: string;
  namespace: string;
  ingressClass?: string;
  rules: IngressRuleFormItem[];
  tls?: IngressTlsFormItem[];
}

function buildRulesFromForm(values: IngressFormValues): K8sIngressRule[] {
  return (values.rules || [])
    .filter((rule) => rule && (rule.host?.trim() || (rule.paths && rule.paths.length > 0)))
    .map((rule) => ({
      host: (rule.host || '').trim(),
      paths: (rule.paths || [])
        .filter((p) => p && (p.path?.trim() || p.serviceName?.trim()))
        .map((p) => ({
          path: (p.path || '/').trim() || '/',
          pathType: p.pathType || 'Prefix',
          serviceName: (p.serviceName || '').trim(),
          servicePort: Number(p.servicePort) || 80,
        })),
    }));
}

function buildTlsFromForm(values: IngressFormValues): K8sIngressTLS[] | undefined {
  const entries = (values.tls || [])
    .map((item) => {
      const secretName = (item?.secretName || '').trim();
      const hosts = (item?.hosts || '')
        .split(/[\s,]+/)
        .map((h) => h.trim())
        .filter(Boolean);
      return { secretName, hosts };
    })
    .filter((item) => item.secretName || item.hosts.length > 0);
  return entries.length > 0 ? entries : undefined;
}

export default function IngressList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const { context: opsContext } = useOpsContext();
  const [clusterId, setClusterId] = useState<number | undefined>(() => opsContext.clusterId);
  const [namespace, setNamespace] = useState<string>(() => opsContext.namespace ?? '');
  const [namespaces, setNamespaces] = useState<K8sNamespaceRow[]>([]);
  const [name, setName] = useState('');
  const [data, setData] = useState<K8sIngressRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [detailTarget, setDetailTarget] = useState<K8sIngressDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<K8sIngressDetail | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm<IngressFormValues>();

  const canCreate = hasPerm('business:k8s:ingress:create') || hasPerm('business:k8s:ingress:update');
  const canDelete = hasPerm('business:k8s:ingress:delete');
  const canUpdate = hasPerm('business:k8s:ingress:update');

  const loadData = useCallback(async () => {
    if (!clusterId) {
      setData([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getK8sIngressList({
        clusterId,
        namespace: namespace || undefined,
        name: name || undefined,
      });
      setData(result.items ?? []);
    } catch (requestError) {
      setError(requestError);
      setData([]);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [clusterId, name, namespace, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const heroMetrics = useMemo(
    () => [
      { key: 'total', label: t('business.k8s.ingress.hero.total'), value: data.length },
      {
        key: 'active',
        label: t('business.k8s.ingress.hero.active'),
        value: data.filter((item) => item.status === 'ready').length,
      },
    ],
    [data, t],
  );

  const openDetail = useCallback(async (row: K8sIngressRow) => {
    setDetailTarget(row);
    setDetailLoading(true);
    try {
      const full = await getK8sIngressDetail(row.id);
      setDetailTarget(full);
    } catch {
      // keep row fallback
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openCreateModal = useCallback(() => {
    setEditing(null);
    form.setFieldsValue({
      name: '',
      namespace: namespace || namespaces[0]?.name || 'default',
      ingressClass: 'nginx',
      rules: [
        {
          host: '',
          paths: [{ path: '/', pathType: 'Prefix', serviceName: '', servicePort: 80 }],
        },
      ],
      tls: [],
    });
    setEditorOpen(true);
  }, [form, namespace, namespaces]);

  // Preserve ALL hosts, ALL paths per host, and ALL TLS blocks on edit (fixes L-01 P0 data loss).
  const openEditModal = useCallback(
    async (row: K8sIngressRow) => {
      let target: K8sIngressDetail = row;
      try {
        target = await getK8sIngressDetail(row.id);
      } catch {
        // fallback to row data
      }
      setEditing(target);
      const mappedRules: IngressRuleFormItem[] =
        target.rules && target.rules.length > 0
          ? target.rules.map((rule) => ({
              host: rule.host || '',
              paths:
                rule.paths && rule.paths.length > 0
                  ? rule.paths.map((p) => ({
                      path: p.path || '/',
                      pathType: p.pathType || 'Prefix',
                      serviceName: p.serviceName || '',
                      servicePort: p.servicePort || 80,
                    }))
                  : [{ path: '/', pathType: 'Prefix', serviceName: '', servicePort: 80 }],
            }))
          : [
              {
                host: target.hosts?.[0] || '',
                paths: [{ path: '/', pathType: 'Prefix', serviceName: '', servicePort: 80 }],
              },
            ];
      const mappedTls: IngressTlsFormItem[] = (target.tls || []).map((tls) => ({
        secretName: tls.secretName || '',
        hosts: (tls.hosts || []).join(', '),
      }));
      form.setFieldsValue({
        name: target.name,
        namespace: target.namespace,
        ingressClass: target.ingressClass || 'nginx',
        rules: mappedRules,
        tls: mappedTls,
      });
      setEditorOpen(true);
    },
    [form],
  );

  const handleSave = useCallback(async () => {
    if (!clusterId) return;
    setSubmitting(true);
    try {
      const values = await form.validate();
      const rules = buildRulesFromForm(values);
      const tls = buildTlsFromForm(values);
      if (editing) {
        await updateK8sIngress(editing.id, {
          ingressClass: values.ingressClass || undefined,
          rules,
          tls,
          resourceVersion: editing.resourceVersion,
        });
        Message.success(t('common.updateSuccess'));
      } else {
        await createK8sIngress({
          clusterId,
          namespace: values.namespace,
          name: values.name,
          ingressClass: values.ingressClass || undefined,
          rules,
          tls,
        });
        Message.success(t('common.createSuccess'));
      }
      setEditorOpen(false);
      setEditing(null);
      await loadData();
    } catch {
      Message.error(editing ? t('common.updateFailed') : t('common.createFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [clusterId, editing, form, loadData, t]);

  const handleSync = useCallback(
    async (row: K8sIngressRow) => {
      try {
        await syncK8sIngress(row.id);
        Message.success(t('business.k8s.ingress.syncSuccess'));
        await loadData();
      } catch {
        Message.error(t('business.k8s.ingress.syncFailed'));
      }
    },
    [loadData, t],
  );

  const handleCollect = useCallback(async () => {
    if (!clusterId) return;
    setCollecting(true);
    try {
      const result = await syncK8sIngresses(clusterId, namespace.trim() || undefined);
      Message.success(t('business.k8s.ingress.syncSuccess'));
      await loadData();
      if (!result.synced) {
        Message.info(t('business.k8s.ingress.empty'));
      }
    } catch {
      Message.error(t('business.k8s.ingress.syncFailed'));
    } finally {
      setCollecting(false);
    }
  }, [clusterId, loadData, namespace, t]);

  const handleDelete = useCallback(
    async (row: K8sIngressRow) => {
      try {
        await deleteK8sIngress(row.id, (row as K8sIngressDetail).resourceVersion);
        Message.success(t('business.k8s.ingress.deleteSuccess'));
        await loadData();
      } catch {
        Message.error(t('business.k8s.ingress.deleteFailed'));
      }
    },
    [loadData, t],
  );

  const columns = useMemo<ColumnProps<K8sIngressRow>[]>(
    () => [
      {
        title: t('business.k8s.ingress.field.name'),
        dataIndex: 'name',
        width: 200,
        render: (_: unknown, row) => (
          <Button type="text" size="small" onClick={() => void openDetail(row)}>
            {row.name}
          </Button>
        ),
      },
      { title: t('business.k8s.ingress.field.namespace'), dataIndex: 'namespace', width: 150 },
      { title: t('business.k8s.ingress.field.ingressClass'), dataIndex: 'ingressClass', width: 130 },
      {
        title: t('business.k8s.ingress.field.hosts'),
        dataIndex: 'hosts',
        width: 240,
        render: (_: unknown, row) => (
          <Space size={4} wrap>
            {(row.hosts || []).map((host) => (
              <Tag key={host} color="arcoblue">{host}</Tag>
            ))}
          </Space>
        ),
      },
      {
        title: 'TLS',
        dataIndex: 'tls',
        width: 100,
        render: (_: unknown, row) =>
          row.tls && row.tls.length > 0 ? <Tag color="green">HTTPS</Tag> : <Tag color="gray">HTTP</Tag>,
      },
      {
        title: t('business.k8s.ingress.field.status'),
        dataIndex: 'status',
        width: 110,
        render: (_: unknown, row) => <StatusBadge status={row.status} label={row.status} />,
      },
      {
        title: t('business.k8s.ingress.field.createdAt'),
        dataIndex: 'createdAt',
        width: 170,
        render: (val?: string) => (val ? formatDateTime(val) : '-'),
      },
      {
        title: t('common.action'),
        width: 260,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            <Button type="text" size="small" icon={<IconEye />} onClick={() => void openDetail(row)}>
              {t('common.detail')}
            </Button>
            {canUpdate ? (
              <>
                <Button type="text" size="small" icon={<IconEdit />} onClick={() => void openEditModal(row)}>
                  {t('common.edit')}
                </Button>
                <Button type="text" size="small" icon={<IconSync />} onClick={() => void handleSync(row)}>
                  {t('business.k8s.ingress.sync')}
                </Button>
              </>
            ) : null}
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.ingress.deleteConfirm', { name: row.name })}
                onOk={() => void handleDelete(row)}
              >
                <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, canUpdate, handleDelete, handleSync, openDetail, openEditModal, t],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.k8s.ingress.hero.eyebrow')}
          title={t('operations.k8s.ingress.menu')}
          description={t('business.k8s.ingress.hero.title')}
          metrics={heroMetrics}
        />
        <K8sContextBar
          clusterId={clusterId}
          namespace={namespace}
          onClusterChange={(nextId) => {
            setClusterId(nextId);
            setData([]);
          }}
          onNamespaceChange={setNamespace}
          onNamespacesLoaded={setNamespaces}
          extra={
            canCreate || canUpdate ? (
              <>
                {canCreate ? (
                  <Button type="primary" icon={<IconPlus />} disabled={!clusterId} onClick={openCreateModal}>
                    {t('business.k8s.ingress.create')}
                  </Button>
                ) : null}
                {canUpdate ? (
                  <Button icon={<IconSync />} loading={collecting} disabled={!clusterId} onClick={() => void handleCollect()}>
                    {t('business.k8s.ingress.syncAll')}
                  </Button>
                ) : null}
              </>
            ) : null
          }
        />
        <SearchToolbar
          keyword={name}
          keywordPlaceholder={t('business.k8s.ingress.field.name')}
          onKeywordChange={(value) => setName(value)}
          hasActiveFilters={Boolean(name)}
          onClearAll={() => setName('')}
        />
        <Card className="page-panel system-list__table-card">
          {!clusterId ? <PageEmpty description={t('business.k8s.ingress.selectClusterHint')} /> : null}
          {clusterId && loading ? <PageLoading /> : null}
          {clusterId && error && !loading ? <PageError onRetry={loadData} /> : null}
          {clusterId && !loading && !error && data.length === 0 ? (
            <PageEmpty description={t('business.k8s.ingress.empty')} />
          ) : null}
          {clusterId && !loading && !error && data.length > 0 ? (
            <AppTable className="system-list__table" rowKey="id" columns={columns} data={data} pagination={false} scroll={{ x: 'max-content' }} />
          ) : null}
        </Card>
      </Space>

      <AppDrawer
        visible={Boolean(detailTarget)}
        title={detailTarget ? `${detailTarget.namespace}/${detailTarget.name}` : ''}
        onCancel={() => setDetailTarget(null)}
        size="lg"
        footer={null}
      >
        {detailLoading ? <PageLoading /> : null}
        {detailTarget ? (
          <Space direction="vertical" size={16} className="ops-full-width">
            <Descriptions
              column={2}
              data={[
                { label: t('business.k8s.ingress.field.name'), value: detailTarget.name },
                { label: t('business.k8s.ingress.field.namespace'), value: detailTarget.namespace },
                { label: t('business.k8s.ingress.field.ingressClass'), value: detailTarget.ingressClass || '-' },
                { label: t('business.k8s.ingress.field.status'), value: <StatusBadge status={detailTarget.status} label={detailTarget.status} /> },
                { label: t('business.k8s.ingress.field.loadBalancerIp'), value: detailTarget.loadBalancerIp || '-' },
                { label: t('business.k8s.ingress.field.createdAt'), value: detailTarget.createdAt ? formatDateTime(detailTarget.createdAt) : '-' },
              ]}
            />
            <strong>{t('business.k8s.ingress.detail.rules')}</strong>
            {(detailTarget.rules ?? []).length === 0 ? (
              <PageEmpty description={t('business.k8s.ingress.detail.noRules')} />
            ) : (
              <Space direction="vertical" size={8} className="ops-full-width">
                {(detailTarget.rules ?? []).map((rule, idx) => (
                  <Card key={`${rule.host}-${idx}`} size="small" title={rule.host || '*'}>
                    <Space direction="vertical" size={4} className="ops-full-width">
                      {(rule.paths ?? []).map((p, pIdx) => (
                        <div key={`${p.path}-${pIdx}`}>
                          <Tag color="arcoblue">{p.pathType || 'Prefix'}</Tag>{' '}
                          <code>{p.path}</code> {' -> '} <strong>{`${p.serviceName}:${p.servicePort}`}</strong>
                        </div>
                      ))}
                    </Space>
                  </Card>
                ))}
              </Space>
            )}
            <strong>{t('business.k8s.ingress.detail.tls')}</strong>
            {(detailTarget.tls ?? []).length === 0 ? (
              <PageEmpty description={t('business.k8s.ingress.detail.noTls')} />
            ) : (
              <Space direction="vertical" size={8} className="ops-full-width">
                {(detailTarget.tls ?? []).map((tls, idx) => (
                  <Card key={`${tls.secretName}-${idx}`} size="small">
                    <Space wrap>
                      <Tag color="green">{tls.secretName}</Tag>
                      {(tls.hosts ?? []).map((h) => (
                        <Tag key={h}>{h}</Tag>
                      ))}
                    </Space>
                  </Card>
                ))}
              </Space>
            )}
          </Space>
        ) : null}
      </AppDrawer>

      <AppModal
        visible={editorOpen}
        size="lg"
        footer={null}
        title={editing ? t('business.k8s.ingress.editTitle') : t('business.k8s.ingress.createTitle')}
        onCancel={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item field="namespace" label={t('business.k8s.ingress.field.namespace')} rules={[{ required: true, message: t('common.required') }]}>
            <Select showSearch allowCreate disabled={Boolean(editing)}>
              {namespaces.map((ns) => (
                <Select.Option key={ns.name} value={ns.name}>{ns.name}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item field="name" label={t('business.k8s.ingress.field.name')} rules={[{ required: true, message: t('common.required') }]}>
            <Input disabled={Boolean(editing)} placeholder="web-ingress" />
          </Form.Item>
          <Form.Item field="ingressClass" label={t('business.k8s.ingress.field.ingressClass')}>
            <Input placeholder="nginx" />
          </Form.Item>

          <Divider orientation="left">{t('business.k8s.ingress.detail.rules')}</Divider>
          <Form.List field="rules">
            {(ruleFields, ruleOps) => (
              <Space direction="vertical" size={12} className="ops-full-width">
                {ruleFields.map((ruleField, ruleIdx) => (
                  <Card
                    key={ruleField.key}
                    size="small"
                    title={`${t('business.k8s.ingress.detail.rules')} #${ruleIdx + 1}`}
                    extra={
                      ruleFields.length > 1 ? (
                        <Popconfirm title={t('common.deleteConfirm')} onOk={() => ruleOps.remove(ruleIdx)}>
                          <Button type="text" size="mini" status="danger">
                            {t('common.delete')}
                          </Button>
                        </Popconfirm>
                      ) : null
                    }
                  >
                    <Form.Item
                      field={`${ruleField.field}.host`}
                      label={t('business.k8s.ingress.field.hosts')}
                      rules={[{ required: true, message: t('common.required') }]}
                    >
                      <Input placeholder="app.example.com" />
                    </Form.Item>
                    <Form.List field={`${ruleField.field}.paths`}>
                      {(pathFields, pathOps) => (
                        <Space direction="vertical" size={8} className="ops-full-width">
                          {pathFields.map((pathField, pathIdx) => (
                            <Space key={pathField.key} wrap align="start">
                              <Form.Item
                                field={`${pathField.field}.path`}
                                label={t('business.k8s.ingress.field.path')}
                                rules={[{ required: true, message: t('common.required') }]}
                              >
                                <Input placeholder="/" />
                              </Form.Item>
                              <Form.Item
                                field={`${pathField.field}.pathType`}
                                label={t('business.k8s.ingress.field.pathType')}
                                initialValue="Prefix"
                              >
                                <Select className="ops-select-sm">
                                  <Select.Option value="Prefix">Prefix</Select.Option>
                                  <Select.Option value="Exact">Exact</Select.Option>
                                  <Select.Option value="ImplementationSpecific">ImplementationSpecific</Select.Option>
                                </Select>
                              </Form.Item>
                              <Form.Item
                                field={`${pathField.field}.serviceName`}
                                label={t('business.k8s.ingress.field.serviceName')}
                                rules={[{ required: true, message: t('common.required') }]}
                              >
                                <Input placeholder="web-svc" />
                              </Form.Item>
                              <Form.Item
                                field={`${pathField.field}.servicePort`}
                                label={t('business.k8s.ingress.field.servicePort')}
                                rules={[{ required: true, message: t('common.required') }]}
                              >
                                <Input type="number" placeholder="80" />
                              </Form.Item>
                              {pathFields.length > 1 ? (
                                <Popconfirm title={t('common.deleteConfirm')} onOk={() => pathOps.remove(pathIdx)}>
                                  <Button type="text" size="small" status="danger">
                                    {t('common.delete')}
                                  </Button>
                                </Popconfirm>
                              ) : null}
                            </Space>
                          ))}
                          <Button
                            size="mini"
                            type="dashed"
                            icon={<IconPlus />}
                            onClick={() => pathOps.add({ path: '/', pathType: 'Prefix', serviceName: '', servicePort: 80 })}
                          >
                            {t('business.k8s.ingress.field.path')}
                          </Button>
                        </Space>
                      )}
                    </Form.List>
                  </Card>
                ))}
                <Button
                  size="small"
                  type="dashed"
                  icon={<IconPlus />}
                  onClick={() =>
                    ruleOps.add({
                      host: '',
                      paths: [{ path: '/', pathType: 'Prefix', serviceName: '', servicePort: 80 }],
                    })
                  }
                >
                  {t('business.k8s.ingress.detail.rules')}
                </Button>
              </Space>
            )}
          </Form.List>

          <Divider orientation="left">{t('business.k8s.ingress.detail.tls')}</Divider>
          <Form.List field="tls">
            {(tlsFields, tlsOps) => (
              <Space direction="vertical" size={8} className="ops-full-width">
                {tlsFields.map((tlsField, tlsIdx) => (
                  <Space key={tlsField.key} wrap align="start">
                    <Form.Item field={`${tlsField.field}.secretName`} label={t('business.k8s.ingress.field.tlsSecret')}>
                      <Input placeholder="web-tls-secret" />
                    </Form.Item>
                    <Form.Item field={`${tlsField.field}.hosts`} label={t('business.k8s.ingress.field.tlsHosts')}>
                      <Input placeholder="app.example.com" />
                    </Form.Item>
                    <Popconfirm title={t('common.deleteConfirm')} onOk={() => tlsOps.remove(tlsIdx)}>
                      <Button type="text" size="small" status="danger">
                        {t('common.delete')}
                      </Button>
                    </Popconfirm>
                  </Space>
                ))}
                <Button size="small" type="dashed" icon={<IconPlus />} onClick={() => tlsOps.add({ secretName: '', hosts: '' })}>
                  {t('business.k8s.ingress.detail.tls')}
                </Button>
              </Space>
            )}
          </Form.List>

          <Space className="ops-mt-md">
            <Button onClick={() => { setEditorOpen(false); setEditing(null); }}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleSave()}>
              {editing ? t('common.save') : t('common.create')}
            </Button>
          </Space>
        </Form>
      </AppModal>
    </PageContainer>
  );
}
