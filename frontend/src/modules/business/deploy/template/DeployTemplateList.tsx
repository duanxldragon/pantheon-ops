import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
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
  TABLE_COLUMN_WIDTH,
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
import TemplateDagCanvas from './TemplateDagCanvas';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';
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

type RawTemplateStepRow = NonNullable<DeployTemplateRow['steps']>[number];

function mapTemplateStepToFormValue(
  step: RawTemplateStepRow,
  fallbackSchema?: Record<string, unknown>,
) {
  const conditionSource = step.condition || step.stepConfig?.condition;
  return {
    stepCode: step.stepCode,
    stepName: step.stepName,
    stepType: step.stepType || 'package',
    packageId: step.packageId || undefined,
    action: step.action,
    parameterValues: buildInitialTemplateValues(step.templateParams || fallbackSchema || {}),
    scriptContent: stringifyValue(step.stepConfig?.script, ''),
    precheckCommand: stringifyValue(step.stepConfig?.precheckCommand, ''),
    postcheckCommand: stringifyValue(step.stepConfig?.postcheckCommand, ''),
    dependencies: step.dependencies || stringArrayValue(step.stepConfig?.dependencies),
    conditionType: stringifyValue(readConfigField(conditionSource, 'type'), 'always'),
    conditionParamKey: stringifyValue(readConfigField(conditionSource, 'key'), ''),
    conditionParamValue: stringifyValue(readConfigField(conditionSource, 'value'), ''),
    failurePolicy: step.failurePolicy || stringifyValue(step.stepConfig?.failurePolicy, 'fail_fast'),
    continueOnHostFailure: Boolean(step.continueOnHostFailure),
    platformScripts: extractPlatformScripts(step.stepConfig?.platformScripts),
  };
}

function buildEditTemplateFormValues(row: DeployTemplateRow): Partial<TemplateFormValues> {
  const defaultSingleStep = {
    stepName: row.name,
    stepType: 'package' as const,
    action: row.defaultAction || ('install' as const),
    packageId: row.packageId || undefined,
    conditionType: 'always',
    failurePolicy: 'fail_fast',
    continueOnHostFailure: false,
    platformScripts: {},
  };
  return {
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
      ? row.steps.map((step) => mapTemplateStepToFormValue(step, row.parameterSchema))
      : [defaultSingleStep],
  };
}

function buildTemplatePayloadFromValues(
  values: TemplateFormValues,
  packageMap: Map<number, DeployPackageRow>,
): DeployTemplatePayload {
  const parameterSchema = {
    ...serializeTemplateVariableEntries(values.variableEntries),
    ...buildTemplateDefaultParams(values.parameterValues),
  };
  return {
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
}

function TemplateStepsColumnCell({
  row,
  t,
}: Readonly<{
  row: DeployTemplateRow;
  t: TFunction;
}>) {
  const steps = row.steps || [];
  return (
    <Space direction="vertical" size={2}>
      <span>{t('business.deploy.template.stepCountValue', { count: row.stepCount || 0 })}</span>
      <Space size={6} wrap>
        {steps.length > 0 ? (
          steps.map((step) => {
            const stepType = step.stepType || 'package';
            const stepLabel = step.stepName || step.packageName || '-';
            const stepTypeLabel = t(`business.deploy.template.stepType.${stepType}`);
            return (
              <Tag
                key={`${row.id}-${step.id || step.stepCode}`}
                color={templateStepTypeColorMap[stepType] || 'gray'}
              >
                {`${stepLabel} / ${stepTypeLabel}`}
              </Tag>
            );
          })
        ) : (
          <Typography.Text type="secondary">-</Typography.Text>
        )}
      </Space>
    </Space>
  );
}

function TemplateActionsColumnCell({
  row,
  t,
  canDeployTask,
  canUpdate,
  canDelete,
  openDetail,
  onDeploy,
  openEdit,
  handleDelete,
}: Readonly<{
  row: DeployTemplateRow;
  t: TFunction;
  canDeployTask: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  openDetail: (row: DeployTemplateRow) => void;
  onDeploy: (row: DeployTemplateRow) => void;
  openEdit: (row: DeployTemplateRow) => void;
  handleDelete: (id: number) => Promise<void>;
}>) {
  return (
    <Space className="system-list__actions">
      <Button type="text" size="small" icon={<IconEye />} onClick={() => openDetail(row)}>
        {t('common.detail')}
      </Button>
      {canDeployTask && row.status === 'enabled' ? (
        <Button type="text" size="small" onClick={() => onDeploy(row)}>
          {t('business.deploy.task.create')}
        </Button>
      ) : null}
      {canUpdate ? (
        <Button type="text" size="small" icon={<IconEdit />} onClick={() => openEdit(row)}>
          {t('common.edit')}
        </Button>
      ) : null}
      {canDelete ? (
        <Popconfirm
          title={t('business.deploy.template.deleteConfirm')}
          onOk={() => void handleDelete(row.id)}
        >
          <Button type="text" size="small" status="danger" icon={<IconDelete />}>
            {t('common.delete')}
          </Button>
        </Popconfirm>
      ) : null}
    </Space>
  );
}

function buildDeployTemplateColumns({
  t,
  packageMap,
  canDeployTask,
  canUpdate,
  canDelete,
  openDetail,
  onDeploy,
  openEdit,
  handleDelete,
}: {
  t: TFunction;
  packageMap: Map<number, DeployPackageRow>;
  canDeployTask: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  openDetail: (row: DeployTemplateRow) => void;
  onDeploy: (row: DeployTemplateRow) => void;
  openEdit: (row: DeployTemplateRow) => void;
  handleDelete: (id: number) => Promise<void>;
}): ColumnProps<DeployTemplateRow>[] {
  return [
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
      width: TABLE_COLUMN_WIDTH.treeLabel,
      render: (_: unknown, row) => <TemplateStepsColumnCell row={row} t={t} />,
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
        <TemplateActionsColumnCell
          row={row}
          t={t}
          canDeployTask={canDeployTask}
          canUpdate={canUpdate}
          canDelete={canDelete}
          openDetail={openDetail}
          onDeploy={onDeploy}
          openEdit={openEdit}
          handleDelete={handleDelete}
        />
      ),
    },
  ];
}

