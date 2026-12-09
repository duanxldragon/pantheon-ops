import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Message,
  Popconfirm,
  Progress,
  Space,
  Switch,
  Tag,
  Tabs,
  Timeline,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppTable, PageContainer, PageEmpty, PageLoading } from '../../../components';
import BusinessPageHeader from '../shared/BusinessPageHeader';
import MetricCardGrid from '../shared/MetricCardGrid';
import { usePermission } from '../../../hooks/usePermission';
import { isForbiddenRequestError, isRequestError } from '../../../api/request';
import { formatDateTime } from '../../../core/format/dateTime';
import {
  cancelTask,
  retryTask,
  startTask,
  type DistributionEventRow,
  type DistributionTargetRow,
  type DistributionTaskRow,
} from './api';
import { canRetryTask, canStartTask, isTaskActive } from './taskState';
import {
  hasRemoteUnknown,
  resolveTaskStatusKind,
  summarizeTaskStatuses,
  taskStatusLabelKey,
  taskStatusTone,
} from '../shared/taskStatus';
import { useTaskDetail } from './useTaskDetail';
import BusinessDetailError from '../shared/BusinessDetailError';
import { isMissingDetail } from '../shared/detailRequestError';
import './filedist.css';
import '../../../assets/list-page.css';

function resolveTaskActionErrorKey(requestError: unknown, failureKey: string): string {
  if (isForbiddenRequestError(requestError)) {
    return 'business.filedist.createForbidden';
  }
  if (isRequestError(requestError) && requestError.messageKey?.startsWith('business.')) {
    return requestError.messageKey;
  }
  return failureKey;
}

// Backend stores i18n keys for known transfer failures; older rows may carry
// a mode-prefixed diagnostic, which is shown as-is rather than hidden behind
// a generic "transfer failed".
function formatFiledistErrorMessage(t: TFunction, value?: string): string {
  if (!value) {
    return '-';
  }
  if (value.startsWith('business.')) {
    return t(value, { defaultValue: t('business.filedist.task.transferFailed') });
  }
  return value;
}

function resolveEventDotColor(type?: string): string {
  const lower = (type || '').toLowerCase();
  if (lower.includes('fail') || lower.includes('error')) return 'red';
  if (lower.includes('complete') || lower.includes('success')) return 'green';
  if (lower.includes('cancel') || lower.includes('retry')) return 'orange';
  return 'arcoblue';
}

function FiledistStatusTag({ value }: Readonly<{ value: string }>) {
  const { t } = useTranslation();
  return (
    <Tag color={taskStatusTone(resolveTaskStatusKind('filedist', value))}>
      {t(`business.filedist.status.${value}`, {
        defaultValue: t('business.filedist.status.unknown'),
      })}
    </Tag>
  );
}

function TargetErrorDetail({ message }: Readonly<{ message: string }>) {
  return <div className="filedist-target-error-detail">{message}</div>;
}

function createExpandedTargetRowRenderer(t: TFunction) {
  return (row: DistributionTargetRow) =>
    row.error ? <TargetErrorDetail message={formatFiledistErrorMessage(t, row.error)} /> : null;
}

function buildFiledistTargetColumns(
  t: TFunction,
  canViewCmdb: boolean,
): ColumnProps<DistributionTargetRow>[] {
  return [
    {
      title: t('business.filedist.hostname'),
      dataIndex: 'host',
      width: 200,
      render: (_, row) => {
        const label = `${row.host}:${row.port}`;
        return canViewCmdb && row.host ? (
          <Link to={`/business/cmdb/host?keyword=${encodeURIComponent(row.host)}`}>{label}</Link>
        ) : (
          label
        );
      },
    },
    { title: t('business.filedist.targetPath'), dataIndex: 'targetPath', width: 220 },
    {
      title: t('business.filedist.status'),
      dataIndex: 'status',
      width: 120,
      render: (_, row) => <FiledistStatusTag value={row.status} />,
    },
    {
      title: t('business.filedist.progress'),
      dataIndex: 'progress',
      width: 140,
      render: (_, row) => <Progress percent={row.progress ?? 0} size="small" />,
    },
    {
      title: t('business.filedist.create.maxRetries'),
      dataIndex: 'retryCount',
      width: 100,
      render: (_, row) => `${row.retryCount}/${row.maxRetries}`,
    },
    {
      title: t('business.filedist.message'),
      dataIndex: 'error',
      width: 220,
      render: (_, row) => formatFiledistErrorMessage(t, row.error),
    },
  ];
}

