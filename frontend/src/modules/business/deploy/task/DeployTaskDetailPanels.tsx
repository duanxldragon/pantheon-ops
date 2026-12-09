import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography,
} from '@arco-design/web-react';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import {
  IconDelete,
  IconEdit,
  IconLeft,
  IconPause,
  IconPlayArrow,
  IconRefresh,
} from '@arco-design/web-react/icon';
import {
  AppModal,
  PageEmpty,
  PageError,
  PageLoading,
} from '../../../../components';
import SubmitBar from '../../../../components/patterns/actions/SubmitBar';
import BusinessPageHeader from '../../shared/BusinessPageHeader';
import MetricCardGrid from '../../shared/MetricCardGrid';
import { hasRemoteUnknown, resolveTaskStatusKind, taskStatusTone } from '../../shared/taskStatus';
import type {
  DeployCredentialRow,
  DeployTaskHostRow,
  DeployTaskRow,
  DeployTaskStepRow,
  StartDeployTaskPayload,
} from '../api';
import {
  resolveDeployMessage,
  type DeployTaskStatus,
} from './DeployTaskDetailSections';

export type MarkResultFormValues = {
  stdout?: string;
  stderr?: string;
  errorMessage?: string;
};

export interface AsyncContentStateProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly empty: boolean;
  readonly emptyText: string;
  readonly failedText: string;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}