function renderTemplatePrefixActions(args: {
  t: TFunction;
  canCreate: boolean;
  canExport: boolean;
  canImport: boolean;
  onExport: () => void;
  onImport: (file: File) => void;
  onOpenCreate: () => void;
}) {
  const hasUtility = args.canExport || args.canImport;
  if (!args.canCreate && !hasUtility) {
    return undefined;
  }
  const utilityNode = hasUtility ? (
    <Space>
      {args.canExport ? (
        <Button icon={<IconDownload />} onClick={args.onExport}>
          {args.t('common.export')}
        </Button>
      ) : null}
      {args.canImport ? (
        <ImportCsvButton onSelect={args.onImport}>{args.t('common.import')}</ImportCsvButton>
      ) : null}
    </Space>
  ) : undefined;
  const primaryNode = args.canCreate ? (
    <Button type="primary" icon={<IconPlus />} onClick={args.onOpenCreate}>
      {args.t('common.add')}
    </Button>
  ) : undefined;
  return <ListHeaderActions utility={utilityNode} primary={primaryNode} />;
}

function DeployTemplateBatchBar({
  selectedCount,
  submitting,
  canCreate,
  canExport,
  canImport,
  canDelete,
  onClear,
  onExport,
  onImport,
  onOpenCreate,
  onBatchDelete,
}: Readonly<{
  selectedCount: number;
  submitting: boolean;
  canCreate: boolean;
  canExport: boolean;
  canImport: boolean;
  canDelete: boolean;
  onClear: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onOpenCreate: () => void;
  onBatchDelete: () => void;
}>) {
  const { t } = useTranslation();
  const isDeleteDisabled = selectedCount === 0 || submitting;

  return (
    <TableBatchActionBar
      selectedCount={selectedCount}
      selectedText={t('common.selectedCount', { count: selectedCount })}
      clearText={t('common.clearSelection')}
      clearSuccessText={t('common.clearSelectionSuccess')}
      onClear={onClear}
      prefixActions={renderTemplatePrefixActions({
        t,
        canCreate,
        canExport,
        canImport,
        onExport,
        onImport,
        onOpenCreate,
      })}
      actions={
        canDelete ? (
          <Popconfirm
            title={t('common.deleteConfirm')}
            onOk={onBatchDelete}
            disabled={isDeleteDisabled}
          >
            <Button
              status="danger"
              icon={<IconDelete />}
              disabled={isDeleteDisabled}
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

export default function DeployTemplateList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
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

  const canDeployTask = hasPerm('business:deploy:task:create');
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
    form.setFieldsValue(buildEditTemplateFormValues(row));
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
    const payload = buildTemplatePayloadFromValues(values, packageMap);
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

  const columns = buildDeployTemplateColumns({
    t,
    packageMap,
    canDeployTask,
    canUpdate,
    canDelete,
    openDetail,
    onDeploy: (row) => navigate(`/business/deploy/task?templateId=${row.id}`),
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
        <DeployTemplateBatchBar
          selectedCount={selectedRowKeys.length}
          submitting={submitting}
          canCreate={canCreate}
          canExport={canExport}
          canImport={canImport}
          canDelete={canDelete}
          onClear={() => setSelectedRowKeys([])}
          onExport={() => {
            void exportDeployTemplates({ keyword: queryKeyword, status: queryStatus });
          }}
          onImport={(file) => {
            void handleImport(file);
          }}
          onOpenCreate={openCreate}
          onBatchDelete={() => {
            void handleBatchDelete();
          }}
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
                <Space direction="vertical" size={8} className="ops-full-width">
                  {varFields.map((varField, varIndex) => (
                    <Grid.Row key={varField.key} gutter={8} align="center">
                      <Grid.Col span={9}>
                        <Form.Item
                          field={`variableEntries[${varIndex}].key`}
                          rules={[{ required: true, message: t('business.deploy.template.variableKeyRequired') }]}
                          className="deploy-template__compact-item"
                        >
                          <Input placeholder={t('business.deploy.template.variableKeyPlaceholder')} />
                        </Form.Item>
                      </Grid.Col>
                      <Grid.Col span={13}>
                        <Form.Item field={`variableEntries[${varIndex}].value`} className="deploy-template__compact-item">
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
            <Space direction="vertical" size={12} className="ops-full-width">
              <TemplateDagCanvas
                dagCheck={dagCheck}
                activeStepIndex={activeStepIndex}
                formatIssue={formatDagIssue}
                onFocusStep={focusStep}
                onRemoveDependency={removeStepDependency}
              />
              <Form.List field="steps">
              {(fields, { add, remove, move }) => (
                <Space direction="vertical" size={12} className="ops-full-width">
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
                        className={`deploy-template__step-card${activeStepIndex === index ? ' is-active' : ''}`}
                      >
                        <Space direction="vertical" size={8} className="ops-full-width">
                          <div className="deploy-template__step-head">
                            <Space size={8} wrap>
                              <Button
                                type="text"
                                size="mini"
                                aria-label={t(isCollapsed ? 'common.expand' : 'common.collapse')}
                                onClick={() => toggleStepCollapsed(index)}
                              >
                                {isCollapsed ? <IconRight /> : <IconDown />}
                              </Button>
                              <Typography.Text className="ops-text-strong">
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
                          </div>
                          <div className={`deploy-template__step-body${isCollapsed ? ' is-collapsed' : ''}`}>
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
                                            className="deploy-template__script-item"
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
  const detailDag = useMemo(
    () =>
      analyzeTemplateDag(
        (record?.steps || []).map((step) => ({
          stepCode: step.stepCode,
          stepName: step.stepName,
          stepType: step.stepType,
          action: step.action || record?.defaultAction,
          failurePolicy: stringifyValue(readConfigField(step.stepConfig, 'failurePolicy'), '') || undefined,
          dependencies: stringArrayValue(step.stepConfig?.dependencies),
        })),
      ),
    [record],
  );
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
        <Space direction="vertical" size={16} className="ops-full-width">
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
          {(record.steps || []).length > 0 ? (
            <TemplateDagCanvas dagCheck={detailDag} readOnly />
          ) : null}
          <Card className="page-panel">
            <Space direction="vertical" size={8} className="ops-full-width">
              <Typography.Text className="ops-text-strong">{t('business.deploy.template.description')}</Typography.Text>
              <Typography.Paragraph className="deploy-template__compact-item">
                {record.description || '-'}
              </Typography.Paragraph>
            </Space>
          </Card>
          <Card className="page-panel">
            <Space direction="vertical" size={8} className="ops-full-width">
              <Typography.Text className="ops-text-strong">{t('business.deploy.template.defaultParams')}</Typography.Text>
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
            <Space direction="vertical" size={8} className="ops-full-width">
              <Typography.Text className="ops-text-strong">{t('business.deploy.template.steps')}</Typography.Text>
              {(record.steps || []).length ? (
                (record.steps || []).map((step) => (
                  <Card key={`${record.id}-${step.id || step.stepCode}`} className="page-panel" size="small">
                    <Space direction="vertical" size={6} className="ops-full-width">
                      <Space wrap>
                        <Tag color={templateStepTypeColorMap[step.stepType || 'package'] || 'gray'}>
                          {t(`business.deploy.template.stepType.${step.stepType || 'package'}`)}
                        </Tag>
                        <Tag color="arcoblue">{t(`business.deploy.task.action.${step.action || record.defaultAction}`)}</Tag>
                        <Tag>{step.stepCode || '-'}</Tag>
                      </Space>
                      <Typography.Text className="ops-text-strong">{step.stepName || '-'}</Typography.Text>
                      <Typography.Text type="secondary">
                        {step.packageName ? `${step.packageName} ${step.packageVersion}` : '-'}
                      </Typography.Text>
                      {step.stepType === 'script' && step.stepConfig ? (
                        <Typography.Paragraph className="deploy-page__log deploy-template__compact-item">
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
