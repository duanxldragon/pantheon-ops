import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import { Space, Tag } from '@arco-design/web-react';
import { isRequestError } from '../../../../api/request';
import { formatDateTime } from '../../../../core/format/dateTime';
import type { DeployTaskHostRow, DeployTaskRow } from '../api';

// Pure detail-page model helpers: status transitions, message resolution,
// trace rows, descriptions and action permissions. Keeping them out of the
// page component leaves the page to data loading and layout only.

export type DeployTaskStatus = 'draft' | 'pending' | 'running' | 'success' | 'failed' | 'canceled';

const taskStatusReachedPredecessors: Partial<Record<DeployTaskStatus, DeployTaskStatus[]>> = {
  running: ['draft', 'pending'],
  success: ['draft', 'pending', 'running'],
  failed: ['draft', 'pending', 'running'],
  canceled: ['draft', 'pending', 'running'],
};

export function isTaskStatusReached(key: DeployTaskStatus, active: DeployTaskStatus): boolean {
  if (key === active) {
    return true;
  }
  return (taskStatusReachedPredecessors[active] || []).includes(key);
}

export const isTaskNotFoundError = (error: unknown) =>
  isRequestError(error) &&
  (error.status === 404 ||
    error.code === 404 ||
    error.messageKey === 'business.deploy.task.notFound');

export function resolveDeployMessage(t: (key: string) => string, value?: string) {
  if (!value) {
    return '-';
  }
  return value.startsWith('business.deploy.') ? t(value) : value;
}

export type DeployTraceRow = NonNullable<DeployTaskHostRow['traceSteps']>[number] & {
  traceKey: string;
};

export function buildTraceRows(host: DeployTaskHostRow): DeployTraceRow[] {
  return (host.traceSteps || []).map((item, index) => ({
    ...item,
    traceKey: `${host.id}-${item.phase || ''}-${item.at || ''}-${index}`,
  }));
}

export function buildTaskProfileItems(task: DeployTaskRow, t: TFunction, canOpenServiceCatalog: boolean, rollbackChildId?: number | null) {
  const serviceLabel = task.serviceId > 0 ? task.serviceName || `#${task.serviceId}` : '-';
  const instanceLabel = task.serviceInstanceId > 0 ? task.serviceInstanceName || `#${task.serviceInstanceId}` : '-';
  return [
    {
      label: t('business.deploy.task.source'),
      value: task.templateName
        ? `${task.templateName} ${task.templateVersion}`
        : t('business.deploy.task.sourcePackage'),
    },
    {
      label: t('business.deploy.task.package'),
      value: `${task.packageName} ${task.packageVersion}`,
    },
    {
      label: t('business.deploy.task.action'),
      value: t(`business.deploy.task.action.${task.action || 'install'}`),
    },
    {
      label: t('business.deploy.package.executionMode'),
      value: t(`business.deploy.package.executionMode.${task.executionMode}`),
    },
    {
      label: t('business.deploy.task.templateParams'),
      value:
        task.templateParams && Object.keys(task.templateParams).length > 0
          ? t('business.deploy.task.templateParams.present')
          : '-',
    },
    {
      label: t('business.deploy.task.status'),
      value: t(`business.deploy.task.status.${task.status}`),
    },
    {
      label: t('business.deploy.task.targetType'),
      value: t(`business.deploy.task.targetType.${task.targetType}`),
    },
    { label: t('business.deploy.task.businessScope'), value: task.businessScopeName || '-' },
    {
      label: t('business.deploy.task.service'),
      value: canOpenServiceCatalog && task.serviceId > 0
        ? <Link to={`/business/service-catalog/instances?serviceId=${task.serviceId}`}>{serviceLabel}</Link>
        : serviceLabel,
    },
    {
      label: t('business.deploy.task.serviceInstance'),
      value: canOpenServiceCatalog && task.serviceInstanceId > 0
        ? <Link to={`/business/service-catalog/instances?serviceId=${task.serviceId}&instanceId=${task.serviceInstanceId}`}>{instanceLabel}</Link>
        : instanceLabel,
    },
    {
      label: t('business.deploy.task.executorType'),
      value:
        task.executorType === 'agent' ? (
          <Space size={4}>
            <span>{t('business.deploy.task.executorType.agent')}</span>
            <Tag color="orangered">{t('business.deploy.task.executorType.unsupported')}</Tag>
          </Space>
        ) : (
          t(`business.deploy.task.executorType.${task.executorType}`)
        ),
    },
    { label: t('business.deploy.task.externalTaskId'), value: task.externalTaskId || '-' },
    ...(task.rollbackTaskId
      ? [{
          label: t('business.deploy.task.rollbackOf'),
          value: (
            <Link to={`/business/deploy/task/${task.rollbackTaskId}`}>
              {`#${task.rollbackTaskId}`}
            </Link>
          ),
        }]
      : []),
    ...(rollbackChildId
      ? [{
          label: t('business.deploy.task.rollbackTask'),
          value: (
            <Link to={`/business/deploy/task/${rollbackChildId}`}>
              {`#${rollbackChildId}`}
            </Link>
          ),
        }]
      : []),
  ];
}

