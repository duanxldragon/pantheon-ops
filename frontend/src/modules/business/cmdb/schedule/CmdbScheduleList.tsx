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
import {
  IconClockCircle,
  IconDelete,
  IconEdit,
  IconHistory,
  IconPause,
  IconPlayArrow,
  IconPlus,
} from '@arco-design/web-react/icon';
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
  scriptKindLabelKey,
  scriptKindTone,
  type ScriptKind,
} from '../script/scriptDsl';
import {
  createSchedule,
  deleteSchedule,
  getScheduleList,
  runScheduleNow,
  setScheduleEnabled,
  updateSchedule,
} from './api';
import CmdbScheduleFormModal from './CmdbScheduleFormModal';
import CmdbScheduleRunsModal from './CmdbScheduleRunsModal';
import {
  scheduleEnabledTone,
  scheduleRunStatusLabelKey,
  scheduleRunStatusTone,
  scriptAllowedForSchedule,
  type SchedulePayload,
  type ScheduleRow,
} from './scheduleDsl';
import '../../../../assets/list-page.css';
import '../cmdb.css';

function ScheduleTablePanel({
  loading,
  error,
  data,
  columns,
  onRetry,
}: Readonly<{
  loading: boolean;
  error: unknown;
  data: ScheduleRow[];
  columns: ColumnProps<ScheduleRow>[];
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
        <PageEmpty description={t('business.cmdb.schedule.empty')} />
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

export default function CmdbScheduleList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [data, setData] = useState<ScheduleRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [keyword, setKeyword] = useState('');
  const [enabledFilter, setEnabledFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [railExpanded, setRailExpanded] = useState(false);
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<ScheduleRow | null>(null);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [historySchedule, setHistorySchedule] = useState<ScheduleRow | null>(null);
  const [runningId, setRunningId] = useState<number | null>(null);
  const [statePendingId, setStatePendingId] = useState<number | null>(null);
  const requestSeqRef = useRef(0);
  const runAbortRef = useRef<AbortController | null>(null);

  const canView = hasPerm('business:cmdb:schedule:view');
  const canCreate = hasPerm('business:cmdb:schedule:create');
  const canUpdate = hasPerm('business:cmdb:schedule:update');
  const canDelete = hasPerm('business:cmdb:schedule:delete');
  const canRun = hasPerm('business:cmdb:schedule:run');
  const canCommand = hasPerm('business:cmdb:host:command-exec');
  const canInspect = hasPerm('business:cmdb:host:inspect');
  const canViewScripts = hasPerm('business:cmdb:script:view');

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  const canExecuteRow = useCallback(
    (row: ScheduleRow) =>
      canRun &&
      canViewScripts &&
      scriptAllowedForSchedule(
        {
          kind: row.scriptKind,
          builtin: row.scriptBuiltin,
          status: 'active',
        },
        canCommand,
        canInspect,
      ),
    [canCommand, canInspect, canRun, canViewScripts],
  );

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
      const rows = await getScheduleList({
        keyword: keyword || undefined,
        enabled: enabledFilter || undefined,
        scriptKind: kindFilter || undefined,
      });
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setData(rows);
    } catch (loadError) {
      if (requestId !== requestSeqRef.current) {
        return;
      }
      setData([]);
      setError(loadError);
      Message.error(t('common.loadFailed'));
    } finally {
      if (requestId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [canView, enabledFilter, keyword, kindFilter, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData, reloadToken]);

  useEffect(
    () => () => {
      runAbortRef.current?.abort();
      runAbortRef.current = null;
    },
    [],
  );

  const openCreate = useCallback(() => {
    setEditing(null);
    setFormVisible(true);
  }, []);

  const openEdit = useCallback((row: ScheduleRow) => {
    setEditing(row);
    setFormVisible(true);
  }, []);

  const closeForm = useCallback(() => {
    setFormVisible(false);
    setEditing(null);
  }, []);

  const handleSubmit = useCallback(
    async (payload: SchedulePayload) => {
      if (editing) {
        await updateSchedule(editing.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createSchedule(payload);
        Message.success(t('common.createSuccess'));
      }
      setFormVisible(false);
      setEditing(null);
      setReloadToken((value) => value + 1);
    },
    [editing, t],
  );

  const removeRow = useCallback(
    async (row: ScheduleRow) => {
      try {
        await deleteSchedule(row.id);
        Message.success(t('common.deleteSuccess'));
        setReloadToken((value) => value + 1);
      } catch (deleteError) {
        Message.error(translateKey(requestErrorKey(deleteError)));
      }
    },
    [t, translateKey],
  );

  const toggleEnabled = useCallback(
    async (row: ScheduleRow) => {
      if (statePendingId !== null) {
        return;
      }
      setStatePendingId(row.id);
      try {
        await setScheduleEnabled(row.id, !row.enabled);
        Message.success(t('common.updateSuccess'));
        setReloadToken((value) => value + 1);
      } catch (stateError) {
        Message.error(translateKey(requestErrorKey(stateError)));
      } finally {
        setStatePendingId(null);
      }
    },
    [statePendingId, t, translateKey],
  );

  const runNow = useCallback(
    async (row: ScheduleRow) => {
      if (runningId !== null) {
        return;
      }
      runAbortRef.current?.abort();
      const controller = new AbortController();
      runAbortRef.current = controller;
      setRunningId(row.id);
      try {
        const result = await runScheduleNow(row.id, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        if (result.status === 'success') {
          Message.success(t('business.cmdb.schedule.run.success'));
        } else if (result.status === 'partial') {
          Message.warning(t('business.cmdb.schedule.run.partial'));
        } else {
          Message.error(
            result.errorKey
              ? translateKey(result.errorKey)
              : t('business.cmdb.schedule.run.failed'),
          );
        }
        setReloadToken((value) => value + 1);
      } catch (runError) {
        if (!controller.signal.aborted) {
          Message.error(translateKey(requestErrorKey(runError)));
        }
      } finally {
        if (runAbortRef.current === controller) {
          runAbortRef.current = null;
          setRunningId(null);
        }
      }
    },
    [runningId, t, translateKey],
  );

  const openHistory = useCallback((row: ScheduleRow) => {
    setHistorySchedule(row);
    setHistoryVisible(true);
  }, []);

  const closeHistory = useCallback(() => {
    setHistoryVisible(false);
    setHistorySchedule(null);
  }, []);

  const columns = useMemo<ColumnProps<ScheduleRow>[]>(
    () => [
      {
        title: t('business.cmdb.schedule.column.name'),
        dataIndex: 'name',
        width: 220,
        fixed: 'left',
        render: (value: string, row) => (
          <Space direction="vertical" size={2}>
            <Typography.Text className="cmdb-schedule-name">{value}</Typography.Text>
            {row.description ? (
              <Typography.Text type="secondary" className="cmdb-schedule-desc">
                {row.description}
              </Typography.Text>
            ) : null}
          </Space>
        ),
      },
      {
        title: t('business.cmdb.schedule.column.script'),
        dataIndex: 'scriptName',
        width: 210,
        render: (value: string, row) => (
          <Space direction="vertical" size={2}>
            <Typography.Text>{value || '-'}</Typography.Text>
            <Space size={4} wrap>
              <Tag color={scriptKindTone(row.scriptKind)}>
                {t(scriptKindLabelKey(row.scriptKind), { defaultValue: row.scriptKind })}
              </Tag>
              <Typography.Text type="secondary">{row.scriptKey}</Typography.Text>
            </Space>
          </Space>
        ),
      },
      {
        title: t('business.cmdb.schedule.column.hosts'),
        dataIndex: 'hostIds',
        width: 120,
        render: (value: number[]) => t('business.cmdb.schedule.hostCountValue', { count: value.length }),
      },
      {
        title: t('business.cmdb.schedule.column.schedule'),
        key: 'schedule',
        width: 220,
        render: (_: unknown, row) => (
          <Space direction="vertical" size={2}>
            <Tag color="arcoblue">{row.cronExpr}</Tag>
            <Typography.Text type="secondary">{row.timezone}</Typography.Text>
          </Space>
        ),
      },
      {
        title: t('business.cmdb.schedule.column.status'),
        dataIndex: 'enabled',
        width: 110,
        render: (value: boolean) => (
          <Status
            status={scheduleEnabledTone(value)}
            label={t(
              value
                ? 'business.cmdb.schedule.status.enabled'
                : 'business.cmdb.schedule.status.disabled',
            )}
            size="small"
          />
        ),
      },
      {
        title: t('business.cmdb.schedule.column.nextFireAt'),
        dataIndex: 'nextFireAt',
        width: 190,
        render: (value?: string) => (value ? formatDateTime(value) : '-'),
      },
      {
        title: t('business.cmdb.schedule.column.lastRun'),
        dataIndex: 'lastRunStatus',
        width: 190,
        render: (value: string, row) => (
          <Space direction="vertical" size={2}>
            {value ? (
              <Status
                status={scheduleRunStatusTone(value)}
                label={t(scheduleRunStatusLabelKey(value), { defaultValue: value })}
                size="small"
              />
            ) : (
              <Typography.Text type="secondary">-</Typography.Text>
            )}
            {row.lastRunAt ? (
              <Typography.Text type="secondary" className="cmdb-schedule-desc">
                {formatDateTime(row.lastRunAt)}
              </Typography.Text>
            ) : null}
            {row.lastErrorKey ? (
              <Typography.Text type="error" className="cmdb-schedule-desc">
                {translateKey(row.lastErrorKey)}
              </Typography.Text>
            ) : null}
          </Space>
        ),
      },
      {
        title: t('common.action'),
        key: 'action',
        fixed: 'right',
        width: 390,
        render: (_: unknown, row) => (
          <Space size={2} wrap>
            {canExecuteRow(row) ? (
              <Button
                type="text"
                size="small"
                icon={<IconPlayArrow />}
                loading={runningId === row.id}
                disabled={runningId !== null && runningId !== row.id}
                onClick={() => void runNow(row)}
              >
                {t('business.cmdb.schedule.action.runNow')}
              </Button>
            ) : null}
            {canView ? (
              <Button
                type="text"
                size="small"
                icon={<IconHistory />}
                onClick={() => openHistory(row)}
              >
                {t('business.cmdb.schedule.action.history')}
              </Button>
            ) : null}
            {canUpdate ? (
              <Button
                type="text"
                size="small"
                icon={row.enabled ? <IconPause /> : <IconPlayArrow />}
                loading={statePendingId === row.id}
                disabled={
                  statePendingId !== null ||
                  (!row.enabled &&
                    !(
                      canViewScripts &&
                      scriptAllowedForSchedule(
                        {
                          kind: row.scriptKind,
                          builtin: row.scriptBuiltin,
                          status: 'active',
                        },
                        canCommand,
                        canInspect,
                      )
                    ))
                }
                onClick={() => void toggleEnabled(row)}
              >
                {row.enabled
                  ? t('business.cmdb.schedule.action.disable')
                  : t('business.cmdb.schedule.action.enable')}
              </Button>
            ) : null}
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
                title={t('business.cmdb.schedule.deleteConfirm')}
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
    [
      canCommand,
      canDelete,
      canExecuteRow,
      canInspect,
      canUpdate,
      canView,
      canViewScripts,
      openEdit,
      openHistory,
      removeRow,
      runNow,
      runningId,
      statePendingId,
      t,
      toggleEnabled,
      translateKey,
    ],
  );

  const metrics = useMemo(
    () => [
      {
        key: 'total',
        label: t('business.cmdb.schedule.metric.total'),
        value: data.length,
      },
      {
        key: 'enabled',
        label: t('business.cmdb.schedule.metric.enabled'),
        value: data.filter((item) => item.enabled).length,
      },
      {
        key: 'disabled',
        label: t('business.cmdb.schedule.metric.disabled'),
        value: data.filter((item) => !item.enabled).length,
      },
      {
        key: 'inspection',
        label: t('business.cmdb.schedule.metric.inspection'),
        value: data.filter((item) => item.scriptKind === 'inspection').length,
      },
    ],
    [data, t],
  );

  const summaryItems = useMemo(
    () => [
      {
        label: t('business.cmdb.schedule.rail.scope'),
        value: t('business.cmdb.schedule.rail.scopeValue'),
        description: t('business.cmdb.schedule.rail.scopeHint'),
      },
      {
        label: t('business.cmdb.schedule.metric.enabled'),
        value: data.filter((item) => item.enabled).length,
        description: t('business.cmdb.schedule.rail.enabledHint'),
      },
      {
        label: t('business.cmdb.schedule.metric.disabled'),
        value: data.filter((item) => !item.enabled).length,
        description: t('business.cmdb.schedule.rail.disabledHint'),
      },
      {
        label: t('business.cmdb.schedule.rail.lastFailed'),
        value: data.filter((item) => item.lastRunStatus === 'failed').length,
        description: t('business.cmdb.schedule.rail.lastFailedHint'),
      },
    ],
    [data, t],
  );

  const hasActiveFilters = Boolean(keyword || enabledFilter || kindFilter);

  if (!canView) {
    return (
      <PageContainer>
        <Alert type="warning" content={t('business.cmdb.schedule.forbidden')} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconClockCircle />}
          title={t('business.cmdb.schedule.title')}
          description={t('business.cmdb.schedule.description')}
          metrics={metrics}
          action={
            <GovernanceRailToggleButton
              expanded={railExpanded}
              onToggle={() => setRailExpanded((value) => !value)}
            >
              {t('business.cmdb.schedule.rail.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        <SearchToolbar
          keyword={keyword}
          keywordPlaceholder={t('business.cmdb.schedule.searchPlaceholder')}
          onKeywordChange={setKeyword}
          inlineFilters={
            <>
              <Select
                value={enabledFilter || undefined}
                allowClear
                placeholder={t('business.cmdb.schedule.filter.enabled')}
                onChange={(value) => setEnabledFilter(value || '')}
              >
                <Select.Option value="true">
                  {t('business.cmdb.schedule.status.enabled')}
                </Select.Option>
                <Select.Option value="false">
                  {t('business.cmdb.schedule.status.disabled')}
                </Select.Option>
              </Select>
              <Select
                value={kindFilter || undefined}
                allowClear
                placeholder={t('business.cmdb.schedule.filter.kind')}
                onChange={(value) => setKindFilter(value || '')}
              >
                {(['command', 'inspection'] as ScriptKind[]).map((item) => (
                  <Select.Option key={item} value={item}>
                    {t(scriptKindLabelKey(item))}
                  </Select.Option>
                ))}
              </Select>
            </>
          }
          hasActiveFilters={hasActiveFilters}
          onClearAll={() => {
            setKeyword('');
            setEnabledFilter('');
            setKindFilter('');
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
        <ScheduleTablePanel
          loading={loading}
          error={error}
          data={data}
          columns={columns}
          onRetry={loadData}
        />
      </Space>
      <GovernanceInsightDrawer
        title={t('business.cmdb.schedule.rail.summaryTitle')}
        visible={railExpanded}
        onClose={() => setRailExpanded(false)}
        noteTitle={t('business.cmdb.schedule.rail.noteTitle')}
        noteDescription={t('business.cmdb.schedule.rail.noteDesc')}
      >
        <GovernanceRailSummary items={summaryItems} />
      </GovernanceInsightDrawer>
      <CmdbScheduleFormModal
        visible={formVisible}
        schedule={editing}
        onClose={closeForm}
        onSubmit={handleSubmit}
      />
      <CmdbScheduleRunsModal
        visible={historyVisible}
        schedule={historySchedule}
        onClose={closeHistory}
      />
    </PageContainer>
  );
}
