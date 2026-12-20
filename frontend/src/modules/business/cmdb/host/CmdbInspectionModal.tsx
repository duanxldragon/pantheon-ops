import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Space, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppModal, AppTable, Status } from '../../../../components';
import { isRequestError } from '../../../../api/request';
import { getHostInspectionRun, runHostInspection } from './api';
import type { HostInspectionCheck, HostInspectionRun, HostRow } from './api';
import { inspectionStatusTone, inspectionSummaryKey } from './hostWorkbench';
import '../cmdb.css';

interface CmdbInspectionModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly runId?: number | null;
  readonly canRun: boolean;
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

export default function CmdbInspectionModal({
  visible,
  host,
  runId,
  canRun,
  onClose,
}: Readonly<CmdbInspectionModalProps>) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [run, setRun] = useState<HostInspectionRun | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const historyMode = Boolean(runId);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    if (!runId && !canRun) {
      queueMicrotask(() => {
        setLoading(false);
        setRun(null);
        setErrorKey('permission.denied');
      });
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setLoading(true);
      setErrorKey('');
      setRun(null);
    });
    const request = runId
      ? getHostInspectionRun(host.id, runId, controller.signal)
      : runHostInspection(host.id, controller.signal);
    void request
      .then((response) => {
        if (controller.signal.aborted) {
          return;
        }
        setRun(response);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setRun(null);
        setLoading(false);
        setErrorKey(errorKeyOf(error));
      });
    return () => controller.abort();
  }, [visible, host.id, runId, canRun, reloadToken]);

  const columns = useMemo<ColumnProps<HostInspectionCheck>[]>(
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

  const runAgain = useCallback(() => {
    if (historyMode) {
      return;
    }
    setReloadToken((value) => value + 1);
  }, [historyMode]);

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={t('business.cmdb.inspection.title')}
      size="lg"
      unmountOnExit
      footer={
        <Space>
          {canRun && !historyMode ? (
            <Button loading={loading} onClick={runAgain}>
              {t('business.cmdb.inspection.rerun')}
            </Button>
          ) : null}
          <Button type="primary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Space wrap size={8} align="center">
          <Typography.Text type="secondary">
            {`${t('business.cmdb.inspection.targetHost')}: ${host.hostname}`}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t('business.cmdb.inspection.profile', { profile: 'linux-baseline-v1' })}
          </Typography.Text>
        </Space>
        {loading ? <Alert type="info" content={t('business.cmdb.inspection.running')} /> : null}
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        {run ? (
          <Space direction="vertical" size={10} className="ops-full-width">
            {run.errorKey ? (
              <Alert type="error" content={translateKey(run.errorKey)} />
            ) : null}
            <Space wrap size={8} align="center">
              <Status
                status={inspectionStatusTone(run.overallStatus)}
                label={t(inspectionSummaryKey(run))}
                size="small"
              />
              <Typography.Text type="secondary">
                {t('business.cmdb.inspection.counts', {
                  pass: run.passCount,
                  warn: run.warnCount,
                  fail: run.failCount,
                  unknown: run.unknownCount,
                })}
              </Typography.Text>
              <Typography.Text type="secondary">
                {t('business.cmdb.command.duration', { duration: run.durationMs })}
              </Typography.Text>
            </Space>
            {run.checks?.length ? (
              <AppTable
                rowKey="id"
                className="system-list__table"
                columns={columns}
                data={run.checks}
                pagination={false}
                scroll={{ x: 'max-content' }}
              />
            ) : (
              <Alert type="info" content={t('business.cmdb.inspection.emptyChecks')} />
            )}
          </Space>
        ) : null}
      </Space>
    </AppModal>
  );
}
