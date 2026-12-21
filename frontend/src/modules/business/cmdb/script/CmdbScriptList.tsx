import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  Message,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography,
} from '@arco-design/web-react';
import { IconCode, IconDelete, IconEdit, IconPlus } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppTable,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  Status,
  TableBatchActionBar,
} from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import { requestErrorKey } from '../host/requestErrorKey';
import {
  createScript,
  deleteScript,
  getScriptList,
  updateScript,
} from './api';
import CmdbScriptFormModal from './CmdbScriptFormModal';import {
  SCRIPT_KINDS,
  SCRIPT_STATUSES,
  scriptKindLabelKey,
  scriptKindTone,
  scriptStatusLabelKey,
  scriptStatusTone,
  type ScriptPayload,
  type ScriptRow,
} from './scriptDsl';
import '../../../../assets/list-page.css';
import '../cmdb.css';

function ScriptTablePanel({
  loading,
  error,
  data,
  columns,
  onRetry,
}: Readonly<{
  loading: boolean;
  error: unknown;
  data: ScriptRow[];
  columns: ColumnProps<ScriptRow>[];
  onRetry: () => void | Promise<void>;
}>) {
  const { t } = useTranslation();
  if (loading && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageLoading />
      </Card>
    );
  }
  if (!loading && error && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageError
          description={t(requestErrorKey(error), { defaultValue: t('common.loadFailedDesc') })}
          onRetry={onRetry}
        />
      </Card>
    );
  }
  if (!loading && !error && data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        <PageEmpty description={t('business.cmdb.script.empty')} />
      </Card>
    );
  }
  return (
    <Card className="page-panel system-list__table-card">
      <AppTable
        className="system-list__table"
        columns={columns}
        data={data}
        loading={loading}
        rowKey="id"
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    </Card>
  );
}