function FiledistHeaderActions({
  task,
  canUpdate,
  busy,
  submittingAction,
  onBack,
  onRefresh,
  onRunAction,
}: Readonly<{
  task: DistributionTaskRow;
  canUpdate: boolean;
  busy: boolean;
  submittingAction: string | undefined;
  onBack: () => void;
  onRefresh: () => void;
  onRunAction: (
    name: string,
    runner: () => Promise<unknown>,
    successKey: string,
    failureKey: string,
  ) => Promise<void>;
}>) {
  const { t } = useTranslation();
  return (
    <Space wrap>
      <Button type="text" onClick={onBack}>
        {t('business.filedist.backToTasks')}
      </Button>
      <Button disabled={busy} onClick={onRefresh}>
        {t('common.refresh')}
      </Button>
      {canUpdate && task.status === 'pending' ? (
        <Button
          type="primary"
          disabled={busy || !canStartTask(task)}
          loading={busy && submittingAction === 'start'}
          onClick={() =>
            void onRunAction(
              'start',
              () => startTask(task.id),
              'business.filedist.taskStarted',
              'business.filedist.taskStartFailed',
            )
          }
        >
          {t('business.filedist.start')}
        </Button>
      ) : null}
      {canUpdate && isTaskActive(task.status) ? (
        <Popconfirm
          title={t('business.filedist.cancelConfirm')}
          onOk={() =>
            onRunAction(
              'cancel',
              () => cancelTask(task.id),
              'business.filedist.taskCanceled',
              'business.filedist.taskCancelFailed',
            )
          }
        >
          <Button status="danger" disabled={busy} loading={busy && submittingAction === 'cancel'}>
            {t('common.cancel')}
          </Button>
        </Popconfirm>
      ) : null}
      {canUpdate && canRetryTask(task) ? (
        <Button
          disabled={busy}
          loading={busy && submittingAction === 'retry'}
          onClick={() =>
            void onRunAction(
              'retry',
              () => retryTask(task.id),
              'business.filedist.taskRetried',
              'business.filedist.taskRetryFailed',
            )
          }
        >
          {task.failedCount
            ? t('business.filedist.retryFailedTargets', { count: task.failedCount })
            : t('common.retry')}
        </Button>
      ) : null}
    </Space>
  );
}

function FiledistOverviewAlerts({
  remoteUnknown,
  taskError,
  refreshError,
}: Readonly<{
  remoteUnknown: boolean;
  taskError?: string;
  refreshError: unknown;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {remoteUnknown ? (
        <Alert
          type="warning"
          content={t('business.shared.taskStatus.unknownHint')}
          closable={false}
        />
      ) : null}
      {taskError ? (
        <Alert type="error" content={formatFiledistErrorMessage(t, taskError)} closable={false} />
      ) : null}
      {refreshError ? (
        <Alert
          type="warning"
          content={
            isForbiddenRequestError(refreshError)
              ? t('business.filedist.createForbidden')
              : t('business.filedist.refreshFailed')
          }
        />
      ) : null}
    </>
  );
}