export function AsyncContentState({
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

export interface TaskOverviewCardProps {
  readonly task: DeployTaskRow;
  readonly t: TFunction;
  readonly navigate: (path: string) => void;
  readonly heroStats: ReadonlyArray<{ key: string; label: string; value: number }>;
  readonly taskFlowItems: ReadonlyArray<{
    key: DeployTaskStatus;
    kind: 'primary' | 'terminal' | 'cancel';
    active: boolean;
    reached: boolean;
  }>;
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

export function TaskOverviewCard({
  task,
  t,
  navigate,
  heroStats,
  taskFlowItems,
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
}: TaskOverviewCardProps) {
  return (
    <Card className="page-panel">
      <div className="deploy-page__section-top ops-mb-md">
        <Tag color={taskStatusTone(resolveTaskStatusKind('deploy', task.status))}>
          {t(`business.deploy.task.status.${task.status}`, {
            defaultValue: t(`business.dashboard.status.${task.status}`),
          })}
        </Tag>
        <Space wrap>
          {canEditTask ? (
            <Button
              icon={<IconEdit />}
              onClick={() => navigate(`/business/deploy/task?editId=${task.id}`)}
            >
              {t('common.edit')}
            </Button>
          ) : null}
          {canStartTask ? (
            <Button type="primary" loading={startSubmitting} onClick={() => openStart()}>
              {t('business.deploy.task.start')}
            </Button>
          ) : null}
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
          {canRollbackTask ? (
            <Popconfirm
              title={t('business.deploy.task.rollbackDraftConfirm')}
              onOk={handleRollbackTask}
            >
              <Button loading={submitting}>{t('business.deploy.task.rollbackDraft')}</Button>
            </Popconfirm>
          ) : null}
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
      <MetricCardGrid items={heroStats} />
      <ul
        className="deploy-page__status-flow ops-mt-md"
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
    </Card>
  );
}

export interface TaskDetailHeaderProps {
  readonly task: DeployTaskRow;
  readonly streamConnected: boolean;
  readonly returnHost?: DeployTaskHostRow;
  readonly canViewCmdbHost: boolean;
  readonly t: TFunction;
  readonly navigate: (path: string) => void;
}

export function TaskDetailHeader({
  task,
  streamConnected,
  returnHost,
  canViewCmdbHost,
  t,
  navigate,
}: TaskDetailHeaderProps) {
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
          {canViewCmdbHost && returnHost && returnHost.hostId > 0 ? (
            <Link to={`/business/cmdb/host/${returnHost.hostId}`}>
              <Button type={task.status === 'success' ? 'primary' : 'secondary'}>
                {t('business.deploy.result.backToHostNamed', { name: returnHost.hostname })}
              </Button>
            </Link>
          ) : null}
          <Button icon={<IconLeft />} onClick={() => navigate('/business/deploy/task')}>
            {t('common.back')}
          </Button>
        </Space>
      }
    />
  );
}

export type TaskMonitoringOutcome =
  | { status: 'enrolling'; endpoint: string }
  | { status: 'up'; targetId: number; endpoint: string; hostIp: string; hostname: string }
  | {
      status: 'probe-failed';
      targetId: number;
      endpoint: string;
      hostIp: string;
      hostname: string;
      error?: string;
    }
  | { status: 'enroll-failed'; endpoint: string; hostIp: string; hostname: string; error?: string };

export interface TaskExecutionOutcomeCardProps {
  readonly task: DeployTaskRow;
  readonly t: TFunction;
  readonly detailStale: boolean;
  readonly justAccepted: boolean;
  readonly returnHost?: DeployTaskHostRow;
  readonly canViewCmdbHost: boolean;
  readonly canViewMonitoring: boolean;
  readonly canCreateMonitoring: boolean;
  readonly canProbeMonitoring: boolean;
  readonly hasValidServiceLink: boolean;
  readonly monitoringOutcome: TaskMonitoringOutcome | null;
  readonly monitoringActionBusy: boolean;
  readonly onRefresh: () => void;
  readonly onLocateFailedHost: (host: DeployTaskHostRow) => void;
  readonly onEnrollMonitoring: () => void;
  readonly onRetryMonitoringProbe: () => void;
}

type TaskOutcomeKind =
  | 'unknown'
  | 'accepted'
  | 'running'
  | 'paused'
  | 'success'
  | 'partial-failure'
  | 'failed'
  | 'canceled'
  | 'draft';

const OUTCOME_ALERT_TYPE_MAP: Record<TaskOutcomeKind, 'info' | 'success' | 'warning' | 'error'> = {
  unknown: 'warning',
  accepted: 'info',
  running: 'info',
  paused: 'warning',
  success: 'success',
  'partial-failure': 'error',
  failed: 'error',
  canceled: 'warning',
  draft: 'info',
};

const OUTCOME_TITLE_KEY_MAP: Record<TaskOutcomeKind, string> = {
  unknown: 'business.deploy.result.outcome.unknownTitle',
  accepted: 'business.deploy.result.outcome.acceptedTitle',
  running: 'business.deploy.result.outcome.runningTitle',
  paused: 'business.deploy.result.outcome.pausedTitle',
  success: 'business.deploy.result.outcome.successTitle',
  'partial-failure': 'business.deploy.result.outcome.partialFailureTitle',
  failed: 'business.deploy.result.outcome.failedTitle',
  canceled: 'business.deploy.result.outcome.canceledTitle',
  draft: 'business.deploy.result.outcome.draftTitle',
};

const OUTCOME_DESC_KEY_MAP: Record<TaskOutcomeKind, string> = {
  unknown: 'business.deploy.result.outcome.unknownDesc',
  accepted: 'business.deploy.result.outcome.acceptedDesc',
  running: 'business.deploy.result.outcome.runningDesc',
  paused: 'business.deploy.result.outcome.pausedDesc',
  success: 'business.deploy.result.outcome.successDesc',
  'partial-failure': 'business.deploy.result.outcome.partialFailureDesc',
  failed: 'business.deploy.result.outcome.failedDesc',
  canceled: 'business.deploy.result.outcome.canceledDesc',
  draft: 'business.deploy.result.outcome.draftDesc',
};

function resolveTaskOutcomeKind(
  task: DeployTaskRow,
  justAccepted: boolean,
  succeededCount: number,
  failedCount: number,
  unknownRemote: boolean,
): TaskOutcomeKind {
  if (unknownRemote) return 'unknown';
  if (task.status === 'pending' || (justAccepted && task.status === 'draft')) return 'accepted';
  if (['running', 'pause_requested', 'cancel_requested'].includes(task.status)) return 'running';
  if (task.status === 'paused') return 'paused';
  if (task.status === 'success') return 'success';
  if (task.status === 'failed') {
    return succeededCount > 0 && failedCount > 0 ? 'partial-failure' : 'failed';
  }
  if (task.status === 'canceled') return 'canceled';
  return 'draft';
}

function buildFailedStepByHostMap(
  failedHosts: DeployTaskHostRow[],
  steps: DeployTaskStepRow[] | undefined,
): Map<number, { stepKey: string; attemptNo: number }> {
  const failedStepByHost = new Map<number, { stepKey: string; attemptNo: number }>();
  const allSteps = steps ?? [];
  for (const host of failedHosts) {
    const failedStep = allSteps
      .filter((step) => step.taskHostId === host.id && step.status === 'failed')
      .sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id)[0];
    if (failedStep) {
      failedStepByHost.set(host.id, {
        stepKey: failedStep.stepKey,
        attemptNo: failedStep.attemptNo,
      });
    }
  }
  return failedStepByHost;
}

