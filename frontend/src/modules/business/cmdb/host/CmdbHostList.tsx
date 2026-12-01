import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Card,
  Button,
  Tag,
  Space,
  Popconfirm,
  Select,
  Message,
  Descriptions,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  IconPlus,
  IconEdit,
  IconDelete,
  IconDownload,
  IconCode,
  IconEye,
  IconDesktop,
} from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  buildStandardPagination,
  SearchToolbar,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  ImportCsvButton,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  TableBatchActionBar,
  TABLE_ACTION_COLUMN_WIDTH,
  useGovernanceRail,
} from '../../../../components';
import {
  createHost,
  deleteHost,
  downloadHostImportTemplate,
  exportHosts,
  getHostDetail,
  getHostList,
  importHosts,
  updateHost,
} from './api';
import type { CreateHostPayload, HostRow, HostListQuery } from './api';
import { getBizScopeOptions, type BizScopeOptionItem } from '../../bizscope/api';
import { showImportResult } from '../../../../api/importExport';
import { usePermission } from '../../../../hooks/usePermission';
import { formatDateTime } from '../../../../core/format/dateTime';
import { hostReliability } from './reliability';
import CmdbHostForm from './CmdbHostForm';
import '../../../../assets/list-page.css';
import '../cmdb.css';

const statusColorMap: Record<string, string> = {
  pending: 'gray',
  assigned: 'arcoblue',
  online: 'green',
  offline: 'red',
  maintenance: 'orange',
};

const osColorMap: Record<string, string> = {
  linux: 'blue',
  windows: 'arcoblue',
};

interface BuildHostColumnsOptions {
  t: TFunction;
  canUpdate: boolean;
  canDelete: boolean;
  canCollect: boolean;
  openDetail: (id: number) => void;
  handleEdit: (row: HostRow) => void;
  handleDelete: (id: number) => void;
  navigate: (to: string) => void;
}

