import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Space, Tag, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppModal, AppTable, Status } from '../../../../components';
import { isRequestError } from '../../../../api/request';
import { batchRunHostInspections } from './api';
import type {
  HostBatchInspectionHostResult,
  HostBatchInspectionResponse,
  HostInspectionCheck,
} from './api';
import {
  BATCH_MAX_HOSTS,
  batchInspectionLabelKey,
  batchInspectionTone,
  type BatchHostTarget,
} from './hostBatch';
import { inspectionStatusTone } from './hostWorkbench';
import '../cmdb.css';

interface CmdbBatchInspectionModalProps {
  readonly visible: boolean;
  readonly hosts: BatchHostTarget[];
  readonly onClose: () => void;
}

function errorKeyOf(error: unknown): string {
  if (isRequestError(error)) {
    return error.messageKey || error.message || 'request.failed';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'request.failed';
}

export default function CmdbBatchInspectionModal({
  visible,
  hosts,
  onClose,
}: Readonly<CmdbBatchInspectionModalProps>) {
  const { t } = useTranslation();
  const [running, setRunning] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [result, setResult] = useState<HostBatchInspectionResponse | null>(null);
  const [selectedHostId, setSelectedHostId] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hostKey = hosts.map((host) => host.id).join(',');
  const hostLimitExceeded = hosts.length > BATCH_MAX_HOSTS;

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );
  const hostNameById = useMemo(
    () => new Map(hosts.map((host) => [host.id, host.hostname])),
    [hosts],
  );

  useEffect(() => {
    if (!visible) {
      abortRef.current?.abort();
      abortRef.current = null;
      return undefined;
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      setRunning(false);
      setErrorKey('');
      setResult(null);
      setSelectedHostId(null);
    });
    return () => {
      active = false;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [visible, hostKey]);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  }, [onClose]);

  const handleRun = useCallback(async () => {
    if (running) {
      return;
    }
    if (hosts.length === 0) {
      setErrorKey('business.cmdb.batch.hostsRequired');
      return;
    }
    if (hosts.length > BATCH_MAX_HOSTS) {
      setErrorKey('business.cmdb.batch.tooManyHosts');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setErrorKey('');
    setResult(null);
    setSelectedHostId(null);
    try {
      const response = await batchRunHostInspections(
        hosts.map((host) => host.id),
        controller.signal,
      );
      if (controller.signal.aborted) {
        return;
      }
      setResult(response);
      setSelectedHostId(response.results[0]?.hostId ?? null);
    } catch (error) {
      if (!controller.signal.aborted) {
        setErrorKey(errorKeyOf(error));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunning(false);
      }
    }
  }, [hosts, running]);

  const selectedResult = useMemo(
    () => result?.results.find((item) => item.hostId === selectedHostId) ?? null,
    [result, selectedHostId],
  );

  const resultColumns = useMemo<ColumnProps<HostBatchInspectionHostResult>[]>(
    () => [
      {
        title: t('business.cmdb.batch.colHost'),
        dataIndex: 'hostId',
        width: 180,
        render: (hostId: number) => hostNameById.get(hostId) || `#${hostId}`,
      },
      {
        title: t('business.cmdb.batch.colOverall'),
        dataIndex: 'overallStatus',
        width: 130,
        render: (_: unknown, row) => (
          <Status
            status={batchInspectionTone(row)}
            label={t(batchInspectionLabelKey(row), {
              defaultValue: row.overallStatus || row.result,
            })}
            size="small"
          />
        ),
      },
      {
        title: t('business.cmdb.batch.colCounts'),
        dataIndex: 'checkCount',
        width: 260,
        render: (_: unknown, row) =>
          row.result === 'success'
            ? t('business.cmdb.inspection.counts', {
                pass: row.passCount,
                warn: row.warnCount,
                fail: row.failCount,
                unknown: row.unknownCount,
              })
            : '-',
      },
      {
        title: t('business.cmdb.batch.colDuration'),
        dataIndex: 'durationMs',
        width: 120,
        render: (duration: number) => t('business.cmdb.history.duration', { duration }),
      },
      {
        title: t('business.cmdb.batch.colError'),
        dataIndex: 'errorKey',
        width: 220,
        render: (key?: string) => (key ? translateKey(key) : '-'),
      },
      {
        title: t('business.cmdb.batch.colActions'),
        dataIndex: 'actions',
        width: 130,
        render: (_: unknown, row) => (
          <Button
            size="mini"
            onClick={() =>
              setSelectedHostId((current) => (current === row.hostId ? null : row.hostId))
            }
          >
            {selectedHostId === row.hostId
              ? t('business.cmdb.batch.hideChecks')
              : t('business.cmdb.history.viewInspection')}
          </Button>
        ),
      },
    ],
    [hostNameById, selectedHostId, t, translateKey],
  );

  const checkColumns = useMemo<ColumnProps<HostInspectionCheck>[]>(
    () => [
      {
        title: t('business.cmdb.inspection.column.check'),
        dataIndex: 'id',
        width: 160,
        render: (value: string) =>
          t(`business.cmdb.inspection.check.${value}`, { defaultValue: value }),
      },
      {
        title: t('business.cmdb.inspection.column.status'),
        dataIndex: 'status',
        width: 110,
        render: (value: string) => (
          <Status
            status={inspectionStatusTone(value)}
            label={t(`business.cmdb.inspection.status.${value}`, { defaultValue: value })}
            size="small"
          />
        ),
      },
      {
        title: t('business.cmdb.inspection.column.summary'),
        dataIndex: 'summary',
      },
    ],
    [t],
  );

  return (
    <AppModal
      visible={visible}
      onCancel={handleClose}
      title={t('business.cmdb.batch.inspectTitle')}
      size="xl"
      unmountOnExit
      footer={
        <Space>
          <Button onClick={handleClose}>{t('common.close')}</Button>
          <Button
            type="primary"
            loading={running}
            disabled={running || hosts.length === 0 || hostLimitExceeded}
            onClick={() => void handleRun()}
          >
            {t('business.cmdb.batch.run')}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Space wrap size={6} align="center">
          <Typography.Text type="secondary">
            {t('business.cmdb.batch.hostsLabel', { count: hosts.length })}
          </Typography.Text>
          <div className="cmdb-batch-hosts">
            {hosts.map((host) => (
              <Tag key={host.id} size="small">
                {host.hostname}
              </Tag>
            ))}
          </div>
        </Space>
        <Alert type="warning" content={t('business.cmdb.batch.inspectWarning')} />
        {hostLimitExceeded ? (
          <Alert type="error" content={t('business.cmdb.batch.tooManyHosts')} />
        ) : null}
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        {running ? (
          <Alert type="info" content={t('business.cmdb.batch.inspectionRunning')} />
        ) : null}
        {result ? (
          <Space direction="vertical" size={10} className="ops-full-width">
            <Typography.Text>
              {t('business.cmdb.batch.resultSummary', {
                requested: result.requested,
                succeeded: result.succeeded,
                failed: result.failed,
              })}
            </Typography.Text>
            <AppTable
              rowKey="hostId"
              className="system-list__table"
              columns={resultColumns}
              data={result.results}
              pagination={false}
              scroll={{ x: 'max-content' }}
            />
            {selectedResult ? (
              <div className="cmdb-batch-output">
                <Typography.Text type="secondary">
                  {t('business.cmdb.batch.checksFor', {
                    host:
                      hostNameById.get(selectedResult.hostId) || `#${selectedResult.hostId}`,
                  })}
                </Typography.Text>
                {selectedResult.errorKey ? (
                  <Alert type="error" content={translateKey(selectedResult.errorKey)} />
                ) : null}
                {selectedResult.checks?.length ? (
                  <AppTable
                    rowKey="id"
                    className="system-list__table"
                    columns={checkColumns}
                    data={selectedResult.checks}
                    pagination={false}
                    scroll={{ x: 'max-content' }}
                  />
                ) : (
                  <Alert type="info" content={t('business.cmdb.batch.noChecks')} />
                )}
              </div>
            ) : null}
          </Space>
        ) : null}
      </Space>
    </AppModal>
  );
}
