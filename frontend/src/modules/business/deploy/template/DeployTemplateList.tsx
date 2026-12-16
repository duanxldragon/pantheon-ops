import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type Dispatch,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Alert,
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
import type { FormInstance } from '@arco-design/web-react/es/Form';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { IconArrowDown, IconArrowLeft, IconArrowUp, IconClose, IconDelete, IconDownload, IconEdit, IconEye, IconPlus } from '@arco-design/web-react/icon';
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
  Status,
  TableBatchActionBar,
  TABLE_ACTION_COLUMN_WIDTH,
  TABLE_COLUMN_WIDTH,
  buildStandardPagination,
  useGovernanceRail,
  type GraphStageEdge,
  type GraphStageLabels,
  type GraphStageNode,
} from '../../../../components';
import { usePermission } from '../../../../hooks/usePermission';
import BusinessPageHeader from '../../shared/BusinessPageHeader';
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
import { analyzeTemplateDag } from './dag';
import {
  buildDeployGraphEdges,
  buildDeployGraphNodes,
  deployGraphNodeId,
  formatDeployDagIssue,
  parseDeployGraphEdgeIndexes,
  parseDeployGraphNodeIndex,
  type DeployGraphStep,
} from './DeployGraphAdapter';
import TemplateDagCanvas from './TemplateDagCanvas';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import '../../../../assets/list-page.css';
import '../../shared/ops-shared.css';
import '../deploy.css';
import './deploy-template-workbench.css';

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

const GraphStage = lazy(() => import('../../../../components/graph/GraphStage'));

const CONDITION_TYPES = ['always', 'on_success', 'on_failure', 'on_changed', 'param_equals'] as const;
const FAILURE_POLICIES = ['fail_fast', 'continue_hosts', 'continue_steps'] as const;
const EDITOR_FORM_ID = 'deploy-template-editor';
const INSPECTOR_ID = 'deploy-template-inspector';
const INSPECTOR_TITLE_ID = 'deploy-template-inspector-title';
const SETTINGS_BUTTON_ID = 'deploy-template-settings-button';
const STEP_BUTTON_ID = 'deploy-template-step-button';

type InspectorPanel = 'template' | 'step';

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

function createScriptStep(stepNumber: number, action: TemplateFormValues['defaultAction'] = 'install') {
  return {
    stepName: '',
    stepCode: `step_${stepNumber}`,
    stepType: 'script' as const,
    action,
    dependencies: [],
    conditionType: 'always',
    failurePolicy: 'fail_fast',
    continueOnHostFailure: false,
    platformScripts: {},
  };
}

const TEMPLATE_STEP_DRAG_MIME = 'application/x-pantheon-template-step-type';

const TEMPLATE_PALETTE_ITEMS: Array<{ type: TemplateStepType; labelKey: string }> = [
  { type: 'package', labelKey: 'business.deploy.template.stepType.package' },
  { type: 'script', labelKey: 'business.deploy.template.stepType.script' },
  ...deployComponentStepTypes.map((type) => ({
    type,
    labelKey: `business.deploy.template.stepType.${type}`,
  })),
];

function isTemplateStepType(value: string): value is TemplateStepType {
  return value === 'package' || value === 'script' || isDeployComponentStepType(value);
}

function createStepForType(
  stepNumber: number,
  stepType: TemplateStepType,
  action: TemplateFormValues['defaultAction'],
  defaultPackageId?: number,
) {
  const base = { ...createScriptStep(stepNumber, action), stepType };
  if (stepType === 'package') {
    return defaultPackageId ? { ...base, packageId: defaultPackageId } : base;
  }
  if (stepType === 'script') {
    return base;
  }
  const entry = getDeployComponentTemplateEntry(stepType);
  return {
    ...base,
    parameterValues: buildInitialTemplateValues(
      entry ? buildDeployTemplateDefaultParameters(entry.code) : {},
    ),
  };
}

interface DeployGraphBoundaryProps {
  children: ReactNode;
  resetKey: string;
  fallback: ReactNode;
}

class DeployGraphBoundary extends Component<DeployGraphBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(prevProps: DeployGraphBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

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
  template: DeployTemplateRow,
) {
  const conditionSource = step.condition || step.stepConfig?.condition;
  const stepType = step.stepType || 'package';
  const packageId = step.packageId || (stepType === 'package' ? template.packageId : 0) || undefined;
  return {
    stepCode: step.stepCode,
    stepName: step.stepName,
    stepType,
    packageId,
    savedPackage: packageId ? {
      id: packageId,
      name: step.packageName || (packageId === template.packageId ? template.packageName : undefined),
      version: step.packageVersion || (packageId === template.packageId ? template.packageVersion : undefined),
      params: stepType === 'package' ? step.templateParams : undefined,
    } : undefined,
    action: step.action,
    parameterValues: buildInitialTemplateValues(step.templateParams || template.parameterSchema || {}),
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
      ? row.steps.map((step) => mapTemplateStepToFormValue(step, row))
      : [defaultSingleStep],
  };
}