function FiledistOverviewCard({
  task,
  targets,
  refreshError,
}: Readonly<{
  task: DistributionTaskRow;
  targets: DistributionTargetRow[];
  refreshError: unknown;
}>) {
  const { t } = useTranslation();
  // Counters derive from the target rows so "not started", "retryable" and
  // "remote unknown" mean the same thing as in Deploy and K8s Release.
  const targetStatuses = targets.map((target) => target.status);
  const summary = summarizeTaskStatuses('filedist', targetStatuses);
  const remoteUnknown = hasRemoteUnknown('filedist', targetStatuses);
  const hasTargets = targets.length > 0;

  return (
    <Card className="page-panel">
      <FiledistOverviewAlerts
        remoteUnknown={remoteUnknown}
        taskError={task.error}
        refreshError={refreshError}
      />
      <MetricCardGrid
        items={[
          {
            key: 'status',
            label: t('business.filedist.status'),
            value: <FiledistStatusTag value={task.status} />,
            hint: <Progress percent={task.progress ?? 0} size="small" />,
          },
          {
            key: 'totalHosts',
            label: t('business.filedist.totalHosts'),
            value: hasTargets ? summary.total : (task.totalTargets ?? 0),
            hint: `${t(taskStatusLabelKey('running'))} ${summary.running} · ${t(taskStatusLabelKey('pending'))} ${summary.pending}`,
          },
          {
            key: 'success',
            label: t('business.filedist.success'),
            value: hasTargets ? summary.succeeded : (task.successCount ?? 0),
          },
          {
            key: 'failed',
            label: t('business.filedist.failed'),
            value: hasTargets ? summary.failed : (task.failedCount ?? 0),
            hint: `${t(taskStatusLabelKey('retryable'))} ${summary.retryable} · ${t(taskStatusLabelKey('unknown'))} ${summary.unknown}`,
          },
        ]}
      />
      <Descriptions
        className="filedist-detail__summary"
        column={{ xs: 1, sm: 2, lg: 3 }}
        size="small"
        data={[
          { label: t('business.filedist.taskName'), value: task.name || '-' },
          { label: t('business.filedist.fileName'), value: task.fileName || '-' },
          {
            label: t('business.filedist.create.scheduledAt'),
            value: task.scheduledAt ? formatDateTime(task.scheduledAt) : '-',
          },
          {
            label: t('business.filedist.startedAt'),
            value: task.startedAt ? formatDateTime(task.startedAt) : '-',
          },
          {
            label: t('business.filedist.finishedAt'),
            value: task.finishedAt ? formatDateTime(task.finishedAt) : '-',
          },
        ]}
      />
    </Card>
  );
}

function FiledistTabsCard({
  targets,
  events,
  canViewCmdb,
  onlyFailedTargets,
  onOnlyFailedTargetsChange,
}: Readonly<{
  targets: DistributionTargetRow[];
  events: DistributionEventRow[];
  canViewCmdb: boolean;
  onlyFailedTargets: boolean;
  onOnlyFailedTargetsChange: (checked: boolean) => void;
}>) {
  const { t } = useTranslation();
  const visibleTargets = useMemo(
    () =>
      onlyFailedTargets
        ? targets.filter((target) => resolveTaskStatusKind('filedist', target.status) === 'failed')
        : targets,
    [onlyFailedTargets, targets],
  );
  const targetColumns = useMemo(
    () => buildFiledistTargetColumns(t, canViewCmdb),
    [canViewCmdb, t],
  );
  const expandedRowRenderer = useMemo(() => createExpandedTargetRowRenderer(t), [t]);

  return (
    <Card className="page-panel system-list__table-card">
      <Tabs defaultActiveTab="hosts">
        <Tabs.TabPane
          key="hosts"
          title={t('business.filedist.hostsTab', { count: targets.length })}
        >
          <div className="filedist-detail__table-toolbar">
            <Space size={8}>
              <Switch checked={onlyFailedTargets} onChange={onOnlyFailedTargetsChange} size="small" />
              <Typography.Text>{t('business.filedist.onlyFailedTargets')}</Typography.Text>
            </Space>
          </div>
          {visibleTargets.length > 0 ? (
            <AppTable
              className="system-list__table"
              rowKey="id"
              columns={targetColumns}
              data={visibleTargets}
              pagination={false}
              scroll={{ x: 980 }}
              expandedRowRender={expandedRowRenderer}
              expandProps={{
                rowExpandable: (row) => Boolean(row.error),
              }}
            />
          ) : (
            <PageEmpty
              description={t(
                onlyFailedTargets
                  ? 'business.filedist.noFailedTargets'
                  : 'business.filedist.noTargets',
              )}
            />
          )}
        </Tabs.TabPane>
        <Tabs.TabPane
          key="events"
          title={t('business.filedist.eventsTab', { count: events.length })}
        >
          {events.length > 0 ? (
            <div className="filedist-event-timeline">
              <Timeline>
                {events.map((ev: DistributionEventRow) => (
                  <Timeline.Item
                    key={ev.id}
                    dotColor={resolveEventDotColor(ev.type)}
                    label={ev.createdAt ? formatDateTime(ev.createdAt) : '-'}
                  >
                    <Space size={8} wrap>
                      <Tag size="small">{ev.type}</Tag>
                      <Typography.Text>{ev.message}</Typography.Text>
                    </Space>
                  </Timeline.Item>
                ))}
              </Timeline>
            </div>
          ) : (
            <PageEmpty description={t('business.filedist.noEvents')} />
          )}
        </Tabs.TabPane>
      </Tabs>
    </Card>
  );
}