function formatFailedStepBadge(failedStep: { stepKey: string; attemptNo: number }): string {
  return failedStep.attemptNo > 0
    ? `${failedStep.stepKey} · #${failedStep.attemptNo}`
    : failedStep.stepKey;
}

const MONITORING_STATUS_META: Record<
  TaskMonitoringOutcome['status'],
  { color: string; labelKey: string; hintKey?: string }
> = {
  enrolling: {
    color: 'arcoblue',
    labelKey: 'business.deploy.result.monitoringEnrolling',
  },
  up: {
    color: 'green',
    labelKey: 'business.deploy.result.monitoringUp',
  },
  'probe-failed': {
    color: 'orange',
    labelKey: 'business.deploy.result.monitoringProbeFailed',
    hintKey: 'business.deploy.result.monitoringProbeDecoupledHint',
  },
  'enroll-failed': {
    color: 'orange',
    labelKey: 'business.deploy.result.monitoringEnrollFailed',
    hintKey: 'business.deploy.result.monitoringEnrollDecoupledHint',
  },
};

function MonitoringActionButtons({
  t,
  monitoringOutcome,
  monitoringActionBusy,
  canEnrollReturnHost,
  canViewMonitoring,
  canCreateMonitoring,
  canProbeMonitoring,
  onEnrollMonitoring,
  onRetryMonitoringProbe,
}: Readonly<{
  t: TFunction;
  monitoringOutcome: TaskMonitoringOutcome | null;
  monitoringActionBusy: boolean;
  canEnrollReturnHost: boolean;
  canViewMonitoring: boolean;
  canCreateMonitoring: boolean;
  canProbeMonitoring: boolean;
  onEnrollMonitoring: () => void;
  onRetryMonitoringProbe: () => void;
}>) {
  const status = monitoringOutcome?.status;
  const showOpenTarget =
    canViewMonitoring && monitoringOutcome && (status === 'up' || status === 'probe-failed');

  return (
    <Space wrap>
      {canProbeMonitoring && status === 'probe-failed' ? (
        <Button size="small" loading={monitoringActionBusy} onClick={onRetryMonitoringProbe}>
          {t('business.deploy.result.monitoringRetryProbe')}
        </Button>
      ) : null}
      {canCreateMonitoring && status === 'enroll-failed' ? (
        <Button size="small" loading={monitoringActionBusy} onClick={onEnrollMonitoring}>
          {t('business.deploy.result.monitoringRetryEnroll')}
        </Button>
      ) : null}
      {!monitoringOutcome && canEnrollReturnHost ? (
        <Button
          size="small"
          type="secondary"
          loading={monitoringActionBusy}
          onClick={onEnrollMonitoring}
        >
          {t('business.deploy.result.monitoringOneClickEnroll')}
        </Button>
      ) : null}
      {showOpenTarget ? (
        <Link
          to={`/business/observability/monitoring?host=${encodeURIComponent(monitoringOutcome.hostname || monitoringOutcome.hostIp)}&ip=${encodeURIComponent(monitoringOutcome.hostIp)}`}
        >
          <Button size="small" type={status === 'up' ? 'primary' : 'secondary'}>
            {t('business.deploy.result.openMonitoring')}
          </Button>
        </Link>
      ) : null}
    </Space>
  );
}