function buildTemplatePayloadFromValues(
  values: TemplateFormValues,
  packageMap: Map<number, DeployPackageRow>,
  draftSteps: TemplateFormValues['steps'],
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
      const stepType = step.stepType || 'package';
      const packageId = stepType === 'package' ? (step.packageId || values.packageId) : step.packageId;
      const stepPackage = packageMap.get(step.packageId || values.packageId || 0);
      const savedPackage = draftSteps?.[index]?.savedPackage;
      const savedParams = savedPackage && savedPackage.id === packageId ? savedPackage.params : undefined;
      return {
        stepCode: (step.stepCode || `step_${index + 1}`).trim(),
        stepName: (step.stepName || stepPackage?.name || `step_${index + 1}`).trim(),
        stepType,
        action: step.action || values.defaultAction,
        packageId,
        templateParams: buildTemplateStepParams(step, stepPackage, parameterSchema, savedParams),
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
        <Status
          status={row.status === 'enabled' ? 'success' : 'neutral'}
          label={t(`business.deploy.package.status.${row.status}`)}
          size="small"
        />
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
  const prefixActions = renderTemplatePrefixActions({
    t,
    canCreate,
    canExport,
    canImport,
    onExport,
    onImport,
    onOpenCreate,
  });
  if (!canDelete && !prefixActions) return null;

  return (
    <TableBatchActionBar
      selectedCount={selectedCount}
      selectedText={t('common.selectedCount', { count: selectedCount })}
      clearText={t('common.clearSelection')}
      clearSuccessText={t('common.clearSelectionSuccess')}
      onClear={onClear}
      showSelectionSummary={canDelete}
      prefixActions={prefixActions}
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
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);
  const [inspectorPanel, setInspectorPanel] = useState<InspectorPanel | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ id: string; field?: string }>();
  const savingRef = useRef(false);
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
  const canViewPackages = hasPerm('business:deploy:package:view');
  const canCreate = hasPerm('business:deploy:template:create');
  const canExport = hasPerm('business:deploy:template:export');
  const canImport = hasPerm('business:deploy:template:import');
  const canUpdate = hasPerm('business:deploy:template:update');
  const canDelete = hasPerm('business:deploy:template:delete');
  const canSave = editing ? canUpdate : canCreate;
  const editorTitle = t(editing ? 'business.deploy.template.editTitle' : 'business.deploy.template.createTitle');
  const inspectorTitle = t(inspectorPanel === 'template'
    ? 'business.deploy.template.settings'
    : 'business.deploy.template.stepSettings');

  useLayoutEffect(() => {
    if (!focusTarget) return;
    if (focusTarget.field) {
      form.scrollToField(focusTarget.field as keyof TemplateFormValues, { behavior: 'auto', block: 'nearest' });
    }
    document.getElementById(focusTarget.id)?.focus({ preventScroll: Boolean(focusTarget.field) });
  }, [focusTarget, form]);

  const showInspector = (panel: InspectorPanel) => {
    setInspectorPanel(panel);
    setFocusTarget({ id: INSPECTOR_TITLE_ID });
  };

  const closeInspector = () => {
    setInspectorPanel(null);
    setFocusTarget({ id: inspectorPanel === 'step' ? STEP_BUTTON_ID : SETTINGS_BUTTON_ID });
  };

  const focusStep = (index: number) => {
    setActiveStepIndex(index);
    showInspector('step');
  };

  const revealEditorField = (field: string) => {
    const step = /^steps\[(\d+)\]/.exec(field);
    if (step) setActiveStepIndex(Number(step[1]));
    setInspectorPanel(step ? 'step' : 'template');
    const controlId = `${EDITOR_FORM_ID}-${field.replaceAll('[', '_').replaceAll('.', '_').replaceAll(']', '')}_input`;
    setFocusTarget({ id: controlId, field });
  };

  const addStep = () => {
    const steps = (form.getFieldValue('steps') as TemplateFormValues['steps']) || [];
    const defaultAction = form.getFieldValue('defaultAction') as TemplateFormValues['defaultAction'];
    let stepNumber = steps.length + 1;
    while (dagCheck.nodes.some(({ code }) => code === `step_${stepNumber}`)) stepNumber += 1;
    form.setFieldValue('steps', [...steps, createScriptStep(stepNumber, defaultAction)]);
    revealEditorField(`steps[${steps.length}].stepName`);
  };

  const addStepOfType = (stepType: TemplateStepType) => {
    const steps = (form.getFieldValue('steps') as TemplateFormValues['steps']) || [];
    const defaultAction = form.getFieldValue('defaultAction') as TemplateFormValues['defaultAction'];
    const defaultPackageId = Number(form.getFieldValue('packageId') || selectedDefaultPackageId || 0) || undefined;
    let stepNumber = steps.length + 1;
    while (dagCheck.nodes.some(({ code }) => code === `step_${stepNumber}`)) stepNumber += 1;
    form.setFieldValue('steps', [
      ...steps,
      createStepForType(stepNumber, stepType, defaultAction, defaultPackageId),
    ]);
    revealEditorField(`steps[${steps.length}].stepName`);
  };

  const handlePaletteDragStart = (
    event: DragEvent<HTMLButtonElement>,
    stepType: TemplateStepType,
  ) => {
    event.dataTransfer.setData(TEMPLATE_STEP_DRAG_MIME, stepType);
    event.dataTransfer.effectAllowed = 'copy';
  };

  const handleCanvasDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const stepType = event.dataTransfer.getData(TEMPLATE_STEP_DRAG_MIME);
    if (isTemplateStepType(stepType) && canSave && !submitting) {
      addStepOfType(stepType);
    }
  };

  const handleGraphNodeSelect = (nodeId: string | null) => {
    if (!nodeId) {
      setSelectedEdgeId(null);
      setActiveStepIndex(null);
      setInspectorPanel((current) => (current === 'step' ? null : current));
      return;
    }
    const index = parseDeployGraphNodeIndex(nodeId);
    if (index === null) return;
    setSelectedEdgeId(null);
    focusStep(index);
  };

  const handleGraphEdgeSelect = (edgeId: string | null) => {
    if (!edgeId) {
      setSelectedEdgeId(null);
      return;
    }
    const indexes = parseDeployGraphEdgeIndexes(edgeId);
    if (!indexes) return;
    setSelectedEdgeId(edgeId);
    setActiveStepIndex(indexes.toIndex);
    setInspectorPanel('step');
  };

  const handleGraphKeyDownCapture = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target as HTMLElement | null;
    const node = target?.closest<HTMLElement>('.react-flow__node[data-id]');
    if (node) {
      event.preventDefault();
      event.stopPropagation();
      handleGraphNodeSelect(node.dataset.id ?? null);
      return;
    }
    const edge = target?.closest<HTMLElement>('.react-flow__edge[data-id]');
    if (edge?.dataset.id) {
      event.preventDefault();
      event.stopPropagation();
      handleGraphEdgeSelect(edge.dataset.id);
    }
  };

  const addGraphDependency = (source: string, target: string) => {
    if (!canSave || submitting) return;
    const sourceIndex = parseDeployGraphNodeIndex(source);
    const targetIndex = parseDeployGraphNodeIndex(target);
    if (sourceIndex === null || targetIndex === null || sourceIndex === targetIndex) return;
    const steps = (form.getFieldValue('steps') as TemplateFormValues['steps']) || [];
    const sourceCode = String(steps[sourceIndex]?.stepCode ?? '').trim();
    if (!sourceCode || targetIndex >= steps.length) return;
    const current = steps[targetIndex]?.dependencies || [];
    if (current.some((dependency) => String(dependency).trim() === sourceCode)) return;
    const formApi = form as unknown as {
      setFieldValue: (path: string, value: unknown) => void;
    };
    formApi.setFieldValue(`steps[${targetIndex}].dependencies`, [...current, sourceCode]);
    setActiveStepIndex(targetIndex);
  };

  const removeGraphDependency = useCallback((edgeId: string) => {
    if (!canSave || submitting) return;
    const indexes = parseDeployGraphEdgeIndexes(edgeId);
    if (!indexes) return;
    const steps = (form.getFieldValue('steps') as TemplateFormValues['steps']) || [];
    const sourceCode = String(steps[indexes.fromIndex]?.stepCode ?? '').trim();
    if (!sourceCode || indexes.toIndex >= steps.length) return;
    const current = steps[indexes.toIndex]?.dependencies || [];
    const formApi = form as unknown as {
      setFieldValue: (path: string, value: unknown) => void;
    };
    formApi.setFieldValue(
      `steps[${indexes.toIndex}].dependencies`,
      current.filter((dependency) => String(dependency).trim() !== sourceCode),
    );
    setActiveStepIndex(indexes.toIndex);
    setSelectedEdgeId(null);
  }, [canSave, form, submitting]);

  const deleteSelectedGraphEdge = useCallback(() => {
    if (!selectedEdgeId) return;
    removeGraphDependency(selectedEdgeId);
  }, [removeGraphDependency, selectedEdgeId]);

  useEffect(() => {
    if (!selectedEdgeId) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [role="combobox"], button, a, [role="button"], .arco-switch, .arco-popconfirm',
        )
      ) {
        return;
      }
      if (!canSave || submitting) return;
      event.preventDefault();
      deleteSelectedGraphEdge();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canSave, deleteSelectedGraphEdge, selectedEdgeId, submitting]);

  const activeStepCode = activeStepIndex === null || activeStepIndex >= (watchedSteps || []).length
    ? null
    : deployGraphNodeId(activeStepIndex);

  const templateGraphNodes = useMemo<GraphStageNode[]>(
    () =>
      buildDeployGraphNodes(
        (watchedSteps || []) as DeployGraphStep[],
        dagCheck,
        t,
      ),
    [dagCheck, t, watchedSteps],
  );

  const templateGraphEdges = useMemo<GraphStageEdge[]>(
    () => buildDeployGraphEdges(dagCheck),
    [dagCheck],
  );

  const templateGraphResetKey = useMemo(
    () => templateGraphEdges.map((edge) => edge.id).join('|') || 'empty',
    [templateGraphEdges],
  );

  const templateGraphLabels = useMemo<GraphStageLabels>(
    () => ({
      ariaLabel: t('business.deploy.template.dag.ariaLabel', {
        defaultValue: t('business.deploy.template.dag.title'),
      }),
      empty: t('business.deploy.template.dag.empty'),
      error: t('business.deploy.template.dag.renderError'),
      fitView: t('business.deploy.template.dag.fitView'),
      zoomIn: t('business.deploy.template.dag.zoomIn'),
      zoomOut: t('business.deploy.template.dag.zoomOut'),
      zoomLevel: (percent) => `${percent}%`,
      legend: t('business.deploy.template.dag.legend'),
    }),
    [t],
  );

  const packageMap = useMemo(
    () => new Map(canViewPackages ? packages.map((item) => [item.id, item]) : []),
    [canViewPackages, packages],
  );
  const canSelectPackage = packageMap.size > 0;
  const packageOptionsHint = canSelectPackage ? undefined : t('business.deploy.template.packageOptionsUnavailable');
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
      }, { skipErrorMessage: true });
      setData(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, queryKeyword, queryStatus]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  useEffect(() => {
    if (!canViewPackages) return;
    queueMicrotask(() => {
      // The request interceptor displays the failure if package options cannot load.
      void loadPackages().catch(() => undefined);
    });
  }, [canViewPackages, loadPackages]);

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

  const openEditor = (row: DeployTemplateRow | null, values: Partial<TemplateFormValues>) => {
    setEditing(row);
    setActiveStepIndex(null);
    setInspectorPanel(null);
    setSelectedEdgeId(null);
    setSelectedDefaultPackageId(row?.packageId || undefined);
    form.resetFields();
    form.setFieldsValue(values);
    setVisible(true);
    setFocusTarget({ id: 'deploy-template-editor-back' });
  };

  const openCreate = () => {
    openEditor(null, {
      status: 'enabled',
      executionMode: 'orchestrated',
      defaultAction: 'install',
      parameterValues: {},
      variableEntries: [],
      steps: [createScriptStep(1)],
    });
  };

  const openEdit = (row: DeployTemplateRow) => {
    openEditor(row, buildEditTemplateFormValues(row));
  };

  const closeEditor = () => {
    setVisible(false);
    setSelectedEdgeId(null);
    form.resetFields();
    setFocusTarget({ id: 'deploy-template-list-heading' });
  };

  const handleSubmit = async (values: TemplateFormValues) => {
    if (!canSave || savingRef.current) return;
    const dag = analyzeTemplateDag(values.steps);
    if (dag.issues.length > 0) {
      Message.error(formatDeployDagIssue(t, dag.issues[0]));
      revealEditorField(`steps[${dag.firstErrorIndex}].stepCode`);
      return;
    }
    // Form submission includes registered controls. The original binding and raw params move with the draft step.
    const draftSteps = form.getFieldValue('steps') as TemplateFormValues['steps'];
    const payload = buildTemplatePayloadFromValues(values, packageMap, draftSteps);
    savingRef.current = true;
    setSubmitting(true);
    try {
      if (editing) {
        await updateDeployTemplate(editing.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createDeployTemplate(payload);
        Message.success(t('common.createSuccess'));
      }
      closeEditor();
      await loadData();
    } catch {
      // The request interceptor displays the error. Preserve the editor draft for retry.
    } finally {
      savingRef.current = false;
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

  if (!visible && loading && data.length === 0) {
    return <PageContainer><PageLoading /></PageContainer>;
  }

  if (!visible && error && data.length === 0) {
    return <PageContainer><PageError description={t('common.loadFailedDesc')} onRetry={loadData} /></PageContainer>;
  }

  return (
    <>
      <DeployTemplateListView
        t={t}
        visible={visible}
        heroStats={heroStats}
        governanceRail={governanceRail}
        governanceSummaryItems={governanceSummaryItems}
        queryKeyword={queryKeyword}
        setQueryKeyword={setQueryKeyword}
        queryStatus={queryStatus}
        setQueryStatus={setQueryStatus}
        selectedRowKeys={selectedRowKeys}
        setSelectedRowKeys={setSelectedRowKeys}
        submitting={submitting}
        canCreate={canCreate}
        canExport={canExport}
        canImport={canImport}
        canDelete={canDelete}
        error={error}
        data={data}
        loading={loading}
        columns={columns}
        page={page}
        pageSize={pageSize}
        total={total}
        setPage={setPage}
        setPageSize={setPageSize}
        detailRecord={detailRecord}
        detailVisible={detailVisible}
        setDetailVisible={setDetailVisible}
        setDetailRecord={setDetailRecord}
        loadData={loadData}
        handleImport={handleImport}
        openCreate={openCreate}
        handleBatchDelete={handleBatchDelete}
      />
      {visible ? (
        <DeployTemplateEditor
          t={t}
          form={form}
          editorTitle={editorTitle}
          inspectorTitle={inspectorTitle}
          editing={editing}
          canSave={canSave}
          submitting={submitting}
          watchedSteps={watchedSteps}
          inspectorPanel={inspectorPanel}
          activeStepIndex={activeStepIndex}
          selectedEdgeId={selectedEdgeId}
          dagCheck={dagCheck}
          templateGraphNodes={templateGraphNodes}
          templateGraphEdges={templateGraphEdges}
          templateGraphLabels={templateGraphLabels}
          templateGraphResetKey={templateGraphResetKey}
          activeStepCode={activeStepCode}
          packageMap={packageMap}
          canSelectPackage={canSelectPackage}
          packageOptionsHint={packageOptionsHint}
          selectedDefaultPackageId={selectedDefaultPackageId}
          setSelectedDefaultPackageId={setSelectedDefaultPackageId}
          selectedDefaultPackage={selectedDefaultPackage}
          selectedDefaultTemplateEntry={selectedDefaultTemplateEntry}
          closeEditor={closeEditor}
          showInspector={showInspector}
          closeInspector={closeInspector}
          focusStep={focusStep}
          handleSubmit={handleSubmit}
          revealEditorField={revealEditorField}
          handlePaletteDragStart={handlePaletteDragStart}
          addStepOfType={addStepOfType}
          addStep={addStep}
          handleCanvasDrop={handleCanvasDrop}
          handleGraphNodeSelect={handleGraphNodeSelect}
          handleGraphEdgeSelect={handleGraphEdgeSelect}
          handleGraphKeyDownCapture={handleGraphKeyDownCapture}
          addGraphDependency={addGraphDependency}
          removeGraphDependency={removeGraphDependency}
          deleteSelectedGraphEdge={deleteSelectedGraphEdge}
        />
      ) : null}
    </>
  );
}

interface DeployTemplateListViewProps {
  t: TFunction;
  visible: boolean;
  heroStats: Array<{ key: string; label: string; value: number }>;
  governanceRail: { expanded: boolean; close: () => void; toggle: () => void };
  governanceSummaryItems: ComponentProps<typeof GovernanceRailSummary>['items'];
  queryKeyword: string;
  setQueryKeyword: Dispatch<SetStateAction<string>>;
  queryStatus: string;
  setQueryStatus: Dispatch<SetStateAction<string>>;
  selectedRowKeys: Array<string | number>;
  setSelectedRowKeys: Dispatch<SetStateAction<Array<string | number>>>;
  submitting: boolean;
  canCreate: boolean;
  canExport: boolean;
  canImport: boolean;
  canDelete: boolean;
  error: unknown;
  data: DeployTemplateRow[];
  loading: boolean;
  columns: ColumnProps<DeployTemplateRow>[];
  page: number;
  pageSize: number;
  total: number;
  setPage: Dispatch<SetStateAction<number>>;
  setPageSize: Dispatch<SetStateAction<number>>;
  detailRecord: DeployTemplateRow | null;
  detailVisible: boolean;
  setDetailVisible: Dispatch<SetStateAction<boolean>>;
  setDetailRecord: Dispatch<SetStateAction<DeployTemplateRow | null>>;
  loadData: () => Promise<void>;
  handleImport: (file: File) => Promise<void>;
  openCreate: () => void;
  handleBatchDelete: () => Promise<void>;
}

function DeployTemplateListView({
  t,
  visible,
  heroStats,
  governanceRail,
  governanceSummaryItems,
  queryKeyword,
  setQueryKeyword,
  queryStatus,
  setQueryStatus,
  selectedRowKeys,
  setSelectedRowKeys,
  submitting,
  canCreate,
  canExport,
  canImport,
  canDelete,
  error,
  data,
  loading,
  columns,
  page,
  pageSize,
  total,
  setPage,
  setPageSize,
  detailRecord,
  detailVisible,
  setDetailVisible,
  setDetailRecord,
  loadData,
  handleImport,
  openCreate,
  handleBatchDelete,
}: Readonly<DeployTemplateListViewProps>) {
  return (
    <PageContainer className="deploy-template-list" id="deploy-template-list-heading" tabIndex={-1} hidden={visible}>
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
        {error ? (
          <Alert
            type="error"
            content={t('common.loadFailedDesc')}
            action={<Button size="small" onClick={loadData}>{t('common.retry')}</Button>}
          />
        ) : null}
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
              rowSelection={canDelete ? {
                type: 'checkbox',
                selectedRowKeys,
                checkCrossPage: true,
                preserveSelectedRowKeys: true,
                fixed: true,
                onChange: (rowKeys) => setSelectedRowKeys(rowKeys),
              } : undefined}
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
        visible={!visible && governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.deploy.template.hero.sideLead')}
        noteDescription={t('business.deploy.template.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <TemplateDetailModal
        record={detailRecord}
        visible={!visible && detailVisible}
        onClose={() => {
          setDetailVisible(false);
          setDetailRecord(null);
        }}
      />
    </PageContainer>
  );
}

interface DeployTemplateSettingsPanelProps {
  hidden: boolean;
  t: TFunction;
  form: FormInstance<TemplateFormValues>;
  editing: DeployTemplateRow | null;
  selectedDefaultPackageId: number | undefined;
  setSelectedDefaultPackageId: Dispatch<SetStateAction<number | undefined>>;
  selectedDefaultPackage: DeployPackageRow | undefined;
  selectedDefaultTemplateEntry: ReturnType<typeof getDeployFixedTemplateCatalogEntry>;
  packageMap: Map<number, DeployPackageRow>;
  canSelectPackage: boolean;
  packageOptionsHint: string | undefined;
}

function DeployTemplateSettingsPanel({
  hidden,
  t,
  form,
  editing,
  selectedDefaultPackageId,
  setSelectedDefaultPackageId,
  selectedDefaultPackage,
  selectedDefaultTemplateEntry,
  packageMap,
  canSelectPackage,
  packageOptionsHint,
}: Readonly<DeployTemplateSettingsPanelProps>) {
  return (
              <div hidden={hidden}>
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
                <Form.Item field="packageId" label={t('business.deploy.template.package')} extra={packageOptionsHint}>
                  <Select
                    aria-label={t('business.deploy.template.package')}
                    allowClear
                    showSearch
                    disabled={!canSelectPackage}
                    onChange={(value) => {
                      const nextPackageId = value || undefined;
                      setSelectedDefaultPackageId(nextPackageId);
                      const nextPackage = nextPackageId ? packageMap.get(nextPackageId) : undefined;
                      const nextEntry = getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode);
                      form.setFieldValue('parameterValues', buildInitialTemplateValues(nextEntry ? buildDeployTemplateDefaultParameters(nextEntry.code) : {}));
                    }}
                  >
                    {selectedDefaultPackageId && !selectedDefaultPackage ? (
                      <Select.Option value={selectedDefaultPackageId} disabled>
                        {selectedDefaultPackageId === editing?.packageId
                          ? `${editing.packageName || selectedDefaultPackageId} ${editing.packageVersion || ''}`.trim()
                          : selectedDefaultPackageId}
                      </Select.Option>
                    ) : null}
                    {Array.from(packageMap.values(), (item) => (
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
              </div>
  );
}

interface DeployTemplateEditorProps {
  t: TFunction;
  form: FormInstance<TemplateFormValues>;
  editorTitle: string;
  inspectorTitle: string;
  editing: DeployTemplateRow | null;
  canSave: boolean;
  submitting: boolean;
  watchedSteps: TemplateFormValues['steps'] | undefined;
  inspectorPanel: InspectorPanel | null;
  activeStepIndex: number | null;
  selectedEdgeId: string | null;
  dagCheck: ReturnType<typeof analyzeTemplateDag>;
  templateGraphNodes: GraphStageNode[];
  templateGraphEdges: GraphStageEdge[];
  templateGraphLabels: GraphStageLabels;
  templateGraphResetKey: string;
  activeStepCode: string | null;
  packageMap: Map<number, DeployPackageRow>;
  canSelectPackage: boolean;
  packageOptionsHint: string | undefined;
  selectedDefaultPackageId: number | undefined;
  setSelectedDefaultPackageId: Dispatch<SetStateAction<number | undefined>>;
  selectedDefaultPackage: DeployPackageRow | undefined;
  selectedDefaultTemplateEntry: ReturnType<typeof getDeployFixedTemplateCatalogEntry>;
  closeInspector: () => void;
  closeEditor: () => void;
  showInspector: (panel: InspectorPanel) => void;
  focusStep: (index: number) => void;
  handleSubmit: (values: TemplateFormValues) => Promise<void>;
  revealEditorField: (field: string) => void;
  handlePaletteDragStart: (event: DragEvent<HTMLButtonElement>, stepType: TemplateStepType) => void;
  addStepOfType: (stepType: TemplateStepType) => void;
  addStep: () => void;
  handleCanvasDrop: (event: DragEvent<HTMLDivElement>) => void;
  handleGraphNodeSelect: (nodeId: string | null) => void;
  handleGraphEdgeSelect: (edgeId: string | null) => void;
  handleGraphKeyDownCapture: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  addGraphDependency: (source: string, target: string) => void;
  removeGraphDependency: (edgeId: string) => void;
  deleteSelectedGraphEdge: () => void;
}

function DeployTemplateEditor({
  t,
  form,
  editorTitle,
  inspectorTitle,
  editing,
  canSave,
  submitting,
  watchedSteps,
  inspectorPanel,
  activeStepIndex,
  selectedEdgeId,
  dagCheck,
  templateGraphNodes,
  templateGraphEdges,
  templateGraphLabels,
  templateGraphResetKey,
  activeStepCode,
  packageMap,
  canSelectPackage,
  packageOptionsHint,
  selectedDefaultPackageId,
  setSelectedDefaultPackageId,
  selectedDefaultPackage,
  selectedDefaultTemplateEntry,
  closeInspector,
  closeEditor,
  showInspector,
  focusStep,
  handleSubmit,
  revealEditorField,
  handlePaletteDragStart,
  addStepOfType,
  addStep,
  handleCanvasDrop,
  handleGraphNodeSelect,
  handleGraphEdgeSelect,
  handleGraphKeyDownCapture,
  addGraphDependency,
  removeGraphDependency,
  deleteSelectedGraphEdge,
}: Readonly<DeployTemplateEditorProps>) {
  return (
    <PageContainer className="deploy-template-workbench">
      <Form
        id={EDITOR_FORM_ID}
        form={form}
        layout="vertical"
        aria-label={editorTitle}
        disabled={submitting || !canSave}
        onSubmit={handleSubmit}
        onSubmitFailed={(errors) => {
          const firstField = Object.keys(errors)[0];
          if (firstField) revealEditorField(firstField);
        }}
      >
        <BusinessPageHeader
          title={editing ? `${editorTitle} · ${editing.name}` : editorTitle}
          extra={(
            <Space wrap size={8}>
              <Button id="deploy-template-editor-back" icon={<IconArrowLeft />} disabled={submitting} onClick={closeEditor}>
                {t('common.back')}
              </Button>
              <Button
                id={SETTINGS_BUTTON_ID}
                aria-controls={INSPECTOR_ID}
                aria-expanded={inspectorPanel === 'template'}
                disabled={submitting || !canSave}
                onClick={() => inspectorPanel === 'template' ? closeInspector() : showInspector('template')}
              >
                {t('business.deploy.template.settings')}
              </Button>
              <Button
                id={STEP_BUTTON_ID}
                aria-controls={INSPECTOR_ID}
                aria-expanded={inspectorPanel === 'step'}
                disabled={submitting || !canSave || !watchedSteps?.length}
                onClick={() => inspectorPanel === 'step' ? closeInspector() : focusStep(activeStepIndex ?? 0)}
              >
                {t('business.deploy.template.stepSettings')}
              </Button>
              <Button type="primary" htmlType="submit" loading={submitting} disabled={!canSave || submitting}>
                {t('common.save')}
              </Button>
            </Space>
          )}
        />
        {!canSave ? <Alert type="warning" content={t('common.forbidden')} /> : null}
        <fieldset className="deploy-template-workbench__body" disabled={submitting || !canSave}>
          <section
            className="deploy-template-workbench__palette"
            aria-label={t('business.deploy.template.palette.title')}
          >
            <div className="deploy-template-workbench__palette-head">
              <Typography.Text className="ops-text-strong">
                {t('business.deploy.template.palette.title')}
              </Typography.Text>
              <Typography.Text
                type="secondary"
                className="deploy-template-workbench__palette-hint"
              >
                {t('business.deploy.template.palette.hint')}
              </Typography.Text>
            </div>
            <div className="deploy-template-workbench__palette-list">
              {TEMPLATE_PALETTE_ITEMS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  className="deploy-template-workbench__palette-item"
                  draggable={canSave && !submitting}
                  onDragStart={(event) => handlePaletteDragStart(event, item.type)}
                  onClick={() => addStepOfType(item.type)}
                  disabled={!canSave || submitting}
                >
                  <Tag size="small" color={templateStepTypeColorMap[item.type] || 'gray'}>
                    {t(item.labelKey, { defaultValue: item.type })}
                  </Tag>
                </button>
              ))}
            </div>
          </section>
          <div
            className="deploy-template-workbench__canvas-shell"
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes(TEMPLATE_STEP_DRAG_MIME)) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
              }
            }}
            onDrop={handleCanvasDrop}
            onKeyDownCapture={handleGraphKeyDownCapture}
          >
            <DeployGraphBoundary
              resetKey={templateGraphResetKey}
              fallback={<TemplateDagCanvas dagCheck={dagCheck} readOnly />}
            >
              <Suspense fallback={<PageLoading />}>
                <GraphStage
                  nodes={templateGraphNodes}
                  edges={templateGraphEdges}
                  labels={templateGraphLabels}
                  layout="layered"
                  layoutOptions={{ nodeWidth: 240, nodeHeight: 112 }}
                  selectedNodeId={activeStepCode}
                  selectedEdgeId={selectedEdgeId}
                  readOnly={!canSave || submitting}
                  onNodeSelect={handleGraphNodeSelect}
                  onEdgeSelect={handleGraphEdgeSelect}
                  onConnect={(source, target) => addGraphDependency(source, target)}
                  onEdgeDelete={removeGraphDependency}
                  toolbar={(
                    <Space size={8}>
                      <Button size="small" icon={<IconPlus />} onClick={addStep}>
                        {t('business.deploy.template.addStep')}
                      </Button>
                      {selectedEdgeId ? (
                        <Popconfirm
                          title={t('business.deploy.template.dag.deleteEdgeConfirm')}
                          onOk={deleteSelectedGraphEdge}
                        >
                          <Button
                            size="small"
                            status="danger"
                            icon={<IconDelete />}
                          >
                            {t('business.deploy.template.dag.deleteEdge')}
                          </Button>
                        </Popconfirm>
                      ) : null}
                    </Space>
                  )}
                />
              </Suspense>
            </DeployGraphBoundary>
          </div>
          <aside id={INSPECTOR_ID} className="deploy-template-workbench__inspector" aria-labelledby={INSPECTOR_TITLE_ID} hidden={inspectorPanel === null}>
            <div className="deploy-template-workbench__inspector-head">
              <h2 id={INSPECTOR_TITLE_ID} tabIndex={-1}>{inspectorTitle}</h2>
              <Button type="text" size="small" aria-label={t('common.close')} icon={<IconClose />} onClick={closeInspector} />
            </div>
            <div className="deploy-template-workbench__inspector-content">
              <DeployTemplateSettingsPanel
                hidden={inspectorPanel !== 'template'}
                t={t}
                form={form}
                editing={editing}
                selectedDefaultPackageId={selectedDefaultPackageId}
                setSelectedDefaultPackageId={setSelectedDefaultPackageId}
                selectedDefaultPackage={selectedDefaultPackage}
                selectedDefaultTemplateEntry={selectedDefaultTemplateEntry}
                packageMap={packageMap}
                canSelectPackage={canSelectPackage}
                packageOptionsHint={packageOptionsHint}
              />
              <div hidden={inspectorPanel !== 'step'}>
                <Form.List field="steps">
                  {(fields, { remove, move }) => fields.map((field, index) => {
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
                    const savedPackage = watchedStep?.savedPackage;
                    const isComponentStep = isDeployComponentStepType(currentStepType);
                    const stepTemplateEntry = resolveStepTemplateEntry(
                      isComponentStep,
                      currentStepType,
                      stepPackage,
                    );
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
                        hidden={activeStepIndex !== index}
                        className="deploy-template-workbench__step"
                      >
                        <Space direction="vertical" size={8} className="ops-full-width">
                          <div className="deploy-template-workbench__step-head">
                            <Space size={8} wrap>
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
                                onClick={() => {
                                  move(index, index - 1);
                                  focusStep(index - 1);
                                }}
                              >
                                <IconArrowUp />
                              </Button>
                              <Button
                                type="text"
                                disabled={index === fields.length - 1}
                                aria-label={t('business.deploy.template.moveStepDown')}
                                onClick={() => {
                                  move(index, index + 1);
                                  focusStep(index + 1);
                                }}
                              >
                                <IconArrowDown />
                              </Button>
                              <Popconfirm
                                title={t('common.deleteConfirm')}
                                onOk={() => {
                                  remove(index);
                                  focusStep(Math.min(index, fields.length - 2));
                                }}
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
                          <div>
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
                                <Form.Item
                                  field={`steps[${index}].packageId`}
                                  label={t('business.deploy.template.stepPackage')}
                                  extra={packageOptionsHint}
                                >
                                  <Select
                                    aria-label={t('business.deploy.template.stepPackage')}
                                    allowClear
                                    showSearch
                                    disabled={!canSelectPackage}
                                    onChange={(value) => {
                                      const nextPackage = value ? packageMap.get(Number(value)) : undefined;
                                      const nextEntry = getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode);
                                      (form as unknown as { setFieldValue: (path: string, value: unknown) => void }).setFieldValue(
                                        `steps[${index}].parameterValues`,
                                        buildInitialTemplateValues(nextEntry ? buildDeployTemplateDefaultParameters(nextEntry.code) : {}),
                                      );
                                    }}
                                  >
                                    {!stepPackage && savedPackage?.id === currentPackageId ? (
                                      <Select.Option value={savedPackage.id} disabled>
                                        {savedPackage.name || savedPackage.id} {savedPackage.version}
                                      </Select.Option>
                                    ) : null}
                                    {Array.from(packageMap.values(), (item) => (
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
                                  <Tabs type="card" size="small" lazyload={false}>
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
                </Form.List>
              </div>
            </div>
          </aside>
        </fieldset>
      </Form>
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
