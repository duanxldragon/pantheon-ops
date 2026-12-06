import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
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
import { IconDelete, IconPlus, IconSync } from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
} from '../../../../components';
import { usePermission } from '../../../../hooks/usePermission';
import { useOpsContext } from '../../shared/opsContextStore';
import {
  createK8sPVC,
  deleteK8sPV,
  deleteK8sPVC,
  getK8sPVCList,
  getK8sPVList,
  getK8sStorageClassList,
  syncK8sPVCs,
  syncK8sPVs,
  syncK8sStorageClasses,
  type K8sNamespaceRow,
  type K8sPVCRow,
  type K8sPVRow,
  type K8sStorageClassRow,
} from '../api';
import K8sContextBar from '../components/K8sContextBar';
import '../../../../assets/list-page.css';

type StorageTab = 'pv' | 'pvc' | 'storageclass';

export default function StorageList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const { context: opsContext } = useOpsContext();
  const [clusterId, setClusterId] = useState<number | undefined>(() => opsContext.clusterId);
  const [namespace, setNamespace] = useState<string>(() => opsContext.namespace ?? '');
  const [namespaces, setNamespaces] = useState<K8sNamespaceRow[]>([]);
  const [tab, setTab] = useState<StorageTab>('pvc');
  const [keyword, setKeyword] = useState('');
  const [pvData, setPvData] = useState<K8sPVRow[]>([]);
  const [pvcData, setPvcData] = useState<K8sPVCRow[]>([]);
  const [scData, setScData] = useState<K8sStorageClassRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [pvcModalVisible, setPvcModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pvcForm] = Form.useForm();

  const canUpdate = hasPerm('business:k8s:storage:update');
  const canDelete = hasPerm('business:k8s:storage:delete');

  const loadData = useCallback(async () => {
    if (!clusterId) {
      setPvData([]);
      setPvcData([]);
      setScData([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [pvResult, pvcResult, scResult] = await Promise.all([
        getK8sPVList({ clusterId }),
        getK8sPVCList({ clusterId, namespace: namespace || undefined }),
        getK8sStorageClassList({ clusterId }),
      ]);
      setPvData(pvResult.items ?? []);
      setPvcData(pvcResult.items ?? []);
      setScData(scResult.items ?? []);
    } catch (requestError) {
      setError(requestError);
      setPvData([]);
      setPvcData([]);
      setScData([]);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [clusterId, namespace, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const heroMetrics = useMemo(
    () => [
      { key: 'pv', label: 'PV', value: pvData.length },
      { key: 'pvc', label: 'PVC', value: pvcData.length },
      { key: 'sc', label: 'StorageClass', value: scData.length },
    ],
    [pvData.length, pvcData.length, scData.length],
  );

  const handleSync = useCallback(
    async (target: StorageTab) => {
      if (!clusterId) return;
      try {
        if (target === 'pv') await syncK8sPVs(clusterId);
        else if (target === 'pvc') await syncK8sPVCs(clusterId);
        else await syncK8sStorageClasses(clusterId);
        Message.success(t('business.k8s.storage.syncSuccess'));
        await loadData();
      } catch {
        Message.error(t('business.k8s.storage.syncFailed'));
      }
    },
    [clusterId, loadData, t],
  );

  const handleCreatePVC = useCallback(async () => {
    if (!clusterId) return;
    setSubmitting(true);
    try {
      const values = await pvcForm.validate();
      await createK8sPVC({
        clusterId,
        namespace: values.namespace,
        name: values.name,
        storageClass: values.storageClass || undefined,
        requestStorage: values.requestStorage,
        accessModes: Array.isArray(values.accessModes) ? values.accessModes : ['ReadWriteOnce'],
        volumeMode: values.volumeMode || 'Filesystem',
      });
      Message.success(t('common.createSuccess'));
      setPvcModalVisible(false);
      pvcForm.resetFields();
      await loadData();
    } catch {
      Message.error(t('common.createFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [clusterId, loadData, pvcForm, t]);

  const handleDeletePV = useCallback(
    async (row: K8sPVRow) => {
      try {
        await deleteK8sPV(row.id);
        Message.success(t('business.k8s.storage.deleteSuccess'));
        await loadData();
      } catch {
        Message.error(t('business.k8s.storage.deleteFailed'));
      }
    },
    [loadData, t],
  );

  const handleDeletePVC = useCallback(
    async (row: K8sPVCRow) => {
      try {
        await deleteK8sPVC(row.id);
        Message.success(t('business.k8s.storage.deleteSuccess'));
        await loadData();
      } catch {
        Message.error(t('business.k8s.storage.deleteFailed'));
      }
    },
    [loadData, t],
  );

  const pvColumns = useMemo<ColumnProps<K8sPVRow>[]>(
    () => [
      { title: t('business.k8s.storage.pv.field.name'), dataIndex: 'name', width: 200 },
      { title: t('business.k8s.storage.pv.field.capacity'), dataIndex: 'capacity', width: 120 },
      { title: t('business.k8s.storage.pv.field.storageClass'), dataIndex: 'storageClass', width: 140 },
      {
        title: t('business.k8s.storage.pv.field.accessModes'),
        dataIndex: 'accessModes',
        render: (_: unknown, row) => (
          <Space size={4}>
            {(row.accessModes || []).map((m) => <Tag key={m} color="gray">{m}</Tag>)}
          </Space>
        ),
      },
      { title: t('business.k8s.storage.pv.field.reclaimPolicy'), dataIndex: 'reclaimPolicy', width: 130 },
      {
        title: t('business.k8s.storage.pv.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (_: unknown, row) => (
          <Tag color={row.status === 'Bound' ? 'green' : 'gray'}>{row.status}</Tag>
        ),
      },
      {
        title: t('common.action'),
        width: 140,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.storage.pv.deleteConfirm', { name: row.name })}
                onOk={() => void handleDeletePV(row)}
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
    [canDelete, handleDeletePV, t],
  );

  const pvcColumns = useMemo<ColumnProps<K8sPVCRow>[]>(
    () => [
      { title: t('business.k8s.storage.pvc.field.name'), dataIndex: 'name', width: 200 },
      { title: t('business.k8s.storage.pvc.field.namespace'), dataIndex: 'namespace', width: 160 },
      { title: t('business.k8s.storage.pvc.field.pvName'), dataIndex: 'pvName', width: 160 },
      { title: t('business.k8s.storage.pvc.field.requestStorage'), dataIndex: 'requestStorage', width: 130 },
      { title: t('business.k8s.storage.pvc.field.storageClass'), dataIndex: 'storageClass', width: 140 },
      {
        title: t('business.k8s.storage.pvc.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (_: unknown, row) => (
          <Tag color={row.status === 'Bound' ? 'green' : 'gray'}>{row.status}</Tag>
        ),
      },
      {
        title: t('common.action'),
        width: 140,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canDelete ? (
              <Popconfirm
                title={t('business.k8s.storage.pvc.deleteConfirm', { name: row.name })}
                onOk={() => void handleDeletePVC(row)}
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
    [canDelete, handleDeletePVC, t],
  );

  const scColumns = useMemo<ColumnProps<K8sStorageClassRow>[]>(
    () => [
      { title: t('business.k8s.storage.sc.field.name'), dataIndex: 'name', width: 200 },
      { title: t('business.k8s.storage.sc.field.provisioner'), dataIndex: 'provisioner', width: 200 },
      { title: t('business.k8s.storage.sc.field.reclaimPolicy'), dataIndex: 'reclaimPolicy', width: 140 },
      { title: t('business.k8s.storage.sc.field.volumeBindingMode'), dataIndex: 'volumeBindingMode', width: 180 },
      {
        title: t('business.k8s.storage.sc.field.allowVolumeExpansion'),
        dataIndex: 'allowVolumeExpansion',
        width: 160,
        render: (_: unknown, row) => (
          <Tag color={row.allowVolumeExpansion ? 'green' : 'gray'}>
            {row.allowVolumeExpansion ? t('common.yes') : t('common.no')}
          </Tag>
        ),
      },
      {
        title: t('business.k8s.storage.sc.field.isDefault'),
        dataIndex: 'isDefault',
        width: 100,
        render: (_: unknown, row) => (
          <Tag color={row.isDefault ? 'blue' : undefined}>
            {row.isDefault ? t('common.yes') : t('common.no')}
          </Tag>
        ),
      },
    ],
    [t],
  );

  const qLower = keyword.trim().toLowerCase();
  const filteredPv = useMemo(
    () => (qLower ? pvData.filter((r) => r.name.toLowerCase().includes(qLower)) : pvData),
    [pvData, qLower],
  );
  const filteredPvc = useMemo(
    () => (qLower ? pvcData.filter((r) => `${r.namespace}/${r.name}`.toLowerCase().includes(qLower)) : pvcData),
    [pvcData, qLower],
  );
  const filteredSc = useMemo(
    () => (qLower ? scData.filter((r) => r.name.toLowerCase().includes(qLower)) : scData),
    [scData, qLower],
  );

  const tabContent = useMemo(() => {
    if (!clusterId) return <PageEmpty description={t('business.k8s.storage.selectClusterHint')} />;
    if (loading) return <PageLoading />;
    if (error && !loading) return <PageError onRetry={loadData} />;

    if (tab === 'pv') {
      if (filteredPv.length === 0) return <PageEmpty description={t('business.k8s.storage.pv.empty')} />;
      return <AppTable className="system-list__table" rowKey="id" columns={pvColumns} data={filteredPv} pagination={false} scroll={{ x: 'max-content' }} />;
    }
    if (tab === 'pvc') {
      if (filteredPvc.length === 0) return <PageEmpty description={t('business.k8s.storage.pvc.empty')} />;
      return <AppTable className="system-list__table" rowKey="id" columns={pvcColumns} data={filteredPvc} pagination={false} scroll={{ x: 'max-content' }} />;
    }
    if (filteredSc.length === 0) return <PageEmpty description={t('business.k8s.storage.sc.empty')} />;
    return <AppTable className="system-list__table" rowKey="id" columns={scColumns} data={filteredSc} pagination={false} scroll={{ x: 'max-content' }} />;
  }, [clusterId, loading, error, tab, filteredPv, filteredPvc, filteredSc, pvColumns, pvcColumns, scColumns, loadData, t]);

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.k8s.storage.hero.eyebrow')}
          title={t('operations.k8s.storage.menu')}
          description={t('business.k8s.storage.hero.title')}
          metrics={heroMetrics}
        />
        <K8sContextBar
          clusterId={clusterId}
          namespace={namespace}
          showNamespace={tab === 'pvc'}
          onClusterChange={(value) => {
            setClusterId(value);
            setPvData([]);
            setPvcData([]);
            setScData([]);
          }}
          onNamespaceChange={setNamespace}
          onNamespacesLoaded={setNamespaces}
          extra={
            <>
              <Button icon={<IconSync />} onClick={() => void handleSync(tab)} disabled={!clusterId || loading}>
                {t('business.k8s.storage.sync')}
              </Button>
              {canUpdate ? (
                <Button
                  type="primary"
                  icon={<IconPlus />}
                  disabled={!clusterId}
                  onClick={() => {
                    pvcForm.setFieldsValue({
                      namespace: namespace || namespaces[0]?.name || 'default',
                      storageClass: scData.find((item) => item.isDefault)?.name || scData[0]?.name || '',
                      requestStorage: '10Gi',
                      accessModes: ['ReadWriteOnce'],
                      volumeMode: 'Filesystem',
                    });
                    setPvcModalVisible(true);
                  }}
                >
                  {t('business.k8s.storage.pvc.create')}
                </Button>
              ) : null}
            </>
          }
        />
        <SearchToolbar
          keyword={keyword}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={setKeyword}
          hasActiveFilters={Boolean(keyword)}
          onClearAll={() => setKeyword('')}
        />
        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={tab} onChange={(key) => setTab(key as StorageTab)}>
            <Tabs.TabPane key="pvc" title={`PVC (${pvcData.length})`} />
            <Tabs.TabPane key="pv" title={`PV (${pvData.length})`} />
            <Tabs.TabPane key="storageclass" title={`StorageClass (${scData.length})`} />
          </Tabs>
          <div style={{ marginTop: 16 }}>{tabContent}</div>
        </Card>
      </Space>

      <AppModal
        visible={pvcModalVisible}
        footer={null}
        title={t('business.k8s.storage.pvc.createTitle')}
        onCancel={() => setPvcModalVisible(false)}
      >
        <Form form={pvcForm} layout="vertical">
          <Form.Item field="namespace" label={t('business.k8s.storage.pvc.field.namespace')} rules={[{ required: true, message: t('common.required') }]}>
            <Select showSearch allowCreate>
              {namespaces.map((ns) => (
                <Select.Option key={ns.name} value={ns.name}>{ns.name}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item field="name" label={t('business.k8s.storage.pvc.field.name')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="data-pvc" />
          </Form.Item>
          <Form.Item field="storageClass" label={t('business.k8s.storage.pvc.field.storageClass')}>
            <Select allowClear showSearch allowCreate>
              {scData.map((sc) => (
                <Select.Option key={sc.name} value={sc.name}>{sc.name}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item field="requestStorage" label={t('business.k8s.storage.pvc.field.requestStorage')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="10Gi" />
          </Form.Item>
          <Form.Item field="accessModes" label={t('business.k8s.storage.pv.field.accessModes')} rules={[{ required: true, message: t('common.required') }]}>
            <Select mode="multiple">
              <Select.Option value="ReadWriteOnce">ReadWriteOnce</Select.Option>
              <Select.Option value="ReadOnlyMany">ReadOnlyMany</Select.Option>
              <Select.Option value="ReadWriteMany">ReadWriteMany</Select.Option>
            </Select>
          </Form.Item>
          <Space>
            <Button onClick={() => setPvcModalVisible(false)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleCreatePVC()}>
              {t('common.create')}
            </Button>
          </Space>
        </Form>
      </AppModal>
    </PageContainer>
  );
}
