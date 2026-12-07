import DeployTaskPreview from './DeployTaskPreview';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from './DeployTaskDetailSections';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
  Timeline,
  Typography,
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
  getDeployTemplateDetail,
  markDeployHostResult,
  pauseDeployTask,
  resumeDeployTask,
  retryDeployTask,
  type DeployCredentialRow,
  type DeployTaskHostRow,
  type DeployTaskRow,
  type DeployTemplateRow,
  type StartDeployTaskPayload,
} from '../api';
import '../../../../assets/list-page.css';
import '../deploy.css';
import { apiRequest } from '@duanxldragon/pantheon-base-ui';
import { useDeployTaskSnapshot } from './useDeployTaskSnapshot';
import { useDeployTaskStream } from './useDeployTaskStream';
import { credentialsForTask } from './taskCredentials';
import { deployFixedTemplateCatalog } from '../catalog';
import DeployExecutionWorkbench from './DeployExecutionWorkbench';
import TemplateDagCanvas, { type DagStepRuntimeInfo } from '../template/TemplateDagCanvas';
import { analyzeTemplateDag } from '../template/dag';
import {
  clearPendingMonitoringIntent,
  readPendingMonitoringIntent,
} from './deployWorkbenchState';
import {
  createMonitoringTarget,
  getMonitoringTargetList,
  probeMonitoringTarget,
  type MonitoringTargetRow,
} from '../../observability/api';

const TEMPLATE_PARAM_LABEL_MAP: Record<string, string> = Object.fromEntries(
  deployFixedTemplateCatalog.flatMap((entry) => entry.parameters.map((param) => [param.key, param.labelKey])),
);

