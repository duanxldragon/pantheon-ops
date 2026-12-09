import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  Form,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  IconDelete,
  IconEdit,
  IconEye,
  IconHistory,
  IconPlus,
  IconRefresh,
  IconSync,
  IconUndo,
} from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  SystemRowActions,
  TABLE_ACTION_COLUMN_WIDTH,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import ArgoCDAppDetailDrawer from './ArgoCDAppDetailDrawer';
import {
  addArgoCDRepository,
  addArgoCDServer,
  createArgoCDApplication,
  deleteArgoCDApplication,
  deleteArgoCDRepository,
  deleteArgoCDServer,
  getArgoCDApplicationList,
  getArgoCDRepositoryList,
  getArgoCDServerList,
  getArgoCDSyncHistory,
  refreshArgoCDApplication,
  rollbackArgoCDApplication,
  syncArgoCDApplication,
  testArgoCDServer,
  updateArgoCDApplication,
  updateArgoCDRepository,
  updateArgoCDServer,
  type ArgoCDApplicationRow,
  type ArgoCDRepositoryRow,
  type ArgoCDServerRow,
  type ArgoCDSyncHistoryRow,
} from './api';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';

type ArgoCDTab = 'servers' | 'repositories' | 'applications';

const key = (suffix: string) => `business.cicd.argocd.${suffix}`;

function isArgoAppAttention(row: ArgoCDApplicationRow): boolean {
  const syncVal = (row.syncStatus || row.status || '').toLowerCase();
  const healthVal = (row.healthStatus || '').toLowerCase();
  return (
    Boolean(row.lastError) ||
    (syncVal !== '' && syncVal !== 'synced') ||
    (healthVal !== '' && healthVal !== 'healthy')
  );
}

interface ServerFormValues {
  name: string;
  endpoint: string;
  authToken?: string;
  caCert?: string;
  clearCaCert?: boolean;
}

interface RepositoryFormValues {
  serverId: number;
  repoUrl: string;
  name?: string;
  branch?: string;
  type: string;
  username?: string;
  password?: string;
}

interface ApplicationFormValues {
  serverId: number;
  name: string;
  project?: string;
  sourceRepoUrl: string;
  sourcePath?: string;
  sourceTargetRev?: string;
  destinationServer?: string;
  destinationNamespace?: string;
}

function historyStatusTagColor(status?: string): string {
  if (status === 'Succeeded') return 'green';
  if (status === 'Failed') return 'red';
  return 'blue';
}

function HistoryModalBody({
  history,
  columns,
  emptyDescription,
}: Readonly<{
  history: { app: ArgoCDApplicationRow; items: ArgoCDSyncHistoryRow[] } | null;
  columns: ColumnProps<ArgoCDSyncHistoryRow>[];
  emptyDescription: string;
}>) {
  if (!history) return null;
  if (history.items.length === 0) {
    return <PageEmpty description={emptyDescription} />;
  }
  return (
    <AppTable
      rowKey="id"
      columns={columns}
      data={history.items}
      pagination={false}
      scroll={{ x: 'max-content' }}
    />
  );
}

function ServerForm({
  initial,
  submitting,
  onSubmit,
  onCancel,
}: Readonly<{
  initial?: ArgoCDServerRow;
  submitting?: boolean;
  onSubmit: (values: ServerFormValues) => void | Promise<void>;
  onCancel: () => void;
}>) {
  const { t } = useTranslation();
  const [form] = Form.useForm<ServerFormValues>();
  const editing = Boolean(initial);

  useEffect(() => {
    form.setFieldsValue(
      initial
        ? { name: initial.name, endpoint: initial.endpoint, authToken: '', caCert: '', clearCaCert: false }
        : { authToken: '', caCert: '', clearCaCert: false },
    );
  }, [form, initial]);

  return (
    <Form form={form} layout="vertical" onSubmit={onSubmit}>
      <Form.Item label={t(key('field.name'))} field="name" rules={[{ required: true, message: t('common.required') }]}>
        <Input maxLength={128} placeholder={t(key('field.name'))} />
      </Form.Item>
      <Form.Item label={t(key('field.endpoint'))} field="endpoint" rules={[{ required: true, message: t('common.required') }]}>
        <Input maxLength={256} placeholder="https://argocd.example.com" />
      </Form.Item>
      <Form.Item
        label={t(key('field.token'))}
        field="authToken"
        extra={editing ? t(key('field.tokenKeep')) : undefined}
        rules={editing ? [] : [{ required: true, message: t('common.required') }]}
      >
        <PasswordInput placeholder={editing ? t(key('field.tokenKeep')) : t(key('field.token'))} autoComplete="new-password" />
      </Form.Item>
      <Form.Item
        label={t(key('field.caCert'))}
        field="caCert"
        extra={editing ? t(key('field.caCertKeep')) : undefined}
      >
        <Input.TextArea rows={3} placeholder="-----BEGIN CERTIFICATE-----" />
      </Form.Item>
      {editing && initial?.hasCaCert ? (
        <Form.Item label={t(key('field.clearCaCert'))} field="clearCaCert" triggerPropName="checked">
          <Switch />
        </Form.Item>
      ) : null}
      <Space className="ops-full-width">
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="primary" htmlType="submit" loading={submitting}>
          {t('common.save')}
        </Button>
      </Space>
    </Form>
  );
}

