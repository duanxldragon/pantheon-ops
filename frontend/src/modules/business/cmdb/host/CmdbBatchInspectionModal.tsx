import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Space } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppModal, AppTable, Status } from '../../../../components';
import { batchRunHostInspections } from './api';
import type { HostBatchInspectionHostResult, HostInspectionCheck } from './api';
import {
  batchInspectionLabelKey,
  batchInspectionTone,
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
import { inspectionStatusTone } from './hostWorkbench';
import '../cmdb.css';

interface CmdbBatchInspectionModalProps {
  readonly visible: boolean;
  readonly hosts: BatchHostTarget[];
  readonly onClose: () => void;
}

export default function CmdbBatchInspectionModal({
  visible,
  hosts,
  onClose,
}: Readonly<CmdbBatchInspectionModalProps>) {
  const { t } = useTranslation();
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
    handleClose,
    handleRun,
  } = useBatchModalController({
    visible,
    hosts,
    onClose,
    execute: (hostIds, signal) => batchRunHostInspections(hostIds, signal),
  });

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
    [hostNameById, selectedHostId, setSelectedHostId, t, translateKey],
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
        <BatchModalFooter
          running={running}
          runDisabled={hosts.length === 0 || hostLimitExceeded}
          onClose={handleClose}
          onRun={() => void handleRun()}
        />
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <BatchHostsSummary hosts={hosts} />
        <Alert type="warning" content={t('business.cmdb.batch.inspectWarning')} />
        <BatchHostLimitAlert exceeded={hostLimitExceeded} />
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        {running ? (
          <Alert type="info" content={t('business.cmdb.batch.inspectionRunning')} />
        ) : null}
        {result ? (
          <BatchResultSection result={result} columns={resultColumns}>
            {selectedResult ? (
              <BatchOutputSection
                title={t('business.cmdb.batch.checksFor', {
                  host:
                    hostNameById.get(selectedResult.hostId) || `#${selectedResult.hostId}`,
                })}
              >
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
              </BatchOutputSection>
            ) : null}
          </BatchResultSection>
        ) : null}
      </Space>
    </AppModal>
  );
}
