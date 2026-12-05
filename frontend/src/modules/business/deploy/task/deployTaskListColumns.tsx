import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import { Button, Popconfirm, Space, Tag, Tooltip, Typography } from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconClose, IconDelete, IconEdit, IconEye, IconPlayArrow } from '@arco-design/web-react/icon';
import type { DeployTaskRow } from '../api';
import { resolveDeployMessage } from './DeployTaskDetailSections';

export const statusColorMap: Record<string, string> = {
  draft: 'gray',
  pending: 'gray',
  running: 'arcoblue',
  paused: 'orange',
  pause_requested: 'orange',
  cancel_requested: 'orange',
  success: 'green',
  failed: 'red',
  canceled: 'orange',
};

export interface BuildTaskColumnsOptions {
  t: TFunction;
  canDetail: boolean;
  canUpdate: boolean;
  canStart: boolean;
  canCancel: boolean;
  canDelete: boolean;
  openDetail: (id: number) => void;
  openEdit: (row: DeployTaskRow) => void;
  openStart: (row: DeployTaskRow) => void;
  handleCancel: (task: DeployTaskRow) => void;
  handleDelete: (id: number) => void;
}

// buildTaskColumns keeps the list page's column contract in one place; the
// page owns data loading and actions, this module owns presentation.
export function buildTaskColumns({
  t,
  canDetail,
  canUpdate,
  canStart,
  canCancel,
  canDelete,
  openDetail,
  openEdit,
  openStart,
  handleCancel,
  handleDelete,
}: BuildTaskColumnsOptions): ColumnProps<DeployTaskRow>[] {
  return [
    {
      title: t('business.deploy.task.name'),
      dataIndex: 'name',
      width: 200,
      render: (_: unknown, row) =>
        canDetail ? (
          <Link to={`/business/deploy/task/${row.id}`}>{row.name}</Link>
        ) : (
          row.name
        ),
    },
    {
      title: t('business.deploy.task.status'),
      dataIndex: 'status',
      width: 120,
      render: (_: unknown, row) => (
        <Tag color={statusColorMap[row.status] || 'gray'}>
          {t(`business.deploy.task.status.${row.status}`, {
            defaultValue: t(`business.dashboard.status.${row.status}`),
          })}
        </Tag>
      ),
    },
    {
      title: t('business.deploy.task.targetSummary'),
      width: 240,
      render: (_: unknown, row) => {
        const failedHost = (row.hosts || []).find((host) => host.status === 'failed' && host.errorMessage);
        const latestError = failedHost?.errorMessage ? resolveDeployMessage(t, failedHost.errorMessage) : '';
        return (
          <Space direction="vertical" size={2}>
            <Space size={6} wrap>
              <Tag color="green">
                {`${row.successCount ?? 0}/${row.hostCount ?? 0}`}
              </Tag>
              {(row.failedCount ?? 0) > 0 ? (
                <Tag color="red">
                  {t('business.deploy.task.failedSummaryBadge', { count: row.failedCount })}
                </Tag>
              ) : null}
              {(row.runningCount ?? 0) > 0 ? (
                <Tag color="arcoblue">
                  {t('business.deploy.task.runningSummaryBadge', { count: row.runningCount })}
                </Tag>
              ) : null}
            </Space>
            {latestError ? (
              <Tooltip content={latestError}>
                <Typography.Text type="error" style={{ fontSize: 12, maxWidth: 220 }} ellipsis>
                  {latestError}
                </Typography.Text>
              </Tooltip>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: t('business.deploy.task.source'),
      width: 220,
      render: (_: unknown, row) => (
        <Space direction="vertical" size={2}>
          {row.templateName ? (
            <span>{`${row.templateName} ${row.templateVersion}`}</span>
          ) : (
            <span>{t('business.deploy.task.sourcePackage')}</span>
          )}
          <Typography.Text type="secondary">
            {`${row.packageName} ${row.packageVersion}`}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t('business.deploy.task.action'),
      dataIndex: 'action',
      width: 110,
      render: (_: unknown, row) => t(`business.deploy.task.action.${row.action || 'install'}`),
    },
    {
      title: t('business.deploy.task.businessScope'),
      dataIndex: 'businessScopeName',
      width: 150,
      render: (_: unknown, row) => row.businessScopeName || '-',
    },
    {
      title: t('business.deploy.task.executorType'),
      dataIndex: 'executorType',
      width: 120,
      render: (_: unknown, row) =>
        row.executorType === 'agent' ? (
          <Space size={4}>
            <span>{t('business.deploy.task.executorType.agent')}</span>
            <Tag color="orangered">{t('business.deploy.task.executorType.unsupported')}</Tag>
          </Space>
        ) : (
          t(`business.deploy.task.executorType.${row.executorType}`)
        ),
    },
    {
      title: t('business.deploy.task.targetType'),
      dataIndex: 'targetType',
      width: 110,
      render: (_: unknown, row) => t(`business.deploy.task.targetType.${row.targetType}`),
    },
    {
      title: t('common.action'),
      fixed: 'right',
      width: 340,
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          {canDetail && (
            <Button
              type="text"
              size="small"
              icon={<IconEye />}
              onClick={() => {
                openDetail(row.id);
              }}
            >
              {t('common.detail')}
            </Button>
          )}
          {canUpdate && ['draft', 'pending'].includes(row.status) && (
            <Button type="text" size="small" icon={<IconEdit />} onClick={() => openEdit(row)}>
              {t('common.edit')}
            </Button>
          )}
          {canStart && row.executorType !== 'agent' && ['draft', 'pending'].includes(row.status) && (
            row.executorType === 'ssh' ? (
              <Button type="text" size="small" icon={<IconPlayArrow />} onClick={() => openStart(row)}>
                {t('business.deploy.task.start')}
              </Button>
            ) : (
              <Popconfirm title={t('business.deploy.task.startConfirm')} onOk={() => openStart(row)}>
                <Button type="text" size="small" icon={<IconPlayArrow />}>{t('business.deploy.task.start')}</Button>
              </Popconfirm>
            )
          )}
          {canCancel && ['pending', 'running'].includes(row.status) && (
            <Popconfirm title={t('business.deploy.task.cancelConfirm')} onOk={() => handleCancel(row)}>
              <Button type="text" size="small" status="danger" icon={<IconClose />}>{t('business.deploy.task.cancel')}</Button>
            </Popconfirm>
          )}
          {canDelete && !['running', 'pause_requested', 'cancel_requested'].includes(row.status) && (
            <Popconfirm title={t('business.deploy.task.deleteConfirm')} onOk={() => handleDelete(row.id)}>
              <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];
}
