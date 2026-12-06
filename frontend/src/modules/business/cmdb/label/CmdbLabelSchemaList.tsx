import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  Form,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tag,
} from '@arco-design/web-react';
import { IconDelete, IconDownload, IconEdit, IconEye, IconPlus, IconTags } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { TFunction } from 'i18next';
import {
  AppModal,
  AppTable,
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
  SubmitBar,
  TableBatchActionBar,
  TABLE_ACTION_COLUMN_WIDTH,
  buildStandardPagination,
  useGovernanceRail,
} from '../../../../components';
import { usePermission } from '../../../../hooks/usePermission';
import {
  createLabelSchema,
  deleteLabelSchema,
  downloadLabelSchemaImportTemplate,
  exportLabelSchemas,
  getLabelSchemaList,
  importLabelSchemas,
  updateLabelSchema,
  type LabelSchemaPayload,
  type LabelSchemaRow,
} from './api';
import { labelCategoryOptions, labelPresetOptions } from './catalog';
import '../../../../assets/list-page.css';
import '../cmdb.css';

type LabelFormValues = LabelSchemaPayload & {
  presetKey?: string;
};

function buildLabelSchemaColumns(options: {
  t: TFunction;
  canUpdate: boolean;
  canDelete: boolean;
  canViewHosts: boolean;
  onEdit: (row: LabelSchemaRow) => void;
  onViewHosts: (row: LabelSchemaRow) => void;
  removeRow: (row: LabelSchemaRow) => Promise<void>;
}): ColumnProps<LabelSchemaRow>[] {
  const { t, canUpdate, canDelete, canViewHosts, onEdit, onViewHosts, removeRow } = options;
  return [
    {
      title: t('business.cmdb.label.schema.key'),
      dataIndex: 'key',
      width: 140,
      render: (_: unknown, row) => <Tag color="arcoblue">{row.key}</Tag>,
    },
    {
      title: t('business.cmdb.label.schema.name'),
      dataIndex: 'name',
      width: 160,
    },
    {
      title: t('business.cmdb.label.schema.category'),
      dataIndex: 'category',
      width: 140,
      render: (_: unknown, row) => (
        <Tag color="purple">{t(`business.cmdb.label.category.${row.category}`, { defaultValue: row.category })}</Tag>
      ),
    },
    {
      title: t('business.cmdb.label.schema.valueMode'),
      dataIndex: 'valueMode',
      width: 140,
      render: (_: unknown, row) => t(`business.cmdb.label.valueMode.${row.valueMode}`),
    },
    {
      title: t('business.cmdb.label.schema.dictCode'),
      dataIndex: 'dictCode',
      width: 160,
      render: (_: unknown, row) => row.dictCode || '-',
    },
    {
      title: t('business.cmdb.label.schema.options'),
      dataIndex: 'options',
      width: 260,
      render: (_: unknown, row) =>
        row.options?.length ? (
          <Space wrap size={4}>
            {row.options.map((option) => (
              <Tag key={option} size="small">
                {option}
              </Tag>
            ))}
          </Space>
        ) : (
          '-'
        ),
    },
    {
      title: t('business.cmdb.label.schema.required'),
      dataIndex: 'required',
      width: 100,
      render: (_: unknown, row) => (
        <Tag color={row.required ? 'orange' : 'gray'}>
          {row.required ? t('common.yes') : t('common.no')}
        </Tag>
      ),
    },
    {
      title: t('business.cmdb.label.schema.status'),
      dataIndex: 'status',
      width: 120,
      render: (_: unknown, row) => (
        <Tag color={row.status === 'enabled' ? 'green' : 'gray'}>
          {t(`business.cmdb.label.status.${row.status}`)}
        </Tag>
      ),
    },
    {
      title: t('business.cmdb.label.schema.description'),
      dataIndex: 'description',
      width: 240,
      render: (_: unknown, row) => row.description || '-',
    },
    {
      title: t('common.action'),
      key: 'action',
      fixed: 'right',
      width: TABLE_ACTION_COLUMN_WIDTH.compact,
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          {canViewHosts ? (
            <Button
              type="text"
              size="small"
              icon={<IconEye />}
              onClick={() => {
                onViewHosts(row);
              }}
            >
              {t('business.cmdb.label.viewHosts')}
            </Button>
          ) : null}
          {canUpdate ? (
            <Button
              type="text"
              size="small"
              icon={<IconEdit />}
              onClick={() => {
                onEdit(row);
              }}
            >
              {t('common.edit')}
            </Button>
          ) : null}
          {canDelete ? (
            <Popconfirm
              title={t('business.cmdb.label.deleteConfirm')}
              onOk={async () => {
                await removeRow(row);
              }}
            >
              <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];
}

interface LabelSchemaTablePanelProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly data: LabelSchemaRow[];
  readonly columns: ColumnProps<LabelSchemaRow>[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly selectedRowKeys: Array<string | number>;
  readonly onSelect: (rowKeys: Array<string | number>) => void;
  readonly onRetry: () => void | Promise<void>;
  readonly setPage: (value: number) => void;
  readonly setPageSize: (value: number) => void;
}

function LabelSchemaTablePanel({
  loading,
  error,
  data,
  columns,
  page,
  pageSize,
  total,
  selectedRowKeys,
  onSelect,
  onRetry,
  setPage,
  setPageSize,
}: LabelSchemaTablePanelProps) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel system-list__table-card">
      {loading && data.length === 0 ? <PageLoading /> : null}
      {!loading && error && data.length === 0 ? (
        <PageError description={t('common.loadFailedDesc')} onRetry={onRetry} />
      ) : null}
      {!loading && !error && data.length === 0 ? (
        <PageEmpty description={t('business.cmdb.label.empty')} />
      ) : null}
      {!loading && !(error && data.length === 0) && data.length > 0 ? (
        <AppTable
          className="system-list__table"
          columns={columns}
          data={data}
          loading={loading}
          rowKey="id"
          rowSelection={{
            type: 'checkbox',
            selectedRowKeys,
            checkCrossPage: true,
            preserveSelectedRowKeys: true,
            fixed: true,
            onChange: onSelect,
          }}
          pagination={buildStandardPagination(t, {
            current: page,
            pageSize,
            total,
            onChange: (nextPage, nextPageSize) => {
              setPage(nextPage || 1);
              if (nextPageSize && nextPageSize !== pageSize) {
                setPageSize(nextPageSize);
                setPage(1);
              }
            },
            pageSizeChangeResetCurrent: true,
          })}
          scroll={{ x: 'max-content' }}
        />
      ) : null}
    </Card>
  );
}

interface LabelSchemaBatchBarProps {
  readonly canCreate: boolean;
  readonly canExport: boolean;
  readonly canImport: boolean;
  readonly canDelete: boolean;
  readonly selectedCount: number;
  readonly submitting: boolean;
  readonly onCreate: () => void;
  readonly onExport: () => void;
  readonly onDownloadTemplate: () => void;
  readonly onImport: (file: File) => Promise<void>;
  readonly onDeleteSelected: () => void;
  readonly onClear: () => void;
}

function LabelSchemaBatchBar({
  canCreate,
  canExport,
  canImport,
  canDelete,
  selectedCount,
  submitting,
  onCreate,
  onExport,
  onDownloadTemplate,
  onImport,
  onDeleteSelected,
  onClear,
}: LabelSchemaBatchBarProps) {
  const { t } = useTranslation();
  return (
    <TableBatchActionBar
      selectedCount={selectedCount}
      selectedText={t('common.selectedCount', { count: selectedCount })}
      clearText={t('common.clearSelection')}
      clearSuccessText={t('common.clearSelectionSuccess')}
      onClear={onClear}
      prefixActions={
        canCreate || canExport || canImport ? (
          <ListHeaderActions
            primary={
              canCreate ? (
                <Button
                  type="primary"
                  icon={<IconPlus />}
                  onClick={onCreate}
                >
                  {t('common.add')}
                </Button>
              ) : undefined
            }
            utility={
              canExport || canImport ? (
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
              ) : undefined
            }
          />
        ) : undefined
      }
      actions={
        canDelete ? (
          <Popconfirm
            title={t('common.deleteConfirm')}
            onOk={() => {
              onDeleteSelected();
            }}
            disabled={selectedCount === 0 || submitting}
          >
            <Button
              status="danger"
              icon={<IconDelete />}
              disabled={selectedCount === 0 || submitting}
              loading={submitting}
            >
              {t('common.deleteSelected')}
            </Button>
          </Popconfirm>
        ) : undefined
      }
    />
  );
}

export default function CmdbLabelSchemaList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const navigate = useNavigate();
  const governanceRail = useGovernanceRail();
  const [form] = Form.useForm<LabelFormValues>();
  const [data, setData] = useState<LabelSchemaRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<LabelSchemaRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [queryKeyword, setQueryKeyword] = useState('');
  const [queryStatus, setQueryStatus] = useState('');
  const [queryCategory, setQueryCategory] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const canCreate = hasPerm('business:cmdb:label:create');
  const canUpdate = hasPerm('business:cmdb:label:update');
  const canDelete = hasPerm('business:cmdb:label:delete');
  const canExport = hasPerm('business:cmdb:label:export');
  const canImport = hasPerm('business:cmdb:label:import');
  const canViewHosts = hasPerm('business:cmdb:host:view');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getLabelSchemaList({
        keyword: queryKeyword,
        status: queryStatus,
        category: queryCategory,
        page,
        pageSize,
      });
      setData(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, queryCategory, queryKeyword, queryStatus, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        ...editing,
        presetKey: undefined,
      });
      return;
    }
    form.resetFields();
    form.setFieldsValue({
      category: 'base',
      valueMode: 'free',
      status: 'enabled',
      required: false,
      options: [],
      presetKey: undefined,
    });
  }, [editing, form, visible]);

  const applyPreset = (presetKey?: string) => {
    if (!presetKey) {
      return;
    }
    const preset = labelPresetOptions.find((item) => item.value === presetKey);
    if (!preset) {
      return;
    }
    form.setFieldsValue({
      ...preset.payload,
      name: t(preset.nameI18nKey),
      description: t(preset.descriptionI18nKey),
      presetKey,
      required: false,
    });
  };

  const handleSubmit = async () => {
    const values = await form.validate();
    const payload: LabelSchemaPayload = {
      key: editing ? undefined : values.key,
      name: values.name,
      category: values.category,
      valueMode: values.valueMode,
      dictCode: values.dictCode,
      options: (values.options || [])
        .map((item: string) => String(item || '').trim())
        .filter(Boolean),
      required: Boolean(values.required),
      status: values.status,
      description: values.description,
    };
    setSubmitting(true);
    try {
      if (editing) {
        await updateLabelSchema(editing.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createLabelSchema(payload);
        Message.success(t('common.createSuccess'));
      }
      setVisible(false);
      setEditing(null);
      await loadData();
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
      await Promise.all(selectedRowKeys.map((rowKey) => deleteLabelSchema(Number(rowKey))));
      Message.success(t('common.deleteSuccess'));
      setSelectedRowKeys([]);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async () => {
    try {
      await exportLabelSchemas({
        keyword: queryKeyword,
        status: queryStatus,
        category: queryCategory,
      });
      Message.success(t('common.exportSuccess'));
    } catch {
      Message.error(t('common.exportFailed'));
    }
  };

  const handleImport = async (file: File) => {
    try {
      await importLabelSchemas(file);
      Message.success(t('common.importSuccess'));
      await loadData();
    } catch (err) {
      Message.error(t('common.importFailed'));
      throw err;
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadLabelSchemaImportTemplate();
      Message.success(t('common.downloadSuccess'));
    } catch {
      Message.error(t('common.downloadFailed'));
    }
  };

  const heroStats = useMemo(
    () => [
      {
        key: 'total',
        label: t('business.cmdb.label.hero.total'),
        value: total,
      },
      {
        key: 'enabled',
        label: t('business.cmdb.label.status.enabled'),
        value: data.filter((item) => item.status === 'enabled').length,
      },
      {
        key: 'required',
        label: t('business.cmdb.label.schema.required'),
        value: data.filter((item) => item.required).length,
      },
      {
        key: 'groupCount',
        label: t('business.cmdb.label.hero.categoryCount'),
        value: new Set(data.map((item) => item.category)).size,
      },
    ],
    [data, t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.cmdb.label.hero.scope'),
        value: t('business.cmdb.label.hero.scopeValue'),
        description: t('business.cmdb.label.hero.scopeHint'),
      },
      {
        label: t('business.cmdb.label.hero.enumCount'),
        value: data.filter((item) => item.valueMode === 'enum').length,
        description: t('business.cmdb.label.hero.enumCountHint'),
      },
      {
        label: t('business.cmdb.label.hero.dictCount'),
        value: data.filter((item) => item.valueMode === 'dict').length,
        description: t('business.cmdb.label.hero.dictCountHint'),
      },
      {
        label: t('business.cmdb.label.hero.categoryCount'),
        value: new Set(data.map((item) => item.category)).size,
        description: t('business.cmdb.label.hero.categoryCountHint'),
      },
    ],
    [data, t],
  );

  const openEdit = useCallback((row: LabelSchemaRow) => {
    setEditing(row);
    setVisible(true);
  }, []);

  const removeRow = useCallback(async (row: LabelSchemaRow) => {
    await deleteLabelSchema(row.id);
    Message.success(t('common.deleteSuccess'));
    await loadData();
  }, [loadData, t]);

  const openHosts = useCallback((row: LabelSchemaRow) => {
    navigate(`/business/cmdb/host?labelKey=${encodeURIComponent(row.key)}`);
  }, [navigate]);

  const columns = useMemo<ColumnProps<LabelSchemaRow>[]>(
    () => buildLabelSchemaColumns({
      t, canUpdate, canDelete, canViewHosts, onEdit: openEdit, onViewHosts: openHosts, removeRow,
    }),
    [canDelete, canUpdate, canViewHosts, openEdit, openHosts, removeRow, t],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconTags />}
          eyebrow={t('business.cmdb.label.hero.eyebrow')}
          title={t('business.cmdb.label.schema.title')}
          description={t('business.cmdb.label.hero.title')}
          metrics={heroStats}
          action={
            <GovernanceRailToggleButton
              expanded={governanceRail.expanded}
              onToggle={governanceRail.toggle}
            >
              {t('business.cmdb.label.hero.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        <SearchToolbar
          keyword={queryKeyword}
          keywordPlaceholder={t('common.keyword')}
          onKeywordChange={(value) => {
            setQueryKeyword(value);
            setSelectedRowKeys([]);
            setPage(1);
          }}
          inlineFilters={
            <>
              <Select
                value={queryCategory || undefined}
                onChange={(value) => {
                  setQueryCategory(value || '');
                  setSelectedRowKeys([]);
                  setPage(1);
                }}
                placeholder={t('business.cmdb.label.schema.category')}
                allowClear
              >
                {labelCategoryOptions.map((item) => <Select.Option key={item.value} value={item.value}>{t(item.i18nKey)}</Select.Option>)}
              </Select>
              <Select
                value={queryStatus || undefined}
                onChange={(value) => {
                  setQueryStatus(value || '');
                  setSelectedRowKeys([]);
                  setPage(1);
                }}
                placeholder={t('business.cmdb.label.schema.status')}
                allowClear
              >
                <Select.Option value="enabled">{t('business.cmdb.label.status.enabled')}</Select.Option>
                <Select.Option value="disabled">{t('business.cmdb.label.status.disabled')}</Select.Option>
              </Select>
            </>
          }
          hasActiveFilters={Boolean(queryKeyword || queryCategory || queryStatus)}
          onClearAll={() => {
            setQueryKeyword('');
            setQueryCategory('');
            setQueryStatus('');
            setSelectedRowKeys([]);
            setPage(1);
          }}
        />
        <LabelSchemaBatchBar
          canCreate={canCreate}
          canExport={canExport}
          canImport={canImport}
          canDelete={canDelete}
          selectedCount={selectedRowKeys.length}
          submitting={submitting}
          onCreate={() => {
            setEditing(null);
            setVisible(true);
          }}
          onExport={handleExport}
          onDownloadTemplate={handleDownloadTemplate}
          onImport={handleImport}
          onDeleteSelected={() => {
            void handleBatchDelete();
          }}
          onClear={() => setSelectedRowKeys([])}
        />
        <LabelSchemaTablePanel
          loading={loading}
          error={error}
          data={data}
          columns={columns}
          page={page}
          pageSize={pageSize}
          total={total}
          selectedRowKeys={selectedRowKeys}
          onSelect={setSelectedRowKeys}
          onRetry={loadData}
          setPage={setPage}
          setPageSize={setPageSize}
        />
      </Space>
      <GovernanceInsightDrawer
        title={t('business.cmdb.label.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.cmdb.label.hero.sideLead')}
        noteDescription={t('business.cmdb.label.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <AppModal
        visible={visible}
        onCancel={() => {
          setVisible(false);
          setEditing(null);
        }}
        title={editing ? t('business.cmdb.label.editTitle') : t('business.cmdb.label.createTitle')}
        footer={null}
        size="lg"
      >
        <Form form={form} layout="vertical" onSubmit={handleSubmit}>
          {!editing ? (
            <Form.Item label={t('business.cmdb.label.schema.preset')} field="presetKey">
              <Select allowClear onChange={(value) => applyPreset(value)}>
                {labelPresetOptions.map((item) => (
                  <Select.Option key={item.value} value={item.value}>
                    {t(item.i18nKey)}
                  </Select.Option>
                ))}
              </Select>
            </Form.Item>
          ) : null}
          <Form.Item
            label={t('business.cmdb.label.schema.key')}
            field="key"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Input disabled={Boolean(editing)} placeholder="env" />
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.label.schema.name')}
            field="name"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label={t('business.cmdb.label.schema.category')} field="category">
            <Select>
              {labelCategoryOptions.map((item) => (
                <Select.Option key={item.value} value={item.value}>
                  {t(item.i18nKey)}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item label={t('business.cmdb.label.schema.valueMode')} field="valueMode">
            <Select>
              {['free', 'enum', 'dict'].map((mode) => (
                <Select.Option key={mode} value={mode}>
                  {t(`business.cmdb.label.valueMode.${mode}`)}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item label={t('business.cmdb.label.schema.dictCode')} field="dictCode">
            <Input placeholder="cmdb_env" />
          </Form.Item>
          <Form.Item label={t('business.cmdb.label.schema.options')}>
            <Form.List field="options">
              {(fields, { add, remove }) => (
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {fields.map((field, index) => (
                    <Space key={field.key} align="start">
                      <Form.Item field={`options[${index}]`} noStyle>
                        <Input
                          placeholder={t('business.cmdb.label.schema.optionPlaceholder')}
                          style={{ width: 280 }}
                        />
                      </Form.Item>
                      <Popconfirm title={t('common.deleteConfirm')} onOk={() => remove(index)}>
                        <Button
                          type="text"
                          status="danger"
                          icon={<IconDelete />}
                          aria-label={t('common.delete')}
                        />
                      </Popconfirm>
                    </Space>
                  ))}
                  <Button type="dashed" icon={<IconPlus />} onClick={() => add('')}>
                    {t('business.cmdb.label.schema.addOption')}
                  </Button>
                </Space>
              )}
            </Form.List>
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.label.schema.required')}
            field="required"
            triggerPropName="checked"
          >
            <Switch />
          </Form.Item>
          <Form.Item label={t('business.cmdb.label.schema.status')} field="status">
            <Select>
              <Select.Option value="enabled">{t('business.cmdb.label.status.enabled')}</Select.Option>
              <Select.Option value="disabled">{t('business.cmdb.label.status.disabled')}</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item label={t('business.cmdb.label.schema.description')} field="description">
            <Input.TextArea />
          </Form.Item>
          <SubmitBar
            onCancel={() => {
              setVisible(false);
              setEditing(null);
            }}
            loading={submitting}
            submitText={editing ? t('common.save') : t('common.create')}
          />
        </Form>
      </AppModal>
    </PageContainer>
  );
}
