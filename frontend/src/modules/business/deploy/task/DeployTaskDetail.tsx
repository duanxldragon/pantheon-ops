import DeployTaskPreview from './DeployTaskPreview';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  buildTaskDetailItems,
  buildTraceRows,
  isTaskNotFoundError,
  isTaskStatusReached,
  resolveDeployMessage,
  resolveTaskActionPermissions,
  type DeployTaskStatus,
  type DeployTraceRow,
} from './DeployTaskDetailSections';
import { useNavigate, useParams } from 'react-router-dom';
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
  Tag,
  Typography,
  Divider,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import {
  IconDelete,
  IconEdit,
  IconLeft,
  IconPause,
  IconPlayArrow,
  IconRefresh,
} from '@arco-design/web-react/icon';
import { isForbiddenRequestError, isRequestError } from '../../../../api/request';
import { hasRemoteUnknown, resolveTaskStatusKind, summarizeTaskStatuses, taskStatusLabelKey, taskStatusTone } from '../../shared/taskStatus';
import {
  AppModal,
  buildStandardPagination,
  PageEmpty,
  PageError,
  PageForbidden,
  PageLoading,
  PageNotFound,
  PageRequestError,
} from '../../../../components';
import AppTable from '../../../../components/data-display/AppTable';
import PageContainer from '../../../../components/patterns/layout/PageContainer';
import BusinessPageHeader from '../../shared/BusinessPageHeader';
import SubmitBar from '../../../../components/patterns/actions/SubmitBar';
import { usePermission } from '../../../../hooks/usePermission';
import { formatDateTime } from '../../../../core/format/dateTime';
import {
  cancelDeployTask,
  isDeployTaskCommandConflict,
  deleteDeployTask,
  getDeployCredentialList,
  getDeployRollbackTask,
  markDeployHostResult,
  pauseDeployTask,
  resumeDeployTask,
  retryDeployTask,
  type DeployCredentialRow,
  type DeployTaskHostRow,
  type DeployTaskRow,
  type StartDeployTaskPayload,
} from '../api';
import '../../../../assets/list-page.css';
import '../deploy.css';
import { apiRequest } from '@duanxldragon/pantheon-base-ui';
import { useDeployTaskSnapshot } from './useDeployTaskSnapshot';
import { useDeployTaskStream } from './useDeployTaskStream';
import { credentialsForTask } from './taskCredentials';
import DeployExecutionWorkbench from './DeployExecutionWorkbench';

const statusColorMap: Record<string, string> = {
  pending: 'gray',
  running: 'arcoblue',
  success: 'green',
  failed: 'red',
  skipped: 'orange',
  canceled: 'orange',
};

const phaseColorMap: Record<string, string> = {
  start: 'gray',
  connect: 'arcoblue',
  render_failed: 'red',
  step_start: 'purple',
  precheck: 'gold',
  precheck_render_failed: 'red',
  script: 'cyan',
  postcheck: 'green',
  postcheck_render_failed: 'red',
  step_success: 'green',
  step_failed: 'red',
  result: 'blue',
  error: 'red',
  writeback: 'arcoblue',
  failed: 'red',
};

const stepTypeColorMap: Record<string, string> = {
  package: 'arcoblue',
  script: 'purple',
};

type MarkResultFormValues = {
  stdout?: string;
  stderr?: string;
  errorMessage?: string;
};

const taskStatusFlow: Array<{ key: DeployTaskStatus; kind: 'primary' | 'terminal' | 'cancel' }> = [
  { key: 'draft', kind: 'primary' },
  { key: 'pending', kind: 'primary' },
  { key: 'running', kind: 'primary' },
  { key: 'success', kind: 'terminal' },
  { key: 'failed', kind: 'terminal' },
  { key: 'canceled', kind: 'cancel' },
];

interface AsyncContentStateProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly empty: boolean;
  readonly emptyText: string;
  readonly failedText: string;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}

function AsyncContentState({
  loading,
  error,
  empty,
  emptyText,
  failedText,
  onRetry,
  children,
}: AsyncContentStateProps) {
  if (loading) {
    return <PageLoading />;
  }
  if (error) {
    return <PageError description={failedText} onRetry={onRetry} />;
  }
  if (empty) {
    return <PageEmpty description={emptyText} />;
  }
  return <>{children}</>;
}

function renderLoadErrorState(args: {
  loading: boolean;
  error: unknown;
  t: TFunction;
  loadData: () => void;
}): ReactNode {
  if (args.loading) {
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  }
  if (args.error) {
    if (isForbiddenRequestError(args.error)) {
      return (
        <PageContainer>
          <PageForbidden />
        </PageContainer>
      );
    }
    if (isTaskNotFoundError(args.error)) {
      return (
        <PageContainer>
          <PageNotFound />
        </PageContainer>
      );
    }
    return (
      <PageContainer>
        <PageRequestError
          error={args.error}
          onRetry={args.loadData}
          description={args.t('common.loadFailedDesc')}
        />
      </PageContainer>
    );
  }
  return null;
}

