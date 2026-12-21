import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Space, Tag, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppModal,
  AppTable,
  PageEmpty,
  PageError,
  PageLoading,
  Status,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { getHostList } from '../host/api';
import { historyResultTone, inspectionStatusTone } from '../host/hostWorkbench';
import { requestErrorKey } from '../host/requestErrorKey';
import { scriptKindLabelKey, scriptKindTone } from '../script/scriptDsl';
import { listScheduleRuns } from './api';
import {
  scheduleRunStatusLabelKey,
  scheduleRunStatusTone,
  scheduleTriggerLabelKey,
  type ScheduleHostResult,
  type ScheduleRow,
  type ScheduleRunRow,
} from './scheduleDsl';
import '../cmdb.css';

interface CmdbScheduleRunsModalProps {
  readonly visible: boolean;
  readonly schedule: ScheduleRow | null;
  readonly onClose: () => void;
}

export default function CmdbScheduleRunsModal({
  visible,
  schedule,
  onClose,
}: Readonly<CmdbScheduleRunsModalProps>) {
  const { t } = useTranslation();
  const [runs, setRuns] = useState<ScheduleRunRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [hostNames, setHostNames] = useState<Record<number, string>>({});
  const [selectedRunId, setSelectedRunId] = useState<number | undefined>(undefined);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible || !schedule?.id) {
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setLoading(true);
      setError(null);
      setRuns([]);
      setSelectedRunId(undefined);
    });
    void listScheduleRuns(schedule.id, 20, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) {
          return;
        }
        setRuns(items);
        setSelectedRunId(items[0]?.id);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setRuns([]);
        setError(loadError);
        setLoading(false);
      });
    void getHostList({ page: 1, pageSize: 100 }, controller.signal)
      .then((resp) => {
        if (controller.signal.aborted) {
          return;
        }
        const mapping: Record<number, string> = {};
        for (const host of resp.items || []) {
          mapping[host.id] = host.hostname;
        }
        setHostNames(mapping);
      })
      .catch(() => {
        // Host names are presentation-only; the run history still works with IDs.
      });
    return () => controller.abort();
  }, [visible, schedule?.id, reloadToken]);

  const selectedRun = useMemo(
    () => runs.find((item) => item.id === selectedRunId) || runs[0] || null,
    [runs, selectedRunId],
  );

  const hostLabel = useCallback(
    (hostId: number) => hostNames[hostId] || `#${hostId}`,
    [hostNames],
  );

  const runColumns = useMemo<ColumnProps<ScheduleRunRow>[]>(
    () => [
      {
        title: t('business.cmdb.schedule.history.colStatus'),
        dataIndex: 'status',
        width: 120,
        render: (value: string) => (
          <Status
            status={scheduleRunStatusTone(value)}
            label={t(scheduleRunStatusLabelKey(value), { defaultValue: value })}
            size="small"
          />
        ),
      },
      {
        title: t('business.cmdb.schedule.history.colTrigger'),
        dataIndex: 'triggerSource',
        width: 110,
        render: (value: string) => t(scheduleTriggerLabelKey(value)),
      },
      {
        title: t('business.cmdb.schedule.history.colScheduledFor'),
        dataIndex: 'scheduledFor',
        width: 190,
        render: (value: string | undefined, row) =>
          value ? formatDateTime(value) : formatDateTime(row.startedAt),
      },
      {
        title: t('business.cmdb.schedule.history.colDuration'),
        dataIndex: 'durationMs',
        width: 120,
        render: (value: number) => t('business.cmdb.history.duration', { duration: value }),
      },
      {
        title: t('business.cmdb.schedule.history.colHosts'),
        key: 'hosts',
        width: 130,
        render: (_: unknown, row) => `${row.successCount}/${row.hostCount}`,
      },
      {
        title: t('business.cmdb.schedule.history.colError'),
        dataIndex: 'errorKey',
        width: 220,
        render: (value: string) => (value ? translateKey(value) : '-'),
      },
      {
        title: t('common.action'),
        key: 'action',
        fixed: 'right',
        width: 110,
        render: (_: unknown, row) => (
          <Button
            type="text"
            size="small"
            disabled={row.id === selectedRun?.id}
            onClick={() => setSelectedRunId(row.id)}
          >
            {t('business.cmdb.schedule.history.viewHosts')}
          </Button>
        ),
      },
    ],
    [selectedRun?.id, t, translateKey],
  );

  const hostColumns = useMemo<ColumnProps<ScheduleHostResult>[]>(
    () => [
      {
        title: t('business.cmdb.schedule.history.colHost'),
        dataIndex: 'hostId',
        width: 180,
        render: (value: number) => hostLabel(value),
      },
      {
        title: t('business.cmdb.schedule.history.colResult'),
        dataIndex: 'result',
        width: 120,
        render: (value: string) => (
          <Status
            status={historyResultTone(value)}
            label={t(`business.cmdb.history.result.${value || 'failed'}`, { defaultValue: value })}
            size="small"
          />
        ),
      },
      {
        title: t('business.cmdb.schedule.history.colInspection'),
        key: 'inspection',
        width: 200,
        render: (_: unknown, row) => {
          if (!row.inspectionOverallStatus && !row.checkCount) {
            return '-';
          }
          const status = row.inspectionOverallStatus || 'unknown';
          return (
            <Space size={6} wrap>
              <Status
                status={inspectionStatusTone(status)}
                label={t(`business.cmdb.inspection.overall.${status}`, { defaultValue: status })}
                size="small"
              />
              <Typography.Text type="secondary">
                {t('business.cmdb.schedule.history.checkCount', {
                  count: row.checkCount || 0,
                })}
              </Typography.Text>
            </Space>
          );
        },
      },
      {
        title: t('business.cmdb.schedule.history.colExitOrBytes'),
        key: 'metrics',
        width: 180,
        render: (_: unknown, row) => {
          const parts: string[] = [];
          if (row.exitCode !== undefined) {
            parts.push(t('business.cmdb.command.exitCode', { code: row.exitCode }));
          }
          if (row.outputBytes !== undefined) {
            parts.push(t('business.cmdb.command.outputBytes', { bytes: row.outputBytes }));
          }
          return parts.length > 0 ? parts.join(' · ') : '-';
        },
      },
      {
        title: t('business.cmdb.schedule.history.colDuration'),
        dataIndex: 'durationMs',
        width: 120,
        render: (value: number) => t('business.cmdb.history.duration', { duration: value }),
      },
      {
        title: t('business.cmdb.schedule.history.colError'),
        dataIndex: 'errorKey',
        width: 220,
        render: (value: string | undefined) => (value ? translateKey(value) : '-'),
      },
    ],
    [hostLabel, t, translateKey],
  );

  if (!schedule) {
    return null;
  }

  let content;
  if (loading) {
    content = <PageLoading />;
  } else if (error) {
    content = (
      <PageError
        description={translateKey(requestErrorKey(error))}
        onRetry={() => setReloadToken((value) => value + 1)}
      />
    );
  } else if (runs.length === 0) {
    content = <PageEmpty description={t('business.cmdb.schedule.history.empty')} />;
  } else {
    content = (
      <Space direction="vertical" size={12} className="cmdb-schedule-runs">
        <AppTable
          className="system-list__table"
          columns={runColumns}
          data={runs}
          rowKey="id"
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
        {selectedRun ? (
          <Space direction="vertical" size={8} className="cmdb-schedule-runs__detail">
            <Typography.Text className="cmdb-schedule-runs__detail-title">
              {t('business.cmdb.schedule.history.hostResultsTitle', {
                id: selectedRun.id,
              })}
            </Typography.Text>
            {selectedRun.errorKey ? (
              <Alert type="error" content={translateKey(selectedRun.errorKey)} />
            ) : null}
            {selectedRun.hostResults.length > 0 ? (
              <AppTable
                className="system-list__table"
                columns={hostColumns}
                data={selectedRun.hostResults}
                rowKey="hostId"
                pagination={false}
                scroll={{ x: 'max-content' }}
              />
            ) : (
              <PageEmpty description={t('business.cmdb.schedule.history.hostResultsEmpty')} />
            )}
          </Space>
        ) : null}
      </Space>
    );
  }

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={t('business.cmdb.schedule.history.title', { name: schedule.name })}
      size="xl"
      unmountOnExit
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <Space direction="vertical" size={12} className="cmdb-schedule-runs">
        <Space wrap size={8} align="center">
          <Tag color={scriptKindTone(schedule.scriptKind)}>
            {t(scriptKindLabelKey(schedule.scriptKind), { defaultValue: schedule.scriptKind })}
          </Tag>
          <Typography.Text>{`${schedule.scriptName} (${schedule.scriptKey})`}</Typography.Text>
          <Tag color="arcoblue">{schedule.cronExpr}</Tag>
          <Tag>{schedule.timezone}</Tag>
          <Typography.Text type="secondary">
            {t('business.cmdb.schedule.hostCountValue', { count: schedule.hostIds.length })}
          </Typography.Text>
        </Space>
        <Alert type="info" content={t('business.cmdb.schedule.history.warning')} />
        {content}
      </Space>
    </AppModal>
  );
}
