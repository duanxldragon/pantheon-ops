import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Tag,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconDelete, IconEdit, IconEye, IconPlus, IconDownload } from '@arco-design/web-react/icon';
import {
  AppModal,
  AppTable,
  SearchToolbar,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  TableBatchActionBar,
  ImportCsvButton,
  TABLE_ACTION_COLUMN_WIDTH,
  buildStandardPagination,
  useGovernanceRail,
} from '../../../components';
import { usePermission } from '@duanxldragon/pantheon-base-ui';
import {
  createBizScope,
  deleteBizScope,
  getBizScopeList,
  updateBizScope,
  exportBizScopes,
  downloadBizScopeImportTemplate,
  importBizScopes,
  type BizScopeListQuery,
  type BizScopePayload,
  type BizScopeRow,
} from './api';
import BizScopeForm from './BizScopeForm';
import '../../../assets/list-page.css';

const emptyQuery: BizScopeListQuery = {
  code: '',
  name: '',
  owner: '',
  environment: '',
  status: '',
  page: 1,
  pageSize: 20,
};

async function fetchBizScopesPage(
  nextQuery: BizScopeListQuery,
  nextKeyword: string,
): Promise<{ items: BizScopeRow[]; total: number }> {
  const trimmedKeyword = nextKeyword.trim();
  if (!trimmedKeyword) {
    return getBizScopeList(nextQuery);
  }
  const baseFilter: BizScopeListQuery = {
    owner: nextQuery.owner,
    environment: nextQuery.environment,
    status: nextQuery.status,
    page: 1,
    pageSize: 100,
  };
  const [byName, byCode] = await Promise.all([
    getBizScopeList({ ...baseFilter, name: trimmedKeyword, code: nextQuery.code }),
    getBizScopeList({ ...baseFilter, code: trimmedKeyword, name: nextQuery.name }),
  ]);
  const mergedMap = new Map<number, BizScopeRow>();
  for (const row of [...byName.items, ...byCode.items]) {
    mergedMap.set(row.id, row);
  }
  const merged = Array.from(mergedMap.values()).sort((a, b) => b.id - a.id);
  const currentPage = nextQuery.page || 1;
  const currentSize = nextQuery.pageSize || 20;
  const start = (currentPage - 1) * currentSize;
  return {
    items: merged.slice(start, start + currentSize),
    total: merged.length,
  };
}

function buildBizScopeExportFilter(query: BizScopeListQuery, keyword: string) {
  const trimmedKeyword = keyword.trim();
  return {
    code: query.code || undefined,
    name: query.name || trimmedKeyword || undefined,
    owner: query.owner || undefined,
    environment: query.environment || undefined,
    status: query.status || undefined,
  };
}

interface BizScopeRowActionsProps {
  readonly row: BizScopeRow;
  readonly canView: boolean;
  readonly canUpdate: boolean;
  readonly canDelete: boolean;
  readonly onView: (row: BizScopeRow) => void;
  readonly onEdit: (row: BizScopeRow) => void;
  readonly onDelete: (row: BizScopeRow) => Promise<void>;
}

function BizScopeRowActions({
  row,
  canView,
  canUpdate,
  canDelete,
  onView,
  onEdit,
  onDelete,
}: Readonly<BizScopeRowActionsProps>) {
  const { t } = useTranslation();
  return (
    <Space className="system-list__actions">
      {canView ? (
        <Button type="text" size="small" icon={<IconEye />} onClick={() => onView(row)}>
          {t('common.detail')}
        </Button>
      ) : null}
      {canUpdate ? (
        <Button type="text" size="small" icon={<IconEdit />} onClick={() => onEdit(row)}>
          {t('common.edit')}
        </Button>
      ) : null}
      {canDelete ? (
        <Popconfirm title={t('business.bizscope.deleteConfirm')} onOk={() => onDelete(row)}>
          <Button type="text" size="small" status="danger" icon={<IconDelete />}>
            {t('common.delete')}
          </Button>
        </Popconfirm>
      ) : null}
    </Space>
  );
}

