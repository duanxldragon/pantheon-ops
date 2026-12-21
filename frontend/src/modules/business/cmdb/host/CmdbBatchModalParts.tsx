import type { ReactNode } from 'react';
import { Alert, Button, Space, Tag, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { useTranslation } from 'react-i18next';
import { AppTable } from '../../../../components';
import type { BatchHostTarget } from './hostBatch';
import type { BatchRunResponse } from './hostBatchController';

interface BatchResultRow {
  hostId: number;
}

export function BatchHostsSummary({ hosts }: Readonly<{ hosts: BatchHostTarget[] }>) {
  const { t } = useTranslation();
  return (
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
  );
}

export function BatchHostLimitAlert({ exceeded }: Readonly<{ exceeded: boolean }>) {
  const { t } = useTranslation();
  return exceeded ? <Alert type="error" content={t('business.cmdb.batch.tooManyHosts')} /> : null;
}

export function BatchModalFooter({
  running,
  runDisabled,
  onClose,
  onRun,
}: Readonly<{
  running: boolean;
  runDisabled: boolean;
  onClose: () => void;
  onRun: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <Space>
      <Button onClick={onClose}>{t('common.close')}</Button>
      <Button type="primary" loading={running} disabled={running || runDisabled} onClick={onRun}>
        {t('business.cmdb.batch.run')}
      </Button>
    </Space>
  );
}

export function BatchResultSection<TResult extends BatchResultRow>({
  result,
  columns,
  children,
}: Readonly<{
  result: BatchRunResponse<TResult>;
  columns: ColumnProps<TResult>[];
  children?: ReactNode;
}>) {
  const { t } = useTranslation();
  return (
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
      {children}
    </Space>
  );
}

export function BatchOutputSection({
  title,
  children,
}: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <div className="cmdb-batch-output">
      <Typography.Text type="secondary">{title}</Typography.Text>
      {children}
    </div>
  );
}

export function HostBatchActionButtons({
  canCommand,
  canInspect,
  disabled,
  onCommand,
  onInspect,
}: Readonly<{
  canCommand: boolean;
  canInspect: boolean;
  disabled: boolean;
  onCommand: () => void;
  onInspect: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {canCommand ? (
        <Button disabled={disabled} onClick={onCommand}>
          {t('business.cmdb.batch.commandAction')}
        </Button>
      ) : null}
      {canInspect ? (
        <Button disabled={disabled} onClick={onInspect}>
          {t('business.cmdb.batch.inspectAction')}
        </Button>
      ) : null}
    </>
  );
}
