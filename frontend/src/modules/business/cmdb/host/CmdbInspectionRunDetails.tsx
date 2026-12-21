import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Space, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { AppTable, Status } from '../../../../components';
import type { HostInspectionCheck, HostInspectionRun } from './api';
import { inspectionStatusTone, inspectionSummaryKey } from './hostWorkbench';

interface CmdbInspectionRunDetailsProps {
  readonly run: HostInspectionRun;
  readonly translateKey: (key: string) => string;
}

export default function CmdbInspectionRunDetails({
  run,
  translateKey,
}: Readonly<CmdbInspectionRunDetailsProps>) {
  const { t } = useTranslation();
  const translate = useCallback(
    (key: string) => (key ? translateKey(key) : ''),
    [translateKey],
  );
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

  return (
    <Space direction="vertical" size={10} className="ops-full-width">
      {run.errorKey ? <Alert type="error" content={translate(run.errorKey)} /> : null}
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
  );
}
