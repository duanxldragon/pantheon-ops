import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconDelete, IconDownload, IconEdit, IconEye, IconPlus, IconUpload } from '@arco-design/web-react/icon';
import { uploadSystemFile } from '../../../../api/upload';
import { formatDateTime } from '../../../../core/format/dateTime';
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
  createDeployPackage,
  deleteDeployPackage,
  getDeployPackageList,
  updateDeployPackage,
  exportDeployPackages,
  importDeployPackages,
  type DeployPackagePayload,
  type DeployPackageRow,
} from '../api';
import { deployFixedTemplateCatalog, getDeployFixedTemplateCatalogEntry } from '../catalog';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';
import '../deploy.css';

function PackageDetailContent({ record }: Readonly<{ record: DeployPackageRow }>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={16} className="ops-full-width">
      <Descriptions
        column={2}
        data={[
          { label: t('business.deploy.package.name'), value: record.name },
          { label: t('business.deploy.package.version'), value: record.version },
          { label: t('business.deploy.package.executionMode'), value: t(`business.deploy.package.executionMode.${record.executionMode}`) },
          { label: t('business.deploy.package.status'), value: t(`business.deploy.package.status.${record.status}`) },
          { label: t('business.deploy.package.latestDeployedAt'), value: record.latestDeployedAt ? formatDateTime(record.latestDeployedAt) : '-' },
          { label: t('business.deploy.package.latestTask'), value: record.latestTaskName || '-' },
          { label: t('business.deploy.package.sourceFile'), value: record.sourceFileName || '-' },
          { label: t('business.deploy.package.sourceUrl'), value: record.sourceUrl || '-' },
        ]}
      />
      <Card className="page-panel">
        <Space direction="vertical" size={8} className="ops-full-width">
          <Typography.Text className="ops-text-strong">{t('business.deploy.package.description')}</Typography.Text>
          <Typography.Paragraph>
            {record.description || '-'}
          </Typography.Paragraph>
        </Space>
      </Card>
      {record.executionMode === 'fixed' ? (
        <Card className="page-panel">
          <Space direction="vertical" size={8} className="ops-full-width">
            <Typography.Text className="ops-text-strong">{t('business.deploy.package.templateSummary')}</Typography.Text>
            <Typography.Text type="secondary">{record.templateCode ? t(`business.deploy.package.templateCode.${record.templateCode}`) : t('business.deploy.package.templateCode.custom')}</Typography.Text>
          </Space>
        </Card>
      ) : null}
      <Card className="page-panel">
        <Space direction="vertical" size={8} className="ops-full-width">
          <Typography.Text className="ops-text-strong">{t('business.deploy.package.installCommand')}</Typography.Text>
          <Typography.Paragraph className="deploy-page__log" copyable={Boolean(record.installCommand)}>
            {record.installCommand || '-'}
          </Typography.Paragraph>
        </Space>
      </Card>
    </Space>
  );
}

