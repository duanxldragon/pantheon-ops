import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import { usePermission } from '../../../hooks/usePermission';
import { isForbiddenRequestError, isRequestError } from '../../../api/request';
import { formatDateTime } from '../../../core/format/dateTime';
import {
  cancelTask,
  retryTask,
  startTask,
  type DistributionEventRow,
  type DistributionTargetRow,
} from './api';
import { canRetryTask, canStartTask, isTaskActive } from './taskState';
import { hasRemoteUnknown, resolveTaskStatusKind, summarizeTaskStatuses, taskStatusLabelKey, taskStatusTone } from '../shared/taskStatus';
import { useTaskDetail } from './useTaskDetail';
import BusinessDetailError from '../shared/BusinessDetailError';
import { isMissingDetail } from '../shared/detailRequestError';
import './filedist.css';
import '../../../assets/list-page.css';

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
  const actionGeneration = useRef(0);
  const actionInFlight = useRef(false);
  useEffect(
    () => () => {
      actionGeneration.current += 1;
      actionInFlight.current = false;
    },
    [taskId],
  );

  const action = async (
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
      const key = isForbiddenRequestError(requestError)
        ? 'business.filedist.createForbidden'
        : isRequestError(requestError) && requestError.messageKey?.startsWith('business.')
          ? requestError.messageKey
          : failureKey;
      Message.error(t(key, { defaultValue: t(failureKey) }));
      refresh();
    } finally {
      if (generation === actionGeneration.current) {
        actionInFlight.current = false;
        setSubmitting(null);
      }
    }
  };
  const busy = submitting?.taskId === taskId;
  // Counters derive from the target rows so "not started", "retryable" and
  // "remote unknown" mean the same thing as in Deploy and K8s Release.
  const summary = summarizeTaskStatuses('filedist', targets.map((target) => target.status));
  const remoteUnknown = hasRemoteUnknown('filedist', targets.map((target) => target.status));
  const status = (value: string) => (
    <Tag color={taskStatusTone(resolveTaskStatusKind('filedist', value))}>
      {t(`business.filedist.status.${value}`, {
        defaultValue: t('business.filedist.status.unknown'),
      })}
    </Tag>
  );
  // Backend stores i18n keys for known transfer failures; older rows may carry
  // a mode-prefixed diagnostic, which is shown as-is rather than hidden behind
  // a generic "transfer failed".
  const errorMessage = (value?: string) =>
    !value
      ? '-'
      : value.startsWith('business.')
        ? t(value, { defaultValue: t('business.filedist.task.transferFailed') })
        : value;
  const visibleTargets = useMemo(
    () => (onlyFailedTargets ? targets.filter((target) => resolveTaskStatusKind('filedist', target.status) === 'failed') : targets),
    [onlyFailedTargets, targets],
  );
  const targetColumns: ColumnProps<DistributionTargetRow>[] = [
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
      render: (_, row) => status(row.status),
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
      render: (_, row) => errorMessage(row.error),
    },
  ];
  const eventDotColor = (type?: string) => {
    const lower = (type || '').toLowerCase();
    if (lower.includes('fail') || lower.includes('error')) return 'red';
    if (lower.includes('complete') || lower.includes('success')) return 'green';
    if (lower.includes('cancel') || lower.includes('retry')) return 'orange';
    return 'arcoblue';
  };
  if (loading)
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  if (error || !task)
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

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <BusinessPageHeader
          title={task.name || `${t('operations.filedist.task.detail')} #${task.id}`}
          subtitle={task.fileName || undefined}
          extra={
            <Space wrap>
              <Button type="text" onClick={() => navigate('/business/filedist/tasks')}>
                {t('business.filedist.backToTasks')}
              </Button>
              <Button disabled={busy} onClick={refresh}>
                {t('common.refresh')}
              </Button>
              {hasPerm('business:filedist:update') && task.status === 'pending' ? (
                <Button
                  type="primary"
                  disabled={busy || !canStartTask(task)}
                  loading={busy && submitting?.action === 'start'}
                  onClick={() =>
                    void action(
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
              {hasPerm('business:filedist:update') && isTaskActive(task.status) ? (
                <Popconfirm
                  title={t('business.filedist.cancelConfirm')}
                  onOk={() =>
                    action(
                      'cancel',
                      () => cancelTask(task.id),
                      'business.filedist.taskCanceled',
                      'business.filedist.taskCancelFailed',
                    )
                  }
                >
                  <Button
                    status="danger"
                    disabled={busy}
                    loading={busy && submitting?.action === 'cancel'}
                  >
                    {t('common.cancel')}
                  </Button>
                </Popconfirm>
              ) : null}
              {hasPerm('business:filedist:update') && canRetryTask(task) ? (
                <Button
                  disabled={busy}
                  loading={busy && submitting?.action === 'retry'}
                  onClick={() =>
                    void action(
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
          }
        />
        <Card className="page-panel">
          {remoteUnknown ? (
            <Alert
              type="warning"
              content={t('business.shared.taskStatus.unknownHint')}
              closable={false}
            />
          ) : null}
          {task.error ? (
            <Alert
              type="error"
              content={errorMessage(task.error)}
              closable={false}
            />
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
          <div className="filedist-detail__kpi-grid">
            <div className="filedist-detail__kpi-card">
              <span className="filedist-detail__kpi-label">{t('business.filedist.status')}</span>
              <div>{status(task.status)}</div>
              <Progress percent={task.progress ?? 0} size="small" />
            </div>
            <div className="filedist-detail__kpi-card">
              <span className="filedist-detail__kpi-label">{t('business.filedist.totalHosts')}</span>
              <span className="filedist-detail__kpi-value">
                {targets.length ? summary.total : task.totalTargets ?? 0}
              </span>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {`${t(taskStatusLabelKey('running'))} ${summary.running} · ${t(taskStatusLabelKey('pending'))} ${summary.pending}`}
              </Typography.Text>
            </div>
            <div className="filedist-detail__kpi-card">
              <span className="filedist-detail__kpi-label">{t('business.filedist.success')}</span>
              <span className="filedist-detail__kpi-value">
                {targets.length ? summary.succeeded : task.successCount ?? 0}
              </span>
            </div>
            <div className="filedist-detail__kpi-card">
              <span className="filedist-detail__kpi-label">{t('business.filedist.failed')}</span>
              <span className="filedist-detail__kpi-value">
                {targets.length ? summary.failed : task.failedCount ?? 0}
              </span>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {`${t(taskStatusLabelKey('retryable'))} ${summary.retryable} · ${t(taskStatusLabelKey('unknown'))} ${summary.unknown}`}
              </Typography.Text>
            </div>
          </div>
          <Descriptions
            className="filedist-detail__summary"
            column={{ xs: 1, sm: 2, lg: 3 }}
            size="small"
            data={[
              { label: t('business.filedist.taskName'), value: task.name || '-' },
              { label: t('business.filedist.fileName'), value: task.fileName || '-' },
              { label: t('business.filedist.create.scheduledAt'), value: task.scheduledAt ? formatDateTime(task.scheduledAt) : '-' },
              { label: t('business.filedist.startedAt'), value: task.startedAt ? formatDateTime(task.startedAt) : '-' },
              { label: t('business.filedist.finishedAt'), value: task.finishedAt ? formatDateTime(task.finishedAt) : '-' },
            ]}
          />
        </Card>
        <Card className="page-panel system-list__table-card">
          <Tabs defaultActiveTab="hosts">
            <Tabs.TabPane
              key="hosts"
              title={t('business.filedist.hostsTab', { count: targets.length })}
            >
              <div className="filedist-detail__table-toolbar">
                <Space size={8}>
                  <Switch checked={onlyFailedTargets} onChange={setOnlyFailedTargets} size="small" />
                  <Typography.Text>{t('business.filedist.onlyFailedTargets')}</Typography.Text>
                </Space>
              </div>
              {visibleTargets.length ? (
                <AppTable
                  className="system-list__table"
                  rowKey="id"
                  columns={targetColumns}
                  data={visibleTargets}
                  pagination={false}
                  scroll={{ x: 980 }}
                  expandedRowRender={(row) =>
                    row.error ? (
                      <div className="filedist-target-error-detail">
                        {errorMessage(row.error)}
                      </div>
                    ) : null
                  }
                  expandProps={{
                    rowExpandable: (row) => Boolean(row.error),
                  }}
                />
              ) : (
                <PageEmpty description={t(onlyFailedTargets ? 'business.filedist.noFailedTargets' : 'business.filedist.noTargets')} />
              )}
            </Tabs.TabPane>
            <Tabs.TabPane
              key="events"
              title={t('business.filedist.eventsTab', { count: events.length })}
            >
              {events.length ? (
                <div className="filedist-event-timeline">
                  <Timeline>
                    {events.map((ev: DistributionEventRow) => (
                      <Timeline.Item
                        key={ev.id}
                        dotColor={eventDotColor(ev.type)}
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
      </Space>
    </PageContainer>
  );
}
