import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Form,
  Input,
  Message,
  Popconfirm,
  Space,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconDelete, IconEye, IconPlus, IconSync, IconUndo, IconUpload } from '@arco-design/web-react/icon';
import { AppDrawer, AppModal, AppTable, PageEmpty, PageLoading } from '../../../../components';
import CodeEditor from '../../../../components/operational/CodeEditor';
import { formatDateTime } from '../../../../core/format/dateTime';
import '../../shared/ops-shared.css';
import {
  dryRunK8sHelmRelease,
  getK8sHelmReleaseHistory,
  getK8sHelmReleases,
  installK8sHelmRelease,
  rollbackK8sHelmRelease,
  syncK8sHelmReleases,
  uninstallK8sHelmRelease,
  upgradeK8sHelmReleaseById,
  type K8sHelmDryRunResp,
  type K8sHelmReleaseRow,
  type K8sHelmRevisionRow,
} from '../api';

export interface HelmPanelProps {
  readonly clusterId: number | undefined;
  readonly namespace?: string;
  readonly canManage?: boolean;
}

function helmStatusColor(status: string): string {
  const lower = status.toLowerCase();
  if (lower === 'deployed') return 'green';
  if (lower.includes('fail')) return 'red';
  if (lower.includes('pending')) return 'orange';
  return 'gray';
}