const statusColorMap: Record<string, string> = {
  pending: 'gray',
  running: 'arcoblue',
  success: 'green',
  failed: 'red',
  skipped: 'orange',
  canceled: 'orange',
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
    {
      title: t('business.deploy.task.host'),
      dataIndex: 'hostname',
      width: 180,
      render: (_: unknown, row) =>
        row.hostId > 0 ? (
          <Link to={`/business/cmdb/host/${row.hostId}`}>{row.hostname}</Link>
        ) : (
          row.hostname
        ),
    },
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

interface TaskOverviewCardProps {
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

function TaskOverviewCard({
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
    <Card className="page-panel system-page-hero">
      <div className="system-page-hero__top">
        <div className="system-page-hero__copy">
          <Space size={8} align="center" wrap>
            <span className="system-page-hero__eyebrow">{t('business.deploy.task.hero.eyebrow')}</span>
            <Tag color={taskStatusTone(resolveTaskStatusKind('deploy', task.status))}>
              {t(`business.deploy.task.status.${task.status}`, {
                defaultValue: t(`business.dashboard.status.${task.status}`),
              })}
            </Tag>
          </Space>
          <Typography.Title heading={5} className="system-page-hero__title">
            {task.name}
          </Typography.Title>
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
            <Popconfirm title={t('business.deploy.task.rollbackDraftConfirm')} onOk={handleRollbackTask}>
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
      <div className="deploy-page__hero-grid">
        {heroStats.map((item) => (
          <div key={item.key} className="deploy-page__metric">
            <span className="deploy-page__metric-label">{item.label}</span>
            <span className="deploy-page__metric-value">{item.value}</span>
          </div>
        ))}
      </div>
      <ul
        className="deploy-page__status-flow"
        style={{ listStyle: 'none', margin: '12px 0 0', padding: 0 }}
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

interface TaskDetailHeaderProps {
  readonly task: DeployTaskRow;
  readonly streamConnected: boolean;
  readonly returnHost?: DeployTaskHostRow;
  readonly canViewCmdbHost: boolean;
  readonly t: TFunction;
  readonly navigate: (path: string) => void;
}

function TaskDetailHeader({ task, streamConnected, returnHost, canViewCmdbHost, t, navigate }: TaskDetailHeaderProps) {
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
  | { status: 'probe-failed'; targetId: number; endpoint: string; hostIp: string; hostname: string; error?: string }
  | { status: 'enroll-failed'; endpoint: string; hostIp: string; hostname: string; error?: string };

interface TaskExecutionOutcomeCardProps {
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

function TaskExecutionOutcomeCard({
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
    hasRemoteUnknown('deploy', hosts.map((host) => host.status));

  let outcomeKind: 'unknown' | 'accepted' | 'running' | 'paused' | 'success' | 'partial-failure' | 'failed' | 'canceled' | 'draft';
  if (unknownRemote) {
    outcomeKind = 'unknown';
  } else if (task.status === 'pending' || (justAccepted && task.status === 'draft')) {
    outcomeKind = 'accepted';
  } else if (['running', 'pause_requested', 'cancel_requested'].includes(task.status)) {
    outcomeKind = 'running';
  } else if (task.status === 'paused') {
    outcomeKind = 'paused';
  } else if (task.status === 'success') {
    outcomeKind = 'success';
  } else if (task.status === 'failed' && succeededHosts.length > 0 && failedHosts.length > 0) {
    outcomeKind = 'partial-failure';
  } else if (task.status === 'failed') {
    outcomeKind = 'failed';
  } else if (task.status === 'canceled') {
    outcomeKind = 'canceled';
  } else {
    outcomeKind = 'draft';
  }

  if (outcomeKind === 'draft' && !detailStale) {
    return null;
  }

  const alertTypeMap: Record<typeof outcomeKind, 'info' | 'success' | 'warning' | 'error'> = {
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

  const titleKeyMap: Record<typeof outcomeKind, string> = {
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

  const descKeyMap: Record<typeof outcomeKind, string> = {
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

  const failedStepByHost = new Map<number, { stepKey: string; attemptNo: number }>();
  for (const host of failedHosts) {
    const failedStep = (task.steps ?? [])
      .filter((step) => step.taskHostId === host.id && step.status === 'failed')
      .sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id)[0];
    if (failedStep) {
      failedStepByHost.set(host.id, { stepKey: failedStep.stepKey, attemptNo: failedStep.attemptNo });
    }
  }

  return (
    <Card className="page-panel deploy-result-banner" aria-label={t('business.deploy.workbench.stepResult')}>
      <Space direction="vertical" size={12} className="ops-full-width">
        <Alert
          type={alertTypeMap[outcomeKind]}
          closable={false}
          title={t(titleKeyMap[outcomeKind])}
          content={t(descKeyMap[outcomeKind], {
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
                <Link to={`/business/service-catalog/instances?serviceId=${task.serviceId}&instanceId=${task.serviceInstanceId}`}>
                  <Button size="small">
                    {t('business.deploy.result.openServiceInstance')}
                  </Button>
                </Link>
              ) : null}
            </Space>
          }
        />
        {outcomeKind === 'success' && (monitoringOutcome || (canCreateMonitoring && returnHost && returnHost.hostId > 0 && returnHost.hostIp)) ? (
          <div className="deploy-result-monitoring" aria-label={t('business.deploy.result.monitoringTitle')}>
            <div className="deploy-result-monitoring__meta">
              <Space size={8} align="center" wrap>
                <Typography.Text className="deploy-result-monitoring__title">
                  {t('business.deploy.result.monitoringTitle')}
                </Typography.Text>
                {monitoringOutcome?.status === 'enrolling' ? (
                  <Tag color="arcoblue" size="small">
                    {t('business.deploy.result.monitoringEnrolling')}
                  </Tag>
                ) : null}
                {monitoringOutcome?.status === 'up' ? (
                  <Tag color="green" size="small">
                    {t('business.deploy.result.monitoringUp')}
                  </Tag>
                ) : null}
                {monitoringOutcome?.status === 'probe-failed' ? (
                  <Tag color="orange" size="small">
                    {t('business.deploy.result.monitoringProbeFailed')}
                  </Tag>
                ) : null}
                {monitoringOutcome?.status === 'enroll-failed' ? (
                  <Tag color="orange" size="small">
                    {t('business.deploy.result.monitoringEnrollFailed')}
                  </Tag>
                ) : null}
                {monitoringOutcome ? (
                  <Typography.Text type="secondary" className="deploy-result-monitoring__hint">
                    {monitoringOutcome.endpoint}
                  </Typography.Text>
                ) : null}
              </Space>
              {monitoringOutcome?.status === 'probe-failed' ? (
                <Typography.Text type="secondary" className="deploy-result-monitoring__hint">
                  {t('business.deploy.result.monitoringProbeDecoupledHint')}
                </Typography.Text>
              ) : null}
              {monitoringOutcome?.status === 'enroll-failed' ? (
                <Typography.Text type="secondary" className="deploy-result-monitoring__hint">
                  {t('business.deploy.result.monitoringEnrollDecoupledHint')}
                </Typography.Text>
              ) : null}
              {!monitoringOutcome ? (
                <Typography.Text type="secondary" className="deploy-result-monitoring__hint">
                  {t('business.deploy.result.monitoringNotEnrolledHint')}
                </Typography.Text>
              ) : null}
            </div>
            <Space wrap>
              {canProbeMonitoring && monitoringOutcome?.status === 'probe-failed' ? (
                <Button size="small" loading={monitoringActionBusy} onClick={onRetryMonitoringProbe}>
                  {t('business.deploy.result.monitoringRetryProbe')}
                </Button>
              ) : null}
              {monitoringOutcome?.status === 'enroll-failed' && canCreateMonitoring ? (
                <Button size="small" loading={monitoringActionBusy} onClick={onEnrollMonitoring}>
                  {t('business.deploy.result.monitoringRetryEnroll')}
                </Button>
              ) : null}
              {!monitoringOutcome && canCreateMonitoring && returnHost && returnHost.hostId > 0 && returnHost.hostIp ? (
                <Button size="small" type="secondary" loading={monitoringActionBusy} onClick={onEnrollMonitoring}>
                  {t('business.deploy.result.monitoringOneClickEnroll')}
                </Button>
              ) : null}
              {canViewMonitoring && monitoringOutcome && (monitoringOutcome.status === 'up' || monitoringOutcome.status === 'probe-failed') ? (
                <Link
                  to={`/business/observability/monitoring?host=${encodeURIComponent(monitoringOutcome.hostname || monitoringOutcome.hostIp)}&ip=${encodeURIComponent(monitoringOutcome.hostIp)}`}
                >
                  <Button size="small" type={monitoringOutcome.status === 'up' ? 'primary' : 'secondary'}>
                    {t('business.deploy.result.openMonitoring')}
                  </Button>
                </Link>
              ) : null}
            </Space>
          </div>
        ) : null}
        {failedHosts.length > 0 ? (
          <div className="deploy-result-failures" aria-label={t('business.deploy.result.failureSummaryTitle')}>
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
                            {`${failedStep.stepKey}${failedStep.attemptNo > 0 ? ` · #${failedStep.attemptNo}` : ''}`}
                          </Tag>
                        ) : null}
                      </Space>
                      {errText && errText !== '-' ? (
                        <Typography.Text type="secondary" className="deploy-result-failures__error">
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
        ) : null}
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

export default function DeployTaskDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [detailSearchParams, setDetailSearchParams] = useSearchParams();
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
  const [taskTemplate, setTaskTemplate] = useState<DeployTemplateRow | null>(null);

  const canMark = hasPerm('business:deploy:task:mark-result');
  const canStart = hasPerm('business:deploy:task:start');
  const canCancel = hasPerm('business:deploy:task:cancel');
  const canPause = hasPerm('business:deploy:task:pause');
  const canResume = hasPerm('business:deploy:task:resume');
  const canRetry = hasPerm('business:deploy:task:retry');
  const canRollback = hasPerm('business:deploy:task:rollback');
  const canUpdate = hasPerm('business:deploy:task:update');
  const canDelete = hasPerm('business:deploy:task:delete');
  const canListCredentials = hasPerm('business:deploy:credential:list');
  const canOpenServiceCatalog = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewCmdbHost = hasPerm('business:cmdb:host:detail');
  const canViewMonitoring = hasPerm('business:observability:metric_source:view');
  const canCreateMonitoring = hasPerm('business:observability:metric_source:create');
  const canProbeMonitoring = hasPerm('business:observability:metric_source:update');
  const workbenchSectionRef = useRef<HTMLDivElement | null>(null);
  const [monitoringOutcome, setMonitoringOutcome] = useState<(TaskMonitoringOutcome & { taskId: number }) | null>(null);
  const [monitoringActionBusyTaskId, setMonitoringActionBusyTaskId] = useState<number | null>(null);
  const handledMonitoringTaskRef = useRef<number | null>(null);
  const currentTaskIdRef = useRef<number>(0);
  const lastMonitoringArgsRef = useRef<{
    taskId: number;
    hostId: number;
    hostIp: string;
    hostname: string;
    businessScopeId: number;
    port: number;
    metricsPath: string;
  } | null>(null);

  useEffect(() => {
    currentTaskIdRef.current = task?.id ?? 0;
  }, [task?.id]);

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

  // Load template steps for orchestrated DAG tasks so the execution flowchart
  // mirrors the template DAG with live per-step status and duration badges.
  useEffect(() => {
    const templateId = task?.templateId;
    if (!templateId || templateId <= 0) return;
    let cancelled = false;
    void getDeployTemplateDetail(templateId)
      .then((detail) => { if (!cancelled) setTaskTemplate(detail); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [task?.templateId]);

  const taskDagCheck = useMemo(() => {
    if (!task?.templateId || !taskTemplate || taskTemplate.id !== task.templateId) return null;
    if (!taskTemplate.steps || taskTemplate.steps.length === 0) return null;
    return analyzeTemplateDag(taskTemplate.steps);
  }, [task?.templateId, taskTemplate]);

  const activeHostForDag = useMemo(() => {
    const hosts = task?.hosts ?? [];
    if (hosts.length === 0) return undefined;
    const requestedHostId = detailSearchParams.get('host');
    return hosts.find((host) => String(host.id) === requestedHostId)
      ?? hosts.find((host) => host.status === 'failed')
      ?? hosts[0];
  }, [detailSearchParams, task?.hosts]);

  const { stepRuntimeByCode, stepIdByCode } = useMemo(() => {
    const runtime: Record<string, DagStepRuntimeInfo> = {};
    const ids: Record<string, number> = {};
    if (!activeHostForDag) return { stepRuntimeByCode: runtime, stepIdByCode: ids };
    const hostSteps = (task?.steps ?? []).filter((step) => step.taskHostId === activeHostForDag.id);
    for (const step of hostSteps) {
      const startMs = step.startedAt ? Date.parse(step.startedAt) : Number.NaN;
      const endMs = step.finishedAt ? Date.parse(step.finishedAt) : Number.NaN;
      const durationSec =
        Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
          ? Math.max(0, Math.round((endMs - startMs) / 1000))
          : undefined;
      runtime[step.stepKey] = {
        status: step.status,
        durationSec,
        attemptNo: step.attemptNo,
      };
      ids[step.stepKey] = step.id;
    }
    return { stepRuntimeByCode: runtime, stepIdByCode: ids };
  }, [activeHostForDag, task?.steps]);

  const activeDagStepIndex = useMemo(() => {
    if (!taskDagCheck) return null;
    const selectedStepId = detailSearchParams.get('step');
    if (!selectedStepId) return null;
    const matchedCode = Object.entries(stepIdByCode).find(([, stepId]) => String(stepId) === selectedStepId)?.[0];
    if (!matchedCode) return null;
    const node = taskDagCheck.nodes.find((item) => item.code === matchedCode);
    return node ? node.index : null;
  }, [detailSearchParams, stepIdByCode, taskDagCheck]);

  const handleSelectDagStep = useCallback((stepCode: string) => {
    const stepId = stepIdByCode[stepCode];
    if (!stepId || !activeHostForDag) return;
    const next = new URLSearchParams(detailSearchParams);
    next.set('host', String(activeHostForDag.id));
    next.set('step', String(stepId));
    next.delete('firstError');
    setDetailSearchParams(next, { replace: true });
  }, [activeHostForDag, detailSearchParams, setDetailSearchParams, stepIdByCode]);

  const handleLocateFailedHost = useCallback((host: DeployTaskHostRow) => {
    const failedStep = (task?.steps ?? [])
      .filter((step) => step.taskHostId === host.id && step.status === 'failed')
      .sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id)[0];
    const next = new URLSearchParams(detailSearchParams);
    next.set('host', String(host.id));
    next.set('attempt', failedStep && failedStep.attemptNo > 0 ? String(failedStep.attemptNo) : 'all');
    if (failedStep) {
      next.set('step', String(failedStep.id));
    } else {
      next.delete('step');
    }
    next.set('stream', 'stderr');
    next.set('firstError', '1');
    setDetailSearchParams(next, { replace: true });
    const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    workbenchSectionRef.current?.scrollIntoView?.({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [detailSearchParams, setDetailSearchParams, task?.steps]);

  const originHostParam = Number(detailSearchParams.get('originHostId') || 0);
  const returnHost = useMemo(() => {
    const hosts = task?.hosts ?? [];
    if (originHostParam > 0) {
      const matched = hosts.find((host) => host.hostId === originHostParam);
      if (matched) return matched;
    }
    if (hosts.length === 1 && hosts[0].hostId > 0) {
      return hosts[0];
    }
    return undefined;
  }, [originHostParam, task?.hosts]);

  const hasValidServiceLink = Boolean(
    canOpenServiceCatalog && task && task.serviceId > 0 && task.serviceInstanceId > 0,
  );
  const justAccepted = detailSearchParams.get('accepted') === '1';

  const activeMonitoringOutcome =
    monitoringOutcome && task && monitoringOutcome.taskId === task.id ? monitoringOutcome : null;
  const monitoringActionBusy = Boolean(task && monitoringActionBusyTaskId === task.id);

  const enrollAndProbeMonitoring = useCallback(
    async (
      taskId: number,
      args: {
        hostId: number;
        hostIp: string;
        hostname: string;
        businessScopeId: number;
        port: number;
        metricsPath: string;
      },
    ) => {
      lastMonitoringArgsRef.current = { taskId, ...args };
      const endpoint = `http://${args.hostIp}:${args.port}`;
      const metricsPath = args.metricsPath || '/metrics';
      setMonitoringActionBusyTaskId(taskId);
      setMonitoringOutcome({ taskId, status: 'enrolling', endpoint });
      try {
        let target: MonitoringTargetRow | undefined;
        if (canViewMonitoring) {
          try {
            const listResp = await getMonitoringTargetList(undefined, true, args.hostId);
            target = (listResp.items || []).find(
              (item) => item.hostId === args.hostId && item.endpoint === endpoint,
            );
          } catch {
            target = undefined;
          }
        }
        if (currentTaskIdRef.current !== taskId) return;
        if (!target) {
          target = await createMonitoringTarget({
            businessScopeId: args.businessScopeId > 0 ? args.businessScopeId : undefined,
            hostId: args.hostId,
            targetType: 'host',
            targetName: args.hostname || args.hostIp,
            endpoint,
            metricsPath,
          });
        }
        if (currentTaskIdRef.current !== taskId) return;
        if (!canProbeMonitoring) {
          setMonitoringOutcome({
            taskId,
            status: 'probe-failed',
            targetId: target.id,
            endpoint: target.endpoint || endpoint,
            hostIp: args.hostIp,
            hostname: args.hostname,
          });
          return;
        }
        try {
          const probeResp = await probeMonitoringTarget(target.id);
          if (currentTaskIdRef.current !== taskId) return;
          const isUp = probeResp.healthStatus === 'up' || probeResp.status === 'online';
          if (isUp) {
            setMonitoringOutcome({
              taskId,
              status: 'up',
              targetId: target.id,
              endpoint: target.endpoint || endpoint,
              hostIp: args.hostIp,
              hostname: args.hostname,
            });
          } else {
            setMonitoringOutcome({
              taskId,
              status: 'probe-failed',
              targetId: target.id,
              endpoint: target.endpoint || endpoint,
              hostIp: args.hostIp,
              hostname: args.hostname,
              error: probeResp.lastError,
            });
          }
        } catch (probeErr) {
          if (currentTaskIdRef.current !== taskId) return;
          setMonitoringOutcome({
            taskId,
            status: 'probe-failed',
            targetId: target.id,
            endpoint: target.endpoint || endpoint,
            hostIp: args.hostIp,
            hostname: args.hostname,
            error: probeErr instanceof Error ? probeErr.message : undefined,
          });
        }
      } catch (enrollErr) {
        if (currentTaskIdRef.current !== taskId) return;
        setMonitoringOutcome({
          taskId,
          status: 'enroll-failed',
          endpoint,
          hostIp: args.hostIp,
          hostname: args.hostname,
          error: enrollErr instanceof Error ? enrollErr.message : undefined,
        });
      } finally {
        setMonitoringActionBusyTaskId((prev) => (prev === taskId ? null : prev));
      }
    },
    [canProbeMonitoring, canViewMonitoring],
  );

  const handleRetryMonitoringProbe = useCallback(async () => {
    if (
      !canProbeMonitoring ||
      !activeMonitoringOutcome ||
      (activeMonitoringOutcome.status !== 'probe-failed' && activeMonitoringOutcome.status !== 'up')
    ) {
      return;
    }
    const { taskId, targetId, endpoint, hostIp, hostname } = activeMonitoringOutcome;
    setMonitoringActionBusyTaskId(taskId);
    try {
      const probeResp = await probeMonitoringTarget(targetId);
      if (currentTaskIdRef.current !== taskId) return;
      const isUp = probeResp.healthStatus === 'up' || probeResp.status === 'online';
      setMonitoringOutcome({
        taskId,
        status: isUp ? 'up' : 'probe-failed',
        targetId,
        endpoint,
        hostIp,
        hostname,
        error: isUp ? undefined : probeResp.lastError,
      });
    } catch (probeErr) {
      if (currentTaskIdRef.current !== taskId) return;
      setMonitoringOutcome({
        taskId,
        status: 'probe-failed',
        targetId,
        endpoint,
        hostIp,
        hostname,
        error: probeErr instanceof Error ? probeErr.message : undefined,
      });
    } finally {
      setMonitoringActionBusyTaskId((prev) => (prev === taskId ? null : prev));
    }
  }, [activeMonitoringOutcome, canProbeMonitoring]);

  const handleOneClickEnrollMonitoring = useCallback(() => {
    if (!task) return;
    if (
      activeMonitoringOutcome?.status === 'enroll-failed' &&
      lastMonitoringArgsRef.current &&
      lastMonitoringArgsRef.current.taskId === task.id
    ) {
      const { hostId, hostIp, hostname, businessScopeId, port, metricsPath } = lastMonitoringArgsRef.current;
      void enrollAndProbeMonitoring(task.id, { hostId, hostIp, hostname, businessScopeId, port, metricsPath });
      return;
    }
    if (!returnHost || returnHost.hostId <= 0 || !returnHost.hostIp) return;
    void enrollAndProbeMonitoring(task.id, {
      hostId: returnHost.hostId,
      hostIp: returnHost.hostIp,
      hostname: returnHost.hostname || returnHost.hostIp,
      businessScopeId: task.businessScopeId || 0,
      port: 9100,
      metricsPath: '/metrics',
    });
  }, [activeMonitoringOutcome?.status, enrollAndProbeMonitoring, returnHost, task]);

  useEffect(() => {
    if (!task || task.status !== 'success') return;
    if (handledMonitoringTaskRef.current === task.id) return;
    const intent = readPendingMonitoringIntent(task.id);
    if (intent && canCreateMonitoring) {
      handledMonitoringTaskRef.current = task.id;
      clearPendingMonitoringIntent(task.id);
      queueMicrotask(() => {
        void enrollAndProbeMonitoring(task.id, intent);
      });
      return;
    }
    if (!canViewMonitoring || !returnHost || returnHost.hostId <= 0) return;
    handledMonitoringTaskRef.current = task.id;
    let active = true;
    void getMonitoringTargetList(undefined, true, returnHost.hostId)
      .then((resp) => {
        if (!active) return;
        const existing = (resp.items || []).find((item) => item.hostId === returnHost.hostId);
        if (!existing) return;
        const isUp = existing.healthStatus === 'up' || existing.status === 'online';
        setMonitoringOutcome({
          taskId: task.id,
          status: isUp ? 'up' : 'probe-failed',
          targetId: existing.id,
          endpoint: existing.endpoint,
          hostIp: returnHost.hostIp || existing.hostIp || '',
          hostname: returnHost.hostname || existing.hostName || existing.targetName || '',
          error: existing.lastError,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [canCreateMonitoring, canViewMonitoring, enrollAndProbeMonitoring, returnHost, task]);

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
        label: TEMPLATE_PARAM_LABEL_MAP[key] ? t(TEMPLATE_PARAM_LABEL_MAP[key]) : key,
        value: String(value),
      })),
    [t, task],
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
    if (canListCredentials) {
      void getDeployCredentialList()
        .then(setCredentials)
        .catch(() => setCredentials([]));
    } else {
      setCredentials([]);
    }
  }, [canListCredentials, handleStart, startForm, task]);

  const submitStart = useCallback(async () => {
    const values = await startForm.validate();
    const trimmedFingerprint = (values.hostFingerprint || '').trim();
    const payload: StartDeployTaskPayload = {
      ...values,
      hostFingerprint: trimmedFingerprint || undefined,
      autoPinHostKey: !trimmedFingerprint,
    };
    setStartSubmitting(true);
    try {
      await handleStart(payload);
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
        returnHost={returnHost}
        canViewCmdbHost={canViewCmdbHost}
        t={t}
        navigate={navigate}
      />
      <Space direction="vertical" size={16} className="system-page-template">
        {commandConflictTaskId === task.id && <Alert type="warning" role="status" content={t('business.deploy.task.commandConflict')} />}
        <TaskExecutionOutcomeCard
          task={task}
          t={t}
          detailStale={detailStale}
          justAccepted={justAccepted}
          returnHost={returnHost}
          canViewCmdbHost={canViewCmdbHost}
          canViewMonitoring={canViewMonitoring}
          canCreateMonitoring={canCreateMonitoring}
          canProbeMonitoring={canProbeMonitoring}
          hasValidServiceLink={hasValidServiceLink}
          monitoringOutcome={activeMonitoringOutcome}
          monitoringActionBusy={monitoringActionBusy}
          onRefresh={() => void loadData()}
          onLocateFailedHost={handleLocateFailedHost}
          onEnrollMonitoring={handleOneClickEnrollMonitoring}
          onRetryMonitoringProbe={() => void handleRetryMonitoringProbe()}
        />
        <TaskOverviewCard
          task={task}
          t={t}
          navigate={navigate}
          heroStats={heroStats}
          taskFlowItems={taskFlowItems}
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
        {taskDagCheck && taskDagCheck.nodes.length > 0 ? (
          <Card className="page-panel">
            <TemplateDagCanvas
              dagCheck={taskDagCheck}
              readOnly
              activeStepIndex={activeDagStepIndex}
              stepRuntimeByCode={stepRuntimeByCode}
              onSelectStepCode={handleSelectDagStep}
            />
          </Card>
        ) : null}
        <div ref={workbenchSectionRef}>
        <Card className="page-panel">
          <DeployExecutionWorkbench
            key={task.id}
            task={task}
            stale={detailStale || (streamActive && !streamConnected)}
            renderHost={(host) => {
              const traceRows = buildTraceRows(host);
              const errText = host.errorMessage ? resolveDeployMessage(t, host.errorMessage) : '';
              if (!errText && traceRows.length === 0) return null;
              return (
                <Space direction="vertical" size={12} className="ops-full-width">
                  {errText ? <Alert type="error" content={errText} closable={false} /> : null}
                  {traceRows.length > 0 ? (
                    <Timeline>
                      {traceRows.map((tr) => (
                        <Timeline.Item
                          key={tr.traceKey}
                          dotColor="arcoblue"
                          label={tr.at ? formatDateTime(tr.at) : '-'}
                        >
                          <Space size={6} wrap>
                            {tr.phase ? <Tag size="small">{tr.phase}</Tag> : null}
                            <Typography.Text>{resolveDeployMessage(t, tr.message)}</Typography.Text>
                          </Space>
                        </Timeline.Item>
                      ))}
                    </Timeline>
                  ) : null}
                </Space>
              );
            }}
          />
        </Card>
        </div>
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
                onRow={(record) => ({
                  onClick: () => {
                    const next = new URLSearchParams(detailSearchParams);
                    next.set('host', String(record.id));
                    next.delete('step');
                    next.delete('firstError');
                    setDetailSearchParams(next, { replace: true });
                  },
                })}
                pagination={buildStandardPagination(t, { pageSize: 50 })}
              />
            </AsyncContentState>
          </Space>
        </Card>
        <Card className="page-panel">
          <Descriptions column={2} data={buildTaskDetailItems(task, t, canOpenServiceCatalog, rollbackChildId)} />
        </Card>
        <TemplateParamsCard t={t} items={templateParamItems} />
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
      {previewRequest && <DeployTaskPreview key={`${previewRequest.taskId}:${JSON.stringify(previewRequest.payload)}`} taskId={previewRequest.taskId} taskStateVersion={task.stateVersion} payload={previewRequest.payload} canStart={canStart} onClose={() => setPreviewRequest(null)} onStarted={async () => { setPreviewRequest(null); Message.success(t('business.deploy.task.startSuccess')); await loadData(); }} />}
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
