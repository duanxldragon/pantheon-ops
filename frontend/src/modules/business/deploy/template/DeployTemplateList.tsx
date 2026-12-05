import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Descriptions,
  Form,
  Grid,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from '@arco-design/web-react';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconArrowDown, IconArrowUp, IconClose, IconDelete, IconDown, IconDownload, IconEdit, IconEye, IconPlus, IconRight } from '@arco-design/web-react/icon';
import {
  AppDrawer,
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
  createDeployTemplate,
  deleteDeployTemplate,
  getDeployPackageList,
  getDeployTemplateList,
  updateDeployTemplate,
  exportDeployTemplates,
  importDeployTemplates,
  type DeployPackageRow,
  type DeployTemplatePayload,
  type DeployTemplateRow,
} from '../api';
import {
  buildDeployTemplateDefaultParameters,
  deployComponentStepTypes,
  getDeployComponentTemplateEntry,
  getDeployFixedTemplateCatalogEntry,
  isDeployComponentStepType,
} from '../catalog';
import { analyzeTemplateDag, type TemplateDagIssue } from './dag';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import '../../../../assets/list-page.css';
import '../deploy.css';

import {
  PLATFORM_SCRIPT_KEYS,
  buildInitialTemplateValues,
  buildTemplateDefaultParams,
  buildTemplateStepCondition,
  buildTemplateStepConfig,
  buildTemplateStepParams,
  extractPlatformScripts,
  readConfigField,
  serializeTemplateVariableEntries,
  stringArrayValue,
  stringifyValue,
  toTemplateVariableEntries,
  type TemplateFormValues,
  type TemplateStepType,
} from './deployTemplateListForm';

const CONDITION_TYPES = ['always', 'on_success', 'on_failure', 'on_changed', 'param_equals'] as const;
const FAILURE_POLICIES = ['fail_fast', 'continue_hosts', 'continue_steps'] as const;

const templateStatusColorMap: Record<string, string> = {
  enabled: 'green',
  disabled: 'gray',
};

const templateStepTypeColorMap: Record<string, string> = {
  package: 'arcoblue',
  script: 'purple',
  nginx: 'green',
  redis: 'green',
  jdk: 'green',
  mysql: 'green',
  minio: 'green',
  harbor: 'green',
  prometheus: 'green',
};

function resolveStepTemplateEntry(
  isComponentStep: boolean,
  currentStepType: TemplateStepType,
  stepPackage: DeployPackageRow | undefined,
) {
  if (isComponentStep) {
    return getDeployComponentTemplateEntry(currentStepType);
  }
  if (currentStepType === 'package') {
    return getDeployFixedTemplateCatalogEntry(stepPackage?.templateCode);
  }
  return null;
}