function RepositoryForm({
  initial,
  servers,
  submitting,
  onSubmit,
  onCancel,
}: Readonly<{
  initial?: ArgoCDRepositoryRow;
  servers: ArgoCDServerRow[];
  submitting?: boolean;
  onSubmit: (values: RepositoryFormValues) => void | Promise<void>;
  onCancel: () => void;
}>) {
  const { t } = useTranslation();
  const [form] = Form.useForm<RepositoryFormValues>();
  const editing = Boolean(initial);

  useEffect(() => {
    form.setFieldsValue(
      initial
        ? {
            serverId: initial.serverId,
            repoUrl: initial.repoUrl,
            name: initial.name,
            branch: initial.branch,
            type: initial.type,
            username: initial.username,
            password: '',
          }
        : { serverId: servers[0]?.id, type: 'git', branch: 'main', password: '' },
    );
  }, [form, initial, servers]);

  return (
    <Form form={form} layout="vertical" onSubmit={onSubmit}>
      <Form.Item label={t(key('field.server'))} field="serverId" rules={[{ required: true, message: t('common.required') }]}>
        <Select disabled={editing}>
          {servers.map((server) => (
            <Select.Option key={server.id} value={server.id}>
              {server.name}
            </Select.Option>
          ))}
        </Select>
      </Form.Item>
      <Form.Item label={t(key('field.repoUrl'))} field="repoUrl" rules={[{ required: true, message: t('common.required') }]}>
        <Input maxLength={512} placeholder="https://git.example.com/group/repo.git" />
      </Form.Item>
      <Form.Item label={t(key('field.name'))} field="name">
        <Input maxLength={128} />
      </Form.Item>
      <Form.Item label={t(key('field.branch'))} field="branch">
        <Input maxLength={128} />
      </Form.Item>
      <Form.Item label={t(key('field.type'))} field="type" rules={[{ required: true, message: t('common.required') }]}>
        <Select>
          <Select.Option value="git">{t(key('repoType.git'))}</Select.Option>
          <Select.Option value="helm">{t(key('repoType.helm'))}</Select.Option>
        </Select>
      </Form.Item>
      <Form.Item label={t(key('field.username'))} field="username">
        <Input maxLength={128} autoComplete="off" />
      </Form.Item>
      <Form.Item label={t(key('field.password'))} field="password" extra={editing ? t(key('field.passwordKeep')) : undefined}>
        <PasswordInput autoComplete="new-password" />
      </Form.Item>
      <Space className="ops-full-width">
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="primary" htmlType="submit" loading={submitting}>
          {t('common.save')}
        </Button>
      </Space>
    </Form>
  );
}