function buildBizScopeColumns(options: {
  t: (key: string) => string;
  canView: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onView: (row: BizScopeRow) => void;
  onEdit: (row: BizScopeRow) => void;
  onDelete: (row: BizScopeRow) => Promise<void>;
}): ColumnProps<BizScopeRow>[] {
  const { t, canView, canUpdate, canDelete, onView, onEdit, onDelete } = options;
  return [
    {
      title: t('business.bizscope.field.code'),
      dataIndex: 'code',
      width: 160,
      render: (_: unknown, row) => <Tag color="arcoblue">{row.code}</Tag>,
    },
    {
      title: t('business.bizscope.field.name'),
      dataIndex: 'name',
      width: 180,
      render: (_: unknown, row) =>
        canView ? <Link to={`/business/business-scope/${row.id}`}>{row.name}</Link> : row.name,
    },
    {
      title: t('business.bizscope.field.owner'),
      dataIndex: 'owner',
      width: 140,
      render: (_: unknown, row) => row.owner || '-',
    },
    {
      title: t('business.bizscope.field.environment'),
      dataIndex: 'environment',
      width: 120,
      render: (_: unknown, row) => t(`business.bizscope.environment.${row.environment}`),
    },
    {
      title: t('business.bizscope.field.status'),
      dataIndex: 'status',
      width: 120,
      render: (_: unknown, row) => (
        <Tag color={row.status === 'active' ? 'green' : 'gray'}>
          {t(`business.bizscope.status.${row.status}`)}
        </Tag>
      ),
    },
    {
      title: t('business.bizscope.field.remark'),
      dataIndex: 'remark',
      render: (_: unknown, row) => row.remark || '-',
    },
    {
      title: t('common.action'),
      width: TABLE_ACTION_COLUMN_WIDTH.medium,
      fixed: 'right',
      render: (_: unknown, row) => (
        <BizScopeRowActions
          row={row}
          canView={canView}
          canUpdate={canUpdate}
          canDelete={canDelete}
          onView={onView}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ),
    },
  ];
}

interface BizScopeHeaderActionsProps {
  readonly canCreate: boolean;
  readonly canExport: boolean;
  readonly canImport: boolean;
  readonly onAdd: () => void;
  readonly onExport: () => void;
  readonly onDownloadTemplate: () => void;
  readonly onImport: (file: File) => Promise<void>;
}

function BizScopeHeaderActions({
  canCreate,
  canExport,
  canImport,
  onAdd,
  onExport,
  onDownloadTemplate,
  onImport,
}: Readonly<BizScopeHeaderActionsProps>) {
  const { t } = useTranslation();
  if (!canCreate && !canExport && !canImport) {
    return null;
  }
  let utilityActions: ReactNode;
  if (canExport || canImport) {
    utilityActions = (
      <>
        {canExport ? (
          <Button icon={<IconDownload />} onClick={onExport}>
            {t('common.export')}
          </Button>
        ) : null}
        {canImport ? (
          <>
            <Button icon={<IconDownload />} onClick={onDownloadTemplate}>
              {t('common.downloadTemplate')}
            </Button>
            <ImportCsvButton disabled={!canImport} onSelect={onImport}>
              {t('common.import')}
            </ImportCsvButton>
          </>
        ) : null}
      </>
    );
  }
  return (
    <ListHeaderActions
      primary={
        canCreate ? (
          <Button type="primary" icon={<IconPlus />} onClick={onAdd}>
            {t('common.add')}
          </Button>
        ) : undefined
      }
      utility={utilityActions}
    />
  );
}

interface BizScopeTableCardProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly data: BizScopeRow[];
  readonly columns: ColumnProps<BizScopeRow>[];
  readonly selectedRowKeys: Array<string | number>;
  readonly onSelectionChange: (rowKeys: Array<string | number>) => void;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number, pageSize: number) => void;
  readonly onRetry: () => void;
}

function BizScopeTableCard({
  loading,
  error,
  data,
  columns,
  selectedRowKeys,
  onSelectionChange,
  page,
  pageSize,
  total,
  onPageChange,
  onRetry,
}: Readonly<BizScopeTableCardProps>) {
  const { t } = useTranslation();
  if (data.length === 0) {
    return (
      <Card className="page-panel system-list__table-card">
        {loading ? <PageLoading /> : null}
        {error ? <PageError onRetry={onRetry} /> : null}
        {!loading && !error ? <PageEmpty description={t('business.bizscope.empty')} /> : null}
      </Card>
    );
  }
  return (
    <Card className="page-panel system-list__table-card">
      <AppTable
        className="system-list__table"
        rowKey="id"
        loading={loading}
        data={data}
        columns={columns}
        scroll={{ x: 'max-content' }}
        rowSelection={{
          type: 'checkbox',
          selectedRowKeys,
          checkCrossPage: true,
          preserveSelectedRowKeys: true,
          fixed: true,
          onChange: onSelectionChange,
        }}
        pagination={buildStandardPagination(t, {
          current: page,
          pageSize,
          total,
          onChange: onPageChange,
          pageSizeChangeResetCurrent: true,
        })}
      />
    </Card>
  );
}