function TaskMonitoringBanner({
  t,
  monitoringOutcome,
  monitoringActionBusy,
  returnHost,
  canViewMonitoring,
  canCreateMonitoring,
  canProbeMonitoring,
  onEnrollMonitoring,
  onRetryMonitoringProbe,
}: Readonly<{
  t: TFunction;
  monitoringOutcome: TaskMonitoringOutcome | null;
  monitoringActionBusy: boolean;
  returnHost?: DeployTaskHostRow;
  canViewMonitoring: boolean;
  canCreateMonitoring: boolean;
  canProbeMonitoring: boolean;
  onEnrollMonitoring: () => void;
  onRetryMonitoringProbe: () => void;
}>) {
  const canEnrollReturnHost = Boolean(
    canCreateMonitoring && returnHost && returnHost.hostId > 0 && returnHost.hostIp,
  );
  if (!monitoringOutcome && !canEnrollReturnHost) {
    return null;
  }
  const statusMeta = monitoringOutcome ? MONITORING_STATUS_META[monitoringOutcome.status] : null;
  const secondaryHintKey = monitoringOutcome
    ? statusMeta?.hintKey
    : 'business.deploy.result.monitoringNotEnrolledHint';

  return (
    <div
      className="deploy-result-monitoring"
      aria-label={t('business.deploy.result.monitoringTitle')}
    >
      <div className="deploy-result-monitoring__meta">
        <Space size={8} align="center" wrap>
          <Typography.Text className="deploy-result-monitoring__title">
            {t('business.deploy.result.monitoringTitle')}
          </Typography.Text>
          {statusMeta ? (
            <Tag color={statusMeta.color} size="small">
              {t(statusMeta.labelKey)}
            </Tag>
          ) : null}
          {monitoringOutcome ? (
            <Typography.Text type="secondary" className="deploy-result-monitoring__hint">
              {monitoringOutcome.endpoint}
            </Typography.Text>
          ) : null}
        </Space>
        {secondaryHintKey ? (
          <Typography.Text type="secondary" className="deploy-result-monitoring__hint">
            {t(secondaryHintKey)}
          </Typography.Text>
        ) : null}
      </div>
      <MonitoringActionButtons
        t={t}
        monitoringOutcome={monitoringOutcome}
        monitoringActionBusy={monitoringActionBusy}
        canEnrollReturnHost={canEnrollReturnHost}
        canViewMonitoring={canViewMonitoring}
        canCreateMonitoring={canCreateMonitoring}
        canProbeMonitoring={canProbeMonitoring}
        onEnrollMonitoring={onEnrollMonitoring}
        onRetryMonitoringProbe={onRetryMonitoringProbe}
      />
    </div>
  );
}