export default function HelmPanel({ clusterId, namespace, canManage = false }: HelmPanelProps) {
  const { t } = useTranslation();
  const [items, setItems] = useState<K8sHelmReleaseRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [installVisible, setInstallVisible] = useState(false);
  const [upgradeTarget, setUpgradeTarget] = useState<K8sHelmReleaseRow | null>(null);
  const [historyTarget, setHistoryTarget] = useState<K8sHelmReleaseRow | null>(null);
  const [revisions, setRevisions] = useState<K8sHelmRevisionRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<K8sHelmDryRunResp | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [installValuesYaml, setInstallValuesYaml] = useState('');
  const [upgradeValuesYaml, setUpgradeValuesYaml] = useState('');
  const [installForm] = Form.useForm();
  const [upgradeForm] = Form.useForm();

  const loadData = useCallback(async () => {
    if (!clusterId) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const res = await getK8sHelmReleases({ clusterId, namespace: namespace || undefined });
      setItems(res.items ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [clusterId, namespace]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handleSync = useCallback(async () => {
    if (!clusterId) return;
    setSyncing(true);
    try {
      await syncK8sHelmReleases(clusterId, namespace || undefined);
      Message.success(t('business.k8s.helm.syncSuccess'));
      await loadData();
    } catch {
      Message.error(t('business.k8s.helm.syncFailed'));
    } finally {
      setSyncing(false);
    }
  }, [clusterId, loadData, namespace, t]);

  const handleDryRun = useCallback(async () => {
    if (!clusterId) return;
    setSubmitting(true);
    try {
      const values = await installForm.validate();
      const result = await dryRunK8sHelmRelease({
        clusterId,
        namespace: values.namespace,
        name: values.name,
        chartName: values.chartName,
        chartVersion: values.chartVersion || undefined,
        repoUrl: values.repoUrl || undefined,
        values: installValuesYaml.trim() || undefined,
      });
      setDryRunResult(result);
      Message.success(t('business.k8s.helm.dryRunSuccess'));
    } catch {
      Message.error(t('business.k8s.helm.dryRunFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [clusterId, installForm, installValuesYaml, t]);

  const handleInstall = useCallback(async () => {
    if (!clusterId) return;
    setSubmitting(true);
    try {
      const values = await installForm.validate();
      await installK8sHelmRelease({
        clusterId,
        namespace: values.namespace,
        name: values.name,
        chartName: values.chartName,
        chartVersion: values.chartVersion || undefined,
        repoUrl: values.repoUrl || undefined,
        values: installValuesYaml.trim() || undefined,
      });
      Message.success(t('business.k8s.helm.installSuccess'));
      setInstallVisible(false);
      setDryRunResult(null);
      setInstallValuesYaml('');
      installForm.resetFields();
      await loadData();
    } catch {
      Message.error(t('business.k8s.helm.installFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [clusterId, installForm, installValuesYaml, loadData, t]);

  const handleUpgrade = useCallback(async () => {
    if (!upgradeTarget) return;
    setSubmitting(true);
    try {
      const values = await upgradeForm.validate();
      await upgradeK8sHelmReleaseById(upgradeTarget.id, {
        chartVersion: values.chartVersion || undefined,
        values: upgradeValuesYaml.trim() || undefined,
      });
      Message.success(t('business.k8s.helm.upgradeSuccess'));
      setUpgradeTarget(null);
      await loadData();
    } catch {
      Message.error(t('business.k8s.helm.upgradeFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [loadData, t, upgradeForm, upgradeTarget, upgradeValuesYaml]);

  const openHistory = useCallback(async (row: K8sHelmReleaseRow) => {
    setHistoryTarget(row);
    setHistoryLoading(true);
    try {
      const res = await getK8sHelmReleaseHistory(row.id);
      setRevisions(res.items ?? []);
    } catch {
      setRevisions([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const handleRollback = useCallback(async (releaseId: number, revision: number) => {
    try {
      await rollbackK8sHelmRelease(releaseId, revision);
      Message.success(t('business.k8s.helm.rollbackSuccess'));
      setHistoryTarget(null);
      await loadData();
    } catch {
      Message.error(t('business.k8s.helm.rollbackFailed'));
    }
  }, [loadData, t]);

  const handleUninstall = useCallback(async (id: number) => {
    try {
      await uninstallK8sHelmRelease(id);
      Message.success(t('business.k8s.helm.uninstallSuccess'));
      await loadData();
    } catch {
      Message.error(t('business.k8s.helm.uninstallFailed'));
    }
  }, [loadData, t]);

  const columns = useMemo<ColumnProps<K8sHelmReleaseRow>[]>(
    () => [
      { title: t('business.k8s.helm.field.name'), dataIndex: 'name', width: 180 },
      { title: t('business.k8s.helm.field.namespace'), dataIndex: 'namespace', width: 140 },
      { title: t('business.k8s.helm.field.chart'), dataIndex: 'chartName', width: 180 },
      { title: t('business.k8s.helm.field.version'), dataIndex: 'chartVersion', width: 110 },
      { title: t('business.k8s.helm.field.revision'), dataIndex: 'revision', width: 90 },
      {
        title: t('business.k8s.helm.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (_: unknown, row) => <Tag color={helmStatusColor(row.status)}>{row.status}</Tag>,
      },
      {
        title: t('business.k8s.helm.field.updatedAt'),
        dataIndex: 'updatedAt',
        width: 170,
        render: (val?: string) => (val ? formatDateTime(val) : '-'),
      },
      {
        title: t('common.action'),
        width: 260,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            <Button type="text" size="small" icon={<IconEye />} onClick={() => void openHistory(row)}>
              {t('business.k8s.helm.history')}
            </Button>
            {canManage ? (
              <>
                <Button
                  type="text"
                  size="small"
                  icon={<IconUpload />}
                  onClick={() => {
                    setUpgradeTarget(row);
                    setUpgradeValuesYaml(row.values ?? '');
                    upgradeForm.setFieldsValue({ chartVersion: row.chartVersion });
                  }}
                >
                  {t('business.k8s.helm.upgrade')}
                </Button>
                <Popconfirm
                  title={t('business.k8s.helm.uninstallConfirm', { name: row.name })}
                  onOk={() => void handleUninstall(row.id)}
                >
                  <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                    {t('business.k8s.helm.uninstall')}
                  </Button>
                </Popconfirm>
              </>
            ) : null}
          </Space>
        ),
      },
    ],
    [canManage, handleUninstall, openHistory, t, upgradeForm],
  );

  const historyColumns = useMemo<ColumnProps<K8sHelmRevisionRow>[]>(
    () => [
      { title: t('business.k8s.helm.field.revision'), dataIndex: 'revision', width: 90 },
      {
        title: t('business.k8s.helm.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (_: unknown, row) => <Tag color={helmStatusColor(row.status)}>{row.status}</Tag>,
      },
      { title: t('business.k8s.helm.field.chart'), dataIndex: 'chart', width: 160 },
      { title: t('business.k8s.helm.field.description'), dataIndex: 'description' },
      {
        title: t('common.action'),
        width: 120,
        render: (_: unknown, row) =>
          canManage && historyTarget ? (
            <Popconfirm
              title={t('business.k8s.helm.rollbackConfirm', { revision: row.revision })}
              onOk={() => void handleRollback(historyTarget.id, row.revision)}
            >
              <Button type="text" size="small" icon={<IconUndo />}>
                {t('business.k8s.helm.rollback')}
              </Button>
            </Popconfirm>
          ) : null,
      },
    ],
    [canManage, handleRollback, historyTarget, t],
  );

  if (!clusterId) {
    return <PageEmpty description={t('business.k8s.workload.selectClusterHint')} />;
  }

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space>
        <Button icon={<IconSync />} loading={syncing} onClick={() => void handleSync()}>
          {t('business.k8s.helm.syncCluster')}
        </Button>
        {canManage ? (
          <Button
            type="primary"
            icon={<IconPlus />}
            onClick={() => {
              installForm.setFieldsValue({ namespace: namespace || 'default' });
              setDryRunResult(null);
              setInstallVisible(true);
            }}
          >
            {t('business.k8s.helm.install')}
          </Button>
        ) : null}
      </Space>

      {loading ? <PageLoading /> : null}
      {!loading && items.length === 0 ? <PageEmpty description={t('business.k8s.helm.empty')} /> : null}
      {!loading && items.length > 0 ? (
        <AppTable rowKey="id" columns={columns} data={items} pagination={false} scroll={{ x: 'max-content' }} />
      ) : null}

      <AppModal
        visible={installVisible}
        footer={null}
        title={t('business.k8s.helm.installTitle')}
        onCancel={() => setInstallVisible(false)}
        size="lg"
      >
        <Form form={installForm} layout="vertical">
          <Form.Item field="name" label={t('business.k8s.helm.field.name')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder={t('business.k8s.helm.field.namePlaceholder')} />
          </Form.Item>
          <Form.Item field="namespace" label={t('business.k8s.helm.field.namespace')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="default" />
          </Form.Item>
          <Form.Item field="chartName" label={t('business.k8s.helm.field.chart')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="bitnami/nginx" />
          </Form.Item>
          <Form.Item field="chartVersion" label={t('business.k8s.helm.field.version')}>
            <Input placeholder="15.0.0" />
          </Form.Item>
          <Form.Item field="repoUrl" label={t('business.k8s.helm.field.repoUrl')}>
            <Input placeholder="https://charts.bitnami.com/bitnami" />
          </Form.Item>
          <Form.Item label={t('business.k8s.helm.field.values')}>
            <CodeEditor
              language="yaml"
              value={installValuesYaml}
              onChange={setInstallValuesYaml}
              height={200}
              validate
              ariaLabel={t('business.k8s.helm.field.values')}
            />
          </Form.Item>
          {dryRunResult ? (
            <Alert
              type="info"
              title={t('business.k8s.helm.dryRunPreview')}
              content={
                <CodeEditor
                  language="yaml"
                  readOnly
                  value={dryRunResult.manifest || dryRunResult.notes || ''}
                  height={180}
                  showCopy
                />
              }
              className="ops-mb-sm"
            />
          ) : null}
          <Space>
            <Button onClick={() => setInstallVisible(false)}>{t('common.cancel')}</Button>
            <Button loading={submitting} onClick={() => void handleDryRun()}>
              {t('business.k8s.helm.dryRun')}
            </Button>
            <Button type="primary" loading={submitting} onClick={() => void handleInstall()}>
              {t('business.k8s.helm.install')}
            </Button>
          </Space>
        </Form>
      </AppModal>

      <AppModal
        visible={Boolean(upgradeTarget)}
        footer={null}
        title={t('business.k8s.helm.upgradeTitle', { name: upgradeTarget?.name ?? '' })}
        onCancel={() => setUpgradeTarget(null)}
        size="lg"
      >
        <Form form={upgradeForm} layout="vertical">
          <Form.Item field="chartVersion" label={t('business.k8s.helm.field.version')}>
            <Input />
          </Form.Item>
          <Form.Item label={t('business.k8s.helm.field.values')}>
            <CodeEditor
              language="yaml"
              value={upgradeValuesYaml}
              onChange={setUpgradeValuesYaml}
              height={240}
              validate
              ariaLabel={t('business.k8s.helm.field.values')}
            />
          </Form.Item>
          <Space>
            <Button onClick={() => setUpgradeTarget(null)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleUpgrade()}>
              {t('business.k8s.helm.upgrade')}
            </Button>
          </Space>
        </Form>
      </AppModal>

      <AppDrawer
        visible={Boolean(historyTarget)}
        title={t('business.k8s.helm.historyTitle', { name: historyTarget?.name ?? '' })}
        onCancel={() => setHistoryTarget(null)}
        size="lg"
        footer={null}
      >
        {historyLoading ? <PageLoading /> : null}
        {!historyLoading && revisions.length === 0 ? <PageEmpty description={t('business.k8s.helm.historyEmpty')} /> : null}
        {!historyLoading && revisions.length > 0 ? (
          <AppTable rowKey="revision" columns={historyColumns} data={revisions} pagination={false} />
        ) : null}
      </AppDrawer>
    </Space>
  );
}
