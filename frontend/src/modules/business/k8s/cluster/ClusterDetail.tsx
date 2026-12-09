import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  Checkbox,
  Descriptions,
  Form,
  Input,
  Message,
  Popconfirm,
  Progress,
  Select,
  Space,
  Tabs,
  Tag,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { TFunction } from 'i18next';
import { IconDelete, IconEdit, IconLeft, IconPlus, IconSync } from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
} from '../../../../components';
import BusinessPageHeader from '../../shared/BusinessPageHeader';
import BusinessDetailError from '../../shared/BusinessDetailError';
import { isMissingDetail } from '../../shared/detailRequestError';
import MetricCardGrid from '../../shared/MetricCardGrid';
import StatusBadge from '../../shared/StatusBadge';
import { useOpsContext } from '../../shared/opsContextStore';
import FormSection from '../../../../components/patterns/feedback/FormSection';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import {
  createK8sConfigMap,
  createK8sNamespace,
  createK8sSecret,
  deleteK8sConfigMap,
  deleteK8sNamespace,
  deleteK8sSecret,
  getK8sClusterDetail,
  getK8sClusterNodes,
  getK8sConfigMapDetail,
  getK8sConfigMaps,
  getK8sNamespaces,
  getK8sSecretDetail,
  getK8sSecrets,
  syncK8sCluster,
  updateK8sConfigMap,
  updateK8sSecret,
  type K8sClusterRow,
  type K8sConfigMapRow,
  type K8sNamespaceRow,
  type K8sNodeRow,
  type K8sSecretRow,
} from '../api';
import HelmPanel from '../helm/HelmPanel';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';

const FormItem = Form.Item;

// Explicit, conservative action allow-list groups for namespaces the cluster
// detail page can create. Each category maps to the binding actions the
// backend RBAC layer checks for the matching resource writes.
const NAMESPACE_ACTION_GROUPS: Record<string, string[]> = {
  configmap: ['configmap:create', 'configmap:delete'],
  secret: ['secret:create', 'secret:delete'],
  service: ['service:create', 'service:update', 'service:delete'],
  ingress: ['ingress:create', 'ingress:update', 'ingress:delete'],
  pvc: ['pvc:create', 'pvc:delete'],
  workload: ['workload:scale', 'workload:restart'],
  release: ['release:create'],
};

function parseKeyValue(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  text.split('\n').forEach((line) => {
    const idx = line.indexOf('=');
    if (idx > 0) {
      result[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  });
  return result;
}

async function fetchClusterDetail(
  clusterId: number,
  setDetail: (value: K8sClusterRow | null) => void,
  setLoading: (value: boolean) => void,
  setError: (value: unknown) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!Number.isSafeInteger(clusterId) || clusterId <= 0 || signal?.aborted) {
    return false;
  }
  setLoading(true);
  setError(null);
  try {
    const result = await getK8sClusterDetail(clusterId, signal);
    if (signal?.aborted) return false;
    setDetail(result);
    return true;
  } catch (requestError) {
    if (!signal?.aborted) {
      setError(requestError);
      setDetail(null);
    }
    return false;
  } finally {
    if (!signal?.aborted) setLoading(false);
  }
}

async function fetchClusterCollection<T>(
  clusterId: number,
  request: () => Promise<{ items: T[]; continueToken?: string }>,
  setItems: (value: T[]) => void,
  setLoading: (value: boolean) => void,
  setError: (value: unknown) => void,
  setToken?: (value: string) => void,
): Promise<void> {
  if (!clusterId) {
    return;
  }
  setLoading(true);
  setError(null);
  try {
    const result = await request();
    setItems(result.items);
    // A scope switch restarts the provider cursor from page one.
    setToken?.(result.continueToken || '');
  } catch (requestError) {
    setError(requestError);
    setItems([]);
    setToken?.('');
  } finally {
    setLoading(false);
  }
}

function buildNodeColumns(t: TFunction): ColumnProps<K8sNodeRow>[] {
  return [
    { title: t('business.k8s.cluster.node.name'), dataIndex: 'name', width: 200 },
    {
      title: t('business.k8s.cluster.node.status'),
      dataIndex: 'status',
      width: 110,
      render: (_: unknown, row) => (
        <Tag color={row.status === 'ready' ? 'green' : 'orange'}>
          {t(`business.k8s.cluster.node.status.${row.status}`)}
        </Tag>
      ),
    },
    { title: t('business.k8s.cluster.node.ip'), dataIndex: 'internalIp', width: 150 },
    { title: t('business.k8s.cluster.node.os'), dataIndex: 'os', width: 180 },
    { title: t('business.k8s.cluster.node.kubelet'), dataIndex: 'kubeletVersion', width: 130 },
    { title: t('business.k8s.cluster.node.cpu'), dataIndex: 'cpuCapacity', width: 100 },
    { title: t('business.k8s.cluster.node.memory'), dataIndex: 'memoryCapacity', width: 120 },
    { title: t('business.k8s.cluster.node.pods'), dataIndex: 'allocatablePods', width: 100 },
  ];
}

function buildNamespaceColumns(options: {
  t: TFunction;
  canManage: boolean;
  clusterId: number;
  load: () => Promise<void>;
}): ColumnProps<K8sNamespaceRow>[] {
  const { t, canManage, clusterId, load } = options;
  const columns: ColumnProps<K8sNamespaceRow>[] = [
    { title: t('business.k8s.namespace.name'), dataIndex: 'name', width: 240 },
    {
      title: t('business.k8s.namespace.status'),
      dataIndex: 'status',
      width: 140,
      render: (_: unknown, row) => (
        <Tag color={row.status === 'Active' ? 'green' : 'gray'}>{row.status}</Tag>
      ),
    },
    { title: t('business.k8s.namespace.createdAt'), dataIndex: 'creationTimestamp', width: 200 },
  ];
  if (canManage) {
    columns.push({
      title: t('common.action'),
      width: 100,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Popconfirm
          title={t('business.k8s.namespace.deleteConfirm', { name: row.name })}
          onOk={async () => {
            await deleteK8sNamespace(clusterId, row.name);
            Message.success(t('common.deleteSuccess'));
            await load();
          }}
        >
          <Button type="text" size="small" status="danger" icon={<IconDelete />}>
            {t('common.delete')}
          </Button>
        </Popconfirm>
      ),
    });
  }
  return columns;
}

