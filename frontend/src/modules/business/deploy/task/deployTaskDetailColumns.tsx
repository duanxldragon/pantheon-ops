import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import { Button, Popconfirm, Space, Tag } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { isForbiddenRequestError } from '../../../../api/request';
import {
  PageForbidden,
  PageLoading,
  PageNotFound,
  PageRequestError,
} from '../../../../components';
import { TABLE_ACTION_COLUMN_WIDTH } from '../../../../components/patterns/table/tableAction';
import { TABLE_COLUMN_WIDTH } from '../../../../components/patterns/table/tableColumnWidth';
import PageContainer from '../../../../components/patterns/layout/PageContainer';
import { formatDateTime } from '../../../../core/format/dateTime';
import type { DeployTaskHostRow } from '../api';
import { deployFixedTemplateCatalog } from '../catalog';
import {
  isTaskNotFoundError,
  resolveDeployMessage,
  type DeployTaskStatus,
} from './DeployTaskDetailSections';

export const TEMPLATE_PARAM_LABEL_MAP: Record<string, string> = Object.fromEntries(
  deployFixedTemplateCatalog.flatMap((entry) =>
    entry.parameters.map((param) => [param.key, param.labelKey]),
  ),
);

export const statusColorMap: Record<string, string> = {
  pending: 'gray',
  running: 'arcoblue',
  success: 'green',
  failed: 'red',
  skipped: 'orange',
  canceled: 'orange',
};

export const taskStatusFlow: Array<{
  key: DeployTaskStatus;
  kind: 'primary' | 'terminal' | 'cancel';
}> = [
  { key: 'draft', kind: 'primary' },
  { key: 'pending', kind: 'primary' },
  { key: 'running', kind: 'primary' },
  { key: 'success', kind: 'terminal' },
  { key: 'failed', kind: 'terminal' },
  { key: 'canceled', kind: 'cancel' },
];

export function renderLoadErrorState(args: {
  loading: boolean;
  error: unknown;
  t: TFunction;
  loadData: () => void;
}): ReactNode {
  if (args.loading) {
    return (
      <PageContainer>
        <PageLoading />
      </PageContainer>
    );
  }
  if (args.error) {
    if (isForbiddenRequestError(args.error)) {
      return (
        <PageContainer>
          <PageForbidden />
        </PageContainer>
      );
    }
    if (isTaskNotFoundError(args.error)) {
      return (
        <PageContainer>
          <PageNotFound />
        </PageContainer>
      );
    }
    return (
      <PageContainer>
        <PageRequestError
          error={args.error}
          onRetry={args.loadData}
          description={args.t('common.loadFailedDesc')}
        />
      </PageContainer>
    );
  }
  return null;
}

export interface BuildTaskHostColumnsOptions {
  readonly t: TFunction;
  readonly canMark: boolean;
  readonly canViewCmdbHost?: boolean;
  readonly submitting: boolean;
  readonly submitResult: (
    host: DeployTaskHostRow,
    payload: { status: 'success' | 'failed' | 'skipped' },
  ) => void;
  readonly openResult: (row: DeployTaskHostRow) => void;
}

export function buildTaskHostColumns({
  t,
  canMark,
  canViewCmdbHost = false,
  submitting,
  submitResult,
  openResult,
}: BuildTaskHostColumnsOptions): ColumnProps<DeployTaskHostRow>[] {
  return [
    {
      title: t('business.deploy.task.host'),
      dataIndex: 'hostname',
      width: TABLE_COLUMN_WIDTH.name,
      render: (_: unknown, row) =>
        row.hostId > 0 && canViewCmdbHost ? (
          <Link to={`/business/cmdb/host/${row.hostId}`}>{row.hostname}</Link>
        ) : (
          row.hostname
        ),
    },
    { title: t('business.deploy.task.hostIp'), dataIndex: 'hostIp', width: TABLE_COLUMN_WIDTH.md },
    {
      title: t('business.deploy.task.status'),
      dataIndex: 'status',
      width: TABLE_COLUMN_WIDTH.code,
      render: (_: unknown, row) => (
        <Tag color={statusColorMap[row.status] || 'gray'}>
          {t(`business.deploy.task.hostStatus.${row.status}`)}
        </Tag>
      ),
    },
    {
      title: t('business.deploy.task.startedAt'),
      dataIndex: 'startedAt',
      width: TABLE_COLUMN_WIDTH.datetime,
      render: (_: unknown, row) => (row.startedAt ? formatDateTime(row.startedAt) : '-'),
    },
    {
      title: t('business.deploy.task.finishedAt'),
      dataIndex: 'finishedAt',
      width: TABLE_COLUMN_WIDTH.datetime,
      render: (_: unknown, row) => (row.finishedAt ? formatDateTime(row.finishedAt) : '-'),
    },
    {
      title: t('business.deploy.task.duration'),
      dataIndex: 'durationSeconds',
      width: TABLE_COLUMN_WIDTH.status,
      render: (_: unknown, row) => (row.durationSeconds ? `${row.durationSeconds}s` : '-'),
    },
    {
      title: t('business.deploy.task.errorMessage'),
      dataIndex: 'errorMessage',
      ellipsis: true,
      render: (_: unknown, row) => resolveDeployMessage(t, row.errorMessage),
    },
    {
      title: t('common.action'),
      fixed: 'right',
      width: TABLE_ACTION_COLUMN_WIDTH.medium,
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          {canMark && row.remoteAttemptId ? (
            <Button type="text" size="small" onClick={() => openResult(row)}>
              {t('business.deploy.taskHost.confirmRemoteStopped')}
            </Button>
          ) : null}
          {canMark && ['pending', 'running'].includes(row.status) && (
            <>
              <Popconfirm
                title={t('business.deploy.task.markSuccessConfirm')}
                onOk={() => {
                  submitResult(row, { status: 'success' });
                }}
              >
                <Button type="text" size="small" loading={submitting}>
                  {t('business.deploy.task.markSuccessAction')}
                </Button>
              </Popconfirm>
              <Button type="text" size="small" status="danger" onClick={() => openResult(row)}>
                {t('business.deploy.task.markFailedAction')}
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];
}
