import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Input, InputNumber, Space, Tag, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppModal, AppTable, Status } from '../../../../components';
import { isRequestError } from '../../../../api/request';
import { batchExecuteHostCommands } from './api';
import type { HostBatchCommandHostResult, HostBatchCommandResponse } from './api';
import {
  BATCH_DEFAULT_TIMEOUT_SECONDS,
  BATCH_MAX_HOSTS,
  BATCH_MAX_TIMEOUT_SECONDS,
  batchCommandHasOutput,
  batchCommandLabelKey,
  batchCommandTone,
  normalizeBatchTimeoutSeconds,
  type BatchHostTarget,
} from './hostBatch';
import '../cmdb.css';

interface CmdbBatchCommandModalProps {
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

export default function CmdbBatchCommandModal({
  visible,
  hosts,
  onClose,
}: Readonly<CmdbBatchCommandModalProps>) {
  const { t } = useTranslation();
  const [command, setCommand] = useState('');
  const [timeoutSeconds, setTimeoutSeconds] = useState(BATCH_DEFAULT_TIMEOUT_SECONDS);
  const [running, setRunning] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [result, setResult] = useState<HostBatchCommandResponse | null>(null);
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
      setCommand('');
      setTimeoutSeconds(BATCH_DEFAULT_TIMEOUT_SECONDS);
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
    const text = command.trim();
    if (!text) {
      setErrorKey('business.cmdb.command.required');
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
      const response = await batchExecuteHostCommands(
        {
          hostIds: hosts.map((host) => host.id),
          command: text,
          timeoutSeconds: normalizeBatchTimeoutSeconds(timeoutSeconds),
        },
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
  }, [command, hosts, running, timeoutSeconds]);

  const selectedResult = useMemo(
    () => result?.results.find((item) => item.hostId === selectedHostId) ?? null,
    [result, selectedHostId],
  );

  const columns = useMemo<ColumnProps<HostBatchCommandHostResult>[]>(
    () => [
      {
        title: t('business.cmdb.batch.colHost'),
        dataIndex: 'hostId',
        width: 180,
        render: (hostId: number) => hostNameById.get(hostId) || `#${hostId}`,
      },
      {
        title: t('business.cmdb.batch.colResult'),
        dataIndex: 'result',
        width: 110,
        render: (value: string) => (
          <Status
            status={batchCommandTone(value)}
            label={t(batchCommandLabelKey(value), { defaultValue: value })}
            size="small"
          />
        ),
      },
      {
        title: t('business.cmdb.batch.colExitCode'),
        dataIndex: 'exitCode',
        width: 90,
      },
      {
        title: t('business.cmdb.batch.colDuration'),
        dataIndex: 'durationMs',
        width: 120,
        render: (duration: number) => t('business.cmdb.history.duration', { duration }),
      },
      {
        title: t('business.cmdb.batch.colOutput'),
        dataIndex: 'outputBytes',
        width: 120,
        render: (bytes: number) => t('business.cmdb.command.outputBytes', { bytes }),
      },
      {
        title: t('business.cmdb.batch.colTruncated'),
        dataIndex: 'truncated',
        width: 100,
        render: (truncated: boolean) =>
          truncated ? t('business.cmdb.history.truncated') : '-',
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
        width: 140,
        render: (_: unknown, row) =>
          batchCommandHasOutput(row) ? (
            <Button
              size="mini"
              onClick={() =>
                setSelectedHostId((current) => (current === row.hostId ? null : row.hostId))
              }
            >
              {selectedHostId === row.hostId
                ? t('business.cmdb.batch.hideOutput')
                : t('business.cmdb.batch.viewOutput')}
            </Button>
          ) : (
            '-'
          ),
      },
    ],
    [hostNameById, selectedHostId, t, translateKey],
  );

  return (
    <AppModal
      visible={visible}
      onCancel={handleClose}
      title={t('business.cmdb.batch.commandTitle')}
      size="xl"
      unmountOnExit
      footer={
        <Space>
          <Button onClick={handleClose}>{t('common.close')}</Button>
          <Button
            type="primary"
            loading={running}
            disabled={running || hostLimitExceeded || hosts.length === 0 || !command.trim()}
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
        <Alert type="warning" content={t('business.cmdb.batch.warning')} />
        {hostLimitExceeded ? (
          <Alert type="error" content={t('business.cmdb.batch.tooManyHosts')} />
        ) : null}
        <Space direction="vertical" size={6} className="ops-full-width">
          <Typography.Text>{t('business.cmdb.command.inputLabel')}</Typography.Text>
          <Input.TextArea
            value={command}
            onChange={(value) => setCommand(value)}
            placeholder={t('business.cmdb.command.inputPlaceholder')}
            autoSize={{ minRows: 3, maxRows: 8 }}
            disabled={running}
            aria-label={t('business.cmdb.command.inputLabel')}
          />
        </Space>
        <Space wrap size={12} align="center">
          <Typography.Text>{t('business.cmdb.command.timeout')}</Typography.Text>
          <InputNumber
            min={1}
            max={BATCH_MAX_TIMEOUT_SECONDS}
            step={1}
            precision={0}
            value={timeoutSeconds}
            aria-label={t('business.cmdb.command.timeout')}
            onChange={(value) =>
              setTimeoutSeconds(normalizeBatchTimeoutSeconds(typeof value === 'number' ? value : undefined))
            }
            disabled={running}
          />
          <Typography.Text type="secondary">
            {t('business.cmdb.batch.timeoutHint')}
          </Typography.Text>
        </Space>
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        {running ? <Alert type="info" content={t('business.cmdb.batch.running')} /> : null}
        {result ? (
          <Space direction="vertical" size={10} className="ops-full-width">
            <Space wrap size={8} align="center">
              <Typography.Text>
                {t('business.cmdb.batch.resultSummary', {
                  requested: result.requested,
                  succeeded: result.succeeded,
                  failed: result.failed,
                })}
              </Typography.Text>
            </Space>
            <AppTable
              rowKey="hostId"
              className="system-list__table"
              columns={columns}
              data={result.results}
              pagination={false}
              scroll={{ x: 'max-content' }}
            />
            {selectedResult ? (
              <div className="cmdb-batch-output">
                <Typography.Text type="secondary">
                  {t('business.cmdb.batch.outputFor', {
                    host: hostNameById.get(selectedResult.hostId) || `#${selectedResult.hostId}`,
                  })}
                </Typography.Text>
                {selectedResult.errorKey ? (
                  <Alert type="error" content={translateKey(selectedResult.errorKey)} />
                ) : null}
                <div>
                  <Typography.Text type="secondary">
                    {t('business.cmdb.command.stdout')}
                  </Typography.Text>
                  <pre className="cmdb-command-output">
                    {selectedResult.stdout || t('business.cmdb.command.emptyOutput')}
                  </pre>
                </div>
                {selectedResult.stderr ? (
                  <div>
                    <Typography.Text type="secondary">
                      {t('business.cmdb.command.stderr')}
                    </Typography.Text>
                    <pre className="cmdb-command-output">{selectedResult.stderr}</pre>
                  </div>
                ) : null}
              </div>
            ) : null}
          </Space>
        ) : null}
      </Space>
    </AppModal>
  );
}