function formatKeyValue(data: Record<string, string>): string {
  return Object.entries(data)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

function buildConfigMapColumns(options: {
  t: TFunction;
  canManage: boolean;
  clusterId: number;
  load: () => Promise<void>;
  onEdit: (row: K8sConfigMapRow) => void;
}): ColumnProps<K8sConfigMapRow>[] {
  const { t, canManage, clusterId, load, onEdit } = options;
  const columns: ColumnProps<K8sConfigMapRow>[] = [
    { title: t('business.k8s.configmap.name'), dataIndex: 'name', width: 240 },
    { title: t('business.k8s.configmap.namespace'), dataIndex: 'namespace', width: 160 },
    { title: t('business.k8s.configmap.keyCount'), dataIndex: 'keyCount', width: 100 },
  ];
  if (canManage) {
    columns.push({
      title: t('common.action'),
      width: 170,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          <Button type="text" size="small" icon={<IconEdit />} onClick={() => onEdit(row)}>
            {t('common.edit')}
          </Button>
          <Popconfirm
            title={t('business.k8s.configmap.deleteConfirm', { name: row.name })}
            onOk={async () => {
              await deleteK8sConfigMap(clusterId, row.namespace, row.name);
              Message.success(t('common.deleteSuccess'));
              await load();
            }}
          >
            <Button type="text" size="small" status="danger" icon={<IconDelete />}>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    });
  }
  return columns;
}

function buildSecretColumns(options: {
  t: TFunction;
  canManage: boolean;
  clusterId: number;
  load: () => Promise<void>;
  onEdit: (row: K8sSecretRow) => void;
}): ColumnProps<K8sSecretRow>[] {
  const { t, canManage, clusterId, load, onEdit } = options;
  const columns: ColumnProps<K8sSecretRow>[] = [
    { title: t('business.k8s.secret.name'), dataIndex: 'name', width: 240 },
    { title: t('business.k8s.secret.namespace'), dataIndex: 'namespace', width: 160 },
    { title: t('business.k8s.secret.type'), dataIndex: 'type', width: 140 },
    { title: t('business.k8s.secret.keyCount'), dataIndex: 'keyCount', width: 100 },
  ];
  if (canManage) {
    columns.push({
      title: t('common.action'),
      width: 170,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          <Button type="text" size="small" icon={<IconEdit />} onClick={() => onEdit(row)}>
            {t('common.edit')}
          </Button>
          <Popconfirm
            title={t('business.k8s.secret.deleteConfirm', { name: row.name })}
            onOk={async () => {
              await deleteK8sSecret(clusterId, row.namespace, row.name);
              Message.success(t('common.deleteSuccess'));
              await load();
            }}
          >
            <Button type="text" size="small" status="danger" icon={<IconDelete />}>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    });
  }
  return columns;
}

interface ClusterResourceTabProps<T> {
  readonly loading: boolean;
  readonly error: unknown;
  readonly errorText: string;
  readonly onRetry: () => void | Promise<void>;
  readonly emptyText: string;
  readonly data: T[];
  readonly columns: ColumnProps<T>[];
  readonly rowKey: string | ((record: T) => string);
  readonly canManage?: boolean;
  readonly createLabel?: string;
  readonly onCreate?: () => void;
  // Provider cursor state: a non-empty token means pages remain, even when a
  // visibility filter leaves the current page empty.
  readonly hasMore?: boolean;
  readonly loadingMore?: boolean;
  readonly onLoadMore?: () => void | Promise<void>;
}

const RESOURCE_PAGE_SIZE = 100;

function ClusterResourceTab<T>({
  loading,
  error,
  errorText,
  onRetry,
  emptyText,
  data,
  columns,
  rowKey,
  canManage,
  createLabel,
  onCreate,
  hasMore,
  loadingMore,
  onLoadMore,
}: ClusterResourceTabProps<T>) {
  const { t } = useTranslation();
  const loadMoreButton = onLoadMore ? (
    <Button
      size="small"
      loading={loadingMore}
      onClick={() => void onLoadMore()}
    >
      {t('business.k8s.cluster.loadMore')}
    </Button>
  ) : null;
  return (
    <>
      {canManage ? (
        <Space className="ops-mb-sm">
          <Button type="primary" size="small" icon={<IconPlus />} onClick={onCreate}>
            {createLabel}
          </Button>
        </Space>
      ) : null}
      {loading ? <PageLoading /> : null}
      {error && !loading ? (
        <PageError description={errorText} onRetry={onRetry} />
      ) : null}
      {!loading && !error && data.length === 0 && !hasMore ? (
        <PageEmpty description={emptyText} />
      ) : null}
      {!loading && !error && data.length === 0 && hasMore ? (
        <Space direction="vertical" size={12} className="ops-full-width">
          <PageEmpty description={emptyText} />
          <div className="ops-flex-center">{loadMoreButton}</div>
        </Space>
      ) : null}
      {!loading && !error && data.length > 0 ? (
        <>
          <AppTable className="system-list__table" rowKey={rowKey} columns={columns} data={data} pagination={false} scroll={{ x: 'max-content' }} />
          {hasMore ? (
            <div className="ops-flex-center ops-mt-sm">{loadMoreButton}</div>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function ClusterHeroCard({
  detail,
  onNavigateResource,
}: Readonly<{
  detail: K8sClusterRow;
  onNavigateResource: (path: string) => void;
}>) {
  const { t } = useTranslation();
  const nodeReadyPct = detail.totalNodes > 0 ? Math.round((detail.readyNodes / detail.totalNodes) * 100) : 0;
  const podRunPct = detail.totalPods > 0 ? Math.round((detail.runningPods / detail.totalPods) * 100) : 0;

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <MetricCardGrid
        columns={4}
        items={[
          {
            key: 'status',
            label: t('business.k8s.cluster.field.status'),
            value: (
              <StatusBadge
                status={detail.status}
                label={t(`business.k8s.cluster.status.${detail.status}`)}
              />
            ),
            hint: detail.apiServer || '-',
          },
          {
            key: 'nodes',
            label: t('business.k8s.cluster.hero.nodes'),
            value: `${detail.readyNodes}/${detail.totalNodes}`,
            hint: <Progress percent={nodeReadyPct} size="small" showText={false} />,
          },
          {
            key: 'pods',
            label: t('business.k8s.cluster.field.pods'),
            value: `${detail.runningPods}/${detail.totalPods}`,
            hint: <Progress percent={podRunPct} size="small" showText={false} />,
          },
          {
            key: 'capacity',
            label: `${t('business.k8s.cluster.field.cpu')} / ${t('business.k8s.cluster.field.memory')}`,
            value: `${detail.cpuCapacity} C / ${Number(detail.memoryCapacity.toFixed(1))} GB`,
            hint: detail.version || '-',
          },
        ]}
      />
      <Card className="page-panel" size="small">
        <Space wrap size={8}>
          <Button size="small" onClick={() => onNavigateResource('/business/k8s/workload')}>
            {t('operations.k8s.workload.menu')}
          </Button>
          <Button size="small" onClick={() => onNavigateResource('/business/k8s/service')}>
            {t('operations.k8s.service.menu')}
          </Button>
          <Button size="small" onClick={() => onNavigateResource('/business/k8s/ingress')}>
            {t('operations.k8s.ingress.menu')}
          </Button>
          <Button size="small" onClick={() => onNavigateResource('/business/k8s/storage')}>
            {t('operations.k8s.storage.menu')}
          </Button>
          <Button size="small" onClick={() => onNavigateResource('/business/k8s/release')}>
            {t('operations.k8s.release.menu')}
          </Button>
          <Button size="small" onClick={() => onNavigateResource('/business/k8s/backup')}>
            {t('operations.k8s.backup.menu')}
          </Button>
          <Button size="small" onClick={() => onNavigateResource('/business/observability/monitoring')}>
            {t('operations.observability.monitoring.menu')}
          </Button>
        </Space>
      </Card>
    </Space>
  );
}

function ClusterSummaryCard({ detail }: Readonly<{ detail: K8sClusterRow }>) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel">
      <FormSection title={t('business.k8s.cluster.summaryTitle')}>
        <Descriptions
          column={2}
          data={[
            { label: t('business.k8s.cluster.field.code'), value: detail.code },
            { label: t('business.k8s.cluster.field.name'), value: detail.name },
            {
              label: t('business.k8s.cluster.field.environment'),
              value: t(`business.k8s.cluster.environment.${detail.environment}`),
            },
            { label: t('business.k8s.cluster.field.businessScope'), value: detail.businessScopeName || '-' },
            { label: t('business.k8s.cluster.field.apiServer'), value: detail.apiServer || '-' },
            { label: t('business.k8s.cluster.field.version'), value: detail.version || '-' },
            { label: t('business.k8s.cluster.field.lastSyncedAt'), value: detail.lastSyncedAt ? formatDateTime(detail.lastSyncedAt) : '-' },
            { label: t('business.k8s.cluster.field.remark'), value: detail.remark || '-' },
          ]}
        />
      </FormSection>
    </Card>
  );
}

type ArcoFormInstance = ReturnType<typeof Form.useForm>[0];

function renderMaskedSecretKeys(keys: string[]) {
  if (keys.length === 0) {
    return <Typography.Text type="secondary">-</Typography.Text>;
  }
  return keys.map((key) => (
    <Tag key={key} color="gray">{`${key}: ••••••`}</Tag>
  ));
}

function ClusterNamespaceModal({
  visible,
  detail,
  form,
  submitting,
  onClose,
  onSubmit,
}: Readonly<{
  visible: boolean;
  detail: K8sClusterRow;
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
      title={t('business.k8s.namespace.createTitle')}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <FormItem label={t('business.k8s.namespace.ownership')}>
          {detail.businessScopeId && detail.environment ? (
            <Space size={8} wrap>
              <Tag color="arcoblue">{detail.businessScopeName || '-'}</Tag>
              <Tag>{t(`business.k8s.cluster.environment.${detail.environment}`)}</Tag>
            </Space>
          ) : (
            <Typography.Text type="warning">{t('business.k8s.namespace.ownershipMissing')}</Typography.Text>
          )}
        </FormItem>
        <FormItem field="name" label={t('business.k8s.namespace.name')} rules={[{ required: true, message: t('common.required') }]}>
          <Input placeholder={t('business.k8s.namespace.namePlaceholder')} />
        </FormItem>
        <FormItem
          field="allowedActions"
          label={t('business.k8s.namespace.allowedActions')}
          extra={t('business.k8s.namespace.allowedActionsHint')}
          rules={[{ required: true, type: 'array', message: t('business.k8s.namespace.allowedActionsRequired') }]}
        >
          <Checkbox.Group
            options={[
              { label: t('business.k8s.namespace.action.configmap'), value: 'configmap' },
              { label: t('business.k8s.namespace.action.secret'), value: 'secret' },
              { label: t('business.k8s.namespace.action.service'), value: 'service' },
              { label: t('business.k8s.namespace.action.workload'), value: 'workload' },
            ]}
          />
        </FormItem>
        <Space>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="primary" loading={submitting} onClick={onSubmit}>
            {t('common.create')}
          </Button>
        </Space>
      </Form>
    </AppModal>
  );
}

function ClusterConfigMapModal({
  visible,
  editing,
  namespaces,
  form,
  submitting,
  onClose,
  onSubmit,
}: Readonly<{
  visible: boolean;
  editing: boolean;
  namespaces: K8sNamespaceRow[];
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
      title={editing ? t('business.k8s.configmap.editTitle') : t('business.k8s.configmap.createTitle')}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <FormItem field="namespace" label={t('business.k8s.configmap.namespace')} rules={[{ required: true, message: t('common.required') }]}>
          <Select showSearch allowCreate disabled={editing} placeholder={t('business.k8s.configmap.namespacePlaceholder')}>
            {namespaces.map((ns) => (
              <Select.Option key={ns.name} value={ns.name}>{ns.name}</Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem field="name" label={t('business.k8s.configmap.name')} rules={[{ required: true, message: t('common.required') }]}>
          <Input disabled={editing} placeholder={t('business.k8s.configmap.namePlaceholder')} />
        </FormItem>
        <FormItem field="data" label={t('business.k8s.configmap.data')} extra={t('business.k8s.configmap.dataHint')}>
          <Input.TextArea autoSize={{ minRows: 4, maxRows: 10 }} placeholder={t('business.k8s.configmap.dataPlaceholder')} />
        </FormItem>
        <Space>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="primary" loading={submitting} onClick={onSubmit}>
            {editing ? t('common.save') : t('common.create')}
          </Button>
        </Space>
      </Form>
    </AppModal>
  );
}

function ClusterSecretModal({
  visible,
  editingSecret,
  namespaces,
  form,
  submitting,
  onClose,
  onSubmit,
}: Readonly<{
  visible: boolean;
  editingSecret: { keys: string[] } | null;
  namespaces: K8sNamespaceRow[];
  form: ArcoFormInstance;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}>) {
  const { t } = useTranslation();
  const isEditing = Boolean(editingSecret);
  return (
    <AppModal
      visible={visible}
      footer={null}
      title={isEditing ? t('business.k8s.secret.editTitle') : t('business.k8s.secret.createTitle')}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <FormItem field="namespace" label={t('business.k8s.secret.namespace')} rules={[{ required: true, message: t('common.required') }]}>
          <Select showSearch allowCreate disabled={isEditing} placeholder={t('business.k8s.secret.namespacePlaceholder')}>
            {namespaces.map((ns) => (
              <Select.Option key={ns.name} value={ns.name}>{ns.name}</Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem field="name" label={t('business.k8s.secret.name')} rules={[{ required: true, message: t('common.required') }]}>
          <Input disabled={isEditing} placeholder={t('business.k8s.secret.namePlaceholder')} />
        </FormItem>
        <FormItem field="type" label={t('business.k8s.secret.type')} initialValue="Opaque">
          <Select disabled={isEditing}>
            {['Opaque', 'kubernetes.io/tls', 'kubernetes.io/dockerconfigjson'].map((item) => (
              <Select.Option key={item} value={item}>{item}</Select.Option>
            ))}
          </Select>
        </FormItem>
        {editingSecret ? (
          <FormItem label={t('business.k8s.secret.maskedKeys')}>
            <Space wrap size={6}>
              {renderMaskedSecretKeys(editingSecret.keys)}
            </Space>
          </FormItem>
        ) : null}
        <FormItem
          field="data"
          label={t('business.k8s.secret.data')}
          extra={isEditing ? t('business.k8s.secret.editMaskedHint') : t('business.k8s.secret.dataHint')}
        >
          <Input.TextArea autoSize={{ minRows: 4, maxRows: 10 }} placeholder={t('business.k8s.secret.dataPlaceholder')} />
        </FormItem>
        <Space>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="primary" loading={submitting} onClick={onSubmit}>
            {isEditing ? t('common.save') : t('common.create')}
          </Button>
        </Space>
      </Form>
    </AppModal>
  );
}

export default function ClusterDetail() {
  const { id } = useParams<{ id: string }>();
  return <ClusterDetailView key={id} clusterId={Number(id)} />;
}

function ClusterDetailView({ clusterId }: Readonly<{ clusterId: number }>) {
  const navigate = useNavigate();
  const { updateContext } = useOpsContext();
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [detail, setDetail] = useState<K8sClusterRow | null>(null);
  const validId = Number.isSafeInteger(clusterId) && clusterId > 0;
  const [loading, setLoading] = useState(validId);
  const [error, setError] = useState<unknown>(null);
  const [nodes, setNodes] = useState<K8sNodeRow[]>([]);
  const [nodesLoading, setNodesLoading] = useState(true);
  const [nodesError, setNodesError] = useState<unknown>(null);
  const [namespaces, setNamespaces] = useState<K8sNamespaceRow[]>([]);
  const [namespacesLoading, setNamespacesLoading] = useState(true);
  const [namespacesError, setNamespacesError] = useState<unknown>(null);
  const [configMaps, setConfigMaps] = useState<K8sConfigMapRow[]>([]);
  const [configMapsLoading, setConfigMapsLoading] = useState(true);
  const [configMapsError, setConfigMapsError] = useState<unknown>(null);
  const [configMapsToken, setConfigMapsToken] = useState('');
  const [configMapsLoadingMore, setConfigMapsLoadingMore] = useState(false);
  const [secrets, setSecrets] = useState<K8sSecretRow[]>([]);
  const [secretsLoading, setSecretsLoading] = useState(true);
  const [secretsError, setSecretsError] = useState<unknown>(null);
  const [secretsToken, setSecretsToken] = useState('');
  const [secretsLoadingMore, setSecretsLoadingMore] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [namespaceVisible, setNamespaceVisible] = useState(false);
  const [configMapVisible, setConfigMapVisible] = useState(false);
  const [editingConfigMap, setEditingConfigMap] = useState<{ namespace: string; name: string; resourceVersion?: string } | null>(null);
  const [secretVisible, setSecretVisible] = useState(false);
  const [editingSecret, setEditingSecret] = useState<{ namespace: string; name: string; type: string; keys: string[]; resourceVersion?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [namespaceForm] = Form.useForm();
  const [configMapForm] = Form.useForm();
  const [secretForm] = Form.useForm();

  const canManage = hasPerm('business:k8s:cluster:update');
  const canViewList = hasPerm('business:k8s:cluster:list');

  const loadDetail = useCallback(
    (signal?: AbortSignal) => fetchClusterDetail(clusterId, setDetail, setLoading, setError, signal),
    [clusterId],
  );

  const loadNodes = useCallback(
    () => fetchClusterCollection(clusterId, () => getK8sClusterNodes(clusterId), setNodes, setNodesLoading, setNodesError),
    [clusterId],
  );

  const loadNamespaces = useCallback(
    () => fetchClusterCollection(clusterId, () => getK8sNamespaces(clusterId, true), setNamespaces, setNamespacesLoading, setNamespacesError),
    [clusterId],
  );

  const loadConfigMaps = useCallback(
    () => fetchClusterCollection(clusterId, () => getK8sConfigMaps(clusterId, undefined, RESOURCE_PAGE_SIZE), setConfigMaps, setConfigMapsLoading, setConfigMapsError, setConfigMapsToken),
    [clusterId],
  );

  const loadMoreConfigMaps = useCallback(async () => {
    if (!clusterId || !configMapsToken || configMapsLoadingMore) return;
    setConfigMapsLoadingMore(true);
    try {
      const result = await getK8sConfigMaps(clusterId, undefined, RESOURCE_PAGE_SIZE, configMapsToken);
      const known = new Set(configMaps.map((item) => `${item.namespace}/${item.name}`));
      setConfigMaps((current) => current.concat(result.items.filter((item) => !known.has(`${item.namespace}/${item.name}`))));
      setConfigMapsToken(result.continueToken || '');
    } catch {
      Message.error(t('business.k8s.cluster.loadMoreFailed'));
    } finally {
      setConfigMapsLoadingMore(false);
    }
  }, [clusterId, configMaps, configMapsLoadingMore, configMapsToken, t]);

  const loadSecrets = useCallback(
    () => fetchClusterCollection(clusterId, () => getK8sSecrets(clusterId, undefined, RESOURCE_PAGE_SIZE), setSecrets, setSecretsLoading, setSecretsError, setSecretsToken),
    [clusterId],
  );

  const loadMoreSecrets = useCallback(async () => {
    if (!clusterId || !secretsToken || secretsLoadingMore) return;
    setSecretsLoadingMore(true);
    try {
      const result = await getK8sSecrets(clusterId, undefined, RESOURCE_PAGE_SIZE, secretsToken);
      const known = new Set(secrets.map((item) => `${item.namespace}/${item.name}`));
      setSecrets((current) => current.concat(result.items.filter((item) => !known.has(`${item.namespace}/${item.name}`))));
      setSecretsToken(result.continueToken || '');
    } catch {
      Message.error(t('business.k8s.cluster.loadMoreFailed'));
    } finally {
      setSecretsLoadingMore(false);
    }
  }, [clusterId, secrets, secretsLoadingMore, secretsToken, t]);

  const loadPage = useCallback(async (signal?: AbortSignal) => {
    if (await loadDetail(signal) && !signal?.aborted) {
      void loadNodes();
      void loadNamespaces();
      void loadConfigMaps();
      void loadSecrets();
    }
  }, [loadConfigMaps, loadDetail, loadNamespaces, loadNodes, loadSecrets]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => void loadPage(controller.signal));
    return () => controller.abort();
  }, [loadPage]);

  const handleSync = useCallback(async () => {
    if (!clusterId) return;
    setSyncing(true);
    try {
      await syncK8sCluster(clusterId);
      Message.success(t('business.k8s.cluster.syncSuccess'));
      await loadDetail();
    } catch {
      Message.error(t('business.k8s.cluster.syncFailed'));
    } finally {
      setSyncing(false);
    }
  }, [clusterId, loadDetail, t]);

  const handleCreateNamespace = useCallback(async () => {
    if (!clusterId || !detail) {
      return;
    }
    if (!detail.businessScopeId || !detail.environment) {
      Message.error(t('business.k8s.namespace.ownershipMissing'));
      return;
    }
    setSubmitting(true);
    try {
      const values = await namespaceForm.validate();
      const allowedActions = (values.allowedActions as string[] ?? []).reduce<string[]>(
        (acc, key: string) => acc.concat(NAMESPACE_ACTION_GROUPS[key] ?? []),
        [],
      );
      await createK8sNamespace(clusterId, {
        name: values.name,
        businessScopeId: detail.businessScopeId,
        environment: detail.environment,
        allowedActions,
        labels: values.labels,
      });
      Message.success(t('common.createSuccess'));
      setNamespaceVisible(false);
      namespaceForm.resetFields();
      await loadNamespaces();
    } finally {
      setSubmitting(false);
    }
  }, [clusterId, detail, loadNamespaces, namespaceForm, t]);

  const openEditConfigMap = useCallback(async (row: K8sConfigMapRow) => {
    try {
      const detailResp = await getK8sConfigMapDetail(clusterId, row.namespace, row.name);
      setEditingConfigMap({
        namespace: detailResp.namespace || row.namespace,
        name: detailResp.name || row.name,
        resourceVersion: detailResp.resourceVersion,
      });
      configMapForm.setFieldsValue({
        namespace: detailResp.namespace || row.namespace,
        name: detailResp.name || row.name,
        data: formatKeyValue(detailResp.data || {}),
      });
      setConfigMapVisible(true);
    } catch {
      Message.error(t('common.loadFailed'));
    }
  }, [clusterId, configMapForm, t]);

  const openEditSecret = useCallback(async (row: K8sSecretRow) => {
    try {
      const detailResp = await getK8sSecretDetail(clusterId, row.namespace, row.name);
      setEditingSecret({
        namespace: detailResp.namespace || row.namespace,
        name: detailResp.name || row.name,
        type: detailResp.type || row.type,
        keys: detailResp.keys ?? [],
        resourceVersion: detailResp.resourceVersion,
      });
      secretForm.setFieldsValue({
        namespace: detailResp.namespace || row.namespace,
        name: detailResp.name || row.name,
        type: detailResp.type || row.type || 'Opaque',
        data: '',
      });
      setSecretVisible(true);
    } catch {
      Message.error(t('common.loadFailed'));
    }
  }, [clusterId, secretForm, t]);

  const handleSaveConfigMap = useCallback(async () => {
    setSubmitting(true);
    try {
      const values = await configMapForm.validate();
      const parsedData = parseKeyValue(values.data || '');
      if (editingConfigMap) {
        await updateK8sConfigMap(clusterId, editingConfigMap.namespace, editingConfigMap.name, {
          data: parsedData,
          resourceVersion: editingConfigMap.resourceVersion,
        });
        Message.success(t('common.updateSuccess'));
      } else {
        await createK8sConfigMap(clusterId, values.namespace, {
          name: values.name,
          data: parsedData,
        });
        Message.success(t('common.createSuccess'));
      }
      setConfigMapVisible(false);
      setEditingConfigMap(null);
      configMapForm.resetFields();
      await loadConfigMaps();
    } finally {
      setSubmitting(false);
    }
  }, [clusterId, configMapForm, editingConfigMap, loadConfigMaps, t]);

  const handleSaveSecret = useCallback(async () => {
    setSubmitting(true);
    try {
      const values = await secretForm.validate();
      const parsedData = parseKeyValue(values.data || '');
      if (editingSecret) {
        await updateK8sSecret(clusterId, editingSecret.namespace, editingSecret.name, {
          type: values.type || editingSecret.type || 'Opaque',
          data: parsedData,
          resourceVersion: editingSecret.resourceVersion,
        });
        Message.success(t('common.updateSuccess'));
      } else {
        await createK8sSecret(clusterId, values.namespace, {
          name: values.name,
          type: values.type || 'Opaque',
          data: parsedData,
        });
        Message.success(t('common.createSuccess'));
      }
      setSecretVisible(false);
      setEditingSecret(null);
      secretForm.resetFields();
      await loadSecrets();
    } finally {
      setSubmitting(false);
    }
  }, [clusterId, editingSecret, loadSecrets, secretForm, t]);

  const nodeColumns = useMemo<ColumnProps<K8sNodeRow>[]>(
    () => buildNodeColumns(t),
    [t],
  );

  const namespaceColumns = useMemo<ColumnProps<K8sNamespaceRow>[]>(
    () => buildNamespaceColumns({ t, canManage, clusterId, load: loadNamespaces }),
    [canManage, clusterId, loadNamespaces, t],
  );

  const configMapColumns = useMemo<ColumnProps<K8sConfigMapRow>[]>(
    () => buildConfigMapColumns({ t, canManage, clusterId, load: loadConfigMaps, onEdit: (row) => void openEditConfigMap(row) }),
    [canManage, clusterId, loadConfigMaps, openEditConfigMap, t],
  );

  const secretColumns = useMemo<ColumnProps<K8sSecretRow>[]>(
    () => buildSecretColumns({ t, canManage, clusterId, load: loadSecrets, onEdit: (row) => void openEditSecret(row) }),
    [canManage, clusterId, loadSecrets, openEditSecret, t],
  );

  if (loading) {
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  }

  if (error || !detail) {
    return (
      <PageContainer>
        <BusinessDetailError
          error={error}
          missing={!validId || isMissingDetail(error, 'k8s.cluster.not_found')}
          listPath={canViewList ? '/business/k8s/cluster' : '/system/profile'}
          listLabel={t(canViewList ? 'common.back' : 'system.profile.title')}
          onRetry={() => void loadPage()}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <BusinessPageHeader
        title={detail.name}
        subtitle={t('business.k8s.cluster.detail')}
        extra={
          <Space>
            <Button icon={<IconSync />} loading={syncing} onClick={() => void handleSync()}>
              {t('business.k8s.cluster.sync')}
            </Button>
            <Button icon={<IconLeft />} onClick={() => navigate('/business/k8s/cluster')}>
              {t('common.back')}
            </Button>
          </Space>
        }
      />
      <Space direction="vertical" size={16} className="system-page-template">
        <ClusterHeroCard
          detail={detail}
          onNavigateResource={(path) => {
            updateContext({ clusterId: detail.id });
            navigate(path);
          }}
        />
        <ClusterSummaryCard detail={detail} />
        <Card className="page-panel">
          <Tabs defaultActiveTab="nodes">
            <Tabs.TabPane key="nodes" title={t('business.k8s.cluster.nodesTab')}>
              <ClusterResourceTab
                loading={nodesLoading}
                error={nodesError}
                errorText={t('business.k8s.cluster.nodesLoadFailed')}
                onRetry={loadNodes}
                emptyText={t('business.k8s.cluster.nodesEmpty')}
                data={nodes}
                columns={nodeColumns}
                rowKey="name"
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="namespaces" title={t('business.k8s.cluster.namespacesTab')}>
              <ClusterResourceTab
                loading={namespacesLoading}
                error={namespacesError}
                errorText={t('business.k8s.cluster.namespacesLoadFailed')}
                onRetry={loadNamespaces}
                emptyText={t('business.k8s.cluster.namespacesEmpty')}
                data={namespaces}
                columns={namespaceColumns}
                rowKey="name"
                canManage={canManage}
                createLabel={t('business.k8s.namespace.create')}
                onCreate={() => setNamespaceVisible(true)}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="configmaps" title={t('business.k8s.cluster.configmapsTab')}>
              <ClusterResourceTab
                loading={configMapsLoading}
                error={configMapsError}
                errorText={t('business.k8s.configmap.loadFailed')}
                onRetry={loadConfigMaps}
                emptyText={t('business.k8s.configmap.empty')}
                data={configMaps}
                columns={configMapColumns}
                rowKey={(record) => `${record.namespace}/${record.name}`}
                canManage={canManage}
                createLabel={t('business.k8s.configmap.create')}
                onCreate={() => {
                  setEditingConfigMap(null);
                  configMapForm.resetFields();
                  setConfigMapVisible(true);
                }}
                hasMore={Boolean(configMapsToken)}
                loadingMore={configMapsLoadingMore}
                onLoadMore={loadMoreConfigMaps}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="secrets" title={t('business.k8s.cluster.secretsTab')}>
              <ClusterResourceTab
                loading={secretsLoading}
                error={secretsError}
                errorText={t('business.k8s.secret.loadFailed')}
                onRetry={loadSecrets}
                emptyText={t('business.k8s.secret.empty')}
                data={secrets}
                columns={secretColumns}
                rowKey={(record) => `${record.namespace}/${record.name}`}
                canManage={canManage}
                createLabel={t('business.k8s.secret.create')}
                onCreate={() => {
                  setEditingSecret(null);
                  secretForm.resetFields();
                  setSecretVisible(true);
                }}
                hasMore={Boolean(secretsToken)}
                loadingMore={secretsLoadingMore}
                onLoadMore={loadMoreSecrets}
              />
            </Tabs.TabPane>
            <Tabs.TabPane key="helm" title={t('business.k8s.helm.tabTitle')}>
              <HelmPanel clusterId={clusterId} canManage={canManage} />
            </Tabs.TabPane>
          </Tabs>
        </Card>
      </Space>

      <ClusterNamespaceModal
        visible={namespaceVisible}
        detail={detail}
        form={namespaceForm}
        submitting={submitting}
        onClose={() => setNamespaceVisible(false)}
        onSubmit={() => void handleCreateNamespace()}
      />

      <ClusterConfigMapModal
        visible={configMapVisible}
        editing={Boolean(editingConfigMap)}
        namespaces={namespaces}
        form={configMapForm}
        submitting={submitting}
        onClose={() => {
          setConfigMapVisible(false);
          setEditingConfigMap(null);
        }}
        onSubmit={() => void handleSaveConfigMap()}
      />

      <ClusterSecretModal
        visible={secretVisible}
        editingSecret={editingSecret}
        namespaces={namespaces}
        form={secretForm}
        submitting={submitting}
        onClose={() => {
          setSecretVisible(false);
          setEditingSecret(null);
        }}
        onSubmit={() => void handleSaveSecret()}
      />
    </PageContainer>
  );
}
