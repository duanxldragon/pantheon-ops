import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Input, InputNumber, Space, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppModal, Status } from '../../../../components';
import { batchExecuteHostCommands } from './api';
import type { HostBatchCommandHostResult } from './api';
import {
  BATCH_DEFAULT_TIMEOUT_SECONDS,
  BATCH_MAX_TIMEOUT_SECONDS,
  batchCommandHasOutput,
  batchCommandLabelKey,
  batchCommandTone,
  normalizeBatchTimeoutSeconds,
  type BatchHostTarget,
} from './hostBatch';
import {
  BatchHostLimitAlert,
  BatchHostsSummary,
  BatchModalFooter,
  BatchOutputSection,
  BatchResultSection,
} from './CmdbBatchModalParts';
import { useBatchModalController } from './hostBatchController';
import '../cmdb.css';

interface CmdbBatchCommandModalProps {
  readonly visible: boolean;
  readonly hosts: BatchHostTarget[];
  readonly onClose: () => void;
}

export default function CmdbBatchCommandModal({
  visible,
  hosts,
  onClose,
}: Readonly<CmdbBatchCommandModalProps>) {
  const { t } = useTranslation();
  const [command, setCommand] = useState('');
  const [timeoutSeconds, setTimeoutSeconds] = useState(BATCH_DEFAULT_TIMEOUT_SECONDS);
  const {
    running,
    errorKey,
    result,
    selectedHostId,
    setSelectedHostId,
    hostLimitExceeded,
    translateKey,
    hostNameById,
    selectedResult,
    hostKey,
    handleClose,
    handleRun,
  } = useBatchModalController({
    visible,
    hosts,
    onClose,
    prepare: () => (command.trim() ? null : 'business.cmdb.command.required'),
    execute: (hostIds, signal) =>
      batchExecuteHostCommands(
        {
          hostIds,
          command: command.trim(),
          timeoutSeconds: normalizeBatchTimeoutSeconds(timeoutSeconds),
        },
        signal,
      ),
  });

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      setCommand('');
      setTimeoutSeconds(BATCH_DEFAULT_TIMEOUT_SECONDS);
    });
    return () => {
      active = false;
    };
  }, [visible, hostKey]);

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
    [hostNameById, selectedHostId, setSelectedHostId, t, translateKey],
  );

  return (
    <AppModal
      visible={visible}
      onCancel={handleClose}
      title={t('business.cmdb.batch.commandTitle')}
      size="xl"
      unmountOnExit
      footer={
        <BatchModalFooter
          running={running}
          runDisabled={hostLimitExceeded || hosts.length === 0 || !command.trim()}
          onClose={handleClose}
          onRun={() => void handleRun()}
        />
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <BatchHostsSummary hosts={hosts} />
        <Alert type="warning" content={t('business.cmdb.batch.warning')} />
        <BatchHostLimitAlert exceeded={hostLimitExceeded} />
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
              setTimeoutSeconds(
                normalizeBatchTimeoutSeconds(typeof value === 'number' ? value : undefined),
              )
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
          <BatchResultSection result={result} columns={columns}>
            {selectedResult ? (
              <BatchOutputSection
                title={t('business.cmdb.batch.outputFor', {
                  host:
                    hostNameById.get(selectedResult.hostId) || `#${selectedResult.hostId}`,
                })}
              >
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
              </BatchOutputSection>
            ) : null}
          </BatchResultSection>
        ) : null}
      </Space>
    </AppModal>
  );
}