function ApplicationForm({
  initial,
  servers,
  submitting,
  onSubmit,
  onCancel,
}: Readonly<{
  initial?: ArgoCDApplicationRow;
  servers: ArgoCDServerRow[];
  submitting?: boolean;
  onSubmit: (values: ApplicationFormValues) => void | Promise<void>;
  onCancel: () => void;
}>) {
  const { t } = useTranslation();
  const [form] = Form.useForm<ApplicationFormValues>();
  const editing = Boolean(initial);

  useEffect(() => {
    form.setFieldsValue(
      initial
        ? {
            serverId: initial.serverId,
            name: initial.name,
            project: initial.project,
            sourceRepoUrl: initial.sourceRepoUrl,
            sourcePath: initial.sourcePath,
            sourceTargetRev: initial.sourceTargetRev,
            destinationServer: initial.destinationServer,
            destinationNamespace: initial.destinationNamespace,
          }
        : { serverId: servers[0]?.id, project: 'default', sourceTargetRev: 'HEAD' },
    );
  }, [form, initial, servers]);

  return (
    <Form form={form} layout="vertical" onSubmit={onSubmit}>
      {editing ? null : (
        <>
          <Form.Item label={t(key('field.server'))} field="serverId" rules={[{ required: true, message: t('common.required') }]}>
            <Select>
              {servers.map((server) => (
                <Select.Option key={server.id} value={server.id}>
                  {server.name}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item label={t(key('field.name'))} field="name" rules={[{ required: true, message: t('common.required') }]}>
            <Input maxLength={128} />
          </Form.Item>
        </>
      )}
      <Form.Item label={t(key('field.project'))} field="project">
        <Input maxLength={128} placeholder="default" />
      </Form.Item>
      <Form.Item
        label={t(key('field.sourceRepoUrl'))}
        field="sourceRepoUrl"
        rules={[{ required: true, message: t('common.required') }]}
      >
        <Input placeholder="https://git.example.com/group/repo.git" />
      </Form.Item>
      <Form.Item label={t(key('field.sourcePath'))} field="sourcePath">
        <Input maxLength={256} placeholder="manifests/" />
      </Form.Item>
      <Form.Item label={t(key('field.revision'))} field="sourceTargetRev">
        <Input maxLength={128} placeholder="HEAD" />
      </Form.Item>
      <Form.Item label={t(key('field.destinationServer'))} field="destinationServer">
        <Input maxLength={256} placeholder="https://kubernetes.default.svc" />
      </Form.Item>
      <Form.Item label={t(key('field.destinationNamespace'))} field="destinationNamespace">
        <Input maxLength={128} />
      </Form.Item>
      {editing ? (
        <Form.Item label="">
          <Typography.Text type="secondary">{t(key('hint.localOnly'))}</Typography.Text>
        </Form.Item>
      ) : null}
      <Space className="ops-full-width">
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="primary" htmlType="submit" loading={submitting}>
          {t('common.save')}
        </Button>
      </Space>
    </Form>
  );
}

export default function ArgoCDList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<ArgoCDTab>('applications');
  const [keyword, setKeyword] = useState(() => (searchParams.get('keyword') ?? '').trim());
  const [serverFilter, setServerFilter] = useState<number | undefined>();
  const [syncStatusFilter, setSyncStatusFilter] = useState<string>('');
  const [healthStatusFilter, setHealthStatusFilter] = useState<string>('');
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [detailApp, setDetailApp] = useState<ArgoCDApplicationRow | null>(null);
  const [servers, setServers] = useState<ArgoCDServerRow[]>([]);
  const [applications, setApplications] = useState<ArgoCDApplicationRow[]>([]);
  const [repositories, setRepositories] = useState<ArgoCDRepositoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverForm, setServerForm] = useState<{ row?: ArgoCDServerRow } | null>(null);
  const [repositoryForm, setRepositoryForm] = useState<{ row?: ArgoCDRepositoryRow } | null>(null);
  const [applicationForm, setApplicationForm] = useState<{ row?: ArgoCDApplicationRow } | null>(null);
  const [history, setHistory] = useState<{ app: ArgoCDApplicationRow; items: ArgoCDSyncHistoryRow[] } | null>(null);
  const [rollback, setRollback] = useState<ArgoCDApplicationRow | null>(null);
  const [rollbackRevision, setRollbackRevision] = useState('');

  const canManage = hasPerm('business:cicd:argocd:create');
  const canDelete = hasPerm('business:cicd:argocd:delete');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [serverResult, appResult, repoResult] = await Promise.all([
        getArgoCDServerList(),
        getArgoCDApplicationList(),
        getArgoCDRepositoryList(),
      ]);
      setServers(serverResult.items);
      setApplications(appResult.items);
      setRepositories(repoResult.items);
    } catch (requestError) {
      setError(requestError);
      setServers([]);
      setApplications([]);
      setRepositories([]);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const serverName = useCallback(
    (id: number) => servers.find((server) => server.id === id)?.name ?? `#${id}`,
    [servers],
  );

  const serverStatusLabel = useCallback(
    (status: string) => {
      switch (status) {
        case 'connected':
          return t(key('serverStatus.connected'));
        case 'disconnected':
          return t(key('serverStatus.disconnected'));
        default:
          return t(key('serverStatus.unknown'));
      }
    },
    [t],
  );

  const statusColor = useCallback((status: string) => {
    switch (status) {
      case 'Synced':
      case 'Healthy':
      case 'connected':
        return 'green';
      case 'OutOfSync':
      case 'Degraded':
        return 'orange';
      case 'Error':
      case 'disconnected':
        return 'red';
      case 'Progressing':
        return 'blue';
      default:
        return 'gray';
    }
  }, []);

  const runAction = useCallback(
    async (action: () => Promise<unknown>, successText: string) => {
      try {
        await action();
        Message.success(successText);
      } catch {
        Message.error(t(key('operationFailed')));
      } finally {
        // A failed provider action can still persist a pending/error state; reload it.
        await loadData();
      }
    },
    [loadData, t],
  );

  const handleTestServer = useCallback(
    (row: ArgoCDServerRow) =>
      runAction(async () => {
        const result = await testArgoCDServer(row.id);
        if (!result.connected) throw new Error('disconnected');
      }, t(key('testSuccess'))),
    [runAction, t],
  );

  const handleSubmitServer = useCallback(
    async (values: ServerFormValues) => {
      setSubmitting(true);
      const caCert = values.clearCaCert ? '' : values.caCert?.trim() || undefined;
      try {
        if (serverForm?.row) {
          await updateArgoCDServer(serverForm.row.id, {
            name: values.name,
            endpoint: values.endpoint,
            authToken: values.authToken || undefined,
            caCert,
          });
          Message.success(t('common.updateSuccess'));
        } else {
          await addArgoCDServer({
            name: values.name,
            endpoint: values.endpoint,
            authToken: values.authToken ?? '',
            caCert: caCert || undefined,
          });
          Message.success(t('common.createSuccess'));
        }
        setServerForm(null);
        await loadData();
      } catch {
        Message.error(t(key('operationFailed')));
      } finally {
        setSubmitting(false);
      }
    },
    [loadData, serverForm, t],
  );

  const handleSubmitRepository = useCallback(
    async (values: RepositoryFormValues) => {
      setSubmitting(true);
      try {
        if (repositoryForm?.row) {
          await updateArgoCDRepository(repositoryForm.row.id, values);
          Message.success(t('common.updateSuccess'));
        } else {
          await addArgoCDRepository(values);
          Message.success(t('common.createSuccess'));
        }
        setRepositoryForm(null);
        await loadData();
      } catch {
        Message.error(t(key('operationFailed')));
      } finally {
        setSubmitting(false);
      }
    },
    [loadData, repositoryForm, t],
  );

  const handleSubmitApplication = useCallback(
    async (values: ApplicationFormValues) => {
      setSubmitting(true);
      try {
        if (applicationForm?.row) {
          await updateArgoCDApplication(applicationForm.row.id, {
            project: values.project,
            sourceRepoUrl: values.sourceRepoUrl,
            sourcePath: values.sourcePath,
            sourceTargetRev: values.sourceTargetRev,
            destinationServer: values.destinationServer,
            destinationNamespace: values.destinationNamespace,
          });
          Message.success(t('common.updateSuccess'));
        } else {
          await createArgoCDApplication(values);
          Message.success(t('common.createSuccess'));
        }
        setApplicationForm(null);
        await loadData();
      } catch {
        Message.error(t(key('operationFailed')));
      } finally {
        setSubmitting(false);
      }
    },
    [applicationForm, loadData, t],
  );

  const openHistory = useCallback(
    async (row: ArgoCDApplicationRow) => {
      try {
        const items = await getArgoCDSyncHistory(row.id);
        setHistory({ app: row, items });
      } catch {
        Message.error(t(key('operationFailed')));
      }
    },
    [t],
  );

  const handleRollback = useCallback(async () => {
    if (!rollback || !rollbackRevision.trim()) {
      Message.error(t(key('rollbackRevisionRequired')));
      return;
    }
    try {
      await rollbackArgoCDApplication(rollback.id, rollbackRevision.trim());
      Message.success(t(key('syncAccepted')));
      setRollback(null);
      setRollbackRevision('');
      await loadData();
    } catch {
      Message.error(t(key('operationFailed')));
    }
  }, [loadData, rollback, rollbackRevision, t]);

  const outOfSyncCount = useMemo(
    () =>
      applications.filter((row) => (row.syncStatus || row.status || '') === 'OutOfSync').length,
    [applications],
  );
  const unhealthyCount = useMemo(
    () =>
      applications.filter(
        (row) =>
          Boolean(row.lastError) ||
          Boolean(row.healthStatus && row.healthStatus !== 'Healthy'),
      ).length,
    [applications],
  );
  const attentionCount = useMemo(
    () => applications.filter(isArgoAppAttention).length,
    [applications],
  );

  const heroMetrics = useMemo(
    () => [
      { key: 'servers', label: t(key('metrics.servers')), value: servers.length },
      { key: 'apps', label: t(key('metrics.applications')), value: applications.length },
      { key: 'outOfSync', label: t(key('metrics.outOfSync')), value: outOfSyncCount },
      { key: 'unhealthy', label: t(key('metrics.unhealthy')), value: unhealthyCount },
      { key: 'repos', label: t(key('metrics.repositories')), value: repositories.length },
    ],
    [applications.length, outOfSyncCount, repositories.length, servers.length, t, unhealthyCount],
  );

  const serverColumns = useMemo<ColumnProps<ArgoCDServerRow>[]>(
    () => [
      { title: t(key('field.name')), dataIndex: 'name', width: 200 },
      { title: t(key('field.endpoint')), dataIndex: 'endpoint', width: 280, ellipsis: true },
      {
        title: t(key('field.status')),
        dataIndex: 'status',
        width: 110,
        render: (_: unknown, row) => (
          <Tag color={statusColor(row.status)}>{serverStatusLabel(row.status)}</Tag>
        ),
      },
      { title: t(key('field.version')), dataIndex: 'version', width: 130, render: (_: unknown, row) => row.version || '-' },
      {
        title: t(key('field.lastChecked')),
        dataIndex: 'lastChecked',
        width: 170,
        render: (_: unknown, row) => row.lastChecked || '-',
      },
      {
        title: t(key('field.caCert')),
        dataIndex: 'hasCaCert',
        width: 120,
        render: (_: unknown, row) => (row.hasCaCert ? <Tag color="arcoblue">{t(key('caConfigured'))}</Tag> : '-'),
      },
      {
        title: t('common.action'),
        width: 240,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canManage ? (
              <Button type="text" size="small" onClick={() => void handleTestServer(row)}>
                {t(key('action.test'))}
              </Button>
            ) : null}
            {canManage ? (
              <Button type="text" size="small" icon={<IconEdit />} onClick={() => setServerForm({ row })}>
                {t('common.edit')}
              </Button>
            ) : null}
            {canDelete ? (
              <Popconfirm
                title={t(key('deleteConfirm'), { name: row.name })}
                onOk={() =>
                  void runAction(() => deleteArgoCDServer(row.id), t('common.deleteSuccess'))
                }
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
    [canDelete, canManage, handleTestServer, runAction, serverStatusLabel, statusColor, t],
  );

  const repositoryColumns = useMemo<ColumnProps<ArgoCDRepositoryRow>[]>(
    () => [
      { title: t(key('field.name')), dataIndex: 'name', width: 180 },
      { title: t(key('field.server')), dataIndex: 'serverId', width: 180, render: (_: unknown, row) => serverName(row.serverId) },
      { title: t(key('field.repoUrl')), dataIndex: 'repoUrl', width: 280, ellipsis: true },
      { title: t(key('field.branch')), dataIndex: 'branch', width: 110 },
      { title: t(key('field.type')), dataIndex: 'type', width: 80 },
      { title: t(key('field.username')), dataIndex: 'username', width: 120, render: (_: unknown, row) => row.username || '-' },
      {
        title: t(key('field.status')),
        dataIndex: 'status',
        width: 110,
        // Repositories are registered in the local registry only; nothing probes them remotely.
        render: () => <Tag color="gray">{t(key('localRegistered'))}</Tag>,
      },
      {
        title: t('common.action'),
        width: 160,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space className="system-list__actions">
            {canManage ? (
              <Button type="text" size="small" icon={<IconEdit />} onClick={() => setRepositoryForm({ row })}>
                {t('common.edit')}
              </Button>
            ) : null}
            {canDelete ? (
              <Popconfirm
                title={t(key('deleteConfirm'), { name: row.name || row.repoUrl })}
                onOk={() =>
                  void runAction(() => deleteArgoCDRepository(row.id), t('common.deleteSuccess'))
                }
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
    [canDelete, canManage, runAction, serverName, t],
  );

  const filteredApplications = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return applications.filter((row) => {
      if (onlyAttention && !isArgoAppAttention(row)) return false;
      if (serverFilter && row.serverId !== serverFilter) return false;
      const syncVal = row.syncStatus || row.status || '';
      if (syncStatusFilter && syncVal !== syncStatusFilter) return false;
      if (healthStatusFilter && (row.healthStatus || '') !== healthStatusFilter) return false;
      if (!kw) return true;
      return (
        row.name.toLowerCase().includes(kw) ||
        (row.destinationNamespace || '').toLowerCase().includes(kw) ||
        (row.sourceRepoUrl || '').toLowerCase().includes(kw)
      );
    });
  }, [applications, healthStatusFilter, keyword, onlyAttention, serverFilter, syncStatusFilter]);

  const applicationColumns = useMemo<ColumnProps<ArgoCDApplicationRow>[]>(
    () => [
      {
        title: t(key('field.name')),
        dataIndex: 'name',
        width: 190,
        render: (_: unknown, row) => (
          <Button type="text" size="small" onClick={() => setDetailApp(row)}>
            {row.name}
          </Button>
        ),
      },
      { title: t(key('field.server')), dataIndex: 'serverId', width: 160, render: (_: unknown, row) => serverName(row.serverId) },
      { title: t(key('field.project')), dataIndex: 'project', width: 100 },
      { title: t(key('field.sourceRepoUrl')), dataIndex: 'sourceRepoUrl', width: 240, ellipsis: true },
      {
        title: t(key('field.sourcePath')),
        width: 190,
        render: (_: unknown, row) => [row.sourcePath, row.sourceTargetRev].filter(Boolean).join(' · ') || '-',
      },
      {
        title: t(key('field.destinationServer')),
        width: 200,
        render: (_: unknown, row) =>
          [row.destinationNamespace, row.destinationServer].filter(Boolean).join(' · ') || '-',
      },
      {
        title: t(key('field.status')),
        dataIndex: 'status',
        width: 110,
        render: (_: unknown, row) => <Tag color={statusColor(row.syncStatus || row.status)}>{row.syncStatus || row.status}</Tag>,
      },
      {
        title: t(key('field.health')),
        dataIndex: 'healthStatus',
        width: 110,
        render: (_: unknown, row) => (
          <Tag color={statusColor(row.healthStatus)}>{row.healthStatus || '-'}</Tag>
        ),
      },
      {
        title: t(key('field.lastError')),
        dataIndex: 'lastError',
        width: 200,
        ellipsis: true,
        render: (_: unknown, row) =>
          row.lastError
            ? <Typography.Text type="error">{t(row.lastError, { defaultValue: row.lastError })}</Typography.Text>
            : '-',
      },
      {
        title: t(key('field.lastSyncedAt')),
        dataIndex: 'lastSyncedAt',
        width: 170,
        render: (_: unknown, row) => (row.lastSyncedAt ? formatDateTime(row.lastSyncedAt) : '-'),
      },
      {
        title: t('common.action'),
        width: TABLE_ACTION_COLUMN_WIDTH.medium,
        fixed: 'right',
        render: (_: unknown, row) => (
          <SystemRowActions
            maxInlineActions={2}
            actions={[
              {
                key: 'detail',
                text: t('common.detail'),
                icon: <IconEye />,
                onClick: () => setDetailApp(row),
              },
              {
                key: 'sync',
                text: t(key('action.sync')),
                icon: <IconSync />,
                hidden: !canManage,
                onClick: () => void runAction(() => syncArgoCDApplication(row.id), t(key('syncAccepted'))),
              },
              {
                key: 'refresh',
                text: t(key('action.refresh')),
                icon: <IconRefresh />,
                hidden: !canManage,
                onClick: () => void runAction(() => refreshArgoCDApplication(row.id), t(key('refreshSuccess'))),
              },
              {
                key: 'rollback',
                text: t(key('action.rollback')),
                icon: <IconUndo />,
                hidden: !canManage,
                onClick: () => {
                  setRollback(row);
                  setRollbackRevision(row.sourceTargetRev || '');
                },
              },
              {
                key: 'history',
                text: t(key('action.history')),
                icon: <IconHistory />,
                hidden: !canManage,
                onClick: () => void openHistory(row),
              },
              {
                key: 'edit',
                text: t('common.edit'),
                icon: <IconEdit />,
                hidden: !canManage,
                onClick: () => setApplicationForm({ row }),
              },
              {
                key: 'delete',
                text: t('common.delete'),
                icon: <IconDelete />,
                status: 'danger',
                hidden: !canDelete,
                confirm: {
                  title: t(key('deleteConfirm'), { name: row.name }),
                  onOk: () => runAction(() => deleteArgoCDApplication(row.id), t('common.deleteSuccess')),
                },
              },
            ]}
          />
        ),
      },
    ],
    [canDelete, canManage, openHistory, runAction, serverName, statusColor, t],
  );

  const historyColumns = useMemo<ColumnProps<ArgoCDSyncHistoryRow>[]>(
    () => [
      { title: t(key('field.revision')), dataIndex: 'revision', width: 160 },
      {
        title: t(key('field.status')),
        dataIndex: 'status',
        width: 110,
        render: (_: unknown, row) => (
          <Tag color={historyStatusTagColor(row.status)}>
            {row.status}
          </Tag>
        ),
      },
      { title: t(key('field.message')), dataIndex: 'message', ellipsis: true, render: (_: unknown, row) => row.message || '-' },
      { title: t(key('field.startedAt')), dataIndex: 'startedAt', width: 170 },
      { title: t(key('field.finishedAt')), dataIndex: 'finishedAt', width: 170, render: (_: unknown, row) => row.finishedAt || '-' },
    ],
    [t],
  );

  const tabToolbar = useMemo(() => {
    if (!canManage) return null;
    const open = () => {
      if (tab === 'servers') setServerForm({});
      if (tab === 'repositories') setRepositoryForm({});
      if (tab === 'applications') setApplicationForm({});
    };
    return (
      <ListHeaderActions
        primary={
          <Button type="primary" icon={<IconPlus />} onClick={open}>
            {t(key('action.create'))}
          </Button>
        }
      />
    );
  }, [canManage, tab, t]);

  const tabContent = useMemo(() => {
    if (loading && servers.length === 0 && applications.length === 0 && repositories.length === 0) {
      return <PageLoading />;
    }
    if (error) return <PageError onRetry={loadData} />;

    if (tab === 'servers') {
      if (servers.length === 0) return <PageEmpty description={t(key('empty'))} />;
      return <AppTable className="system-list__table" rowKey="id" columns={serverColumns} data={servers} pagination={false} scroll={{ x: 'max-content' }} />;
    }
    if (tab === 'repositories') {
      if (repositories.length === 0) return <PageEmpty description={t(key('empty'))} />;
      return <AppTable className="system-list__table" rowKey="id" columns={repositoryColumns} data={repositories} pagination={false} scroll={{ x: 'max-content' }} />;
    }
    if (filteredApplications.length === 0) return <PageEmpty description={t(key('empty'))} />;
    return <AppTable className="system-list__table" rowKey="id" columns={applicationColumns} data={filteredApplications} pagination={false} scroll={{ x: 'max-content' }} />;
  }, [
    applications.length,
    applicationColumns,
    error,
    filteredApplications,
    loadData,
    loading,
    repositories,
    repositoryColumns,
    servers,
    serverColumns,
    tab,
    t,
  ]);

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t(key('hero.title'))}
          metrics={heroMetrics}
        />
        {tab === 'applications' ? (
          <SearchToolbar
            keyword={keyword}
            keywordPlaceholder={t(key('filter.keywordPlaceholder'))}
            onKeywordChange={setKeyword}
            hasActiveFilters={Boolean(
              keyword || serverFilter || syncStatusFilter || healthStatusFilter || onlyAttention,
            )}
            onClearAll={() => {
              setKeyword('');
              setServerFilter(undefined);
              setSyncStatusFilter('');
              setHealthStatusFilter('');
              setOnlyAttention(false);
            }}
            inlineFilters={
              <>
                <Select
                  allowClear
                  placeholder={t(key('field.server'))}
                  value={serverFilter}
                  onChange={(val) => setServerFilter(val)}
                  className="ops-select-sm"
                >
                  {servers.map((srv) => (
                    <Select.Option key={srv.id} value={srv.id}>{srv.name}</Select.Option>
                  ))}
                </Select>
                <Select
                  allowClear
                  placeholder={t(key('field.status'))}
                  value={syncStatusFilter || undefined}
                  onChange={(val) => setSyncStatusFilter(String(val ?? ''))}
                  className="ops-select-sm"
                >
                  {['Synced', 'OutOfSync', 'Progressing', 'Error'].map((item) => (
                    <Select.Option key={item} value={item}>{item}</Select.Option>
                  ))}
                </Select>
                <Select
                  allowClear
                  placeholder={t(key('field.health'))}
                  value={healthStatusFilter || undefined}
                  onChange={(val) => setHealthStatusFilter(String(val ?? ''))}
                  className="ops-select-sm"
                >
                  {['Healthy', 'Degraded', 'Progressing', 'Missing', 'Suspended'].map((item) => (
                    <Select.Option key={item} value={item}>{item}</Select.Option>
                  ))}
                </Select>
                <Button
                  type={onlyAttention ? 'primary' : 'secondary'}
                  status={attentionCount > 0 ? 'warning' : undefined}
                  onClick={() => setOnlyAttention((prev) => !prev)}
                >
                  {`${t(key('filter.attentionOnly'))} (${attentionCount})`}
                </Button>
                <Button icon={<IconRefresh />} onClick={() => void loadData()} disabled={loading}>
                  {t(key('action.refreshList'))}
                </Button>
              </>
            }
          />
        ) : null}
        <Card className="page-panel system-list__table-card">
          <Tabs activeTab={tab} onChange={(value) => setTab(value as ArgoCDTab)}>
            <Tabs.TabPane key="applications" title={`${t(key('tab.applications'))} (${applications.length})`} />
            <Tabs.TabPane key="servers" title={`${t(key('tab.servers'))} (${servers.length})`} />
            <Tabs.TabPane key="repositories" title={`${t(key('tab.repositories'))} (${repositories.length})`} />
          </Tabs>
          {tabToolbar ? <div className="ops-mb-md">{tabToolbar}</div> : null}
          {tabContent}
        </Card>
      </Space>
      <AppModal
        visible={serverForm !== null}
        footer={null}
        title={serverForm?.row ? t(key('editTitle')) : t(key('createTitle'))}
        onCancel={() => setServerForm(null)}
      >
        <ServerForm
          initial={serverForm?.row}
          submitting={submitting}
          onSubmit={handleSubmitServer}
          onCancel={() => setServerForm(null)}
        />
      </AppModal>
      <AppModal
        visible={repositoryForm !== null}
        footer={null}
        title={repositoryForm?.row ? t(key('editTitle')) : t(key('createTitle'))}
        onCancel={() => setRepositoryForm(null)}
      >
        <RepositoryForm
          initial={repositoryForm?.row}
          servers={servers}
          submitting={submitting}
          onSubmit={handleSubmitRepository}
          onCancel={() => setRepositoryForm(null)}
        />
      </AppModal>
      <AppModal
        visible={applicationForm !== null}
        footer={null}
        title={applicationForm?.row ? t(key('editTitle')) : t(key('createTitle'))}
        onCancel={() => setApplicationForm(null)}
      >
        <ApplicationForm
          initial={applicationForm?.row}
          servers={servers}
          submitting={submitting}
          onSubmit={handleSubmitApplication}
          onCancel={() => setApplicationForm(null)}
        />
      </AppModal>
      <AppModal
        visible={history !== null}
        footer={null}
        title={t(key('historyTitle'))}
        size="lg"
        onCancel={() => setHistory(null)}
      >
        <HistoryModalBody
          history={history}
          columns={historyColumns}
          emptyDescription={t(key('historyEmpty'))}
        />
      </AppModal>
      <AppModal
        visible={rollback !== null}
        title={t(key('rollbackTitle'))}
        okText={t(key('action.rollback'))}
        onOk={() => void handleRollback()}
        onCancel={() => {
          setRollback(null);
          setRollbackRevision('');
        }}
      >
        <Space direction="vertical" size={8} className="ops-full-width">
          <Typography.Text type="secondary">{t(key('rollbackHint'))}</Typography.Text>
          <Input
            value={rollbackRevision}
            onChange={setRollbackRevision}
            placeholder={t(key('field.revision'))}
          />
        </Space>
      </AppModal>
      <ArgoCDAppDetailDrawer
        app={detailApp}
        serverName={detailApp ? serverName(detailApp.serverId) : undefined}
        canManage={canManage}
        onClose={() => setDetailApp(null)}
        onChanged={() => void loadData()}
      />
    </PageContainer>
  );
}