export function buildTaskExecutionItems(task: DeployTaskRow, t: TFunction) {
  return [
    {
      label: t('business.deploy.task.startedAt'),
      value: task.startedAt ? formatDateTime(task.startedAt) : '-',
    },
    {
      label: t('business.deploy.task.finishedAt'),
      value: task.finishedAt ? formatDateTime(task.finishedAt) : '-',
    },
    {
      label: t('business.deploy.task.duration'),
      value: task.durationSeconds ? `${task.durationSeconds}s` : '-',
    },
    { label: t('business.deploy.task.hostCount'), value: task.hostCount || 0 },
    { label: t('business.deploy.task.successCount'), value: task.successCount || 0 },
    { label: t('business.deploy.task.failedCount'), value: task.failedCount || 0 },
    { label: t('business.deploy.task.runningCount'), value: task.runningCount || 0 },
    { label: t('business.deploy.task.skippedCount'), value: task.skippedCount || 0 },
    { label: t('business.deploy.task.remark'), value: task.remark || '-' },
  ];
}

export function buildTaskDetailItems(task: DeployTaskRow, t: TFunction, canOpenServiceCatalog: boolean, rollbackChildId?: number | null) {
  return [...buildTaskProfileItems(task, t, canOpenServiceCatalog, rollbackChildId), ...buildTaskExecutionItems(task, t)];
}

export interface TaskBasePermissions {
  readonly canStart: boolean;
  readonly canCancel: boolean;
  readonly canPause: boolean;
  readonly canResume: boolean;
  readonly canRetry: boolean;
  readonly canUpdate: boolean;
  readonly canDelete: boolean;
}

export interface TaskActionPermissions {
  readonly canStartTask: boolean;
  readonly canCancelTask: boolean;
  readonly canPauseTask: boolean;
  readonly canResumeTask: boolean;
  readonly canRetryTask: boolean;
  readonly canEditTask: boolean;
  readonly canDeleteTask: boolean;
}

const noTaskActions: TaskActionPermissions = {
  canStartTask: false,
  canCancelTask: false,
  canPauseTask: false,
  canResumeTask: false,
  canRetryTask: false,
  canEditTask: false,
  canDeleteTask: false,
};

const taskStatusAllowed = (permitted: boolean, statuses: string[], status: string) =>
  permitted && statuses.includes(status);

export function resolveTaskActionPermissions(
  task: DeployTaskRow | null,
  perms: TaskBasePermissions,
): TaskActionPermissions {
  if (!task) {
    return noTaskActions;
  }
  const { status } = task;
  const supportedExecutor = task.executorType !== 'agent';
  return {
    canStartTask: taskStatusAllowed(perms.canStart && supportedExecutor, ['draft', 'pending'], status),
    canCancelTask: perms.canCancel && (['pending', 'running', 'paused', 'pause_requested'].includes(status) || (status === 'cancel_requested' && task.executorType === 'manual')),
    canPauseTask: taskStatusAllowed(perms.canPause, ['running'], status),
    canResumeTask: taskStatusAllowed(perms.canResume && supportedExecutor, ['paused'], status),
    canRetryTask: taskStatusAllowed(perms.canRetry && supportedExecutor, ['failed'], status),
    canEditTask: taskStatusAllowed(perms.canUpdate, ['draft', 'pending'], status),
    canDeleteTask:
      perms.canDelete &&
      !['running', 'pause_requested', 'cancel_requested'].includes(status),
  };
}