interface BuildTaskHostColumnsOptions {
  readonly t: TFunction;
  readonly canMark: boolean;
  readonly submitting: boolean;
  readonly submitResult: (
    host: DeployTaskHostRow,
    payload: { status: 'success' | 'failed' | 'skipped' },
  ) => void;
  readonly openResult: (row: DeployTaskHostRow) => void;
}

function buildTaskHostColumns({
  t,
  canMark,
  submitting,
  submitResult,
  openResult,
}: BuildTaskHostColumnsOptions): ColumnProps<DeployTaskHostRow>[] {
  return [
    { title: t('business.deploy.task.host'), dataIndex: 'hostname', width: 180 },
    { title: t('business.deploy.task.hostIp'), dataIndex: 'hostIp', width: 140 },
    {
      title: t('business.deploy.task.status'),
      dataIndex: 'status',
      width: 120,
      render: (_: unknown, row) => (
        <Tag color={statusColorMap[row.status] || 'gray'}>
          {t(`business.deploy.task.hostStatus.${row.status}`)}
        </Tag>
      ),
    },
    {
      title: t('business.deploy.task.startedAt'),
      dataIndex: 'startedAt',
      width: 180,
      render: (_: unknown, row) => (row.startedAt ? formatDateTime(row.startedAt) : '-'),
    },
    {
      title: t('business.deploy.task.finishedAt'),
      dataIndex: 'finishedAt',
      width: 180,
      render: (_: unknown, row) => (row.finishedAt ? formatDateTime(row.finishedAt) : '-'),
    },
    {
      title: t('business.deploy.task.duration'),
      dataIndex: 'durationSeconds',
      width: 100,
      render: (_: unknown, row) => (row.durationSeconds ? `${row.durationSeconds}s` : '-'),
    },
    {
      title: t('business.deploy.task.errorMessage'),
      dataIndex: 'errorMessage',
      ellipsis: true,
      render: (_: unknown, row) => resolveDeployMessage(t, row.errorMessage),
    },
    {
      title: t('common.action'),
      fixed: 'right',
      width: 180,
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          {canMark && row.remoteAttemptId ? (
            <Button type="text" size="small" onClick={() => openResult(row)}>
              {t('business.deploy.taskHost.confirmRemoteStopped')}
            </Button>
          ) : null}
          {canMark && ['pending', 'running'].includes(row.status) && (
            <>
              <Popconfirm
                title={t('business.deploy.task.markSuccessConfirm')}
                onOk={() => {
                  submitResult(row, { status: 'success' });
                }}
              >
                <Button type="text" size="small" loading={submitting}>
                  {t('business.deploy.task.markSuccessAction')}
                </Button>
              </Popconfirm>
              <Button type="text" size="small" status="danger" onClick={() => openResult(row)}>
                {t('business.deploy.task.markFailedAction')}
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];
}

interface TaskActionsCardProps {
  readonly task: DeployTaskRow;
  readonly t: TFunction;
  readonly navigate: (path: string) => void;
  readonly canEditTask: boolean;
  readonly canStartTask: boolean;
  readonly canCancelTask: boolean;
  readonly canPauseTask: boolean;
  readonly canResumeTask: boolean;
  readonly canRetryTask: boolean;
  readonly canDeleteTask: boolean;
  readonly startSubmitting: boolean;
  readonly submitting: boolean;
  readonly openStart: () => void;
  readonly handleCancelTask: () => void;
  readonly handlePauseTask: () => void;
  readonly handleResumeTask: () => void;
  readonly handleRetryTask: () => void;
  readonly handleRollbackTask: () => void;
  readonly canRollbackTask: boolean;
  readonly handleDeleteTask: () => void;
}

function TaskActionsCard({
  task,
  t,
  navigate,
  canEditTask,
  canStartTask,
  canCancelTask,
  canPauseTask,
  canResumeTask,
  canRetryTask,
  canDeleteTask,
  startSubmitting,
  submitting,
  openStart,
  handleCancelTask,
  handlePauseTask,
  handleResumeTask,
  handleRetryTask,
  handleDeleteTask,
  handleRollbackTask,
  canRollbackTask,
}: TaskActionsCardProps) {
  const startAction = <Button type="primary" loading={startSubmitting} onClick={() => openStart()}>
    {t('business.deploy.task.start')}
  </Button>;

  return (
    <Card className="page-panel">
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text style={{ fontWeight: 600 }}>
          {t('business.deploy.task.taskActionsTitle')}
        </Typography.Text>
        <div className="deploy-page__action-panel">
          <div className="deploy-page__action-copy">
            <Typography.Text>{t('business.deploy.task.taskActionsHint')}</Typography.Text>
            <Typography.Text type="secondary">
              {task.executorType === 'ssh'
                ? t('business.deploy.task.startSshTemplateHint')
                : t('business.deploy.task.statusFlowHint')}
            </Typography.Text>
          </div>
          <Space wrap>
            {canEditTask ? (
              <Button
                icon={<IconEdit />}
                onClick={() => navigate(`/business/deploy/task?editId=${task.id}`)}
              >
                {t('common.edit')}
              </Button>
            ) : null}
            {canStartTask ? startAction : null}
            {canPauseTask ? (
              <Button icon={<IconPause />} loading={submitting} onClick={handlePauseTask}>
                {t('business.deploy.task.pause')}
              </Button>
            ) : null}
            {canResumeTask ? (
              <Button
                type="primary"
                icon={<IconPlayArrow />}
                loading={submitting}
                onClick={handleResumeTask}
              >
                {t('business.deploy.task.resume')}
              </Button>
            ) : null}
            {canRetryTask ? (
              <Button icon={<IconRefresh />} loading={submitting} onClick={handleRetryTask}>
                {t('business.deploy.task.retry')}
              </Button>
            ) : null}
            {canCancelTask ? (
              <Popconfirm
                title={t('business.deploy.task.cancelConfirm')}
                onOk={() => handleCancelTask()}
              >
                <Button status="danger" loading={submitting}>
                  {t('business.deploy.task.cancel')}
                </Button>
              </Popconfirm>
            ) : null}
            {canRollbackTask ? <Popconfirm title={t('business.deploy.task.rollbackDraftConfirm')} onOk={handleRollbackTask}>
              <Button loading={submitting}>{t('business.deploy.task.rollbackDraft')}</Button>
            </Popconfirm> : null}
            {canDeleteTask ? (
              <Popconfirm
                title={t('business.deploy.task.deleteConfirm')}
                onOk={() => handleDeleteTask()}
              >
                <Button status="danger" icon={<IconDelete />} loading={submitting}>
                  {t('common.delete')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        </div>
      </Space>
    </Card>
  );
}

interface TaskDetailHeaderProps {
  readonly task: DeployTaskRow;
  readonly streamConnected: boolean;
  readonly t: TFunction;
  readonly navigate: (path: string) => void;
}

function TaskDetailHeader({ task, streamConnected, t, navigate }: TaskDetailHeaderProps) {
  return (
    <BusinessPageHeader
      title={task.name}
      subtitle={t('operations.deploy.task.detail')}
      extra={
        <Space wrap>
          {['pending', 'running', 'pause_requested', 'cancel_requested'].includes(task.status) ? (
            <Tag color={streamConnected ? 'green' : 'orange'}>
              {t(
                streamConnected
                  ? 'business.deploy.task.stream.live'
                  : 'business.deploy.task.stream.fallback',
              )}
            </Tag>
          ) : null}
          <Button icon={<IconLeft />} onClick={() => navigate('/business/deploy/task')}>
            {t('common.back')}
          </Button>
        </Space>
      }
    />
  );
}

interface TaskHeroCardProps {
  readonly task: DeployTaskRow;
  readonly t: TFunction;
  readonly heroStats: ReadonlyArray<{ key: string; label: string; value: number }>;
}

function TaskHeroCard({ task, t, heroStats }: TaskHeroCardProps) {
  return (
    <Card className="page-panel system-page-hero">
      <div className="system-page-hero__top">
        <div className="system-page-hero__copy">
          <span className="system-page-hero__eyebrow">{t('business.deploy.task.hero.eyebrow')}</span>
          <Typography.Title heading={5} className="system-page-hero__title">
            {task.name}
          </Typography.Title>
          <Typography.Paragraph className="system-page-hero__desc">
            {t('business.deploy.task.detailLead')}
          </Typography.Paragraph>
        </div>
        <Tag color={taskStatusTone(resolveTaskStatusKind('deploy', task.status))}>
          {t(`business.deploy.task.status.${task.status}`)}
        </Tag>
      </div>
      <div className="deploy-page__hero-grid">
        {heroStats.map((item) => (
          <div key={item.key} className="deploy-page__metric">
            <span className="deploy-page__metric-label">{item.label}</span>
            <span className="deploy-page__metric-value">{item.value}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

interface StatusFlowCardProps {
  readonly t: TFunction;
  readonly taskFlowItems: ReadonlyArray<{
    key: DeployTaskStatus;
    kind: 'primary' | 'terminal' | 'cancel';
    active: boolean;
    reached: boolean;
  }>;
}

function StatusFlowCard({ t, taskFlowItems }: StatusFlowCardProps) {
  return (
    <Card className="page-panel">
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text style={{ fontWeight: 600 }}>
          {t('business.deploy.task.statusFlowTitle')}
        </Typography.Text>
        <ul
          className="deploy-page__status-flow"
          style={{ listStyle: 'none', margin: 0, padding: 0 }}
          aria-label={t('business.deploy.task.statusFlowTitle')}
        >
          {taskFlowItems.map((item) => (
            <li
              key={item.key}
              className={[
                'deploy-page__status-step',
                item.active ? 'is-active' : '',
                item.reached ? 'is-reached' : '',
                item.kind === 'terminal' ? 'is-terminal' : '',
                item.kind === 'cancel' ? 'is-cancel' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span className="deploy-page__status-dot" />
              <span className="deploy-page__status-label">
                {t(`business.deploy.task.status.${item.key}`)}
              </span>
            </li>
          ))}
        </ul>
        <Typography.Text type="secondary">
          {t('business.deploy.task.statusFlowHint')}
        </Typography.Text>
      </Space>
    </Card>
  );
}

interface TemplateParamsCardProps {
  readonly t: TFunction;
  readonly items: Array<{ label: string; value: string }>;
}

function TemplateParamsCard({ t, items }: TemplateParamsCardProps) {
  if (!items.length) {
    return null;
  }
  return (
    <Card className="page-panel">
      <Descriptions
        column={2}
        title={t('business.deploy.task.templateParams')}
        data={items}
      />
    </Card>
  );
}

interface HostTraceCardsProps {
  readonly t: TFunction;
  readonly hosts: DeployTaskHostRow[] | undefined;
  readonly processColumns: ColumnProps<DeployTraceRow>[];
}

function HostTraceCards({ t, hosts, processColumns }: HostTraceCardsProps) {
  if (!hosts?.length) {
    return null;
  }
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {hosts.map((host) => (
        <Card key={host.id} className="page-panel">
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                width: '100%',
              }}
            >
              <Space direction="vertical" size={2}>
                <Typography.Text style={{ fontWeight: 600 }}>{host.hostname}</Typography.Text>
                <Typography.Text type="secondary">
                  {host.hostIp}
                  {host.startedAt ? ` / ${formatDateTime(host.startedAt)}` : ''}
                  {host.durationSeconds ? ` / ${host.durationSeconds}s` : ''}
                </Typography.Text>
              </Space>
              <Tag color={taskStatusTone(resolveTaskStatusKind('deploy', host.status))}>
                {t(`business.deploy.task.hostStatus.${host.status}`)}
              </Tag>
            </div>
            <AppTable<DeployTraceRow>
              rowKey="traceKey"
              columns={processColumns}
              data={buildTraceRows(host)}
              pagination={false}
              size="small"
            />
            <Divider style={{ margin: '12px 0' }} />
            <Descriptions
              column={1}
              data={[
                {
                  label: t('business.deploy.task.stdout'),
                  value: (
                    <Typography.Paragraph
                      className="deploy-page__log"
                      copyable={Boolean(host.stdout)}
                    >
                      {host.stdout || '-'}
                    </Typography.Paragraph>
                  ),
                },
                {
                  label: t('business.deploy.task.stderr'),
                  value: (
                    <Typography.Paragraph
                      className="deploy-page__log"
                      copyable={Boolean(host.stderr)}
                    >
                      {host.stderr || '-'}
                    </Typography.Paragraph>
                  ),
                },
              ]}
            />
          </Space>
        </Card>
      ))}
    </Space>
  );
}

interface MarkResultModalProps {
  readonly confirmRemote: boolean;
  readonly visible: boolean;
  readonly t: TFunction;
  readonly form: FormInstance<MarkResultFormValues>;
  readonly submitting: boolean;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}

function MarkResultModal({ visible, confirmRemote, t, form, submitting, onClose, onSubmit }: MarkResultModalProps) {
  return (
    <AppModal
      title={t(confirmRemote ? 'business.deploy.taskHost.confirmRemoteStopped' : 'business.deploy.task.markFailedAction')}
      visible={visible}
      footer={null}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        {confirmRemote ? (
          <Alert type="warning" content={t('business.deploy.taskHost.remoteStoppedInstructions')} />
        ) : (
          <>
            <Form.Item field="stdout" label={t('business.deploy.task.stdout')}>
              <Input.TextArea className="deploy-page__log" autoSize={{ minRows: 2, maxRows: 5 }} />
            </Form.Item>
            <Form.Item field="stderr" label={t('business.deploy.task.stderr')}>
              <Input.TextArea className="deploy-page__log" autoSize={{ minRows: 2, maxRows: 5 }} />
            </Form.Item>
          </>
        )}
        <Form.Item
          field="errorMessage"
          label={t('business.deploy.task.errorMessage')}
          rules={[
            {
              validator: (value, callback) => {
                if (String(value || '').trim() !== '') {
                  callback();
                  return;
                }
                callback(t('business.deploy.taskHost.markFailed.reasonRequired'));
              },
            },
          ]}
        >
          <Input />
        </Form.Item>
        <SubmitBar loading={submitting} onCancel={onClose} onSubmit={onSubmit} />
      </Form>
    </AppModal>
  );
}

interface StartSshModalProps {
  readonly visible: boolean;
  readonly t: TFunction;
  readonly form: FormInstance<StartDeployTaskPayload>;
  readonly credentials: DeployCredentialRow[];
  readonly startSubmitting: boolean;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}

function StartSshModal({
  visible,
  t,
  form,
  credentials,
  startSubmitting,
  onClose,
  onSubmit,
}: StartSshModalProps) {
  return (
    <AppModal
      title={t('business.deploy.task.startSshTitle')}
      visible={visible}
      footer={null}
      onCancel={onClose}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t('business.deploy.task.startSshHint')}
        </Typography.Paragraph>
        <Form form={form} layout="vertical">
          <Form.Item
            field="credentialRefId"
            label={t('business.deploy.task.credentialRefId')}
            rules={[{ required: true, message: t('business.deploy.task.credentialRefIdRequired') }]}
          >
            <Select placeholder={t('business.deploy.task.credentialRefIdPlaceholder')}>
              {credentials.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name}（{item.username} ·{' '}
                  {item.authMode === 'private_key'
                    ? t('business.deploy.task.authMode.privateKey')
                    : t('business.deploy.task.authMode.password')}
                  ）
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item
            field="hostFingerprint"
            label={t('business.deploy.task.hostFingerprint')}
            rules={[{ required: true, message: t('business.deploy.task.sshHostKeyRequired') }]}
          >
            <Input placeholder={t('business.deploy.task.hostFingerprintPlaceholder')} />
          </Form.Item>
          <SubmitBar loading={startSubmitting} onCancel={onClose} onSubmit={onSubmit} />
        </Form>
      </Space>
    </AppModal>
  );
}

export default function DeployTaskDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { hasPerm, isAdmin } = usePermission();
  const [form] = Form.useForm<MarkResultFormValues>();
  const [startForm] = Form.useForm<StartDeployTaskPayload>();
  const { task, error, loading, stale: detailStale, loadData, deny } = useDeployTaskSnapshot(id ? Number(id) : undefined);
  const [selectedHost, setSelectedHost] = useState<DeployTaskHostRow | null>(null);
  const [visible, setVisible] = useState(false);
  const [startVisible, setStartVisible] = useState(false);
  const [previewRequest, setPreviewRequest] = useState<{taskId: number; payload: StartDeployTaskPayload} | null>(null);
  const [commandConflictTaskId, setCommandConflictTaskId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [startSubmitting, setStartSubmitting] = useState(false);
  const [credentials, setCredentials] = useState<DeployCredentialRow[]>([]);
  const [rollbackChild, setRollbackChild] = useState<{ taskId: number; id: number } | null>(null);

  const canMark = hasPerm('business:deploy:task:mark-result');
  const canStart = hasPerm('business:deploy:task:start');
  const canCancel = hasPerm('business:deploy:task:cancel');
  const canPause = hasPerm('business:deploy:task:pause');
  const canResume = hasPerm('business:deploy:task:resume');
  const canRetry = hasPerm('business:deploy:task:retry');
  const canRollback = hasPerm('business:deploy:task:rollback');
  const canUpdate = hasPerm('business:deploy:task:update');
  const canDelete = hasPerm('business:deploy:task:delete');
  const canOpenServiceCatalog = hasPerm('business:service:list');

  const closeResultModal = useCallback(() => {
    setVisible(false);
    setSelectedHost(null);
    form.resetFields();
  }, [form]);

  const closeStartModal = useCallback(() => {
    setStartVisible(false);
    startForm.resetFields();
  }, [startForm]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      // Clear modal copies and selections when the task loses current access.
      if (!task) {
        closeResultModal(); closeStartModal(); setPreviewRequest(null); setCredentials([]);
      } else if (selectedHost && !task.hosts?.some((host) => host.id === selectedHost.id)) {
        closeResultModal();
      }
    });
    return () => { disposed = true; };
  }, [task, selectedHost, closeResultModal, closeStartModal]);

  const streamActive = Boolean(task && ['pending', 'running', 'pause_requested', 'cancel_requested'].includes(task.status));
  const streamConnected = useDeployTaskStream(task?.id, streamActive, () => { void loadData({ silent: true }); }, deny);

  useEffect(() => {
    if (
      !task ||
      (streamConnected && !detailStale) ||
      !['pending', 'running', 'pause_requested', 'cancel_requested'].includes(task.status)
    ) {
      return;
    }
    const timer = globalThis.setInterval(() => {
      void loadData({ silent: true });
    }, 5000);
    return () => globalThis.clearInterval(timer);
  }, [loadData, streamConnected, task, detailStale]);

  // Resolve the derived rollback task through the scoped endpoint so the link is
  // only shown for a task the current reader may already see.
  useEffect(() => {
    const taskId = task?.id;
    if (!taskId || !['success', 'failed'].includes(task?.status ?? '')) return;
    let cancelled = false;
    void getDeployRollbackTask(taskId)
      .then((rollback) => { if (!cancelled) setRollbackChild({ taskId, id: rollback.id }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [task?.id, task?.status]);

  // A result is only valid for the task it was loaded for; stale ids disappear
  // when the route changes without an extra state write inside the effect.
  const rollbackChildId = rollbackChild && rollbackChild.taskId === task?.id ? rollbackChild.id : null;

  const handleRollbackTask = async () => {
    if (!task || !canRollback) return;
    setSubmitting(true);
    try {
      const draft = await apiRequest<DeployTaskRow>({ url: `/business/deploy/tasks/${task.id}/rollback`, method: 'post' });
      navigate(`/business/deploy/task?editId=${draft.id}`);
    } catch (rollbackError) {
      if (isForbiddenRequestError(rollbackError)) deny();
      Message.error(isRequestError(rollbackError) && rollbackError.messageKey ? t(rollbackError.messageKey) : t('business.deploy.task.rollbackFailed'));
    } finally { setSubmitting(false); }
  };

  const heroStats = useMemo(
    () => [
      { key: 'total', label: t('business.deploy.task.hostTotal'), value: task?.hosts?.length || 0 },
      {
        key: 'success',
        label: t('business.deploy.task.status.success'),
        value: task?.hosts?.filter((item) => item.status === 'success').length || 0,
      },
      {
        key: 'failed',
        label: t('business.deploy.task.status.failed'),
        value: task?.hosts?.filter((item) => item.status === 'failed').length || 0,
      },
    ],
    [task, t],
  );

  const templateParamItems = useMemo(
    () =>
      Object.entries(task?.templateParams || {}).map(([key, value]) => ({
        label: key,
        value: String(value),
      })),
    [task],
  );

  const hostSummaryItems = useMemo(() => {
    const summary = summarizeTaskStatuses('deploy', (task?.hosts || []).map((item) => item.status));
    return [
      { key: 'pending', label: t('business.deploy.task.hostStatus.pending'), value: summary.pending },
      { key: 'running', label: t('business.deploy.task.hostStatus.running'), value: summary.running },
      { key: 'success', label: t('business.deploy.task.hostStatus.success'), value: summary.succeeded },
      { key: 'failed', label: t('business.deploy.task.hostStatus.failed'), value: summary.failed },
      { key: 'skipped', label: t('business.deploy.task.hostStatus.skipped'), value: summary.canceled },
      { key: 'retryable', label: t(taskStatusLabelKey('retryable')), value: summary.retryable },
      { key: 'unknown', label: t(taskStatusLabelKey('unknown')), value: summary.unknown },
    ];
  }, [task, t]);

  const taskFlowItems = useMemo(() => {
    const activeTaskStatus = (task?.status || 'draft') as DeployTaskStatus;
    return taskStatusFlow.map((item) => ({
      ...item,
      active: item.key === activeTaskStatus,
      reached: isTaskStatusReached(item.key, activeTaskStatus),
    }));
  }, [task]);

  const {
    canStartTask,
    canCancelTask,
    canPauseTask,
    canResumeTask,
    canRetryTask,
    canEditTask,
    canDeleteTask,
  } = resolveTaskActionPermissions(task, {
    canStart,
    canCancel,
    canPause,
    canResume,
    canRetry,
    canUpdate,
    canDelete,
  });

  const openResult = (row: DeployTaskHostRow) => {
    setSelectedHost(row);
    form.resetFields();
    form.setFieldsValue({ stdout: '', stderr: '', errorMessage: '' });
    setVisible(true);
  };

  const submitResult = useCallback(
    async (
      host: DeployTaskHostRow,
      payload: {
        status: 'success' | 'failed' | 'skipped';
        stdout?: string;
        stderr?: string;
        errorMessage?: string;
      },
    ) => {
      setSubmitting(true);
      try {
        await markDeployHostResult(host.id, {
          ...payload,
          executionVersion: host.executionVersion,
          remoteAttemptId: host.remoteAttemptId,
        });
        Message.success(t(host.remoteAttemptId ? 'business.deploy.taskHost.confirmRemoteStoppedSuccess' : 'business.deploy.task.markSuccess'));
        closeResultModal();
        await loadData();
      } finally {
        setSubmitting(false);
      }
    },
    [closeResultModal, loadData, t],
  );

  const handleSubmit = async () => {
    if (!selectedHost) return;
    let values: MarkResultFormValues;
    try {
      values = await form.validate();
    } catch {
      return;
    }
    await submitResult(selectedHost, { status: 'failed', ...values });
  };

  const handleStart = useCallback(
    async (payload?: StartDeployTaskPayload) => {
      if (!task) {
        return;
      }
      setPreviewRequest({ taskId: task.id, payload: payload || {} });
      closeStartModal();
    },
    [closeStartModal, task],
  );

  const openStart = useCallback(() => {
    if (!task) {
      return;
    }
    if (task.executorType !== 'ssh') {
      void handleStart();
      return;
    }
    startForm.resetFields();
    setStartVisible(true);
    void getDeployCredentialList()
      .then(setCredentials)
      .catch(() => setCredentials([]));
  }, [handleStart, startForm, task]);

  const submitStart = useCallback(async () => {
    const values = await startForm.validate();
    setStartSubmitting(true);
    try {
      await handleStart(values);
    } finally {
      setStartSubmitting(false);
    }
  }, [handleStart, startForm]);

  const handleCancelTask = useCallback(async () => {
    if (!task) {
      return;
    }
    setSubmitting(true);
    try {
      setCommandConflictTaskId(null);
      await cancelDeployTask(task.id, task.stateVersion);
      Message.success(t('business.deploy.task.cancelSuccess'));
      await loadData();
    } catch (error) {
      if (!isDeployTaskCommandConflict(error)) throw error;
      setCommandConflictTaskId(task.id);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }, [loadData, t, task]);

  const handleTaskControl = useCallback(
    async (action: 'pause' | 'resume' | 'retry') => {
      if (!task) return;
      setSubmitting(true);
      try {
        const controls = {
          pause: pauseDeployTask,
          resume: resumeDeployTask,
          retry: retryDeployTask,
        };
        setCommandConflictTaskId(null);
        await controls[action](task.id, task.stateVersion);
        Message.success(t(`business.deploy.task.${action}Success`));
        await loadData();
      } catch (error) {
        if (!isDeployTaskCommandConflict(error)) throw error;
        setCommandConflictTaskId(task.id);
        await loadData();
      } finally {
        setSubmitting(false);
      }
    },
    [loadData, t, task],
  );

  const handleDeleteTask = useCallback(async () => {
    if (!task) {
      return;
    }
    setSubmitting(true);
    try {
      await deleteDeployTask(task.id);
      Message.success(t('common.deleteSuccess'));
      navigate('/business/deploy/task');
    } finally {
      setSubmitting(false);
    }
  }, [navigate, t, task]);

  const columns = buildTaskHostColumns({ t, canMark, submitting, submitResult, openResult });

  const processColumns: ColumnProps<DeployTraceRow>[] = [
    {
      title: t('business.deploy.task.step'),
      width: 220,
      render: (_: unknown, row: DeployTraceRow) => (
        <Space direction="vertical" size={2}>
          <span>{row.stepName || row.packageName || '-'}</span>
          <Typography.Text type="secondary">
            {row.action ? t(`business.deploy.task.action.${row.action}`) : '-'}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t('business.deploy.template.stepTypeLabel'),
      dataIndex: 'stepType',
      width: 120,
      render: (_: unknown, row) =>
        row.stepType ? (
          <Tag color={stepTypeColorMap[row.stepType] || 'gray'}>
            {t(`business.deploy.template.stepType.${row.stepType}`)}
          </Tag>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.deploy.task.phase'),
      dataIndex: 'phase',
      width: 120,
      render: (_: unknown, row) =>
        row.phase ? (
          <Tag color={phaseColorMap[row.phase] || 'gray'}>
            {t(`business.deploy.task.phase.${row.phase}`)}
          </Tag>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.deploy.task.startedAt'),
      dataIndex: 'at',
      width: 180,
      render: (_: unknown, row) => (row.at ? formatDateTime(row.at) : '-'),
    },
    {
      title: t('business.deploy.task.message'),
      dataIndex: 'message',
      ellipsis: true,
      render: (_: unknown, row) => resolveDeployMessage(t, row.message),
    },
  ];

  const loadErrorState = renderLoadErrorState({ loading, error, t, loadData });
  if (loadErrorState) {
    return loadErrorState;
  }
  if (!task) {
    return (
      <PageContainer>
        <PageNotFound />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <TaskDetailHeader
        task={task}
        streamConnected={streamConnected && !detailStale}
        t={t}
        navigate={navigate}
      />
      <Space direction="vertical" size={16} className="system-page-template">
        {commandConflictTaskId === task.id && <Alert type="warning" role="status" content={t('business.deploy.task.commandConflict')} />}
        <TaskHeroCard task={task} t={t} heroStats={heroStats} />
        <StatusFlowCard t={t} taskFlowItems={taskFlowItems} />
        <TaskActionsCard
          task={task}
          t={t}
          navigate={navigate}
          canEditTask={canEditTask}
          canStartTask={canStartTask}
          canCancelTask={canCancelTask}
          canPauseTask={canPauseTask}
          canResumeTask={canResumeTask}
          canRetryTask={canRetryTask}
          canDeleteTask={canDeleteTask}
          startSubmitting={startSubmitting}
          submitting={submitting}
          openStart={openStart}
          handleCancelTask={handleCancelTask}
          handlePauseTask={() => void handleTaskControl('pause')}
          handleResumeTask={() => void handleTaskControl('resume')}
          handleRetryTask={() => void handleTaskControl('retry')}
          canRollbackTask={canRollback && ['success', 'failed'].includes(task.status)}
          handleRollbackTask={() => { void handleRollbackTask(); }}
          handleDeleteTask={handleDeleteTask}
        />
        <Card className="page-panel">
          <Descriptions column={2} data={buildTaskDetailItems(task, t, canOpenServiceCatalog, rollbackChildId)} />
        </Card>
        <TemplateParamsCard t={t} items={templateParamItems} />
        <Card className="page-panel system-list__table-card">
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <div className="deploy-page__section-top">
              <Space direction="vertical" size={2}>
                <Typography.Text style={{ fontWeight: 600 }}>
                  {t('business.deploy.task.hostExecutionTitle')}
                </Typography.Text>
                <Typography.Text type="secondary">
                  {t('business.deploy.task.hostSummaryHint')}
                </Typography.Text>
              </Space>
            </div>
            {hasRemoteUnknown('deploy', (task.hosts || []).map((item) => item.status)) ? (
              <Alert type="warning" content={t('business.shared.taskStatus.unknownHint')} closable={false} />
            ) : null}
            <div className="deploy-page__host-summary">
              {hostSummaryItems.map((item) => (
                <div key={item.key} className="deploy-page__host-summary-item">
                  <span className="deploy-page__host-summary-label">{item.label}</span>
                  <span className="deploy-page__host-summary-value">{item.value}</span>
                </div>
              ))}
            </div>
            <AsyncContentState
              loading={false}
              error={null}
              empty={!task.hosts?.length}
              emptyText={t('business.deploy.task.hostEmpty')}
              failedText={t('common.loadFailedDesc')}
              onRetry={() => void loadData()}
            >
              <AppTable
                rowKey="id"
                className="system-list__table"
                columns={columns}
                data={task.hosts}
                pagination={buildStandardPagination(t, { pageSize: 50 })}
              />
            </AsyncContentState>
          </Space>
        </Card>
        <DeployExecutionWorkbench key={task.id} task={task} stale={detailStale || (streamActive && !streamConnected)}
          renderHost={(host) => <HostTraceCards t={t} hosts={[host]} processColumns={processColumns} />} />
      </Space>
      {detailStale ? <p role="status">{t('business.deploy.task.refreshStale')}</p> : null}
      <MarkResultModal
          confirmRemote={Boolean(selectedHost?.remoteAttemptId)}
        visible={visible}
        t={t}
        form={form}
        submitting={submitting}
        onClose={closeResultModal}
        onSubmit={handleSubmit}
      />
      {previewRequest && <DeployTaskPreview key={`${previewRequest.taskId}:${JSON.stringify(previewRequest.payload)}`} taskId={previewRequest.taskId} payload={previewRequest.payload} onClose={() => setPreviewRequest(null)} onStarted={async () => { setPreviewRequest(null); Message.success(t('business.deploy.task.startSuccess')); await loadData(); }} />}
      <StartSshModal
        visible={startVisible}
        t={t}
        form={startForm}
        credentials={credentialsForTask(credentials, task.businessScopeId, isAdmin)}
        startSubmitting={startSubmitting}
        onClose={closeStartModal}
        onSubmit={submitStart}
      />
    </PageContainer>
  );
}