export default function CmdbScriptList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [data, setData] = useState<ScriptRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [keyword, setKeyword] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<ScriptRow | null>(null);
  const [railExpanded, setRailExpanded] = useState(false);
  const requestSeqRef = useRef(0);

  const canView = hasPerm('business:cmdb:script:view');
  const canCreate = hasPerm('business:cmdb:script:create');
  const canUpdate = hasPerm('business:cmdb:script:update');
  const canDelete = hasPerm('business:cmdb:script:delete');

  const loadData = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    if (!canView) {
      setData([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await getScriptList({
        keyword: keyword || undefined,
        kind: kindFilter || undefined,
        status: statusFilter || undefined,
      });
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setData(rows);
    } catch (err) {
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setData([]);
      setError(err);
      Message.error(t('common.loadFailed'));
    } finally {
      if (requestId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [canView, keyword, kindFilter, statusFilter, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData, reloadToken]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setFormVisible(true);
  }, []);

  const openEdit = useCallback((row: ScriptRow) => {
    setEditing(row);
    setFormVisible(true);
  }, []);

  const closeForm = useCallback(() => {
    setFormVisible(false);
    setEditing(null);
  }, []);

  const handleSubmit = useCallback(
    async (payload: ScriptPayload) => {
      if (editing) {
        await updateScript(editing.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createScript(payload);
        Message.success(t('common.createSuccess'));
      }
      setFormVisible(false);
      setEditing(null);
      setReloadToken((value) => value + 1);
    },
    [editing, t],
  );

  const removeRow = useCallback(
    async (row: ScriptRow) => {
      try {
        await deleteScript(row.id);
        Message.success(t('common.deleteSuccess'));
        setReloadToken((value) => value + 1);
      } catch (err) {
        Message.error(t(requestErrorKey(err), { defaultValue: t('request.failed') }));
      }
    },
    [t],
  );

  const columns = useMemo<ColumnProps<ScriptRow>[]>(
    () => [
      {
        title: t('business.cmdb.script.column.key'),
        dataIndex: 'key',
        width: 160,
        render: (value: string) => <Tag color="arcoblue">{value}</Tag>,
      },
      {
        title: t('business.cmdb.script.column.name'),
        dataIndex: 'name',
        width: 170,
      },
      {
        title: t('business.cmdb.script.column.kind'),
        dataIndex: 'kind',
        width: 110,
        render: (value: string) => (
          <Tag color={scriptKindTone(value)}>
            {t(scriptKindLabelKey(value), { defaultValue: value })}
          </Tag>
        ),
      },
      {
        title: t('business.cmdb.script.column.source'),
        dataIndex: 'builtin',
        width: 120,
        render: (builtin: boolean) => (
          <Tag color={builtin ? 'gold' : 'green'}>
            {builtin
              ? t('business.cmdb.script.source.builtin')
              : t('business.cmdb.script.source.tenant')}
          </Tag>
        ),
      },
      {
        title: t('business.cmdb.script.column.status'),
        dataIndex: 'status',
        width: 110,
        render: (value: string) => (
          <Status
            status={scriptStatusTone(value)}
            label={t(scriptStatusLabelKey(value), { defaultValue: value })}
            size="small"
          />
        ),
      },
      {
        title: t('business.cmdb.script.column.timeout'),
        dataIndex: 'timeoutSeconds',
        width: 105,
        render: (value: number) => t('business.cmdb.script.timeoutValue', { seconds: value }),
      },
      {
        title: t('business.cmdb.script.column.version'),
        dataIndex: 'version',
        width: 90,
        render: (value: number) => t('business.cmdb.script.versionValue', { version: value }),
      },
      {
        title: t('business.cmdb.script.column.description'),
        dataIndex: 'description',
        width: 230,
        render: (value: string) => value || '-',
      },
      {
        title: t('business.cmdb.script.column.updatedAt'),
        dataIndex: 'updatedAt',
        width: 180,
        render: (value: string) => (value ? formatDateTime(value) : '-'),
      },
      {
        title: t('common.action'),
        key: 'action',
        fixed: 'right',
        width: 170,
        render: (_: unknown, row) =>
          row.builtin ? (
            <Typography.Text type="secondary">
              {t('business.cmdb.script.readonly')}
            </Typography.Text>
          ) : (
            <Space size={4}>
              {canUpdate ? (
                <Button
                  type="text"
                  size="small"
                  icon={<IconEdit />}
                  onClick={() => openEdit(row)}
                >
                  {t('common.edit')}
                </Button>
              ) : null}
              {canDelete ? (
                <Popconfirm
                  title={t('business.cmdb.script.deleteConfirm')}
                  okText={t('common.delete')}
                  onOk={() => removeRow(row)}
                >
                  <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                    {t('common.delete')}
                  </Button>
                </Popconfirm>
              ) : null}
            </Space>
          ),
      },
    ],
    [canDelete, canUpdate, openEdit, removeRow, t],
  );

  const metrics = useMemo(
    () => [
      {
        key: 'total',
        label: t('business.cmdb.script.metric.total'),
        value: data.length,
      },
      {
        key: 'builtin',
        label: t('business.cmdb.script.metric.builtin'),
        value: data.filter((item) => item.builtin).length,
      },
      {
        key: 'command',
        label: t('business.cmdb.script.kind.command'),
        value: data.filter((item) => item.kind === 'command').length,
      },
      {
        key: 'inspection',
        label: t('business.cmdb.script.kind.inspection'),
        value: data.filter((item) => item.kind === 'inspection').length,
      },
    ],
    [data, t],
  );

  const summaryItems = useMemo(
    () => [
      {
        label: t('business.cmdb.script.rail.scope'),
        value: t('business.cmdb.script.rail.scopeValue'),
        description: t('business.cmdb.script.rail.scopeHint'),
      },
      {
        label: t('business.cmdb.script.metric.builtin'),
        value: data.filter((item) => item.builtin).length,
        description: t('business.cmdb.script.rail.builtinHint'),
      },
      {
        label: t('business.cmdb.script.metric.custom'),
        value: data.filter((item) => !item.builtin).length,
        description: t('business.cmdb.script.rail.customHint'),
      },
      {
        label: t('business.cmdb.script.metric.disabled'),
        value: data.filter((item) => item.status === 'disabled').length,
        description: t('business.cmdb.script.rail.disabledHint'),
      },
    ],
    [data, t],
  );

  const hasActiveFilters = Boolean(keyword || kindFilter || statusFilter);

  if (!canView) {
    return (
      <PageContainer>
        <Alert type="warning" content={t('business.cmdb.script.forbidden')} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconCode />}
          title={t('business.cmdb.script.title')}
          description={t('business.cmdb.script.description')}
          metrics={metrics}
          action={
            <GovernanceRailToggleButton
              expanded={railExpanded}
              onToggle={() => setRailExpanded((value) => !value)}
            >
              {t('business.cmdb.script.rail.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        <SearchToolbar
          keyword={keyword}
          keywordPlaceholder={t('business.cmdb.script.searchPlaceholder')}
          onKeywordChange={setKeyword}
          inlineFilters={
            <>
              <Select
                value={kindFilter || undefined}
                allowClear
                placeholder={t('business.cmdb.script.filter.kind')}
                onChange={(value) => setKindFilter(value || '')}
              >
                {SCRIPT_KINDS.map((item) => (
                  <Select.Option key={item} value={item}>
                    {t(`business.cmdb.script.kind.${item}`)}
                  </Select.Option>
                ))}
              </Select>
              <Select
                value={statusFilter || undefined}
                allowClear
                placeholder={t('business.cmdb.script.filter.status')}
                onChange={(value) => setStatusFilter(value || '')}
              >
                {SCRIPT_STATUSES.map((item) => (
                  <Select.Option key={item} value={item}>
                    {t(`business.cmdb.script.status.${item}`)}
                  </Select.Option>
                ))}
              </Select>
            </>
          }
          hasActiveFilters={hasActiveFilters}
          onClearAll={() => {
            setKeyword('');
            setKindFilter('');
            setStatusFilter('');
          }}
        />
        <TableBatchActionBar
          selectedCount={0}
          selectedText=""
          clearText=""
          showSelectionSummary={false}
          onClear={() => undefined}
          prefixActions={
            canCreate ? (
              <ListHeaderActions
                primary={
                  <Button type="primary" icon={<IconPlus />} onClick={openCreate}>
                    {t('common.add')}
                  </Button>
                }
              />
            ) : undefined
          }
        />
        <ScriptTablePanel
          loading={loading}
          error={error}
          data={data}
          columns={columns}
          onRetry={loadData}
        />
      </Space>
      <GovernanceInsightDrawer
        title={t('business.cmdb.script.rail.summaryTitle')}
        visible={railExpanded}
        onClose={() => setRailExpanded(false)}
        noteTitle={t('business.cmdb.script.rail.noteTitle')}
        noteDescription={t('business.cmdb.script.rail.noteDesc')}
      >
        <GovernanceRailSummary items={summaryItems} />
      </GovernanceInsightDrawer>
      <CmdbScriptFormModal
        visible={formVisible}
        script={editing}
        onClose={closeForm}
        onSubmit={handleSubmit}
      />
    </PageContainer>
  );
}