export default function FiledistDetail() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const taskId = Number(id);
  const { hasPerm } = usePermission();
  const { task, targets, events, loading, error, refreshError, refresh } = useTaskDetail(taskId);
  const [submitting, setSubmitting] = useState<{ taskId: number; action: string } | null>(null);
  const [onlyFailedTargets, setOnlyFailedTargets] = useState(false);
  const canViewCmdb = hasPerm('business:cmdb:host:view');
  const canUpdate = hasPerm('business:filedist:update');
  const actionGeneration = useRef(0);
  const actionInFlight = useRef(false);

  useEffect(
    () => () => {
      actionGeneration.current += 1;
      actionInFlight.current = false;
    },
    [taskId],
  );

  const runAction = async (
    name: string,
    runner: () => Promise<unknown>,
    successKey: string,
    failureKey: string,
  ) => {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    const generation = actionGeneration.current;
    setSubmitting({ taskId, action: name });
    try {
      await runner();
      if (generation !== actionGeneration.current) return;
      Message.success(t(successKey));
      refresh();
    } catch (requestError) {
      if (generation !== actionGeneration.current) return;
      const key = resolveTaskActionErrorKey(requestError, failureKey);
      Message.error(t(key, { defaultValue: t(failureKey) }));
      refresh();
    } finally {
      if (generation === actionGeneration.current) {
        actionInFlight.current = false;
        setSubmitting(null);
      }
    }
  };

  if (loading) {
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  }

  if (error || !task) {
    return (
      <PageContainer>
        <BusinessDetailError
          error={error}
          missing={!Number.isSafeInteger(taskId) || taskId <= 0 || isMissingDetail(error)}
          missingText={t('business.filedist.taskMissing')}
          listPath="/business/filedist/tasks"
          listLabel={t('business.filedist.backToTasks')}
          onRetry={refresh}
        />
      </PageContainer>
    );
  }

  const busy = submitting?.taskId === taskId;
  const headerTitle = task.name || `${t('operations.filedist.task.detail')} #${task.id}`;

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <BusinessPageHeader
          title={headerTitle}
          subtitle={task.fileName || undefined}
          extra={
            <FiledistHeaderActions
              task={task}
              canUpdate={canUpdate}
              busy={busy}
              submittingAction={submitting?.action}
              onBack={() => navigate('/business/filedist/tasks')}
              onRefresh={refresh}
              onRunAction={runAction}
            />
          }
        />
        <FiledistOverviewCard task={task} targets={targets} refreshError={refreshError} />
        <FiledistTabsCard
          targets={targets}
          events={events}
          canViewCmdb={canViewCmdb}
          onlyFailedTargets={onlyFailedTargets}
          onOnlyFailedTargetsChange={setOnlyFailedTargets}
        />
      </Space>
    </PageContainer>
  );
}
