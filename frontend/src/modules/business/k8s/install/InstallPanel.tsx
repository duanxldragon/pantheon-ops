import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Form,
  Input,
  Message,
  Popconfirm,
  Progress,
  Select,
  Space,
  Steps,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconEye, IconPlus, IconRefresh } from '@arco-design/web-react/icon';
import { AppDrawer, AppModal, AppTable, PageEmpty, PageLoading } from '../../../../components';
import CodeEditor from '../../../../components/operational/CodeEditor';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import '../../shared/ops-shared.css';
import {
  DEFAULT_K8S_FEATURE_STATES,
  k8sFeatureStatusColor,
  loadK8sFeatureStates,
  type K8sFeatureState,
} from '../featureStatus';
import {
  cancelK8sInstall,
  createK8sInstall,
  getK8sInstallList,
  getK8sInstallLogs,
  retryK8sInstall,
  type K8sInstallLogsResp,
  type K8sInstallRow,
} from '../api';

export interface InstallPanelProps {
  readonly canManage?: boolean;
}

function installStatusColor(status: string): string {
  const lower = status.toLowerCase();
  if (lower === 'completed' || lower === 'success') return 'green';
  if (lower === 'running' || lower === 'pending') return 'arcoblue';
  if (lower === 'failed') return 'red';
  return 'gray';
}

function mapStepStatus(status: string): 'finish' | 'process' | 'error' | 'wait' {
  const lower = status.toLowerCase();
  if (lower === 'completed' || lower === 'success') return 'finish';
  if (lower === 'running') return 'process';
  if (lower === 'failed') return 'error';
  return 'wait';
}