function TaskFailureSummaryPanel({
  t,
  failedHosts,
  steps,
  onLocateFailedHost,
}: Readonly<{
  t: TFunction;
  failedHosts: DeployTaskHostRow[];
  steps: DeployTaskStepRow[] | undefined;
  onLocateFailedHost: (host: DeployTaskHostRow) => void;
}>) {
  if (failedHosts.length === 0) {
    return null;
  }
  const failedStepByHost = buildFailedStepByHostMap(failedHosts, steps);
  return (
    <div
      className="deploy-result-failures"
      aria-label={t('business.deploy.result.failureSummaryTitle')}
    >
      <Typography.Text className="deploy-result-failures__title">
        {t('business.deploy.result.failureSummaryTitle')}
      </Typography.Text>
      <div className="deploy-result-failures__list">
        {failedHosts.slice(0, 5).map((host) => {
          const failedStep = failedStepByHost.get(host.id);
          const errText = host.errorMessage ? resolveDeployMessage(t, host.errorMessage) : '';
          return (
            <div key={host.id} className="deploy-result-failures__item">
              <div className="deploy-result-failures__meta">
                <Space size={6} wrap>
                  <Typography.Text className="deploy-result-failures__host">
                    {`${host.hostname} (${host.hostIp})`}
                  </Typography.Text>
                  {failedStep ? (
                    <Tag color="red" size="small">
                      {formatFailedStepBadge(failedStep)}
                    </Tag>
                  ) : null}
                </Space>
                {errText && errText !== '-' ? (
                  <Typography.Text
                    type="secondary"
                    className="deploy-result-failures__error"
                  >
                    {errText}
                  </Typography.Text>
                ) : null}
              </div>
              <Button size="small" status="danger" onClick={() => onLocateFailedHost(host)}>
                {t('business.deploy.result.locateFailureLog')}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TaskExecutionOutcomeCard({
  task,
  t,
  detailStale,
  justAccepted,
  returnHost,
  canViewCmdbHost,
  canViewMonitoring,
  canCreateMonitoring,
  canProbeMonitoring,
  hasValidServiceLink,
  monitoringOutcome,
  monitoringActionBusy,
  onRefresh,
  onLocateFailedHost,
  onEnrollMonitoring,
  onRetryMonitoringProbe,
}: TaskExecutionOutcomeCardProps) {
  const hosts = task.hosts ?? [];
  const failedHosts = hosts.filter((host) => host.status === 'failed');
  const succeededHosts = hosts.filter((host) => host.status === 'success');
  const unknownRemote =
    hosts.some((host) => Boolean(host.remoteAttemptId)) ||
    hasRemoteUnknown(
      'deploy',
      hosts.map((host) => host.status),
    );

  const outcomeKind = resolveTaskOutcomeKind(
    task,
    justAccepted,
    succeededHosts.length,
    failedHosts.length,
    unknownRemote,
  );

  if (outcomeKind === 'draft' && !detailStale) {
    return null;
  }

  return (
    <Card
      className="page-panel deploy-result-banner"
      aria-label={t('business.deploy.workbench.stepResult')}
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Alert
          type={OUTCOME_ALERT_TYPE_MAP[outcomeKind]}
          closable={false}
          title={t(OUTCOME_TITLE_KEY_MAP[outcomeKind])}
          content={t(OUTCOME_DESC_KEY_MAP[outcomeKind], {
            success: succeededHosts.length,
            failed: failedHosts.length,
            total: hosts.length || task.hostCount || 0,
          })}
          action={
            <Space wrap>
              {detailStale ? (
                <Button size="small" onClick={onRefresh}>
                  {t('common.refresh')}
                </Button>
              ) : null}
              {canViewCmdbHost && returnHost && returnHost.hostId > 0 ? (
                <Link to={`/business/cmdb/host/${returnHost.hostId}`}>
                  <Button size="small" type={outcomeKind === 'success' ? 'primary' : 'secondary'}>
                    {t('business.deploy.result.backToHost')}
                  </Button>
                </Link>
              ) : null}
              {hasValidServiceLink ? (
                <Link
                  to={`/business/service-catalog/instances?serviceId=${task.serviceId}&instanceId=${task.serviceInstanceId}`}
                >
                  <Button size="small">{t('business.deploy.result.openServiceInstance')}</Button>
                </Link>
              ) : null}
            </Space>
          }
        />
        {outcomeKind === 'success' ? (
          <TaskMonitoringBanner
            t={t}
            monitoringOutcome={monitoringOutcome}
            monitoringActionBusy={monitoringActionBusy}
            returnHost={returnHost}
            canViewMonitoring={canViewMonitoring}
            canCreateMonitoring={canCreateMonitoring}
            canProbeMonitoring={canProbeMonitoring}
            onEnrollMonitoring={onEnrollMonitoring}
            onRetryMonitoringProbe={onRetryMonitoringProbe}
          />
        ) : null}
        <TaskFailureSummaryPanel
          t={t}
          failedHosts={failedHosts}
          steps={task.steps}
          onLocateFailedHost={onLocateFailedHost}
        />
      </Space>
    </Card>
  );
}

export interface TemplateParamsCardProps {
  readonly t: TFunction;
  readonly items: Array<{ label: string; value: string }>;
}

export function TemplateParamsCard({ t, items }: TemplateParamsCardProps) {
  if (!items.length) {
    return null;
  }
  return (
    <Card className="page-panel">
      <Descriptions column={2} title={t('business.deploy.task.templateParams')} data={items} />
    </Card>
  );
}

export interface MarkResultModalProps {
  readonly confirmRemote: boolean;
  readonly visible: boolean;
  readonly t: TFunction;
  readonly form: FormInstance<MarkResultFormValues>;
  readonly submitting: boolean;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}

export function MarkResultModal({
  visible,
  confirmRemote,
  t,
  form,
  submitting,
  onClose,
  onSubmit,
}: MarkResultModalProps) {
  return (
    <AppModal
      title={t(
        confirmRemote
          ? 'business.deploy.taskHost.confirmRemoteStopped'
          : 'business.deploy.task.markFailedAction',
      )}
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

export interface StartSshModalProps {
  readonly visible: boolean;
  readonly t: TFunction;
  readonly form: FormInstance<StartDeployTaskPayload>;
  readonly credentials: DeployCredentialRow[];
  readonly startSubmitting: boolean;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
}

export function StartSshModal({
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
      <Space direction="vertical" size={12} className="ops-full-width">
        <Typography.Paragraph type="secondary" className="deploy-preview-summary__text">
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
            extra={t('business.deploy.workbench.hostKeyAutoPinNotice')}
          >
            <Input placeholder={t('business.deploy.task.hostFingerprintPlaceholder')} />
          </Form.Item>
          <SubmitBar loading={startSubmitting} onCancel={onClose} onSubmit={onSubmit} />
        </Form>
      </Space>
    </AppModal>
  );
}