export default function BizScopeList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const [data, setData] = useState<BizScopeRow[]>([]);
  const [query, setQuery] = useState<BizScopeListQuery>(emptyQuery);
  const [keyword, setKeyword] = useState('');
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<BizScopeRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const governanceRail = useGovernanceRail();

  const canCreate = hasPerm('business:bizscope:create');
  const canUpdate = hasPerm('business:bizscope:update');
  const canDelete = hasPerm('business:bizscope:delete');
  const canView = hasPerm('business:bizscope:view');
  const canExport = hasPerm('business:bizscope:export');
  const canImport = hasPerm('business:bizscope:import');

  const loadData = useCallback(async (nextQuery: BizScopeListQuery = query, nextKeyword: string = keyword) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchBizScopesPage(nextQuery, nextKeyword);
      setData(result.items);
      setTotal(result.total);
    } catch (requestError) {
      setError(requestError);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [keyword, query, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const heroMetrics = useMemo(
    () => [
      {
        key: 'total',
        label: t('business.bizscope.hero.total'),
        value: total,
      },
      {
        key: 'active',
        label: t('business.bizscope.hero.activePage'),
        value: data.filter((item) => item.status === 'active').length,
      },
      {
        key: 'prod',
        label: t('business.bizscope.hero.prodPage'),
        value: data.filter((item) => item.environment === 'prod').length,
      },
    ],
    [data, t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.bizscope.hero.total'),
        value: total,
        description: t('business.bizscope.hero.title'),
      },
      {
        label: t('business.bizscope.hero.activePage'),
        value: data.filter((item) => item.status === 'active').length,
        description: t('business.bizscope.status.active'),
      },
      {
        label: t('business.bizscope.hero.prodPage'),
        value: data.filter((item) => item.environment === 'prod').length,
        description: t('business.bizscope.environment.prod'),
      },
    ],
    [data, t, total],
  );

  const updateQuery = (patch: Partial<BizScopeListQuery>) => {
    setSelectedRowKeys([]);
    setQuery((current) => ({ ...current, ...patch, page: 1 }));
  };

  const closeModal = () => {
    setVisible(false);
    setEditing(null);
  };

  const handleSubmit = async (values: BizScopePayload) => {
    setSubmitting(true);
    try {
      if (editing) {
        await updateBizScope(editing.id, values);
        Message.success(t('common.updateSuccess'));
      } else {
        await createBizScope(values);
        Message.success(t('common.createSuccess'));
      }
      closeModal();
      await loadData(query);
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
      await Promise.all(selectedRowKeys.map((rowKey) => deleteBizScope(Number(rowKey))));
      Message.success(t('common.deleteSuccess'));
      setSelectedRowKeys([]);
      await loadData(query);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async () => {
    try {
      await exportBizScopes(buildBizScopeExportFilter(query, keyword));
      Message.success(t('common.exportSuccess'));
    } catch {
      Message.error(t('common.exportFailed'));
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadBizScopeImportTemplate();
      Message.success(t('common.downloadSuccess'));
    } catch {
      Message.error(t('common.downloadFailed'));
    }
  };

  const handleImport = async (file: File) => {
    try {
      const result = await importBizScopes(file);
      Message.success(
        t('common.importSuccess', {
          created: result.created,
          updated: result.updated,
          failed: result.failed,
        })
      );
      await loadData(query);
    } catch {
      Message.error(t('common.importFailed'));
    }
  };

  const columns = useMemo<ColumnProps<BizScopeRow>[]>(
    () =>
      buildBizScopeColumns({
        t,
        canView,
        canUpdate,
        canDelete,
        onView: (row) => navigate(`/business/business-scope/${row.id}`),
        onEdit: (row) => {
          setEditing(row);
          setVisible(true);
        },
        onDelete: async (row) => {
          await deleteBizScope(row.id);
          Message.success(t('common.deleteSuccess'));
          await loadData(query);
        },
      }),
    [canDelete, canUpdate, canView, loadData, navigate, query, t],
  );

  const hasActiveFilters = Boolean(
    keyword || query.code || query.name || query.owner || query.environment || query.status,
  );
  const handlePageChange = (nextPage: number, nextPageSize: number) => {
    setQuery((current) => ({
      ...current,
      page: nextPage || 1,
      pageSize: nextPageSize > 0 ? nextPageSize : current.pageSize || 20,
    }));
  };

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.bizscope.menu')}
          description={t('business.bizscope.hero.title')}
          metrics={heroMetrics}
          action={(
            <GovernanceRailToggleButton
              expanded={governanceRail.expanded}
              onToggle={governanceRail.toggle}
            >
              {t('business.bizscope.hero.title')}
            </GovernanceRailToggleButton>
          )}
        />
        <SearchToolbar
          keyword={keyword}
          keywordPlaceholder={t('business.bizscope.searchPlaceholder')}
          onKeywordChange={(value) => {
            setKeyword(value);
            setSelectedRowKeys([]);
            setQuery((current) => ({ ...current, page: 1 }));
          }}
          inlineFilters={
            <>
              <Select
                allowClear
                placeholder={t('business.bizscope.field.environment')}
                value={query.environment || undefined}
                onChange={(environment) => updateQuery({ environment: environment || '' })}
              >
                {['dev', 'test', 'prod'].map((item) => (
                  <Select.Option key={item} value={item}>
                    {t(`business.bizscope.environment.${item}`)}
                  </Select.Option>
                ))}
              </Select>
              <Select
                allowClear
                placeholder={t('business.bizscope.field.status')}
                value={query.status || undefined}
                onChange={(status) => updateQuery({ status: status || '' })}
              >
                {['active', 'inactive'].map((item) => (
                  <Select.Option key={item} value={item}>
                    {t(`business.bizscope.status.${item}`)}
                  </Select.Option>
                ))}
              </Select>
            </>
          }
          advancedFilters={
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Input
                allowClear
                placeholder={t('business.bizscope.field.code')}
                value={query.code}
                onChange={(code) => updateQuery({ code })}
              />
              <Input
                allowClear
                placeholder={t('business.bizscope.field.owner')}
                value={query.owner}
                onChange={(owner) => updateQuery({ owner })}
              />
            </Space>
          }
          advancedActiveCount={Number(Boolean(query.code)) + Number(Boolean(query.owner))}
          hasActiveFilters={hasActiveFilters}
          onClearAll={() => {
            setKeyword('');
            setSelectedRowKeys([]);
            setQuery(emptyQuery);
          }}
        />
        <TableBatchActionBar
          selectedCount={selectedRowKeys.length}
          selectedText={t('common.selectedCount', { count: selectedRowKeys.length })}
          clearText={t('common.clearSelection')}
          clearSuccessText={t('common.clearSelectionSuccess')}
          onClear={() => setSelectedRowKeys([])}
          prefixActions={
            <BizScopeHeaderActions
              canCreate={canCreate}
              canExport={canExport}
              canImport={canImport}
              onAdd={() => {
                setEditing(null);
                setVisible(true);
              }}
              onExport={() => void handleExport()}
              onDownloadTemplate={() => void handleDownloadTemplate()}
              onImport={handleImport}
            />
          }
          actions={
            canDelete ? (
              <Popconfirm
                title={t('common.deleteConfirm')}
                onOk={handleBatchDelete}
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
        <BizScopeTableCard
          loading={loading}
          error={error}
          data={data}
          columns={columns}
          selectedRowKeys={selectedRowKeys}
          onSelectionChange={setSelectedRowKeys}
          page={query.page || 1}
          pageSize={query.pageSize || 20}
          total={total}
          onPageChange={handlePageChange}
          onRetry={() => void loadData(query, keyword)}
        />
      </Space>
      <GovernanceInsightDrawer
        visible={governanceRail.expanded}
        title={t('operations.bizscope.menu')}
        onClose={governanceRail.close}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <AppModal
        visible={visible}
        footer={null}
        title={editing ? t('business.bizscope.editTitle') : t('business.bizscope.createTitle')}
        onCancel={closeModal}
      >
        <BizScopeForm
          mode={editing ? 'update' : 'create'}
          initialValues={editing || undefined}
          submitting={submitting}
          onSubmit={handleSubmit}
          onCancel={closeModal}
        />
      </AppModal>
    </PageContainer>
  );
}