function buildPackageColumns({
  t,
  canDeployTask,
  canUpdate,
  canDelete,
  openDetail,
  onDeploy,
  openEdit,
  handleDelete,
}: {
  t: TFunction;
  canDeployTask: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  openDetail: (row: DeployPackageRow) => void;
  onDeploy: (row: DeployPackageRow) => void;
  openEdit: (row: DeployPackageRow) => void;
  handleDelete: (id: number) => void;
}): ColumnProps<DeployPackageRow>[] {
  return [
    { title: t('business.deploy.package.name'), dataIndex: 'name', width: 160 },
    { title: t('business.deploy.package.version'), dataIndex: 'version', width: 120 },
    {
      title: t('business.deploy.package.executionMode'),
      dataIndex: 'executionMode',
      width: 220,
      render: (_: unknown, row) => (
        <Space size={8} wrap>
          <Tag>{t(`business.deploy.package.executionMode.${row.executionMode}`)}</Tag>
          {row.templateCode ? (
            <Tag color="arcoblue">
              {t(`business.deploy.package.templateCode.${row.templateCode}`)}
            </Tag>
          ) : null}
          {row.sourceFileName ? <Tag color="green">{row.sourceFileName}</Tag> : null}
        </Space>
      ),
    },
    {
      title: t('business.deploy.package.status'),
      dataIndex: 'status',
      width: 100,
      render: (_: unknown, row) => (
        <Tag color={row.status === 'enabled' ? 'green' : 'gray'}>
          {t(`business.deploy.package.status.${row.status}`)}
        </Tag>
      ),
    },
    {
      title: t('business.deploy.package.latestDeployedAt'),
      dataIndex: 'latestDeployedAt',
      width: 180,
      render: (_: unknown, row) => row.latestDeployedAt ? formatDateTime(row.latestDeployedAt) : '-',
    },
    {
      title: t('business.deploy.package.latestTask'),
      dataIndex: 'latestTaskName',
      width: 200,
      render: (_: unknown, row) =>
        row.latestTaskName ? (
          <Space direction="vertical" size={2}>
            <span>{row.latestTaskName}</span>
            <span className="ops-text-caption">
              {row.latestTaskStatus || '-'} · {row.latestHostCount || 0}/{row.latestSuccessCount || 0}
            </span>
          </Space>
        ) : (
          '-'
        ),
    },
    { title: t('business.deploy.package.description'), dataIndex: 'description', ellipsis: true },
    {
      title: t('common.action'),
      fixed: 'right',
      width: TABLE_ACTION_COLUMN_WIDTH.wide,
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          <Button type="text" size="small" icon={<IconEye />} onClick={() => openDetail(row)}>
            {t('common.detail')}
          </Button>
          {canDeployTask && row.status === 'enabled' ? (
            <Button type="text" size="small" onClick={() => onDeploy(row)}>
              {t('business.deploy.task.create')}
            </Button>
          ) : null}
          {canUpdate && (
            <Button type="text" size="small" icon={<IconEdit />} onClick={() => openEdit(row)}>
              {t('common.edit')}
            </Button>
          )}
          {canDelete && (
            <Popconfirm title={t('business.deploy.package.deleteConfirm')} onOk={() => handleDelete(row.id)}>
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

export default function DeployPackageList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPerm } = usePermission();
  const governanceRail = useGovernanceRail();
  const [form] = Form.useForm();
  const [data, setData] = useState<DeployPackageRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [queryKeyword, setQueryKeyword] = useState('');
  const [queryStatus, setQueryStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<DeployPackageRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [executionMode, setExecutionMode] = useState<'fixed' | 'orchestrated'>('orchestrated');
  const [templateCode, setTemplateCode] = useState('');
  const [uploadingSource, setUploadingSource] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailRecord, setDetailRecord] = useState<DeployPackageRow | null>(null);
  const currentTemplateEntry = useMemo(
    () => getDeployFixedTemplateCatalogEntry(templateCode),
    [templateCode],
  );

  const canDeployTask = hasPerm('business:deploy:task:create');
  const canCreate = hasPerm('business:deploy:package:create');
  const canExport = hasPerm('business:deploy:package:export');
  const canImport = hasPerm('business:deploy:package:import');
  const canUpdate = hasPerm('business:deploy:package:update');
  const canDelete = hasPerm('business:deploy:package:delete');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getDeployPackageList({
        page,
        pageSize,
        keyword: queryKeyword,
        status: queryStatus,
      });
      setData(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, queryKeyword, queryStatus, t]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const heroStats = useMemo(
    () => [
      { key: 'total', label: t('business.deploy.package.hero.total'), value: total, hint: t('business.deploy.package.hero.totalHint') },
      { key: 'enabled', label: t('business.deploy.package.status.enabled'), value: data.filter((item) => item.status === 'enabled').length, hint: t('business.deploy.package.hero.enabledHint') },
      { key: 'disabled', label: t('business.deploy.package.status.disabled'), value: data.filter((item) => item.status === 'disabled').length, hint: t('business.deploy.package.hero.disabledHint') },
    ],
    [data, t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.deploy.package.hero.scope'),
        value: t('business.deploy.package.hero.scopeValue'),
        description: t('business.deploy.package.hero.scopeHint'),
      },
      {
        label: t('business.deploy.package.hero.installReady'),
        value: data.filter((item) => Boolean(item.installCommand)).length,
        description: t('business.deploy.package.hero.installReadyHint'),
      },
      {
        label: t('business.deploy.package.hero.uninstallReady'),
        value: data.filter((item) => Boolean(item.uninstallCommand)).length,
        description: t('business.deploy.package.hero.uninstallReadyHint'),
      },
      {
        label: t('business.deploy.package.hero.enabledRatio'),
        value: total > 0 ? `${Math.round((data.filter((item) => item.status === 'enabled').length / total) * 100)}%` : '-',
        description: t('business.deploy.package.hero.enabledRatioHint'),
      },
    ],
    [data, t, total],
  );

  const openCreate = () => {
    setEditing(null);
    setExecutionMode('orchestrated');
    setTemplateCode('');
    form.setFieldsValue({
      status: 'enabled',
      executionMode: 'orchestrated',
      templateCode: '',
      templateConfig: {},
    });
    setVisible(true);
  };

  const openEdit = (row: DeployPackageRow) => {
    setEditing(row);
    setExecutionMode(row.executionMode || 'fixed');
    setTemplateCode(row.templateCode || '');
    form.setFieldsValue({
      ...row,
      templateConfig: resolveInitialTemplateConfig(row),
    });
    setVisible(true);
  };

  const handleSubmit = async () => {
    const values = await form.validate();
    const payload: DeployPackagePayload = { ...values };
    if (payload.executionMode !== 'fixed') {
      payload.templateCode = '';
      payload.templateConfig = {};
    } else {
      payload.installCommand = '';
      payload.templateConfig = payload.templateConfig || { scenario: 'systemd' };
    }
    setSubmitting(true);
    try {
      if (editing) {
        await updateDeployPackage(editing.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createDeployPackage(payload);
        Message.success(t('common.createSuccess'));
      }
      setVisible(false);
      setExecutionMode('orchestrated');
      setTemplateCode('');
      form.resetFields();
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteDeployPackage(id);
    Message.success(t('common.deleteSuccess'));
    await loadData();
  };

  const openDetail = (row: DeployPackageRow) => {
    setDetailVisible(true);
    setDetailRecord(row);
  };

  const handleBatchDelete = async () => {
    if (selectedRowKeys.length === 0) {
      return;
    }
    setSubmitting(true);
    try {
      await Promise.all(selectedRowKeys.map((rowKey) => deleteDeployPackage(Number(rowKey))));
      Message.success(t('common.deleteSuccess'));
      setSelectedRowKeys([]);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleImport = async (file: File) => { const result = await importDeployPackages(file); Message.success(t('common.importSummary', { created: result.created, updated: result.updated, failed: result.failed })); await loadData(); };

  const handleUploadSource = async (file?: File | null) => {
    if (!file) {
      return;
    }
    setUploadingSource(true);
    try {
      const uploaded = await uploadSystemFile(file, 'deploy/package');
      form.setFieldValue('sourceObjectKey', uploaded.objectKey);
      form.setFieldValue('sourceFileName', uploaded.originalName);
      form.setFieldValue('sourceUrl', uploaded.url);
      Message.success(t('common.uploadSuccess'));
    } finally {
      setUploadingSource(false);
    }
  };

  const columns = buildPackageColumns({
    t,
    canDeployTask,
    canUpdate,
    canDelete,
    openDetail,
    onDeploy: (row) => navigate(`/business/deploy/task?packageId=${row.id}`),
    openEdit,
    handleDelete,
  });

  if (loading && data.length === 0) {
    return <PageContainer><PageLoading /></PageContainer>;
  }

  if (error && data.length === 0) {
    return <PageContainer><PageError description={t('common.loadFailedDesc')} onRetry={loadData} /></PageContainer>;
  }

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.deploy.package.hero.eyebrow')}
          title={t('operations.deploy.package.menu')}
          description={t('business.deploy.package.hero.title')}
          metrics={heroStats.map((item) => ({ key: item.key, label: item.label, value: item.value }))}
          action={
            <GovernanceRailToggleButton
              expanded={governanceRail.expanded}
              onToggle={governanceRail.toggle}
            >
              {t('business.deploy.package.hero.summaryTitle')}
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
            <Select
              value={queryStatus || undefined}
              onChange={(value) => {
                setQueryStatus(value || '');
                setSelectedRowKeys([]);
                setPage(1);
              }}
              placeholder={t('business.deploy.package.status')}
              allowClear
            >
              <Select.Option value="enabled">{t('business.deploy.package.status.enabled')}</Select.Option>
              <Select.Option value="disabled">{t('business.deploy.package.status.disabled')}</Select.Option>
            </Select>
          }
          hasActiveFilters={Boolean(queryKeyword || queryStatus)}
          onClearAll={() => {
            setQueryKeyword('');
            setQueryStatus('');
            setSelectedRowKeys([]);
            setPage(1);
          }}
        />
        <TableBatchActionBar
          selectedCount={selectedRowKeys.length}
          selectedText={t('common.selectedCount', { count: selectedRowKeys.length })}
          clearText={t('common.clearSelection')}
          clearSuccessText={t('common.clearSelectionSuccess')}
          onClear={() => setSelectedRowKeys([])}
          prefixActions={
            canCreate || canExport || canImport ? (
              <ListHeaderActions
                utility={
                  canExport || canImport ? (
                    <Space>
                      {canExport ? (
                        <Button icon={<IconDownload />} onClick={() => { void exportDeployPackages({ keyword: queryKeyword, status: queryStatus }); }}>{t('common.export')}</Button>
                      ) : null}
                      {canImport ? (
                        <ImportCsvButton onSelect={(file) => { void handleImport(file); }}>{t('common.import')}</ImportCsvButton>
                      ) : null}
                    </Space>
                  ) : undefined
                }
                primary={
                  canCreate ? (
                    <Button type="primary" icon={<IconPlus />} onClick={openCreate}>
                      {t('common.add')}
                    </Button>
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
                  void handleBatchDelete();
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
          {data.length === 0 ? (
            <PageEmpty description={t('business.deploy.package.empty')} />
          ) : (
            <AppTable
              className="system-list__table"
              rowKey="id"
              loading={loading}
              columns={columns}
              data={data}
              rowSelection={{
                type: 'checkbox',
                selectedRowKeys,
                checkCrossPage: true,
                preserveSelectedRowKeys: true,
                fixed: true,
                onChange: (rowKeys) => setSelectedRowKeys(rowKeys),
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
            />
          )}
        </Card>
      </Space>
      <GovernanceInsightDrawer
        title={t('business.deploy.package.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.deploy.package.hero.sideLead')}
        noteDescription={t('business.deploy.package.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <AppModal
        title={detailRecord?.name || t('business.deploy.package.detailTitle')}
        visible={detailVisible}
        footer={null}
        size="detail"
        onCancel={() => {
          setDetailVisible(false);
          setDetailRecord(null);
        }}
      >
        {!detailRecord ? <PageEmpty description={t('common.loadFailedDesc')} /> : (
          <PackageDetailContent record={detailRecord} />
        )}
      </AppModal>
      <AppModal
        title={editing ? t('business.deploy.package.editTitle') : t('business.deploy.package.createTitle')}
        visible={visible}
        footer={null}
        onCancel={() => {
          setVisible(false);
          setExecutionMode('orchestrated');
          setTemplateCode('');
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item field="name" label={t('business.deploy.package.name')} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item field="version" label={t('business.deploy.package.version')} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item field="status" label={t('business.deploy.package.status')} initialValue="enabled">
            <Select>
              <Select.Option value="enabled">{t('business.deploy.package.status.enabled')}</Select.Option>
              <Select.Option value="disabled">{t('business.deploy.package.status.disabled')}</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item field="executionMode" label={t('business.deploy.package.executionMode')} initialValue="fixed">
            <Select
              onChange={(value) => {
                const nextMode = value as 'fixed' | 'orchestrated';
                setExecutionMode(nextMode);
                if (value === 'fixed') {
                  setTemplateCode((form.getFieldValue('templateCode') as string) || '');
                  form.setFieldValue('templateCode', form.getFieldValue('templateCode') || '');
                  form.setFieldValue(
                    'templateConfig',
                    form.getFieldValue('templateConfig') || {},
                  );
                } else {
                  setTemplateCode('');
                  form.setFieldValue('templateCode', '');
                  form.setFieldValue('templateConfig', {});
                }
              }}
            >
              <Select.Option value="fixed">{t('business.deploy.package.executionMode.fixed')}</Select.Option>
              <Select.Option value="orchestrated">{t('business.deploy.package.executionMode.orchestrated')}</Select.Option>
            </Select>
          </Form.Item>
          {executionMode === 'fixed' ? (
            <>
              <Form.Item field="templateCode" label={t('business.deploy.package.templateCode')} rules={[{ required: true }]}>
                <Select
                  onChange={(value) => {
                    const nextCode = value as string;
                    setTemplateCode(nextCode);
                    form.setFieldValue('templateConfig', buildDefaultTemplateConfig(nextCode));
                  }}
                >
                  {deployFixedTemplateCatalog.map((item) => (
                    <Select.Option key={item.code} value={item.code}>
                      {t(`business.deploy.package.templateCode.${item.code}`)}
                    </Select.Option>
                  ))}
                </Select>
              </Form.Item>
              <Form.Item field="templateConfig" hidden>
                <Input />
              </Form.Item>
              {currentTemplateEntry ? (
                <Card size="small" className="ops-mb-md">
                  <Space direction="vertical" size={6}>
                    <span className="ops-text-strong">{t('business.deploy.package.templateSummary')}</span>
                    <span className="ops-text-caption">
                      {t(currentTemplateEntry.summaryKey)}
                    </span>
                  </Space>
                </Card>
              ) : null}
              <Form.Item field="sourceFileName" label={t('business.deploy.package.sourceFile')}>
                <Space direction="vertical" size={8} className="ops-full-width">
                  <Input readOnly placeholder={t('business.deploy.package.sourceFilePlaceholder')} />
                  <Space wrap>
                    <Button
                      icon={<IconUpload />}
                      loading={uploadingSource}
                      onClick={() => {
                        const input = document.createElement('input');
                        input.type = 'file';
                        input.accept = '.tar,.tar.gz,.tgz,.zip,.gz';
                        input.onchange = () => {
                          void handleUploadSource(input.files?.[0]);
                        };
                        input.click();
                      }}
                    >
                      {t('business.deploy.package.uploadSource')}
                    </Button>
                    <Typography.Text type="secondary">
                      {t('business.deploy.package.sourceFileHint')}
                    </Typography.Text>
                  </Space>
                </Space>
              </Form.Item>
              <Form.Item field="sourceObjectKey" hidden>
                <Input />
              </Form.Item>
              <Form.Item field="sourceUrl" hidden>
                <Input />
              </Form.Item>
            </>
          ) : (
            <Form.Item field="installCommand" label={t('business.deploy.package.installCommand')}>
              <Input.TextArea autoSize={{ minRows: 3, maxRows: 6 }} />
            </Form.Item>
          )}
          <Form.Item field="uninstallCommand" label={t('business.deploy.package.uninstallCommand')}>
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
          </Form.Item>
          <Form.Item field="description" label={t('business.deploy.package.description')}>
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
          </Form.Item>
          <SubmitBar loading={submitting} onCancel={() => setVisible(false)} onSubmit={handleSubmit} />
        </Form>
      </AppModal>
    </PageContainer>
  );
}

function buildDefaultTemplateConfig(templateCode: string) {
  return {
    scenario: templateCode,
  };
}

function resolveInitialTemplateConfig(row: DeployPackageRow) {
  if (row.templateConfig && Object.keys(row.templateConfig).length > 0) {
    return row.templateConfig;
  }
  if (row.templateCode) {
    return buildDefaultTemplateConfig(row.templateCode);
  }
  return {};
}