function splitNodes(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function InstallPanel({ canManage = false }: InstallPanelProps) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canReadGovernance = hasPerm('business:module-governance:view');
  const [featureStates, setFeatureStates] = useState<K8sFeatureState[]>(DEFAULT_K8S_FEATURE_STATES);
  const [items, setItems] = useState<K8sInstallRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [createVisible, setCreateVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [logTarget, setLogTarget] = useState<K8sInstallRow | null>(null);
  const [logData, setLogData] = useState<K8sInstallLogsResp | null>(null);
  const [logLoading, setLogLoading] = useState(false);
  const [form] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getK8sInstallList({ page: 1, pageSize: 50 });
      setItems(res.items ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(async () => {
      const states = await loadK8sFeatureStates(canReadGovernance);
      if (!cancelled) {
        setFeatureStates(states);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [canReadGovernance]);

  const remoteInstallStatus =
    featureStates.find((item) => item.key === 'remoteInstall')?.status ?? 'available';
  const remoteInstallAvailable = remoteInstallStatus === 'available';

  const loadLogs = useCallback(async (row: K8sInstallRow) => {
    setLogTarget(row);
    setLogLoading(true);
    try {
      const res = await getK8sInstallLogs(row.id);
      setLogData(res);
    } catch {
      setLogData(null);
      Message.error(t('common.loadFailed'));
    } finally {
      setLogLoading(false);
    }
  }, [t]);

  const handleCreate = useCallback(async () => {
    setSubmitting(true);
    try {
      const values = await form.validate();
      await createK8sInstall({
        name: values.name,
        k8sVersion: values.k8sVersion,
        installMode: values.installMode || 'kubeadm',
        masterNodes: splitNodes(values.masterNodes || ''),
        workerNodes: splitNodes(values.workerNodes || ''),
        podCidr: values.podCidr || '10.244.0.0/16', // NOSONAR typescript:S1313 - standard Kubernetes default pod CIDR
        serviceCidr: values.serviceCidr || '10.96.0.0/12', // NOSONAR typescript:S1313 - standard Kubernetes default service CIDR
      });
      Message.success(t('common.createSuccess'));
      setCreateVisible(false);
      form.resetFields();
      await loadData();
    } catch {
      Message.error(t('common.createFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [form, loadData, t]);

  const columns = useMemo<ColumnProps<K8sInstallRow>[]>(
    () => [
      { title: t('business.k8s.install.field.name'), dataIndex: 'name', width: 180 },
      { title: t('business.k8s.install.field.version'), dataIndex: 'k8sVersion', width: 120 },
      { title: t('business.k8s.install.field.mode'), dataIndex: 'installMode', width: 120 },
      {
        title: t('business.k8s.install.field.status'),
        dataIndex: 'status',
        width: 120,
        render: (_: unknown, row) => <Tag color={installStatusColor(row.status)}>{row.status}</Tag>,
      },
      {
        title: t('business.k8s.install.field.progress'),
        dataIndex: 'progress',
        width: 160,
        render: (val: number) => <Progress percent={val || 0} size="small" />,
      },
      {
        title: t('business.k8s.install.field.createdAt'),
        dataIndex: 'createdAt',
        width: 170,
        render: (val?: string) => (val ? formatDateTime(val) : '-'),
      },
      {
        title: t('common.action'),
        width: 220,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            <Button type="text" size="small" icon={<IconEye />} onClick={() => void loadLogs(row)}>
              {t('business.k8s.install.viewLogs')}
            </Button>
            {canManage && row.status.toLowerCase() === 'failed' ? (
              <Button
                type="text"
                size="small"
                icon={<IconRefresh />}
                onClick={async () => {
                  await retryK8sInstall(row.id);
                  Message.success(t('business.k8s.install.retrySuccess'));
                  await loadData();
                }}
              >
                {t('common.retry')}
              </Button>
            ) : null}
            {canManage && ['pending', 'running'].includes(row.status.toLowerCase()) ? (
              <Popconfirm
                title={t('business.k8s.install.cancelConfirm')}
                onOk={async () => {
                  await cancelK8sInstall(row.id);
                  Message.success(t('business.k8s.install.cancelSuccess'));
                  await loadData();
                }}
              >
                <Button type="text" size="small" status="danger">
                  {t('common.cancel')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canManage, loadData, loadLogs, t],
  );

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space>
        <Button icon={<IconRefresh />} loading={loading} onClick={() => void loadData()}>
          {t('common.refresh')}
        </Button>
        {canManage ? (
          <Button
            type="primary"
            icon={<IconPlus />}
            disabled={!remoteInstallAvailable}
            onClick={() => setCreateVisible(true)}
          >
            {t('business.k8s.install.create')}
          </Button>
        ) : null}
      </Space>
      <Space wrap size={8}>
        <span className="ops-text-caption">{t('business.k8s.feature.title')}</span>
        {featureStates.map((item) => (
          <Tag key={item.key} color={k8sFeatureStatusColor(item.status)}>
            {t(`business.k8s.feature.${item.key}`)}: {t(`business.k8s.feature.status.${item.status}`)}
          </Tag>
        ))}
      </Space>

      {loading ? <PageLoading /> : null}
      {!loading && items.length === 0 ? <PageEmpty description={t('business.k8s.install.empty')} /> : null}
      {!loading && items.length > 0 ? (
        <AppTable rowKey="id" columns={columns} data={items} pagination={false} scroll={{ x: 'max-content' }} />
      ) : null}

      <AppModal
        visible={createVisible}
        footer={null}
        title={t('business.k8s.install.createTitle')}
        onCancel={() => setCreateVisible(false)}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            installMode: 'kubeadm',
            k8sVersion: '1.29.0',
            podCidr: '10.244.0.0/16', // NOSONAR typescript:S1313 - standard Kubernetes default pod CIDR
            serviceCidr: '10.96.0.0/12', // NOSONAR typescript:S1313 - standard Kubernetes default service CIDR
          }}
        >
          <Form.Item field="name" label={t('business.k8s.install.field.name')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="prod-k8s-01" />
          </Form.Item>
          <Form.Item field="k8sVersion" label={t('business.k8s.install.field.version')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="1.29.0" />
          </Form.Item>
          <Form.Item field="installMode" label={t('business.k8s.install.field.mode')}>
            <Select>
              <Select.Option value="kubeadm">kubeadm</Select.Option>
              <Select.Option value="k3s">k3s</Select.Option>
              <Select.Option value="rke2">RKE2</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item field="masterNodes" label={t('business.k8s.install.field.masterNodes')} rules={[{ required: true, message: t('common.required') }]}>
            <Input placeholder="10.0.0.10, 10.0.0.11" />
          </Form.Item>
          <Form.Item field="workerNodes" label={t('business.k8s.install.field.workerNodes')}>
            <Input placeholder="10.0.0.20, 10.0.0.21" />
          </Form.Item>
          <Form.Item field="podCidr" label="Pod CIDR">
            <Input />
          </Form.Item>
          <Form.Item field="serviceCidr" label="Service CIDR">
            <Input />
          </Form.Item>
          <Space>
            <Button onClick={() => setCreateVisible(false)}>{t('common.cancel')}</Button>
            <Button type="primary" loading={submitting} onClick={() => void handleCreate()}>
              {t('common.create')}
            </Button>
          </Space>
        </Form>
      </AppModal>

      <AppDrawer
        visible={Boolean(logTarget)}
        title={t('business.k8s.install.logsTitle', { name: logTarget?.name ?? '' })}
        onCancel={() => setLogTarget(null)}
        size="xl"
        footer={null}
      >
        {logLoading ? <PageLoading /> : null}
        {!logLoading && logData ? (
          <Space direction="vertical" size={16} className="ops-full-width">
            <div className="ops-flex-between">
              <Tag color={installStatusColor(logData.status)}>{logData.status}</Tag>
              <Button size="small" icon={<IconRefresh />} onClick={() => logTarget && void loadLogs(logTarget)}>
                {t('common.refresh')}
              </Button>
            </div>
            {logData.steps && logData.steps.length > 0 ? (
              <Steps direction="vertical" size="small">
                {logData.steps.map((step) => (
                  <Steps.Step
                    key={step.name}
                    title={step.name}
                    description={step.message}
                    status={mapStepStatus(step.status)}
                  />
                ))}
              </Steps>
            ) : null}
            <CodeEditor
              language="text"
              readOnly
              value={logData.logs || logData.message || ''}
              height={320}
              showCopy
              ariaLabel={t('business.k8s.install.viewLogs')}
            />
          </Space>
        ) : null}
      </AppDrawer>
    </Space>
  );
}