export default function DeployTemplateList() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const governanceRail = useGovernanceRail();
  const [form] = Form.useForm<TemplateFormValues>();
  // Reactively track the step list so the per-step editor re-renders when a
  // step's `stepType` (or package) changes — Form.List alone only re-renders on
  // structural add/remove, not nested value edits.
  const watchedSteps = Form.useWatch('steps', form);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);
  const [collapsedSteps, setCollapsedSteps] = useState<Record<number, boolean>>({});
  const dagCheck = useMemo(() => analyzeTemplateDag(watchedSteps), [watchedSteps]);
  const [data, setData] = useState<DeployTemplateRow[]>([]);
  const [packages, setPackages] = useState<DeployPackageRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [queryKeyword, setQueryKeyword] = useState('');
  const [queryStatus, setQueryStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<DeployTemplateRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [selectedDefaultPackageId, setSelectedDefaultPackageId] = useState<number | undefined>();
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailRecord, setDetailRecord] = useState<DeployTemplateRow | null>(null);

  const canCreate = hasPerm('business:deploy:template:create');
  const canExport = hasPerm('business:deploy:template:export');
  const canImport = hasPerm('business:deploy:template:import');
  const canUpdate = hasPerm('business:deploy:template:update');
  const canDelete = hasPerm('business:deploy:template:delete');

  const focusStep = (index: number) => {
    setActiveStepIndex(index);
    setCollapsedSteps((prev) => ({ ...prev, [index]: false }));
    const node = stepRefs.current[index];
    node?.scrollIntoView?.({ block: 'center' });
    node?.focus?.();
  };

  const toggleStepCollapsed = (index: number) => {
    setCollapsedSteps((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const removeStepDependency = (stepIndex: number, dependency: string) => {
    const formApi = form as unknown as {
      getFieldValue: (path: string) => unknown;
      setFieldValue: (path: string, value: unknown) => void;
    };
    const current = formApi.getFieldValue(`steps[${stepIndex}].dependencies`);
    const next = (Array.isArray(current) ? current : []).filter((item) => String(item) !== dependency);
    formApi.setFieldValue(`steps[${stepIndex}].dependencies`, next);
    setActiveStepIndex(stepIndex);
  };

  const formatDagIssue = (issue: TemplateDagIssue): string => {
    switch (issue.kind) {
      case 'empty':
        return t('business.deploy.template.dag.error.empty', { index: issue.index + 1 });
      case 'duplicate':
        return t('business.deploy.template.dag.error.duplicate', { step: issue.code });
      case 'self':
        return t('business.deploy.template.dag.error.self', { step: issue.code });
      case 'unknown':
        return t('business.deploy.template.dag.error.unknown', { step: issue.code, dependency: issue.dependency });
      case 'cycle':
        return t('business.deploy.template.dag.error.cycle', { step: issue.code });
    }
  };

  const packageMap = useMemo(
    () => new Map(packages.map((item) => [item.id, item])),
    [packages],
  );
  const selectedDefaultPackage = selectedDefaultPackageId ? packageMap.get(selectedDefaultPackageId) : undefined;
  const selectedDefaultTemplateEntry = useMemo(
    () => getDeployFixedTemplateCatalogEntry(selectedDefaultPackage?.templateCode),
    [selectedDefaultPackage?.templateCode],
  );

  const loadPackages = useCallback(async () => {
    const result = await getDeployPackageList({ page: 1, pageSize: 200 });
    setPackages(result.items);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getDeployTemplateList({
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
      void Promise.all([loadData(), loadPackages()]);
    });
  }, [loadData, loadPackages]);

  const heroStats = useMemo(
    () => [
      { key: 'total', label: t('business.deploy.template.hero.total'), value: total },
      {
        key: 'enabled',
        label: t('business.deploy.template.hero.enabled'),
        value: data.filter((item) => item.status === 'enabled').length,
      },
      {
        key: 'steps',
        label: t('business.deploy.template.hero.steps'),
        value: data.reduce((sum, item) => sum + (item.stepCount || 0), 0),
      },
    ],
    [data, t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.deploy.template.hero.fixedCount'),
        value: data.filter((item) => item.executionMode === 'fixed').length,
        description: t('business.deploy.template.hero.fixedCountHint'),
      },
      {
        label: t('business.deploy.template.hero.orchestratedCount'),
        value: data.filter((item) => item.executionMode === 'orchestrated').length,
        description: t('business.deploy.template.hero.orchestratedCountHint'),
      },
      {
        label: t('business.deploy.template.hero.offlineReady'),
        value: data.filter((item) => {
          const pkg = item.packageId ? packageMap.get(item.packageId) : undefined;
          return Boolean(pkg?.sourceFileName);
        }).length,
        description: t('business.deploy.template.hero.offlineReadyHint'),
      },
      {
        label: t('business.deploy.template.hero.scope'),
        value: t('business.deploy.package.hero.scopeValue'),
        description: t('business.deploy.template.hero.scopeHint'),
      },
    ],
    [data, packageMap, t],
  );

  const openCreate = () => {
    setEditing(null);
    setActiveStepIndex(null);
    setCollapsedSteps({});
    setSelectedDefaultPackageId(undefined);
    form.resetFields();
    form.setFieldsValue({
      status: 'enabled',
      executionMode: 'orchestrated',
      defaultAction: 'install',
      parameterValues: {},
      variableEntries: [],
      steps: [{ stepName: '', stepCode: 'step_1', stepType: 'script', action: 'install', dependencies: [], conditionType: 'always', failurePolicy: 'fail_fast', continueOnHostFailure: false, platformScripts: {} }],
    });
    setVisible(true);
  };

  const openEdit = (row: DeployTemplateRow) => {
    setEditing(row);
    setActiveStepIndex(null);
    setCollapsedSteps({});
    setSelectedDefaultPackageId(row.packageId || undefined);
    form.setFieldsValue({
      name: row.name,
      version: row.version,
      category: row.category,
      status: (row.status as 'enabled' | 'disabled') || 'enabled',
      executionMode: row.executionMode || 'fixed',
      defaultAction: row.defaultAction || 'install',
      packageId: row.packageId || undefined,
      description: row.description,
      parameterValues: buildInitialTemplateValues(row.parameterSchema || {}),
      variableEntries: toTemplateVariableEntries(row.parameterSchema || {}),
      steps: row.steps?.length
        ? row.steps.map((step) => ({
            stepCode: step.stepCode,
            stepName: step.stepName,
            stepType: step.stepType || 'package',
            packageId: step.packageId || undefined,
            action: step.action,
            parameterValues: buildInitialTemplateValues(step.templateParams || row.parameterSchema || {}),
            scriptContent: stringifyValue(step.stepConfig?.script, ''),
            precheckCommand: stringifyValue(step.stepConfig?.precheckCommand, ''),
            postcheckCommand: stringifyValue(step.stepConfig?.postcheckCommand, ''),
            dependencies: step.dependencies || stringArrayValue(step.stepConfig?.dependencies),
            conditionType: stringifyValue(readConfigField(step.condition || step.stepConfig?.condition, 'type'), 'always'),
            conditionParamKey: stringifyValue(readConfigField(step.condition || step.stepConfig?.condition, 'key'), ''),
            conditionParamValue: stringifyValue(readConfigField(step.condition || step.stepConfig?.condition, 'value'), ''),
            failurePolicy: step.failurePolicy || stringifyValue(step.stepConfig?.failurePolicy, 'fail_fast'),
            continueOnHostFailure: Boolean(step.continueOnHostFailure),
            platformScripts: extractPlatformScripts(step.stepConfig?.platformScripts),
          }))
        : [{ stepName: row.name, stepType: 'package', action: row.defaultAction || 'install', packageId: row.packageId || undefined, conditionType: 'always', failurePolicy: 'fail_fast', continueOnHostFailure: false, platformScripts: {} }],
    });
    setVisible(true);
  };

  const handleSubmit = async () => {
    let values;
    try {
      values = await form.validate();
    } catch {
      // Field errors are already rendered; the rejected promise must not escape
      // as an unhandled rejection.
      return;
    }
    const dag = analyzeTemplateDag(values.steps);
    if (dag.issues.length > 0) {
      Message.error(formatDagIssue(dag.issues[0]));
      focusStep(dag.firstErrorIndex);
      return;
    }
    const parameterSchema = {
      ...serializeTemplateVariableEntries(values.variableEntries),
      ...buildTemplateDefaultParams(values.parameterValues),
    };
    const payload: DeployTemplatePayload = {
      name: values.name,
      version: values.version,
      category: values.category,
      status: values.status,
      executionMode: values.executionMode,
      defaultAction: values.defaultAction,
      packageId: values.packageId,
      description: values.description,
      parameterSchema,
      steps: (values.steps || []).map((step, index) => {
        const stepPackage = packageMap.get(Number(step.packageId || values.packageId || 0));
        const stepType = step.stepType || 'package';
        return {
          stepCode: (step.stepCode || `step_${index + 1}`).trim(),
          stepName: (step.stepName || stepPackage?.name || `step_${index + 1}`).trim(),
          stepType,
          action: step.action || values.defaultAction,
          packageId: stepType === 'package' ? (step.packageId || values.packageId) : step.packageId,
          templateParams: buildTemplateStepParams(step, stepPackage, parameterSchema),
          dependencies: step.dependencies || [],
          condition: buildTemplateStepCondition(step),
          failurePolicy: step.failurePolicy || 'fail_fast',
          continueOnHostFailure: Boolean(step.continueOnHostFailure),
          stepConfig: buildTemplateStepConfig(step, stepType),
          sort: index + 1,
        };
      }),
    };
    setSubmitting(true);
    try {
      if (editing) {
        await updateDeployTemplate(editing.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createDeployTemplate(payload);
        Message.success(t('common.createSuccess'));
      }
      setVisible(false);
      form.resetFields();
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteDeployTemplate(id);
    Message.success(t('common.deleteSuccess'));
    await loadData();
  };

  const handleBatchDelete = async () => {
    if (selectedRowKeys.length === 0) {
      return;
    }
    setSubmitting(true);
    try {
      await Promise.all(selectedRowKeys.map((item) => deleteDeployTemplate(Number(item))));
      setSelectedRowKeys([]);
      Message.success(t('common.deleteSuccess'));
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleImport = async (file: File) => { const result = await importDeployTemplates(file); Message.success(t('common.importSummary', { created: result.created, updated: result.updated, failed: result.failed })); await loadData(); };

  const openDetail = (row: DeployTemplateRow) => {
    setDetailRecord(row);
    setDetailVisible(true);
  };

  const columns: ColumnProps<DeployTemplateRow>[] = [
    { title: t('business.deploy.template.name'), dataIndex: 'name', width: 180 },
    { title: t('business.deploy.template.version'), dataIndex: 'version', width: 120 },
    {
      title: t('business.deploy.template.category'),
      dataIndex: 'category',
      width: 140,
      render: (_: unknown, row) => row.category || '-',
    },
    {
      title: t('business.deploy.template.mode'),
      dataIndex: 'executionMode',
      width: 180,
      render: (_: unknown, row) => (
        <Space size={8} wrap>
          <Tag>{t(`business.deploy.package.executionMode.${row.executionMode}`)}</Tag>
          <Tag color="arcoblue">{t(`business.deploy.task.action.${row.defaultAction}`)}</Tag>
        </Space>
      ),
    },
    {
      title: t('business.deploy.template.steps'),
      dataIndex: 'stepCount',
      width: 320,
      render: (_: unknown, row) => (
        <Space direction="vertical" size={2}>
          <span>{t('business.deploy.template.stepCountValue', { count: row.stepCount || 0 })}</span>
          <Space size={6} wrap>
            {(row.steps || []).length > 0 ? (
              row.steps.map((step) => (
                <Tag
                  key={`${row.id}-${step.id || step.stepCode}`}
                  color={templateStepTypeColorMap[step.stepType || 'package'] || 'gray'}
                >
                  {(step.stepName || step.packageName || '-') + ' / ' + t(`business.deploy.template.stepType.${step.stepType || 'package'}`)}
                </Tag>
              ))
            ) : (
              <Typography.Text type="secondary">-</Typography.Text>
            )}
          </Space>
        </Space>
      ),
    },
    {
      title: t('business.deploy.template.package'),
      dataIndex: 'packageName',
      width: 220,
      render: (_: unknown, row) => {
        const pkg = row.packageId ? packageMap.get(row.packageId) : undefined;
        return (
          <Space direction="vertical" size={2}>
            <span>{row.packageName ? `${row.packageName} ${row.packageVersion}` : '-'}</span>
            {pkg?.sourceFileName ? (
              <Typography.Text type="secondary">{pkg.sourceFileName}</Typography.Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: t('business.deploy.template.status'),
      dataIndex: 'status',
      width: 100,
      render: (_: unknown, row) => (
        <Tag color={templateStatusColorMap[row.status] || 'gray'}>
          {t(`business.deploy.package.status.${row.status}`)}
        </Tag>
      ),
    },
    { title: t('business.deploy.template.description'), dataIndex: 'description', ellipsis: true },
    {
      title: t('common.action'),
      width: TABLE_ACTION_COLUMN_WIDTH.wide,
      fixed: 'right',
      render: (_: unknown, row) => (
        <Space className="system-list__actions">
          <Button type="text" size="small" icon={<IconEye />} onClick={() => openDetail(row)}>
            {t('common.detail')}
          </Button>
          {canUpdate ? (
            <Button type="text" size="small" icon={<IconEdit />} onClick={() => openEdit(row)}>
              {t('common.edit')}
            </Button>
          ) : null}
          {canDelete ? (
            <Popconfirm title={t('business.deploy.template.deleteConfirm')} onOk={() => handleDelete(row.id)}>
              <Button type="text" size="small" status="danger" icon={<IconDelete />}>
                {t('common.delete')}
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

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
          eyebrow={t('business.deploy.template.hero.eyebrow')}
          title={t('operations.deploy.template.menu')}
          description={t('business.deploy.template.hero.title')}
          metrics={heroStats.map((item) => ({ key: item.key, label: item.label, value: item.value }))}
          action={(
            <GovernanceRailToggleButton expanded={governanceRail.expanded} onToggle={governanceRail.toggle}>
              {t('business.deploy.template.hero.summaryTitle')}
            </GovernanceRailToggleButton>
          )}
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
              placeholder={t('business.deploy.template.status')}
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
                        <Button icon={<IconDownload />} onClick={() => { void exportDeployTemplates({ keyword: queryKeyword, status: queryStatus }); }}>{t('common.export')}</Button>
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
            <PageEmpty description={t('business.deploy.template.empty')} />
          ) : (
            <AppTable
              className="system-list__table"
              rowKey="id"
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
        title={t('business.deploy.template.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.deploy.template.hero.sideLead')}
        noteDescription={t('business.deploy.template.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <TemplateDetailModal
        record={detailRecord}
        visible={detailVisible}
        onClose={() => {
          setDetailVisible(false);
          setDetailRecord(null);
        }}
      />
      <AppDrawer
        title={editing ? t('business.deploy.template.editTitle') : t('business.deploy.template.createTitle')}
        visible={visible}
        width="min(960px, 100vw)"
        footer={
          <SubmitBar
            loading={submitting}
            onCancel={() => {
              setVisible(false);
              form.resetFields();
            }}
            onSubmit={handleSubmit}
          />
        }
        onCancel={() => {
          setVisible(false);
          form.resetFields();
        }}
      >
        <Form form={form} layout="vertical">
          <Grid.Row gutter={16}>
            <Grid.Col xs={24} md={12}>
              <Form.Item field="name" label={t('business.deploy.template.name')} rules={[{ required: true }]}>
                <Input />
              </Form.Item>
            </Grid.Col>
            <Grid.Col xs={24} md={6}>
              <Form.Item field="version" label={t('business.deploy.template.version')} rules={[{ required: true }]}>
                <Input />
              </Form.Item>
            </Grid.Col>
            <Grid.Col xs={24} md={6}>
              <Form.Item field="category" label={t('business.deploy.template.category')}>
                <Input />
              </Form.Item>
            </Grid.Col>
            <Grid.Col xs={24} md={8}>
              <Form.Item field="status" label={t('business.deploy.template.status')} initialValue="enabled">
                <Select>
                  <Select.Option value="enabled">{t('business.deploy.package.status.enabled')}</Select.Option>
                  <Select.Option value="disabled">{t('business.deploy.package.status.disabled')}</Select.Option>
                </Select>
              </Form.Item>
            </Grid.Col>
            <Grid.Col xs={24} md={8}>
              <Form.Item field="executionMode" label={t('business.deploy.template.mode')} initialValue="orchestrated">
                <Select>
                  <Select.Option value="fixed">{t('business.deploy.package.executionMode.fixed')}</Select.Option>
                  <Select.Option value="orchestrated">{t('business.deploy.package.executionMode.orchestrated')}</Select.Option>
                </Select>
              </Form.Item>
            </Grid.Col>
            <Grid.Col xs={24} md={8}>
              <Form.Item field="defaultAction" label={t('business.deploy.template.defaultAction')} initialValue="install">
                <Select>
                  <Select.Option value="install">{t('business.deploy.task.action.install')}</Select.Option>
                  <Select.Option value="uninstall">{t('business.deploy.task.action.uninstall')}</Select.Option>
                  <Select.Option value="upgrade">{t('business.deploy.task.action.upgrade')}</Select.Option>
                  <Select.Option value="reinstall">{t('business.deploy.task.action.reinstall')}</Select.Option>
                </Select>
              </Form.Item>
            </Grid.Col>
          </Grid.Row>
          <Form.Item field="packageId" label={t('business.deploy.template.package')}>
            <Select
              allowClear
              showSearch
              onChange={(value) => {
                const nextPackageId = value || undefined;
                setSelectedDefaultPackageId(nextPackageId);
                const nextPackage = nextPackageId ? packageMap.get(nextPackageId) : undefined;
                const nextEntry = getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode);
                form.setFieldValue('parameterValues', buildInitialTemplateValues(nextEntry ? buildDeployTemplateDefaultParameters(nextEntry.code) : {}));
              }}
            >
              {packages.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name} {item.version}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          {selectedDefaultTemplateEntry ? (
            <Form.Item label={t('business.deploy.template.defaultParams')}>
              <Grid.Row gutter={12}>
                {selectedDefaultTemplateEntry.parameters.map((item) => (
                  <Grid.Col key={item.key} xs={24} md={12}>
                    <Form.Item field={`parameterValues.${item.key}`} label={t(item.labelKey)}>
                      {item.secret ? <PasswordInput placeholder={item.defaultValue} /> : <Input placeholder={item.defaultValue} />}
                    </Form.Item>
                  </Grid.Col>
                ))}
              </Grid.Row>
            </Form.Item>
          ) : null}
          <Form.Item
            label={t('business.deploy.template.variables')}
            extra={t('business.deploy.template.variablesKvHint')}
          >
            <Form.List field="variableEntries">
              {(varFields, { add: addVar, remove: removeVar }) => (
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {varFields.map((varField, varIndex) => (
                    <Grid.Row key={varField.key} gutter={8} align="center">
                      <Grid.Col span={9}>
                        <Form.Item
                          field={`variableEntries[${varIndex}].key`}
                          rules={[{ required: true, message: t('business.deploy.template.variableKeyRequired') }]}
                          style={{ marginBottom: 0 }}
                        >
                          <Input placeholder={t('business.deploy.template.variableKeyPlaceholder')} />
                        </Form.Item>
                      </Grid.Col>
                      <Grid.Col span={13}>
                        <Form.Item field={`variableEntries[${varIndex}].value`} style={{ marginBottom: 0 }}>
                          <Input placeholder={t('business.deploy.template.variableValuePlaceholder')} />
                        </Form.Item>
                      </Grid.Col>
                      <Grid.Col span={2}>
                        <Button
                          type="text"
                          aria-label={t('business.deploy.template.removeVariable')}
                          onClick={() => removeVar(varIndex)}
                        >
                          <IconClose />
                        </Button>
                      </Grid.Col>
                    </Grid.Row>
                  ))}
                  <Button type="dashed" size="small" icon={<IconPlus />} onClick={() => addVar({ key: '', value: '' })}>
                    {t('business.deploy.template.addVariable')}
                  </Button>
                </Space>
              )}
            </Form.List>
          </Form.Item>
          <Form.Item field="description" label={t('business.deploy.template.description')}>
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
          </Form.Item>
          <Form.Item label={t('business.deploy.template.steps')}>
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <div style={{ border: '1px solid var(--panel-border)', borderRadius: 8, padding: 12 }}>
                <Space style={{ width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography.Text style={{ fontWeight: 600 }}>{t('business.deploy.template.dag.title')}</Typography.Text>
                  {dagCheck.issues.length > 0 ? (
                    <Tag color="red">{t('business.deploy.template.dag.issueCount', { count: dagCheck.issues.length })}</Tag>
                  ) : dagCheck.nodes.length > 0 ? (
                    <Tag color="green">{t('business.deploy.template.dag.valid')}</Tag>
                  ) : null}
                </Space>
                <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                  {t('business.deploy.template.dag.hint')}
                </Typography.Text>
                {dagCheck.issues.length > 0 ? (
                  <Space direction="vertical" size={2} style={{ marginTop: 8 }}>
                    {dagCheck.issues.map((issue, issueIndex) => (
                      <Space key={`${issue.kind}-${issue.index}-${issueIndex}`} size={4}>
                        <Typography.Text type="error" style={{ fontSize: 12 }}>{formatDagIssue(issue)}</Typography.Text>
                        <Button size="mini" type="text" onClick={() => focusStep(issue.index)}>
                          {t('business.deploy.template.dag.locate')}
                        </Button>
                      </Space>
                    ))}
                  </Space>
                ) : null}
                {dagCheck.nodes.length > 0 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8, marginTop: 10 }}>
                    {dagCheck.layers.map((layer, depth) => layer.length === 0 ? null : (
                      <div key={`dag-layer-${depth}`} style={{ border: '1px solid var(--panel-border)', borderRadius: 6, padding: 8 }}>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {t('business.deploy.template.dag.layer', { depth: depth + 1 })}
                        </Typography.Text>
                        {layer.map((node) => (
                          <div
                            key={`dag-node-${node.index}`}
                            data-dag-node-index={node.index}
                            style={{
                              marginTop: 8,
                              border: `1px solid ${node.issues.length > 0 ? 'var(--danger-6)' : 'var(--panel-border)'}`,
                              borderRadius: 6,
                              padding: 8,
                              background: activeStepIndex === node.index
                                ? 'color-mix(in srgb, var(--brand-primary) 8%, var(--surface-lift))'
                                : 'var(--surface-lift)',
                            }}
                          >
                            <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                              <Typography.Text style={{ fontWeight: 600, fontSize: 12 }}>
                                {node.index + 1}. {node.label}
                              </Typography.Text>
                              <Button
                                size="mini"
                                type="text"
                                aria-label={t('business.deploy.template.dag.locateNode', { index: node.index + 1 })}
                                onClick={() => focusStep(node.index)}
                              >
                                {t('business.deploy.template.dag.locate')}
                              </Button>
                            </Space>
                            <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
                              {node.code || '-'}
                            </Typography.Text>
                            <Space wrap size={4} style={{ marginTop: 4 }}>
                              {node.dependencies.length > 0 ? node.dependencies.map((dependency) => (
                                <span
                                  key={`dag-dep-${node.index}-${dependency}`}
                                  style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 4, border: '1px solid var(--panel-border)', padding: '0 2px 0 6px', fontSize: 12 }}
                                >
                                  {dependency}
                                  <Button
                                    size="mini"
                                    type="text"
                                    aria-label={t('business.deploy.template.dag.removeDependency', { dependency })}
                                    onClick={() => removeStepDependency(node.index, dependency)}
                                  ><IconClose /></Button>
                                </span>
                              )) : (
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                  {t('business.deploy.template.dag.noDependencies')}
                                </Typography.Text>
                              )}
                            </Space>
                            {node.issues.map((issue, issueIndex) => (
                              <Typography.Text
                                key={`dag-node-issue-${node.index}-${issue.kind}-${issueIndex}`}
                                type="error"
                                style={{ fontSize: 12, display: 'block', marginTop: 4 }}
                              >
                                {formatDagIssue(issue)}
                              </Typography.Text>
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : null}
                {dagCheck.order.length > 1 ? (
                  <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>
                    {t('business.deploy.template.dag.order', { order: dagCheck.order.join(' → ') })}
                  </Typography.Text>
                ) : null}
              </div>
              <Form.List field="steps">
              {(fields, { add, remove, move }) => (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  {fields.map((field, index) => {
                    const watchedStep = watchedSteps?.[index];
                    const rawStepType =
                      watchedStep?.stepType ??
                      (form as unknown as { getFieldValue: (path: string) => unknown }).getFieldValue(`steps[${index}].stepType`);
                    const currentStepType = ((typeof rawStepType === 'string' && rawStepType) || 'package') as TemplateStepType;
                    const currentPackageId = Number(
                      watchedStep?.packageId ||
                        (form as unknown as { getFieldValue: (path: string) => unknown }).getFieldValue(`steps[${index}].packageId`) ||
                        form.getFieldValue('packageId') ||
                        0,
                    );
                    const stepPackage = packageMap.get(currentPackageId);
                    const isComponentStep = isDeployComponentStepType(currentStepType);
                    const stepTemplateEntry = resolveStepTemplateEntry(
                      isComponentStep,
                      currentStepType,
                      stepPackage,
                    );
                    const isCollapsed = Boolean(collapsedSteps[index]);
                    const currentConditionType = watchedStep?.conditionType || 'always';
                    const currentFailurePolicy = watchedStep?.failurePolicy || 'fail_fast';
                    const currentStepName = watchedStep?.stepName || '';
                    const currentStepCode = watchedStep?.stepCode || `step_${index + 1}`;
                    const stepPlatformKeys = Array.from(
                      new Set([
                        ...PLATFORM_SCRIPT_KEYS,
                        ...Object.keys(watchedStep?.platformScripts || {}),
                      ]),
                    );
                    return (
                      <div
                        key={field.key}
                        id={`deploy-template-step-${index}`}
                        ref={(node) => {
                          stepRefs.current[index] = node;
                        }}
                        tabIndex={-1}
                        style={{
                          border: `1px solid ${activeStepIndex === index ? 'rgb(var(--primary-6))' : 'var(--panel-border)'}`,
                          borderRadius: 8,
                          padding: 12,
                        }}
                      >
                        <Space direction="vertical" size={8} style={{ width: '100%' }}>
                          <Space align="center" style={{ width: '100%', justifyContent: 'space-between' }}>
                            <Space size={8} wrap>
                              <Button
                                type="text"
                                size="mini"
                                aria-label={t(isCollapsed ? 'common.expand' : 'common.collapse')}
                                onClick={() => toggleStepCollapsed(index)}
                              >
                                {isCollapsed ? <IconRight /> : <IconDown />}
                              </Button>
                              <Typography.Text style={{ fontWeight: 600 }}>
                                {t('business.deploy.template.stepTitle', { index: index + 1 })}
                                {currentStepName ? ` · ${currentStepName}` : ''}
                              </Typography.Text>
                              <Tag size="small">{currentStepCode}</Tag>
                              <Tag size="small" color={templateStepTypeColorMap[currentStepType] || 'gray'}>
                                {t(`business.deploy.template.stepType.${currentStepType}`)}
                              </Tag>
                              <Tag size="small" color="arcoblue">
                                {t(`business.deploy.template.failurePolicy.${currentFailurePolicy}`)}
                              </Tag>
                            </Space>
                            <Space size={4}>
                              <Button
                                type="text"
                                disabled={index === 0}
                                aria-label={t('business.deploy.template.moveStepUp')}
                                onClick={() => move(index, index - 1)}
                              >
                                <IconArrowUp />
                              </Button>
                              <Button
                                type="text"
                                disabled={index === fields.length - 1}
                                aria-label={t('business.deploy.template.moveStepDown')}
                                onClick={() => move(index, index + 1)}
                              >
                                <IconArrowDown />
                              </Button>
                              <Popconfirm
                                title={t('common.deleteConfirm')}
                                onOk={() => remove(index)}
                                disabled={fields.length === 1}
                              >
                                <Button
                                  type="text"
                                  status="danger"
                                  disabled={fields.length === 1}
                                  aria-label={t('common.delete')}
                                >
                                  <IconDelete />
                                </Button>
                              </Popconfirm>
                            </Space>
                          </Space>
                          <div style={{ display: isCollapsed ? 'none' : 'block' }}>
                            <Grid.Row gutter={12}>
                              <Grid.Col xs={24} md={12}>
                                <Form.Item field={`steps[${index}].stepName`} label={t('business.deploy.template.stepName')}>
                                  <Input />
                                </Form.Item>
                              </Grid.Col>
                              <Grid.Col xs={24} md={12}>
                                <Form.Item field={`steps[${index}].stepCode`} label={t('business.deploy.template.stepCode')}>
                                  <Input />
                                </Form.Item>
                              </Grid.Col>
                              <Grid.Col xs={24} md={8}>
                                <Form.Item field={`steps[${index}].stepType`} label={t('business.deploy.template.stepTypeLabel')}>
                                  <Select>
                                    <Select.Option value="package">{t('business.deploy.template.stepType.package')}</Select.Option>
                                    <Select.Option value="script">{t('business.deploy.template.stepType.script')}</Select.Option>
                                    {deployComponentStepTypes.map((item) => (
                                      <Select.Option key={item} value={item}>
                                        {t(`business.deploy.template.stepType.${item}`)}
                                      </Select.Option>
                                    ))}
                                  </Select>
                                </Form.Item>
                              </Grid.Col>
                              <Grid.Col xs={24} md={8}>
                                <Form.Item field={`steps[${index}].action`} label={t('business.deploy.template.stepAction')}>
                                  <Select>
                                    <Select.Option value="install">{t('business.deploy.task.action.install')}</Select.Option>
                                    <Select.Option value="uninstall">{t('business.deploy.task.action.uninstall')}</Select.Option>
                                    <Select.Option value="upgrade">{t('business.deploy.task.action.upgrade')}</Select.Option>
                                    <Select.Option value="reinstall">{t('business.deploy.task.action.reinstall')}</Select.Option>
                                  </Select>
                                </Form.Item>
                              </Grid.Col>
                              <Grid.Col xs={24} md={8}>
                                <Form.Item field={`steps[${index}].packageId`} label={t('business.deploy.template.stepPackage')}>
                                  <Select
                                    allowClear
                                    showSearch
                                    onChange={(value) => {
                                      const nextPackage = value ? packageMap.get(Number(value)) : undefined;
                                      const nextEntry = getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode);
                                      (form as unknown as { setFieldValue: (path: string, value: unknown) => void }).setFieldValue(
                                        `steps[${index}].parameterValues`,
                                        buildInitialTemplateValues(nextEntry ? buildDeployTemplateDefaultParameters(nextEntry.code) : {}),
                                      );
                                    }}
                                  >
                                    {packages.map((item) => (
                                      <Select.Option key={item.id} value={item.id}>
                                        {item.name} {item.version}
                                      </Select.Option>
                                    ))}
                                  </Select>
                                </Form.Item>
                              </Grid.Col>
                            </Grid.Row>
                            <Form.Item field={`steps[${index}].dependencies`} label={t('business.deploy.template.stepDependencies')}>
                              <Select mode="multiple" allowClear placeholder={t('business.deploy.template.stepDependenciesPlaceholder')}>
                                {fields.map((_, candidateIndex) => {
                                  if (candidateIndex === index) return null;
                                  const rawCode = (form as unknown as { getFieldValue: (path: string) => unknown }).getFieldValue(`steps[${candidateIndex}].stepCode`);
                                  const code = typeof rawCode === 'string' ? rawCode : '';
                                  return code ? <Select.Option key={code} value={code}>{code}</Select.Option> : null;
                                })}
                              </Select>
                            </Form.Item>
                            <Grid.Row gutter={12}>
                              <Grid.Col xs={24} md={12}>
                                <Form.Item field={`steps[${index}].conditionType`} label={t('business.deploy.template.stepCondition')} initialValue="always">
                                  <Select>
                                    {CONDITION_TYPES.map((cond) => (
                                      <Select.Option key={cond} value={cond}>
                                        {t(`business.deploy.template.conditionType.${cond}`)}
                                      </Select.Option>
                                    ))}
                                  </Select>
                                </Form.Item>
                              </Grid.Col>
                              <Grid.Col xs={24} md={12}>
                                <Form.Item field={`steps[${index}].failurePolicy`} label={t('business.deploy.template.stepFailurePolicy')} initialValue="fail_fast">
                                  <Select>
                                    {FAILURE_POLICIES.map((policy) => (
                                      <Select.Option key={policy} value={policy}>
                                        {t(`business.deploy.template.failurePolicy.${policy}`)}
                                      </Select.Option>
                                    ))}
                                  </Select>
                                </Form.Item>
                              </Grid.Col>
                            </Grid.Row>
                            {currentConditionType === 'param_equals' ? (
                              <Grid.Row gutter={12}>
                                <Grid.Col xs={24} md={12}>
                                  <Form.Item field={`steps[${index}].conditionParamKey`} label={t('business.deploy.template.stepConditionKey')}>
                                    <Input placeholder={t('business.deploy.template.variableKeyPlaceholder')} />
                                  </Form.Item>
                                </Grid.Col>
                                <Grid.Col xs={24} md={12}>
                                  <Form.Item field={`steps[${index}].conditionParamValue`} label={t('business.deploy.template.stepConditionValue')}>
                                    <Input placeholder={t('business.deploy.template.variableValuePlaceholder')} />
                                  </Form.Item>
                                </Grid.Col>
                              </Grid.Row>
                            ) : null}
                            <Form.Item
                              field={`steps[${index}].continueOnHostFailure`}
                              label={t('business.deploy.template.continueOnHostFailure')}
                              tooltip={t('business.deploy.template.continueOnHostFailure.tooltip')}
                              extra={t('business.deploy.template.continueOnHostFailure.hint')}
                              triggerPropName="checked"
                              initialValue={false}
                            >
                              <Switch />
                            </Form.Item>
                            {currentStepType === 'script' ? (
                              <>
                                <Form.Item
                                  field={`steps[${index}].scriptContent`}
                                  label={t('business.deploy.template.stepScript')}
                                  rules={[{ required: true }]}
                                >
                                  <Input.TextArea className="deploy-page__log" autoSize={{ minRows: 4, maxRows: 12 }} />
                                </Form.Item>
                                <Grid.Row gutter={12}>
                                  <Grid.Col xs={24} md={12}>
                                    <Form.Item
                                      field={`steps[${index}].precheckCommand`}
                                      label={t('business.deploy.template.stepPrecheck')}
                                    >
                                      <Input.TextArea className="deploy-page__log" autoSize={{ minRows: 2, maxRows: 5 }} />
                                    </Form.Item>
                                  </Grid.Col>
                                  <Grid.Col xs={24} md={12}>
                                    <Form.Item
                                      field={`steps[${index}].postcheckCommand`}
                                      label={t('business.deploy.template.stepPostcheck')}
                                    >
                                      <Input.TextArea className="deploy-page__log" autoSize={{ minRows: 2, maxRows: 5 }} />
                                    </Form.Item>
                                  </Grid.Col>
                                </Grid.Row>
                                <Form.Item
                                  label={t('business.deploy.template.stepPlatformScripts')}
                                  extra={t('business.deploy.template.stepPlatformScriptsTabHint')}
                                >
                                  <Tabs type="card" size="small">
                                    {stepPlatformKeys.map((platformKey) => {
                                      const hasContent = Boolean((watchedStep?.platformScripts?.[platformKey] || '').trim());
                                      return (
                                        <Tabs.TabPane
                                          key={platformKey}
                                          title={
                                            <Space size={4}>
                                              <span>{platformKey}</span>
                                              {hasContent ? <Tag size="small" color="green">✓</Tag> : null}
                                            </Space>
                                          }
                                        >
                                          <Form.Item
                                            field={`steps[${index}].platformScripts.${platformKey}`}
                                            style={{ marginBottom: 0, marginTop: 8 }}
                                          >
                                            <Input.TextArea
                                              className="deploy-page__log"
                                              autoSize={{ minRows: 4, maxRows: 10 }}
                                              placeholder={t('business.deploy.template.platformScriptPlaceholder', { platform: platformKey })}
                                            />
                                          </Form.Item>
                                        </Tabs.TabPane>
                                      );
                                    })}
                                  </Tabs>
                                </Form.Item>
                              </>
                            ) : null}
                            {stepTemplateEntry ? (
                              <Grid.Row gutter={12}>
                                {stepTemplateEntry.parameters.map((item) => (
                                  <Grid.Col key={`${field.key}-${item.key}`} xs={24} md={12}>
                                    <Form.Item
                                      field={`steps[${index}].parameterValues.${item.key}`}
                                      label={t(item.labelKey)}
                                    >
                                      {item.secret ? <PasswordInput placeholder={item.defaultValue} /> : <Input placeholder={item.defaultValue} />}
                                    </Form.Item>
                                  </Grid.Col>
                                ))}
                              </Grid.Row>
                            ) : null}
                          </div>
                        </Space>
                      </div>
                    );
                  })}
                  <Button
                    key="add-step"
                    type="dashed"
                    icon={<IconPlus />}
                    onClick={() => add({ stepName: '', stepCode: `step_${fields.length + 1}`, stepType: 'script', action: form.getFieldValue('defaultAction') || 'install', dependencies: [], conditionType: 'always', failurePolicy: 'fail_fast', continueOnHostFailure: false, platformScripts: {} })}
                  >
                    {t('business.deploy.template.addStep')}
                  </Button>
                </Space>
              )}
              </Form.List>
            </Space>
          </Form.Item>
        </Form>
      </AppDrawer>
    </PageContainer>
  );
}

function TemplateDetailModal({
  record,
  visible,
  onClose,
}: Readonly<{
  record: DeployTemplateRow | null;
  visible: boolean;
  onClose: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={record?.name || t('business.deploy.template.detailTitle')}
      visible={visible}
      footer={null}
      size="detail"
      onCancel={onClose}
    >
      {!record ? (
        <PageEmpty description={t('common.loadFailedDesc')} />
      ) : (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Descriptions
            column={2}
            data={[
              { label: t('business.deploy.template.name'), value: record.name },
              { label: t('business.deploy.template.version'), value: record.version },
              { label: t('business.deploy.template.category'), value: record.category || '-' },
              { label: t('business.deploy.template.status'), value: t(`business.deploy.package.status.${record.status}`) },
              { label: t('business.deploy.template.mode'), value: t(`business.deploy.package.executionMode.${record.executionMode}`) },
              { label: t('business.deploy.template.defaultAction'), value: t(`business.deploy.task.action.${record.defaultAction}`) },
              {
                label: t('business.deploy.template.package'),
                value: record.packageName ? `${record.packageName} ${record.packageVersion}` : '-',
              },
              { label: t('business.deploy.template.steps'), value: t('business.deploy.template.stepCountValue', { count: record.stepCount || 0 }) },
            ]}
          />
          <Card className="page-panel">
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              <Typography.Text style={{ fontWeight: 600 }}>{t('business.deploy.template.description')}</Typography.Text>
              <Typography.Paragraph style={{ marginBottom: 0 }}>
                {record.description || '-'}
              </Typography.Paragraph>
            </Space>
          </Card>
          <Card className="page-panel">
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              <Typography.Text style={{ fontWeight: 600 }}>{t('business.deploy.template.defaultParams')}</Typography.Text>
              {Object.keys(record.parameterSchema || {}).length ? (
                <Descriptions
                  column={1}
                  data={Object.entries(record.parameterSchema || {}).map(([key, value]) => ({
                    label: key,
                    value: stringifyValue(value, '-'),
                  }))}
                />
              ) : (
                <PageEmpty description={t('business.deploy.template.detailParamsEmpty')} />
              )}
            </Space>
          </Card>
          <Card className="page-panel">
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              <Typography.Text style={{ fontWeight: 600 }}>{t('business.deploy.template.steps')}</Typography.Text>
              {(record.steps || []).length ? (
                (record.steps || []).map((step) => (
                  <Card key={`${record.id}-${step.id || step.stepCode}`} className="page-panel" style={{ padding: 12 }}>
                    <Space direction="vertical" size={6} style={{ width: '100%' }}>
                      <Space wrap>
                        <Tag color={templateStepTypeColorMap[step.stepType || 'package'] || 'gray'}>
                          {t(`business.deploy.template.stepType.${step.stepType || 'package'}`)}
                        </Tag>
                        <Tag color="arcoblue">{t(`business.deploy.task.action.${step.action || record.defaultAction}`)}</Tag>
                        <Tag>{step.stepCode || '-'}</Tag>
                      </Space>
                      <Typography.Text style={{ fontWeight: 500 }}>{step.stepName || '-'}</Typography.Text>
                      <Typography.Text type="secondary">
                        {step.packageName ? `${step.packageName} ${step.packageVersion}` : '-'}
                      </Typography.Text>
                      {step.stepType === 'script' && step.stepConfig ? (
                        <Typography.Paragraph className="deploy-page__log" style={{ marginBottom: 0 }}>
                          {step.stepConfig.script ? stringifyValue(step.stepConfig.script, '-') : '-'}
                        </Typography.Paragraph>
                      ) : null}
                    </Space>
                  </Card>
                ))
              ) : (
                <PageEmpty description={t('business.deploy.template.empty')} />
              )}
            </Space>
          </Card>
        </Space>
      )}
    </AppModal>
  );
}