function buildHostColumns({
  t,
  canUpdate,
  canDelete,
  canCollect,
  openDetail,
  handleEdit,
  handleDelete,
  navigate,
}: BuildHostColumnsOptions): ColumnProps<HostRow>[] {
  return [
    {
      title: t('business.cmdb.host.hostname'),
      dataIndex: 'hostname',
      width: 150,
    },
    {
      title: t('business.cmdb.host.ip'),
      dataIndex: 'ip',
      width: 140,
    },
    {
      title: t('business.cmdb.host.cpuCores'),
      dataIndex: 'cpuCores',
      width: 80,
      render: (_: unknown, row: HostRow) => (row.cpuCores ? row.cpuCores : '-'),
    },
    {
      title: t('business.cmdb.host.memoryGb'),
      dataIndex: 'memoryGb',
      width: 100,
      render: (_: unknown, row: HostRow) => (row.memoryGb ? row.memoryGb : '-'),
    },
    {
      title: t('business.cmdb.host.diskGb'),
      dataIndex: 'diskGb',
      width: 100,
      render: (_: unknown, row: HostRow) => (row.diskGb ? row.diskGb : '-'),
    },
    {
      title: t('business.cmdb.host.os'),
      dataIndex: 'os',
      width: 180,
      render: (_: unknown, row: HostRow) => (
        <Space direction="vertical" size={2}>
          <Tag color={osColorMap[row.os] || 'gray'}>
            {t(`business.cmdb.host.os.${row.os}`)}
          </Tag>
          <span style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>
            {row.osVersion || '-'}
          </span>
        </Space>
      ),
    },
    {
      title: t('business.cmdb.host.status'),
      dataIndex: 'status',
      width: 100,
      render: (_: unknown, row: HostRow) => (
        <Tag color={statusColorMap[row.status] || 'gray'}>
          {t(`business.cmdb.host.status.${row.status}`)}
        </Tag>
      ),
    },
    {
      title: t('business.cmdb.host.source'),
      dataIndex: 'sourceType',
      width: 110,
      render: (_: unknown, row: HostRow) => (
        <Tag color={row.sourceType === 'import' ? 'purple' : 'gray'}>
          {t(`business.cmdb.host.source.${row.sourceType === 'import' ? 'import' : 'manual'}`)}
        </Tag>
      ),
    },
    {
      title: t('business.cmdb.host.reliability'),
      dataIndex: 'connectivityState',
      width: 150,
      render: (_: unknown, row: HostRow) => {
        const reliability = hostReliability(row);
        return (
          <Space direction="vertical" size={2}>
            <Tag color={reliability.tone}>
              {t(`business.cmdb.host.reliability.${reliability.level}`)}
            </Tag>
            <span style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>
              {row.connectivityObservedAt
                ? formatDateTime(row.connectivityObservedAt)
                : t('business.cmdb.host.reliability.unknown')}
            </span>
          </Space>
        );
      },
    },
    {
      title: t('business.cmdb.host.businessScope'),
      dataIndex: 'businessScopeName',
      width: 180,
      render: (_: unknown, row: HostRow) =>
        row.businessScopeName ? (
          <Space direction="vertical" size={2}>
            <span>{row.businessScopeName}</span>
            <span style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>
              {row.businessScopeCode || '-'}
            </span>
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.cmdb.host.matchedGroups'),
      dataIndex: 'matchedGroups',
      width: 220,
      render: (_: unknown, row: HostRow) =>
        row.matchedGroups?.length ? (
          <Space wrap size={4}>
            {row.matchedGroups.slice(0, 3).map((group) => (
              <Tag key={group.id} color="arcoblue">
                {group.name}
              </Tag>
            ))}
            {row.matchedGroups.length > 3 ? (
              <Tag color="gray">+{row.matchedGroups.length - 3}</Tag>
            ) : null}
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.cmdb.host.labels'),
      dataIndex: 'labelValues',
      width: 200,
      render: (_: unknown, row: HostRow) =>
        row.labelValues?.length ? (
          <Space wrap size={4}>
            {row.labelValues.map((l) => (
              <Tag key={`${l.key}-${l.val}`} size="small">
                {l.key}={l.val}
              </Tag>
            ))}
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('common.action'),
      key: 'action',
      fixed: 'right',
      width: TABLE_ACTION_COLUMN_WIDTH.wide,
      render: (_: unknown, row: HostRow) => (
        <Space className="system-list__actions">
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
          {canUpdate && (
            <Button
              type="text"
              size="small"
              icon={<IconEdit />}
              onClick={() => handleEdit(row)}
            >
              {t('common.edit')}
            </Button>
          )}
          {canCollect && row.os === 'linux' && (
            <Button
              type="text"
              size="small"
              icon={<IconCode />}
              onClick={() => navigate(`/business/cmdb/host/${row.id}?collect=1`)}
            >
              {t('business.cmdb.host.collect')}
            </Button>
          )}
          {canDelete && (
            <Popconfirm
              title={t('business.cmdb.host.deleteConfirm')}
              onOk={() => handleDelete(row.id)}
            >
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

interface AsyncContentStateProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly empty: boolean;
  readonly emptyText: string;
  readonly failedText: string;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}

function AsyncContentState({ loading, error, empty, emptyText, failedText, onRetry, children }: AsyncContentStateProps) {
  if (loading) { return <PageLoading />; }
  if (error) { return <PageError description={failedText} onRetry={onRetry} />; }
  if (empty) { return <PageEmpty description={emptyText} />; }
  return <>{children}</>;
}

export default function CmdbHostList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const navigate = useNavigate();
  const location = useLocation();
  const governanceRail = useGovernanceRail();

  const [data, setData] = useState<HostRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState<HostListQuery>(() => {
    // Business-scope and label deep links land here with the filter already applied.
    const params = new URLSearchParams(location.search);
    const scopeId = Number(params.get('businessScopeId') || 0);
    const labelKey = (params.get('labelKey') || '').trim();
    const labelValue = (params.get('labelValue') || '').trim();
    const next: HostListQuery = { page: 1, pageSize: 10 };
    if (Number.isSafeInteger(scopeId) && scopeId > 0) {
      next.businessScopeId = scopeId;
    }
    if (labelKey) {
      next.labelKey = labelKey;
      if (labelValue) {
        next.labelValue = labelValue;
      }
    }
    return next;
  });
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<HostRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [scopeOptions, setScopeOptions] = useState<BizScopeOptionItem[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [error, setError] = useState<unknown>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRecord, setDetailRecord] = useState<HostRow | null>(null);

  const canCreate = hasPerm('business:cmdb:host:create');
  const canUpdate = hasPerm('business:cmdb:host:update');
  const canDelete = hasPerm('business:cmdb:host:delete');
  const canCollect = hasPerm('business:cmdb:host:collect');
  const canExport = hasPerm('business:cmdb:host:export');
  const canImport = hasPerm('business:cmdb:host:import');

  const loadData = useCallback(
    async (nextQuery = query) => {
      setLoading(true);
      setError(null);
      try {
        const result = await getHostList(nextQuery);
        setData(result.items);
        setTotal(result.total);
      } catch (err) {
        setError(err);
        Message.error(t('common.loadFailed'));
      } finally {
        setLoading(false);
      }
    },
    [query, t],
  );

  useEffect(() => {
    queueMicrotask(() => {
      loadData();
    });
  }, [loadData]);

  useEffect(() => {
    queueMicrotask(async () => {
      try {
        const result = await getBizScopeOptions();
        setScopeOptions(result);
      } catch {
        setScopeOptions([]);
      }
    });
  }, []);

  const updateQuery = (patch: Partial<HostListQuery>) => {
    setSelectedRowKeys([]);
    setQuery((prev) => ({
      ...prev,
      page: 1,
      ...patch,
    }));
  };

  const handleReset = () => {
    setSelectedRowKeys([]);
    setQuery({ page: 1, pageSize: 10 });
  };

  const heroStats = useMemo(
    () => [
      {
        key: 'total',
        label: t('business.cmdb.host.hero.total'),
        value: total,
        hint: t('business.cmdb.host.hero.totalHint'),
      },
      {
        key: 'online',
        label: t('business.cmdb.host.hero.online'),
        value: data.filter((item) => item.status === 'online').length,
        hint: t('business.cmdb.host.hero.onlineHint'),
      },
      {
        key: 'maintenance',
        label: t('business.cmdb.host.hero.maintenance'),
        value: data.filter((item) => item.status === 'maintenance').length,
        hint: t('business.cmdb.host.hero.maintenanceHint'),
      },
      {
        key: 'assigned',
        label: t('business.cmdb.host.hero.assigned'),
        value: data.filter((item) => item.status === 'assigned').length,
        hint: t('business.cmdb.host.hero.assignedHint'),
      },
      {
        key: 'os',
        label: t('business.cmdb.host.hero.osSummary'),
        value: data.length
          ? `${t('business.cmdb.host.os.linux')} ${data.filter((item) => item.os === 'linux').length} / ${t('business.cmdb.host.os.windows')} ${data.filter((item) => item.os === 'windows').length}`
          : '-',
        hint: t('business.cmdb.host.hero.osSummaryHint'),
      },
    ],
    [data, t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.cmdb.host.hero.scope'),
        value: t('business.cmdb.host.hero.scopeValue'),
        description: t('business.cmdb.host.hero.scopeHint'),
      },
      {
        label: t('business.cmdb.host.hero.status'),
        value: data.filter((item) => item.status === 'online').length,
        description: t('business.cmdb.host.hero.statusHint'),
      },
      {
        label: t('business.cmdb.host.hero.assigned'),
        value: data.filter((item) => item.status === 'assigned').length,
        description: t('business.cmdb.host.hero.assignedHint'),
      },
      {
        label: t('business.cmdb.host.hero.os'),
        value: data.length
          ? `${data.filter((item) => item.os === 'linux').length} / ${data.filter((item) => item.os === 'windows').length}`
          : '-',
        description: t('business.cmdb.host.hero.osHint'),
      },
      {
        label: t('business.cmdb.host.hero.labels'),
        value: data.reduce((sum, item) => sum + (item.labelValues?.length || 0), 0),
        description: t('business.cmdb.host.hero.labelsHint'),
      },
      {
        label: t('business.cmdb.host.hero.components'),
        value: data.reduce((sum, item) => sum + (item.installedComponents?.length || 0), 0),
        description: t('business.cmdb.host.hero.componentsHint'),
      },
    ],
    [data, t],
  );

  const handleDelete = async (id: number) => {
    await deleteHost(id);
    Message.success(t('common.deleteSuccess'));
    loadData(query);
  };

  const handleFormSubmit = async (values: CreateHostPayload) => {
    setSubmitting(true);
    try {
      if (editing) {
        await updateHost(editing.id, values);
        Message.success(t('common.updateSuccess'));
      } else {
        await createHost(values);
        Message.success(t('common.createSuccess'));
      }
      setVisible(false);
      setEditing(null);
      loadData(query);
      setSelectedRowKeys([]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedRowKeys.length === 0) {
      return;
    }
    setSubmitting(true);
    try {
      await Promise.all(selectedRowKeys.map((rowKey) => deleteHost(Number(rowKey))));
      Message.success(t('common.deleteSuccess'));
      setSelectedRowKeys([]);
      loadData(query);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (row: HostRow) => {
    setEditing(row);
    setVisible(true);
  };

  const handleExport = async () => {
    await exportHosts(query);
  };

  const handleDownloadTemplate = async () => {
    await downloadHostImportTemplate();
  };

  const handleImport = async (file: File) => {
    const result = await importHosts(file);
    showImportResult(result, t);
    if (result.applied) {
      loadData(query);
    }
  };

  const handleCreate = () => {
    setEditing(null);
    setVisible(true);
  };

  const openDetail = async (id: number) => {
    setDetailVisible(true);
    setDetailLoading(true);
    try {
      setDetailRecord(await getHostDetail(id));
    } finally {
      setDetailLoading(false);
    }
  };

  const columns = buildHostColumns({
    t,
    canUpdate,
    canDelete,
    canCollect,
    openDetail,
    handleEdit,
    handleDelete,
    navigate,
  });

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconDesktop />}
          eyebrow={t('business.cmdb.host.hero.eyebrow')}
          title={t('business.cmdb.host.title')}
          description={t('business.cmdb.host.hero.title')}
          metrics={heroStats.slice(0, 4).map((item) => ({
            key: item.key,
            label: item.label,
            value: item.value,
          }))}
          action={
            <GovernanceRailToggleButton
              expanded={governanceRail.expanded}
              onToggle={governanceRail.toggle}
            >
              {t('business.cmdb.host.hero.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        <SearchToolbar
          keyword={query.keyword || ''}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={(value) => updateQuery({ keyword: value })}
          inlineFilters={
            <>
              <Select
                value={query.status || undefined}
                onChange={(value) => {
                  updateQuery({ status: value || '' });
                }}
                placeholder={t('business.cmdb.host.status')}
                allowClear
              >
                {['pending', 'assigned', 'online', 'offline', 'maintenance'].map((s) => (
                  <Select.Option key={s} value={s}>{t(`business.cmdb.host.status.${s}`)}</Select.Option>
                ))}
              </Select>
              <Select
                value={query.os || undefined}
                onChange={(value) => {
                  updateQuery({ os: value || '' });
                }}
                placeholder={t('business.cmdb.host.os')}
                allowClear
              >
                {['linux', 'windows'].map((o) => (
                  <Select.Option key={o} value={o}>{t(`business.cmdb.host.os.${o}`)}</Select.Option>
                ))}
              </Select>
            </>
          }
          advancedFilters={
            <Select
              value={query.businessScopeId}
              onChange={(value) => {
                setData([]);
                setTotal(0);
                updateQuery({ businessScopeId: value || undefined });
              }}
              placeholder={t('business.cmdb.host.businessScope')}
              allowClear
            >
              {scopeOptions.map((item) => <Select.Option key={item.id} value={item.id}>{item.name}</Select.Option>)}
            </Select>
          }
          advancedActiveCount={Number(query.businessScopeId !== undefined)}
          hasActiveFilters={Boolean(query.keyword || query.status || query.os || query.businessScopeId || query.labelKey)}
          onClearAll={handleReset}
        />
        {query.labelKey ? (
          <Tag
            closable
            onClose={() => updateQuery({ labelKey: undefined, labelValue: undefined })}
          >
            {t('business.cmdb.host.labelFilter', {
              label: query.labelValue ? `${query.labelKey}=${query.labelValue}` : query.labelKey,
            })}
          </Tag>
        ) : null}
        <TableBatchActionBar
          selectedCount={selectedRowKeys.length}
          selectedText={t('common.selectedCount', { count: selectedRowKeys.length })}
          clearText={t('common.clearSelection')}
          clearSuccessText={t('common.clearSelectionSuccess')}
          onClear={() => setSelectedRowKeys([])}
          prefixActions={
            <ListHeaderActions
              utility={
                <>
                  <Button icon={<IconDownload />} onClick={handleExport} disabled={!canExport}>
                    {t('common.export')}
                  </Button>
                  <Button onClick={handleDownloadTemplate} disabled={!canImport}>
                    {t('common.downloadTemplate')}
                  </Button>
                  <ImportCsvButton disabled={!canImport} onSelect={handleImport}>
                    {t('common.import')}
                  </ImportCsvButton>
                </>
              }
              primary={
                canCreate ? (
                  <Button type="primary" icon={<IconPlus />} onClick={handleCreate}>
                    {t('common.add')}
                  </Button>
                ) : undefined
              }
            />
          }
          actions={
            canDelete ? (
              <Popconfirm
                title={t('common.deleteConfirm')}
                onOk={async () => {
                  await handleBatchDelete();
                }}
                disabled={selectedRowKeys.length === 0 || submitting}
              >
                <Button
                  status="danger"
                  icon={<IconDelete />}
                  disabled={selectedRowKeys.length === 0 || submitting}
                  loading={submitting}
                >
                  {t('common.deleteSelected')}
                </Button>
              </Popconfirm>
            ) : undefined
          }
        />
        <Card className="page-panel system-list__table-card">
          <AsyncContentState
            loading={loading && data.length === 0}
            error={data.length === 0 ? error : null}
            empty={data.length === 0}
            emptyText={t('business.cmdb.host.empty')}
            failedText={t('common.loadFailedDesc')}
            onRetry={() => loadData(query)}
          >
            <AppTable
              columns={columns}
              data={data}
              loading={loading}
              rowSelection={{
                type: 'checkbox',
                selectedRowKeys,
                checkCrossPage: true,
                preserveSelectedRowKeys: true,
                fixed: true,
                onChange: (rowKeys) => setSelectedRowKeys(rowKeys),
              }}
              pagination={buildStandardPagination(t, {
                current: query.page || 1,
                pageSize: query.pageSize || 10,
                total,
                onChange: (nextPage, nextPageSize) => {
                  setQuery((prev) => ({
                    ...prev,
                    page: nextPage || 1,
                    pageSize:
                      nextPageSize && nextPageSize > 0
                        ? nextPageSize
                        : prev.pageSize || 10,
                  }));
                },
                pageSizeChangeResetCurrent: true,
              })}
              rowKey="id"
              scroll={{ x: 'max-content' }}
            />
          </AsyncContentState>
        </Card>
      </Space>
      <GovernanceInsightDrawer
        title={t('business.cmdb.host.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.cmdb.host.hero.summaryTitle')}
        noteDescription={t('business.cmdb.host.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <AppModal
        visible={detailVisible}
        title={detailRecord?.hostname || t('operations.cmdb.host.detail')}
        footer={null}
        size="detail"
        onCancel={() => {
          setDetailVisible(false);
          setDetailRecord(null);
        }}
      >
        {detailLoading ? <PageLoading /> : null}
        {!detailLoading && !detailRecord ? (
          <PageEmpty description={t('common.loadFailedDesc')} />
        ) : null}
        {!detailLoading && detailRecord ? (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions
              column={2}
              data={[
                { label: t('business.cmdb.host.hostname'), value: detailRecord.hostname },
                { label: t('business.cmdb.host.ip'), value: detailRecord.ip },
                { label: t('business.cmdb.host.sshPort'), value: detailRecord.sshPort || 22 },
                { label: t('business.cmdb.host.os'), value: t(`business.cmdb.host.os.${detailRecord.os}`) },
                { label: t('business.cmdb.host.osVersion'), value: detailRecord.osVersion || '-' },
                { label: t('business.cmdb.host.status'), value: t(`business.cmdb.host.status.${detailRecord.status}`) },
                { label: t('business.cmdb.host.businessScope'), value: detailRecord.businessScopeName || '-' },
                { label: t('business.cmdb.host.owner'), value: detailRecord.owner || '-' },
                { label: t('business.cmdb.host.cpuCores'), value: detailRecord.cpuCores || '-' },
                { label: t('business.cmdb.host.memoryGb'), value: detailRecord.memoryGb || '-' },
                { label: t('business.cmdb.host.diskGb'), value: detailRecord.diskGb || '-' },
                { label: t('business.cmdb.host.remark'), value: detailRecord.remark || '-' },
              ]}
            />
            <Card className="page-panel">
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                <Typography.Text style={{ fontWeight: 600 }}>
                  {t('business.cmdb.host.installedComponents')}
                </Typography.Text>
                {detailRecord.installedComponents?.length ? (
                  detailRecord.installedComponents.map((item, index) => (
                    <Card key={`${item.name}-${index}`} className="page-panel" style={{ padding: 12 }}>
                      <Space direction="vertical" size={4}>
                        <Space wrap>
                          <Tag color="arcoblue">{`${item.name} ${item.version}`}</Tag>
                          {item.executorType ? (
                            <Tag>{t(`business.deploy.task.executorType.${item.executorType}`)}</Tag>
                          ) : null}
                        </Space>
                        <Typography.Text type="secondary">
                          {item.deployTaskName || '-'}
                          {item.deployedAt ? ` · ${formatDateTime(item.deployedAt)}` : ''}
                        </Typography.Text>
                      </Space>
                    </Card>
                  ))
                ) : (
                  <PageEmpty description={t('business.cmdb.host.componentsEmpty')} />
                )}
              </Space>
            </Card>
            <Card className="page-panel">
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                <Typography.Text style={{ fontWeight: 600 }}>
                  {t('business.cmdb.host.matchedGroups')}
                </Typography.Text>
                {detailRecord.matchedGroups?.length ? (
                  detailRecord.matchedGroups.map((group) => (
                    <Card key={group.id} className="page-panel" style={{ padding: 12 }}>
                      <Space direction="vertical" size={2}>
                        <span>{group.name}</span>
                        <Typography.Text type="secondary">{group.fullPath}</Typography.Text>
                      </Space>
                    </Card>
                  ))
                ) : (
                  <PageEmpty description={t('business.cmdb.host.matchedGroupsEmpty')} />
                )}
              </Space>
            </Card>
          </Space>
        ) : null}
      </AppModal>
      <AppModal
        visible={visible}
        onCancel={() => {
          setVisible(false);
          setEditing(null);
        }}
        title={
          editing
            ? t('business.cmdb.host.editTitle')
            : t('business.cmdb.host.createTitle')
        }
        footer={null}
        size="lg"
      >
        <CmdbHostForm
          editing={editing}
          onSubmit={handleFormSubmit}
          onCancel={() => {
            setVisible(false);
            setEditing(null);
          }}
          submitting={submitting}
        />
      </AppModal>
    </PageContainer>
  );
}
