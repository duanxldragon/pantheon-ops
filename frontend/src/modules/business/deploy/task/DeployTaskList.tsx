import DeployTargetSelector from './DeployTargetSelector';
import DeployTaskPreview from './DeployTaskPreview';
import DeployTaskWorkbenchModal, {
  type PostDeployLinkageState,
  type SaveUnknownState,
  type TaskFormValues,
} from './DeployTaskWorkbenchModal';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Form,
  Message,
  Popconfirm,
  Select,
  Space,
} from '@arco-design/web-react';
import { IconClose, IconDownload, IconPlus, IconTool } from '@arco-design/web-react/icon';
import {
  AppTable,
  SearchToolbar,
  GovernanceInsightDrawer,
  GovernanceRailSummary,
  GovernanceRailToggleButton,
  GovernanceSummaryBar,
  ListHeaderActions,
  PageContainer,
  PageEmpty,
  TableBatchActionBar,
  buildStandardPagination,
  useGovernanceRail,
} from '../../../../components';
import { usePermission } from '../../../../hooks/usePermission';
import { getGroupList, type GroupRow } from '../../cmdb/group/api';
import { getHostList, type HostRow } from '../../cmdb/host/api';
import {
  getBizScopeOptions,
  type BizScopeOptionItem,
} from '../../bizscope/api';
import {
  createService,
  createServiceInstance,
  type ApplicationRow,
} from '../../applications/api';
import {
  cancelDeployTask,
  isDeployTaskCommandConflict,
  createDeployTask,
  deleteDeployTask,
  getDeployCredentialList,
  getDeployPackageList,
  getDeployTaskList,
  getDeployTemplateList,
  resolveDeployTargets,
  updateDeployTask,
  exportDeployTasks,
  type DeployAction,
  type DeployCredentialRow,
  type DeployPackageRow,
  type DeployTaskPayload,
  type DeployTaskRow,
  type DeployTargetResolution,
  type DeployTemplateRow,
  type StartDeployTaskPayload,
} from '../api';
import {
  buildDeployTemplateDefaultParameters,
  getDeployFixedTemplateCatalogEntry,
} from '../catalog';
import { useVisibilityPolling } from '../../shared/useVisibilityPolling';
import { buildTaskColumns } from './deployTaskListColumns';
import {
  AsyncContentState,
  DeployTaskStartModal,
} from './DeployTaskListParts';
import {
  buildSafeServiceCode,
  buildTaskPayloadFromValidatedValues,
  DEFAULT_POST_DEPLOY_LINKAGE,
  flattenGroups,
  IDLE_HOST_CONTEXT,
} from './deployTaskListHelpers';
import { buildTaskSecretFieldMap } from './deployTaskSecretParams';
import {
  buildInitialTaskTemplateParams,
  clearPendingStartIntent,
  findMatchingDraftAfterUnknownSave,
  isUnknownTransportError,
  writePendingMonitoringIntent,
  type HostDeployContext,
} from './deployWorkbenchState';
import { credentialsForTask } from './taskCredentials';
import { useDeployTaskRouteIntents } from './useDeployTaskRouteIntents';
import { formatDateTime } from '../../../../core/format/dateTime';
import '../../../../assets/list-page.css';
import '../deploy.css';

const DEPLOY_TASK_FILTER_STATUSES = [
  'draft',
  'pending',
  'running',
  'success',
  'failed',
  'canceled',
  'pause_requested',
  'paused',
  'cancel_requested',
] as const;

function resolveEditParameterSchema(
  nextTemplate: DeployTemplateRow | null,
  nextPackage: DeployPackageRow | null,
): Record<string, unknown> {
  if (nextTemplate?.parameterSchema) {
    return nextTemplate.parameterSchema as Record<string, unknown>;
  }
  if (nextPackage) {
    return buildDeployTemplateDefaultParameters(nextPackage.templateCode);
  }
  return {};
}

async function resolveEditTargetsIfNeeded(
  row: DeployTaskRow,
  loadScopedHosts: (businessScopeId?: number) => Promise<void>,
): Promise<DeployTargetResolution | null> {
  await loadScopedHosts(row.businessScopeId || undefined);
  if (!row.businessScopeId || !row.targetIds?.length) {
    return null;
  }
  const selection =
    row.targetSelection?.businessScopeId === row.businessScopeId
      ? row.targetSelection
      : {
          businessScopeId: row.businessScopeId,
          hostIds: row.targetIds,
          groupIds: [],
          includeScope: false,
          manual: [],
          excludedIds: [],
        };
  try {
    return await resolveDeployTargets(selection);
  } catch {
    return null;
  }
}

function buildEditTaskFormValues(
  row: DeployTaskRow,
  nextSourceKind: 'template' | 'package',
  nextTemplate: DeployTemplateRow | null,
  nextPackage: DeployPackageRow | null,
): Partial<TaskFormValues> {
  const initialParams = buildInitialTaskTemplateParams(
    (row.templateParams as Record<string, unknown>) || {},
  );
  const nextSchema = resolveEditParameterSchema(nextTemplate, nextPackage);
  const nextSecretFields = buildTaskSecretFieldMap(
    nextSchema,
    nextPackage?.templateCode || nextTemplate?.templateCode,
  );
  for (const key of Object.keys(nextSecretFields)) {
    initialParams[key] = '';
  }
  return {
    name: row.name,
    sourceKind: nextSourceKind,
    templateId: nextTemplate?.id,
    packageId: nextSourceKind === 'package' ? nextPackage?.id : undefined,
    action: (row.action as TaskFormValues['action']) || 'install',
    targetType: row.targetType,
    businessScopeId: row.targetType === 'host' ? row.businessScopeId || undefined : undefined,
    targetIds: row.targetIds || [],
    executorType: row.executorType,
    templateParams: initialParams,
    remark: row.remark || '',
  };
}

function resolveInitialSelectorHostIds(
  editingTask: DeployTaskRow | null,
  selectedBusinessScopeId: number | undefined,
  prefillHostIds: number[],
): number[] | undefined {
  if (selectedBusinessScopeId && editingTask?.businessScopeId === selectedBusinessScopeId) {
    return editingTask.targetIds;
  }
  return prefillHostIds.length > 0 ? prefillHostIds : undefined;
}

function maybeRecordPendingMonitoringIntent(
  taskId: number,
  canCreateMonitoring: boolean,
  postDeployLinkage: PostDeployLinkageState,
  hostContext: HostDeployContext,
): void {
  if (
    !canCreateMonitoring ||
    !postDeployLinkage.enrollMonitoringEnabled ||
    hostContext.status !== 'ready' ||
    !hostContext.host?.ip
  ) {
    return;
  }
  writePendingMonitoringIntent({
    taskId,
    hostId: hostContext.host.id,
    hostIp: hostContext.host.ip,
    hostname: hostContext.host.hostname,
    businessScopeId: hostContext.businessScopeId || hostContext.host.businessScopeId || 0,
    port: postDeployLinkage.monitoringPort || 9100,
    metricsPath: postDeployLinkage.monitoringMetricsPath.trim() || '/metrics',
  });
}

async function resolvePostDeployServiceLink(args: {
  serviceLink: { serviceId: number; serviceInstanceId: number } | null;
  postDeployLinkage: PostDeployLinkageState;
  hostContext: HostDeployContext;
  canCreateService: boolean;
  selectedEnvironment: string | undefined;
  setServiceLink: (link: { serviceId: number; serviceInstanceId: number } | null) => void;
  t: TFunction;
}): Promise<
  | { ok: true; link: { serviceId: number; serviceInstanceId: number } | null }
  | { ok: false }
> {
  const { serviceLink, postDeployLinkage, hostContext, canCreateService, selectedEnvironment, t } =
    args;
  if (
    serviceLink ||
    !postDeployLinkage.linkServiceEnabled ||
    hostContext.status !== 'ready' ||
    !hostContext.host
  ) {
    return { ok: true, link: serviceLink };
  }

  if (postDeployLinkage.serviceMode === 'existing') {
    const matchedInst = postDeployLinkage.existingInstanceId
      ? hostContext.linkedInstances.find((inst) => inst.id === postDeployLinkage.existingInstanceId)
      : undefined;
    if (!matchedInst) {
      Message.warning(t('business.deploy.workbench.linkServiceSelectInstance'));
      return { ok: false };
    }
    return { ok: true, link: { serviceId: matchedInst.serviceId, serviceInstanceId: matchedInst.id } };
  }

  if (postDeployLinkage.serviceMode !== 'create' || !canCreateService) {
    return { ok: true, link: null };
  }
  if (!postDeployLinkage.applicationId) {
    Message.warning(t('business.deploy.workbench.linkServiceSelectApp'));
    return { ok: false };
  }
  if (!postDeployLinkage.newServiceName.trim()) {
    Message.warning(t('business.deploy.workbench.linkServiceNamePlaceholder'));
    return { ok: false };
  }
  const envCode = selectedEnvironment || hostContext.environment.value || '';
  const createdSvc = await createService({
    applicationId: postDeployLinkage.applicationId,
    code: buildSafeServiceCode(postDeployLinkage.newServiceName),
    name: postDeployLinkage.newServiceName.trim(),
    runtimeType: 'vm',
    status: 'active',
  });
  const createdInst = await createServiceInstance({
    serviceId: createdSvc.id,
    environment: envCode,
    targetType: 'vm',
    hostId: hostContext.host.id,
    status: 'active',
  });
  const createdLink = { serviceId: createdSvc.id, serviceInstanceId: createdInst.id };
  args.setServiceLink(createdLink);
  return { ok: true, link: createdLink };
}

async function createNewTaskDraft(args: {
  payload: DeployTaskPayload;
  serviceLink: { serviceId: number; serviceInstanceId: number } | null;
  postDeployLinkage: PostDeployLinkageState;
  hostContext: HostDeployContext;
  canCreateService: boolean;
  canCreateMonitoring: boolean;
  selectedEnvironment: string | undefined;
  setServiceLink: (link: { serviceId: number; serviceInstanceId: number } | null) => void;
  setLastUnknownPayload: (
    val: { payload: DeployTaskPayload; submittedAtMs: number } | null,
  ) => void;
  recoverUnknownDraft: (
    submittedPayload: DeployTaskPayload,
    submittedAtMs: number,
  ) => Promise<DeployTaskRow | null>;
  t: TFunction;
}): Promise<DeployTaskRow | null> {
  const linkResult = await resolvePostDeployServiceLink({
    serviceLink: args.serviceLink,
    postDeployLinkage: args.postDeployLinkage,
    hostContext: args.hostContext,
    canCreateService: args.canCreateService,
    selectedEnvironment: args.selectedEnvironment,
    setServiceLink: args.setServiceLink,
    t: args.t,
  });
  if (!linkResult.ok) return null;
  const createPayload: DeployTaskPayload = {
    ...args.payload,
    ...(linkResult.link
      ? {
          serviceId: linkResult.link.serviceId,
          serviceInstanceId: linkResult.link.serviceInstanceId,
        }
      : {}),
  };
  const submittedAtMs = Date.now();
  let saved: DeployTaskRow;
  try {
    saved = await createDeployTask(createPayload);
    Message.success(args.t('common.createSuccess'));
  } catch (err) {
    if (!isUnknownTransportError(err)) return null;
    args.setLastUnknownPayload({ payload: createPayload, submittedAtMs });
    const recovered = await args.recoverUnknownDraft(createPayload, submittedAtMs);
    if (!recovered) return null;
    saved = recovered;
    Message.success(args.t('business.deploy.workbench.draftRecovered'));
  }
  maybeRecordPendingMonitoringIntent(
    saved.id,
    args.canCreateMonitoring,
    args.postDeployLinkage,
    args.hostContext,
  );
  return saved;
}

async function updateExistingTaskDraft(
  activeDraft: DeployTaskRow,
  payload: DeployTaskPayload,
  sourceKind: 'template' | 'package',
  t: TFunction,
): Promise<DeployTaskRow> {
  const updatePayload: Partial<DeployTaskPayload> & { templateId?: number; packageId?: number } = {
    ...payload,
  };
  if (sourceKind === 'template') {
    updatePayload.packageId = undefined;
  } else {
    updatePayload.templateId = 0;
  }
  const saved = await updateDeployTask(activeDraft.id, updatePayload);
  clearPendingStartIntent(activeDraft.id);
  Message.success(t('common.updateSuccess'));
  return saved;
}

function syncCachedSelectedRows(
  prev: Record<number, DeployTaskRow>,
  rows: DeployTaskRow[],
  selectedRowKeys: Array<string | number>,
): Record<number, DeployTaskRow> {
  let changed = false;
  const next = { ...prev };
  for (const row of rows) {
    if (selectedRowKeys.includes(row.id) && next[row.id] !== row) {
      next[row.id] = row;
      changed = true;
    }
  }
  return changed ? next : prev;
}

function buildNextSelectedRowMap(
  prev: Record<number, DeployTaskRow>,
  rowKeys: Array<string | number>,
  selectedRows: DeployTaskRow[] | undefined,
): Record<number, DeployTaskRow> {
  const keySet = new Set(rowKeys.map(Number));
  const next: Record<number, DeployTaskRow> = {};
  for (const [key, row] of Object.entries(prev)) {
    const numKey = Number(key);
    if (keySet.has(numKey)) next[numKey] = row;
  }
  for (const row of selectedRows || []) {
    if (row) next[row.id] = row;
  }
  return next;
}

function DeployTaskFilterBanners({
  commandFeedback,
  scopeOptionsError,
  queryBusinessScopeId,
  queryCreatedFrom,
  queryCreatedTo,
  onRetryScopeOptions,
}: Readonly<{
  commandFeedback: 'conflict' | 'partial' | null;
  scopeOptionsError: boolean;
  queryBusinessScopeId: number | undefined;
  queryCreatedFrom: string | undefined;
  queryCreatedTo: string | undefined;
  onRetryScopeOptions: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {commandFeedback ? (
        <Alert
          type="warning"
          role="status"
          content={t(
            commandFeedback === 'conflict'
              ? 'business.deploy.task.commandConflict'
              : 'business.deploy.task.commandPartialFailure',
          )}
        />
      ) : null}
      {scopeOptionsError ? (
        <Alert
          type="error"
          content={t('business.deploy.task.scopeOptionsFailed')}
          action={
            <Button size="small" onClick={onRetryScopeOptions}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : null}
      {queryBusinessScopeId ? (
        <Alert
          type="info"
          content={t('business.dashboard.scopeFilter', { id: queryBusinessScopeId })}
        />
      ) : null}
      {queryCreatedFrom || queryCreatedTo ? (
        <Alert
          type="info"
          content={t('business.dashboard.timeFilter', {
            from: formatDateTime(queryCreatedFrom),
            to: formatDateTime(queryCreatedTo),
          })}
        />
      ) : null}
    </>
  );
}

function DeployTaskBatchBar({
  selectedCount,
  batchCancelDisabled,
  submitting,
  canCreate,
  canExport,
  canCancel,
  onClear,
  onExport,
  onOpenCreate,
  onBatchCancel,
}: Readonly<{
  selectedCount: number;
  batchCancelDisabled: boolean;
  submitting: boolean;
  canCreate: boolean;
  canExport: boolean;
  canCancel: boolean;
  onClear: () => void;
  onExport: () => void;
  onOpenCreate: () => void;
  onBatchCancel: () => Promise<void>;
}>) {
  const { t } = useTranslation();
  return (
    <TableBatchActionBar
      selectedCount={selectedCount}
      selectedText={t('common.selectedCount', { count: selectedCount })}
      clearText={t('common.clearSelection')}
      clearSuccessText={t('common.clearSelectionSuccess')}
      onClear={onClear}
      prefixActions={
        canCreate || canExport ? (
          <ListHeaderActions
            utility={
              canExport ? (
                <Button icon={<IconDownload />} onClick={onExport}>
                  {t('common.export')}
                </Button>
              ) : undefined
            }
            primary={
              canCreate ? (
                <Button type="primary" icon={<IconPlus />} onClick={onOpenCreate}>
                  {t('common.add')}
                </Button>
              ) : undefined
            }
          />
        ) : undefined
      }
      actions={
        canCancel ? (
          <Popconfirm
            title={t('business.deploy.task.cancelConfirm')}
            onOk={onBatchCancel}
            disabled={batchCancelDisabled}
          >
            <Button
              status="danger"
              icon={<IconClose />}
              disabled={batchCancelDisabled}
              loading={submitting}
            >
              {t('business.deploy.task.cancel')}
            </Button>
          </Popconfirm>
        ) : undefined
      }
    />
  );
}

function DeployTaskTableCard({
  data,
  loading,
  columns,
  selectedRowKeys,
  page,
  pageSize,
  total,
  onSelectionChange,
  onPageChange,
}: Readonly<{
  data: DeployTaskRow[];
  loading: boolean;
  columns: ColumnProps<DeployTaskRow>[];
  selectedRowKeys: Array<string | number>;
  page: number;
  pageSize: number;
  total: number;
  onSelectionChange: (rowKeys: Array<string | number>, selectedRows: DeployTaskRow[]) => void;
  onPageChange: (nextPage: number, nextPageSize?: number) => void;
}>) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel system-list__table-card">
      {data.length === 0 ? (
        <PageEmpty description={t('business.deploy.task.empty')} />
      ) : (
        <AppTable
          rowKey="id"
          className="system-list__table"
          loading={loading}
          columns={columns}
          data={data}
          rowSelection={{
            type: 'checkbox',
            selectedRowKeys,
            checkCrossPage: true,
            preserveSelectedRowKeys: true,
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
      )}
    </Card>
  );
}

export default function DeployTaskList() {
  const { t } = useTranslation();
  const { hasPerm, isAdmin } = usePermission();
  const navigate = useNavigate();
  const governanceRail = useGovernanceRail();
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm<TaskFormValues>();
  const [startForm] = Form.useForm<StartDeployTaskPayload>();
  const [data, setData] = useState<DeployTaskRow[]>([]);
  const [packages, setPackages] = useState<DeployPackageRow[]>([]);
  const [templates, setTemplates] = useState<DeployTemplateRow[]>([]);
  const [hosts, setHosts] = useState<HostRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [scopeOptions, setScopeOptions] = useState<BizScopeOptionItem[]>([]);
  const [scopeOptionsError, setScopeOptionsError] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const routeKeyword = searchParams.get('keyword')?.slice(0, 128) ?? '';
  const routeStatus = searchParams.get('status')?.slice(0, 32) ?? '';
  const [queryKeyword, setQueryKeyword] = useState(routeKeyword);
  const [queryStatus, setQueryStatus] = useState(routeStatus);
  const scopeFilterValue = Number(searchParams.get('businessScopeId'));
  const queryBusinessScopeId = Number.isSafeInteger(scopeFilterValue) && scopeFilterValue > 0 ? scopeFilterValue : undefined;
  const queryCreatedFrom = searchParams.get('createdFrom') || undefined;
  const queryCreatedTo = searchParams.get('createdTo') || undefined;
  const linkedServiceFilterValue = Number(searchParams.get('linkedServiceId'));
  const queryLinkedServiceId =
    Number.isSafeInteger(linkedServiceFilterValue) && linkedServiceFilterValue > 0
      ? linkedServiceFilterValue
      : undefined;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [visible, setVisible] = useState(false);
  const [formStep, setFormStep] = useState(0);
  const [targetResolution, setTargetResolution] = useState<DeployTargetResolution | null>(null);
  const [editingTask, setEditingTask] = useState<DeployTaskRow | null>(null);
  const [persistedTask, setPersistedTask] = useState<DeployTaskRow | null>(null);
  const [hostContext, setHostContext] = useState<HostDeployContext>(IDLE_HOST_CONTEXT);
  const [selectedEnvironment, setSelectedEnvironment] = useState<string | undefined>();
  const [originHostId, setOriginHostId] = useState<number | undefined>();
  const [saveUnknownState, setSaveUnknownState] = useState<SaveUnknownState | null>(null);
  const [lastUnknownPayload, setLastUnknownPayload] = useState<{ payload: DeployTaskPayload; submittedAtMs: number } | null>(null);
  const [commandFeedback, setCommandFeedback] = useState<'conflict' | 'partial' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [startVisible, setStartVisible] = useState(false);
  const [previewRequest, setPreviewRequest] = useState<{taskId: number; payload: StartDeployTaskPayload} | null>(null);
  const [startSubmitting, setStartSubmitting] = useState(false);
  const [startingTask, setStartingTask] = useState<DeployTaskRow | null>(null);
  const [credentials, setCredentials] = useState<DeployCredentialRow[]>([]);
  const [targetType, setTargetType] = useState<'host' | 'group'>('host');
  const [taskAction, setTaskAction] = useState<DeployAction>('install');
  const [sourceKind, setSourceKind] = useState<'template' | 'package'>('template');
  const [selectedBusinessScopeId, setSelectedBusinessScopeId] = useState<number | undefined>();
  const [selectedPackage, setSelectedPackage] = useState<DeployPackageRow | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<DeployTemplateRow | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [selectedRowMap, setSelectedRowMap] = useState<Record<number, DeployTaskRow>>({});
  const [serviceLink, setServiceLink] = useState<{ serviceId: number; serviceInstanceId: number } | null>(null);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [postDeployLinkage, setPostDeployLinkage] = useState<PostDeployLinkageState>(DEFAULT_POST_DEPLOY_LINKAGE);
  const [prefillHostIds, setPrefillHostIds] = useState<number[]>([]);

  useEffect(() => {
    let current = true;
    queueMicrotask(() => {
      if (!current) return;
      setQueryKeyword(routeKeyword);
      setQueryStatus(routeStatus);
      setSelectedRowKeys([]);
      setSelectedRowMap({});
      setPage(1);
    });
    return () => { current = false; };
  }, [routeKeyword, routeStatus, queryBusinessScopeId, queryCreatedFrom, queryCreatedTo, queryLinkedServiceId]);

  const canCreate = hasPerm('business:deploy:task:create');
  const canLinkService = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canCreateService = hasPerm('business:service:create');
  const canCreateMonitoring = hasPerm('business:observability:metric_source:create');
  const canExport = hasPerm('business:deploy:task:export');
  const canDetail = hasPerm('business:deploy:task:detail');
  const canUpdate = hasPerm('business:deploy:task:update');
  const canDelete = hasPerm('business:deploy:task:delete');
  const canStart = hasPerm('business:deploy:task:start');
  const canCancel = hasPerm('business:deploy:task:cancel');
  const canListCredentials = hasPerm('business:deploy:credential:list');
  const canViewCmdbHosts = hasPerm('business:cmdb:host:view');
  const canViewBizScope = hasPerm('business:bizscope:list') || hasPerm('business:bizscope:view');
  const canViewBizScopeEnv = hasPerm('business:bizscope:environment:view');
  const canViewServiceInstances = hasPerm('business:service:list') || hasPerm('business:service:view');

  const packageMap = useMemo(
    () => new Map(packages.map((item) => [item.id, item])),
    [packages],
  );

  const resolveTemplatePackage = useCallback(
    (template?: DeployTemplateRow | null) => {
      if (!template) {
        return null;
      }
      const packageId = template.packageId || template.steps?.[0]?.packageId;
      return packageId ? packageMap.get(packageId) || null : null;
    },
    [packageMap],
  );

  const selectedRuntimePackage = sourceKind === 'template'
    ? resolveTemplatePackage(selectedTemplate)
    : selectedPackage;

  const targetReady = targetType === 'host' && Boolean(
    targetResolution &&
    selectedBusinessScopeId &&
    targetResolution.selection?.businessScopeId === selectedBusinessScopeId &&
    targetResolution.unavailableCount === 0 &&
    targetResolution.ineligibleCount === 0 &&
    targetResolution.hosts.length > 0,
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getDeployTaskList({
        page,
        pageSize,
        keyword: queryKeyword,
        status: queryStatus,
        businessScopeId: queryBusinessScopeId,
        serviceId: queryLinkedServiceId,
        createdFrom: queryCreatedFrom,
        createdTo: queryCreatedTo,
      });
      setData(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err);
      Message.error(t('common.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, queryBusinessScopeId, queryCreatedFrom, queryCreatedTo, queryKeyword, queryLinkedServiceId, queryStatus, t]);

  const refreshDataSilently = useCallback(async () => {
    try {
      const result = await getDeployTaskList({
        page,
        pageSize,
        keyword: queryKeyword,
        status: queryStatus,
        businessScopeId: queryBusinessScopeId,
        serviceId: queryLinkedServiceId,
        createdFrom: queryCreatedFrom,
        createdTo: queryCreatedTo,
      });
      setData(result.items);
      setTotal(result.total);
      setError(null);
    } catch {
      // Keep the current table state stable during background polling.
    }
  }, [page, pageSize, queryBusinessScopeId, queryCreatedFrom, queryCreatedTo, queryKeyword, queryLinkedServiceId, queryStatus]);

  const loadScopeOptions = useCallback(async () => {
    try {
      const items = await getBizScopeOptions();
      setScopeOptions(items);
      setScopeOptionsError(false);
      return items;
    } catch {
      // Keep the form usable: the retry action re-reads only the scope list.
      setScopeOptionsError(true);
      return [] as BizScopeOptionItem[];
    }
  }, []);

  const loadOptions = useCallback(async () => {
    const [packageResp, templateResp, groupResp, scopes] = await Promise.all([
      getDeployPackageList({ page: 1, pageSize: 100, status: 'enabled' }).catch(() => ({ items: [] as DeployPackageRow[], total: 0, page: 1, pageSize: 100 })),
      getDeployTemplateList({ page: 1, pageSize: 100, status: 'enabled' }).catch(() => ({ items: [] as DeployTemplateRow[], total: 0, page: 1, pageSize: 100 })),
      getGroupList().catch(() => [] as GroupRow[]),
      loadScopeOptions(),
    ]);
    setPackages(packageResp.items);
    setTemplates(templateResp.items);
    setGroups(flattenGroups(groupResp));
    return {
      packages: packageResp.items,
      templates: templateResp.items,
      scopes,
    };
  }, [loadScopeOptions]);

  const loadScopedHosts = useCallback(async (businessScopeId?: number) => {
    if (!businessScopeId || !canViewCmdbHosts) {
      setHosts([]);
      return;
    }
    try {
      const hostResp = await getHostList({
        page: 1,
        pageSize: 100,
        businessScopeId,
      });
      setHosts(hostResp.items.filter((item) => item.status === 'assigned' || item.status === 'online'));
    } catch {
      setHosts([]);
    }
  }, [canViewCmdbHosts]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const hasActiveTasks = useMemo(
    () => data.some((item) => ['pending', 'running', 'pause_requested', 'cancel_requested'].includes(item.status)),
    [data],
  );

  useVisibilityPolling(refreshDataSilently, {
    enabled: hasActiveTasks,
    intervalMs: 5000,
  });

  // Keep cached snapshots of selected rows fresh across pagination so batch cancel works cross-page.
  useEffect(() => {
    if (data.length === 0) return;
    queueMicrotask(() => {
      setSelectedRowMap((prev) => syncCachedSelectedRows(prev, data, selectedRowKeys));
    });
  }, [data, selectedRowKeys]);

  const heroStats = useMemo(
    () => [
      { key: 'total', label: t('business.deploy.task.hero.total'), value: total, hint: t('business.deploy.task.hero.totalHint') },
      {
        key: 'running',
        label: t('business.deploy.task.status.running'),
        value: data.filter((item) => item.status === 'running').length,
        hint: t('business.deploy.task.hero.runningHint'),
      },
      {
        key: 'success',
        label: t('business.deploy.task.status.success'),
        value: data.filter((item) => item.status === 'success').length,
        hint: t('business.deploy.task.hero.successHint'),
      },
    ],
    [data, t, total],
  );

  const governanceSummaryItems = useMemo(
    () => [
      {
        label: t('business.deploy.task.hero.pending'),
        value: data.filter((item) => item.status === 'pending').length,
        description: t('business.deploy.task.hero.pendingHint'),
      },
      {
        label: t('business.deploy.task.hero.failedOrCanceled'),
        value: data.filter((item) => item.status === 'failed' || item.status === 'canceled').length,
        description: t('business.deploy.task.hero.failedOrCanceledHint'),
      },
      {
        label: t('business.deploy.task.hero.targetBreakdown'),
        value: `${data.filter((item) => item.targetType === 'host').length} / ${data.filter((item) => item.targetType === 'group').length}`,
        description: t('business.deploy.task.hero.targetBreakdownHint'),
      },
      {
        label: t('business.deploy.task.hero.executorBreakdown'),
        value: `${data.filter((item) => item.executorType === 'manual').length} / ${data.filter((item) => item.executorType === 'simulated').length} / ${data.filter((item) => item.executorType === 'ssh').length}`,
        description: t('business.deploy.task.hero.executorBreakdownHint'),
      },
    ],
    [data, t],
  );

  const targetOptions = useMemo(
    () =>
      targetType === 'host'
        ? hosts.map((item) => {
            const statusKey = `business.cmdb.host.status.${item.status}`;
            return {
              id: item.id,
              label: `${item.hostname} ${item.ip} · ${t(statusKey)}`,
            };
          })
        : groups.map((item) => ({ id: item.id, label: item.name })),
    [groups, hosts, t, targetType],
  );

  const resolvedTargetLabels = targetResolution?.hosts.map((host) => `${host.hostname} (${host.ip})`) ?? [];
  const selectedTargetIds = (form.getFieldValue('targetIds') as number[] | undefined) ?? [];
  const targetSummary = resolvedTargetLabels.length > 0
    ? resolvedTargetLabels.join(', ')
    : targetOptions.filter((option) => selectedTargetIds.includes(option.id)).map((option) => option.label).join(', ');

  const selectedRuntimeIsNginxTemplate =
    selectedRuntimePackage?.executionMode === 'fixed' &&
    selectedRuntimePackage?.templateCode === 'nginx_systemd';
  const selectedRuntimeTemplateEntry = useMemo(
    () => getDeployFixedTemplateCatalogEntry(selectedRuntimePackage?.templateCode),
    [selectedRuntimePackage?.templateCode],
  );

  const runtimeParameterSchema = useMemo(() => {
    if (sourceKind === 'template' && selectedTemplate?.parameterSchema) {
      return selectedTemplate.parameterSchema as Record<string, unknown>;
    }
    if (selectedRuntimeTemplateEntry) {
      return buildDeployTemplateDefaultParameters(selectedRuntimeTemplateEntry.code);
    }
    return {};
  }, [selectedRuntimeTemplateEntry, selectedTemplate, sourceKind]);

  const runtimeSecretFieldMap = useMemo(
    () => buildTaskSecretFieldMap(runtimeParameterSchema, selectedRuntimePackage?.templateCode),
    [runtimeParameterSchema, selectedRuntimePackage?.templateCode],
  );

  const clearTaskEditIntent = useCallback(() => {
    setSearchParams((prev) => {
      if (!prev.has('editId')) return prev;
      const nextParams = new URLSearchParams(prev);
      nextParams.delete('editId');
      return nextParams;
    }, { replace: true });
  }, [setSearchParams]);

  const clearCreateIntent = useCallback(() => {
    const keys = ['createFor', 'serviceId', 'serviceInstanceId', 'hostId', 'serviceName'];
    setSearchParams((prev) => {
      if (!keys.some((key) => prev.has(key))) return prev;
      const nextParams = new URLSearchParams(prev);
      for (const key of keys) {
        nextParams.delete(key);
      }
      return nextParams;
    }, { replace: true });
  }, [setSearchParams]);

  const syncWorkbenchParams = useCallback((taskId?: number, stepName?: string, hostIdParam?: number) => {
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev);
      if (taskId && taskId > 0) {
        nextParams.set('workbenchTaskId', String(taskId));
        nextParams.delete('editId');
      } else {
        nextParams.delete('workbenchTaskId');
      }
      if (stepName) {
        nextParams.set('workbenchStep', stepName);
      } else {
        nextParams.delete('workbenchStep');
      }
      if (hostIdParam && hostIdParam > 0) {
        nextParams.set('originHostId', String(hostIdParam));
      } else {
        nextParams.delete('originHostId');
      }
      if (nextParams.toString() === prev.toString()) {
        return prev;
      }
      return nextParams;
    }, { replace: true });
  }, [setSearchParams]);

  const loadCredentialsForWorkbench = useCallback(async () => {
    if (!canListCredentials) {
      setCredentials([]);
      return;
    }
    try {
      setCredentials(await getDeployCredentialList());
    } catch {
      setCredentials([]);
    }
  }, [canListCredentials]);

  const closeTaskModal = useCallback(() => {
    setTargetResolution(null);
    setFormStep(0);
    setVisible(false);
    setEditingTask(null);
    setPersistedTask(null);
    setHostContext(IDLE_HOST_CONTEXT);
    setSelectedEnvironment(undefined);
    setOriginHostId(undefined);
    setSaveUnknownState(null);
    setLastUnknownPayload(null);
    setSelectedBusinessScopeId(undefined);
    setSelectedPackage(null);
    setSelectedTemplate(null);
    setHosts([]);
    setServiceLink(null);
    setApplications([]);
    setPostDeployLinkage(DEFAULT_POST_DEPLOY_LINKAGE);
    setPrefillHostIds([]);
    form.resetFields();
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev);
      nextParams.delete('editId');
      nextParams.delete('workbenchTaskId');
      nextParams.delete('workbenchStep');
      nextParams.delete('originHostId');
      return nextParams.toString() === prev.toString() ? prev : nextParams;
    }, { replace: true });
  }, [form, setSearchParams]);

  const openCreate = async (initialHostContext: HostDeployContext = IDLE_HOST_CONTEXT) => {
    setTargetResolution(null);
    setFormStep(0);
    setServiceLink(null);
    setApplications([]);
    setPostDeployLinkage(DEFAULT_POST_DEPLOY_LINKAGE);
    setPrefillHostIds([]);
    setEditingTask(null);
    setPersistedTask(null);
    setHostContext(initialHostContext);
    setSelectedEnvironment(undefined);
    setOriginHostId(initialHostContext.hostId);
    setSaveUnknownState(null);
    setLastUnknownPayload(null);
    setTargetType('host');
    setTaskAction('install');
    setSourceKind('template');
    setSelectedBusinessScopeId(undefined);
    setSelectedPackage(null);
    setSelectedTemplate(null);
    setHosts([]);
    form.resetFields();
    const options = await loadOptions();
    const defaultTemplate = options.templates[0] || null;
    const nextPackage = defaultTemplate
      ? options.packages.find((item) => item.id === (defaultTemplate.packageId || defaultTemplate.steps?.[0]?.packageId)) || null
      : null;
    setSelectedTemplate(defaultTemplate);
    setSelectedPackage(null);
    form.setFieldsValue({
      sourceKind: defaultTemplate ? 'template' : 'package',
      templateId: defaultTemplate?.id,
      targetType: 'host',
      executorType: getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode) ? 'ssh' : 'manual',
      action: defaultTemplate?.defaultAction || 'install',
      templateParams: buildInitialTaskTemplateParams(defaultTemplate?.parameterSchema || {}),
      targetIds: [],
    });
    setSourceKind(defaultTemplate ? 'template' : 'package');
    setTaskAction((defaultTemplate?.defaultAction as TaskFormValues['action']) || 'install');
    setVisible(true);
    return options;
  };

  const openEdit = useCallback(async (row: DeployTaskRow, isCurrent: () => boolean = () => true, initialStep = 0) => {
    setTargetResolution(null);
    setFormStep(initialStep);
    setEditingTask(row);
    setPersistedTask(row);
    setHostContext(IDLE_HOST_CONTEXT);
    setSelectedEnvironment(undefined);
    setSaveUnknownState(null);
    setLastUnknownPayload(null);
    setTargetType(row.targetType || 'host');
    setTaskAction((row.action as TaskFormValues['action']) || 'install');
    const nextSourceKind = row.templateId ? 'template' : 'package';
    setSourceKind(nextSourceKind);
    form.resetFields();
    const options = await loadOptions();
    if (!isCurrent()) return;
    const nextTemplate = row.templateId
      ? options.templates.find((item) => item.id === row.templateId) || null
      : null;
    const nextPackage = row.packageId
      ? options.packages.find((item) => item.id === row.packageId) || null
      : null;
    setSelectedTemplate(nextTemplate);
    setSelectedPackage(nextSourceKind === 'package' ? nextPackage : null);
    setSelectedBusinessScopeId(row.targetType === 'host' ? row.businessScopeId || undefined : undefined);
    if (row.targetType === 'host') {
      const resolved = await resolveEditTargetsIfNeeded(row, loadScopedHosts);
      if (resolved && isCurrent()) {
        setTargetResolution(resolved);
      }
    } else {
      setHosts([]);
    }
    if (!isCurrent()) return;
    form.setFieldsValue(buildEditTaskFormValues(row, nextSourceKind, nextTemplate, nextPackage));
    if (initialStep === 1 && row.executorType === 'ssh') {
      await loadCredentialsForWorkbench();
    }
    if (!isCurrent()) return;
    setVisible(true);
  }, [form, loadCredentialsForWorkbench, loadOptions, loadScopedHosts]);

  const markWorkbenchResumeHandled = useDeployTaskRouteIntents({
    searchParams,
    setSearchParams,
    navigate,
    form,
    t,
    canCreate,
    canUpdate,
    canDetail,
    canStart,
    canCreateService,
    canViewBizScope,
    canViewBizScopeEnv,
    canViewServiceInstances,
    templates,
    packages,
    openCreate,
    openEdit,
    clearTaskEditIntent,
    clearCreateIntent,
    syncWorkbenchParams,
    loadScopedHosts,
    setVisible,
    setHostContext,
    setServiceLink,
    setPrefillHostIds,
    setOriginHostId,
    setSelectedBusinessScopeId,
    setTargetResolution,
    setSelectedEnvironment,
    setPostDeployLinkage,
    setApplications,
    setSourceKind,
    setTaskAction,
    setSelectedTemplate,
    setSelectedPackage,
  });

  const buildTaskPayloadFromForm = async (): Promise<DeployTaskPayload | null> => {
    const values = await form.validate();
    return buildTaskPayloadFromValidatedValues({
      values,
      targetType,
      selectedBusinessScopeId,
      hostContext,
      targetResolution,
      activeDraft: persistedTask || editingTask,
      runtimeParameterSchema,
      runtimeSecretFieldMap,
      t,
    });
  };

  const recoverUnknownDraft = async (
    submittedPayload: DeployTaskPayload,
    submittedAtMs: number,
  ): Promise<DeployTaskRow | null> => {
    try {
      const lookup = await getDeployTaskList({
        keyword: submittedPayload.name,
        status: 'draft',
        businessScopeId: submittedPayload.businessScopeId,
        page: 1,
        pageSize: 10,
      });
      const matched = findMatchingDraftAfterUnknownSave(lookup.items, submittedPayload, submittedAtMs - 15_000);
      if (matched) {
        setPersistedTask(matched);
        setEditingTask(matched);
        setSaveUnknownState(null);
        setLastUnknownPayload(null);
        return matched;
      }
      const sameNameCount = lookup.items.filter(
        (item) => item.status === 'draft' && item.name === submittedPayload.name,
      ).length;
      setSaveUnknownState({
        taskName: submittedPayload.name,
        checking: false,
        ambiguous: sameNameCount > 1,
      });
      return null;
    } catch {
      setSaveUnknownState({
        taskName: submittedPayload.name,
        checking: false,
        ambiguous: false,
      });
      return null;
    }
  };

  const persistDraft = async (enterConfirmAfterSave: boolean) => {
    let payload: DeployTaskPayload | null;
    try {
      payload = await buildTaskPayloadFromForm();
    } catch {
      return;
    }
    if (!payload) return;
    const activeDraft = persistedTask || editingTask;
    if (activeDraft && !canUpdate) {
      Message.warning(t('business.deploy.task.forbidden'));
      return;
    }
    setSubmitting(true);
    try {
      const saved = activeDraft
        ? await updateExistingTaskDraft(activeDraft, payload, sourceKind, t)
        : await createNewTaskDraft({
            payload,
            serviceLink,
            postDeployLinkage,
            hostContext,
            canCreateService,
            canCreateMonitoring,
            selectedEnvironment,
            setServiceLink,
            setLastUnknownPayload,
            recoverUnknownDraft,
            t,
          });
      if (!saved) return;

      setPersistedTask(saved);
      setEditingTask(saved);
      setSaveUnknownState(null);
      setLastUnknownPayload(null);
      void refreshDataSilently();

      if (!enterConfirmAfterSave) {
        closeTaskModal();
        await loadData();
        return;
      }
      if (saved.executorType === 'ssh') {
        await loadCredentialsForWorkbench();
      }
      setFormStep(1);
      markWorkbenchResumeHandled(`${saved.id}:confirm`);
      syncWorkbenchParams(saved.id, 'confirm', originHostId);
    } catch {
      // Request interceptor surfaces definitive API error messages.
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecheckUnknownDraft = async () => {
    const submitted = lastUnknownPayload;
    if (!submitted) return;
    setSaveUnknownState((prev) => (prev ? { ...prev, checking: true } : prev));
    const recovered = await recoverUnknownDraft(submitted.payload, submitted.submittedAtMs);
    if (!recovered) return;
    maybeRecordPendingMonitoringIntent(
      recovered.id,
      canCreateMonitoring,
      postDeployLinkage,
      hostContext,
    );
    Message.success(t('business.deploy.workbench.draftRecovered'));
    if (recovered.executorType === 'ssh') {
      await loadCredentialsForWorkbench();
    }
    setFormStep(1);
    markWorkbenchResumeHandled(`${recovered.id}:confirm`);
    syncWorkbenchParams(recovered.id, 'confirm', originHostId);
  };

  const handleOpenTaskHistory = () => {
    const taskName = saveUnknownState?.taskName || '';
    closeTaskModal();
    if (taskName) {
      setQueryKeyword(taskName);
      setPage(1);
    }
    void loadData();
  };

  const handleExecutionStarted = async (startedTask: DeployTaskRow) => {
    const targetHostId =
      originHostId ||
      (startedTask.targetType === 'host' && startedTask.targetIds?.length === 1
        ? startedTask.targetIds[0]
        : undefined);
    Message.success(t('business.deploy.task.startSuccess'));
    closeTaskModal();
    if (canDetail) {
      const nextParams = new URLSearchParams({ accepted: '1' });
      if (targetHostId && targetHostId > 0) {
        nextParams.set('originHostId', String(targetHostId));
      }
      navigate(`/business/deploy/task/${startedTask.id}?${nextParams.toString()}`);
      return;
    }
    await loadData();
  };

  const handleStart = (row: DeployTaskRow, payload: StartDeployTaskPayload = {}) => {
    setPreviewRequest({ taskId: row.id, payload });
  };

  const openStart = (row: DeployTaskRow) => {
    if (!canStart || row.executorType === 'agent') return;
    if (row.executorType !== 'ssh') {
      handleStart(row);
      return;
    }
    setStartingTask(row);
    startForm.resetFields();
    setStartVisible(true);
    if (canListCredentials) {
      void getDeployCredentialList()
        .then(setCredentials)
        .catch(() => setCredentials([]));
    } else {
      setCredentials([]);
    }
  };

  const submitStart = async () => {
    if (!startingTask) {
      return;
    }
    const values = await startForm.validate();
    const trimmedFingerprint = String(values.hostFingerprint || '').trim();
    const normalizedPayload: StartDeployTaskPayload = trimmedFingerprint
      ? { ...values, hostFingerprint: trimmedFingerprint }
      : { credentialRefId: values.credentialRefId, timeoutSeconds: values.timeoutSeconds, autoPinHostKey: true };
    setStartSubmitting(true);
    try {
      handleStart(startingTask, normalizedPayload);
      setStartVisible(false);
      setStartingTask(null);
      startForm.resetFields();
    } finally {
      setStartSubmitting(false);
    }
  };

  const handleCancel = async (task: DeployTaskRow) => {
    setSubmitting(true);
    setCommandFeedback(null);
    try {
      await cancelDeployTask(task.id, task.stateVersion);
      Message.success(t('business.deploy.task.cancelSuccess'));
    } catch (error) {
      if (!isDeployTaskCommandConflict(error)) throw error;
      setCommandFeedback('conflict');
    } finally {
      try { await loadData(); } finally { setSubmitting(false); }
    }
  };

  const handleDelete = async (id: number) => {
    await deleteDeployTask(id);
    Message.success(t('common.deleteSuccess'));
    setSelectedRowKeys((current) => current.filter((rowKey) => Number(rowKey) !== id));
    await loadData();
  };

  const selectedCancelableTasks = useMemo(() => {
    const byId = new Map<number, DeployTaskRow>();
    Object.values(selectedRowMap).forEach((row) => byId.set(row.id, row));
    data.forEach((row) => byId.set(row.id, row));
    return selectedRowKeys
      .map((key) => byId.get(Number(key)))
      .filter((item): item is DeployTaskRow => Boolean(item && ['pending', 'running'].includes(item.status)));
  }, [data, selectedRowKeys, selectedRowMap]);

  const handleBatchCancel = async () => {
    if (selectedCancelableTasks.length === 0) {
      return;
    }
    setSubmitting(true);
    try {
      const candidates = selectedCancelableTasks;
      setCommandFeedback(null);
      const results = await Promise.allSettled(candidates.map((item) => cancelDeployTask(item.id, item.stateVersion)));
      const succeeded = candidates.filter((_, index) => results[index].status === 'fulfilled').map((item) => item.id);
      setSelectedRowKeys((current) => current.filter((key) => !succeeded.includes(Number(key))));
      setSelectedRowMap((current) => {
        const next = { ...current };
        for (const id of succeeded) delete next[id];
        return next;
      });
      if (results.some((result) => result.status === 'rejected')) {
        setCommandFeedback('partial');
      } else if (candidates.length > 0) {
        Message.success(t('business.deploy.task.cancelSuccess'));
      }
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const openDetail = (id: number) => {
    navigate(`/business/deploy/task/${id}`);
  };

  const columns = buildTaskColumns({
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
  });

  const batchCancelDisabled = useMemo(
    () => selectedCancelableTasks.length === 0 || submitting,
    [selectedCancelableTasks.length, submitting],
  );

  return (
    <PageContainer>
      <AsyncContentState
        loading={loading && data.length === 0}
        error={data.length === 0 ? error : null}
        empty={false}
        emptyText=""
        failedText={t('common.loadFailedDesc')}
        onRetry={loadData}
      >
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          icon={<IconTool />}
          title={t('operations.deploy.task.menu')}
          description={t('business.deploy.task.hero.title')}
          metrics={heroStats.map((item) => ({ key: item.key, label: item.label, value: item.value }))}
          action={
            <GovernanceRailToggleButton
              expanded={governanceRail.expanded}
              onToggle={governanceRail.toggle}
            >
              {t('business.deploy.task.hero.summaryTitle')}
            </GovernanceRailToggleButton>
          }
        />
        <DeployTaskFilterBanners
          commandFeedback={commandFeedback}
          scopeOptionsError={scopeOptionsError}
          queryBusinessScopeId={queryBusinessScopeId}
          queryCreatedFrom={queryCreatedFrom}
          queryCreatedTo={queryCreatedTo}
          onRetryScopeOptions={() => {
            void loadScopeOptions();
          }}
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
              placeholder={t('business.deploy.task.status')}
              allowClear
            >
              {DEPLOY_TASK_FILTER_STATUSES.map((item) => (
                <Select.Option key={item} value={item}>{t(`business.dashboard.status.${item}`)}</Select.Option>
              ))}
            </Select>
          }
          hasActiveFilters={Boolean(queryKeyword || queryStatus || queryBusinessScopeId || queryCreatedFrom || queryCreatedTo)}
          onClearAll={() => {
            setQueryKeyword('');
            setQueryStatus('');
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('businessScopeId');
            nextParams.delete('keyword');
            nextParams.delete('status');
            nextParams.delete('createdFrom');
            nextParams.delete('createdTo');
            setSearchParams(nextParams, { replace: true });
            setSelectedRowKeys([]);
            setPage(1);
          }}
        />
        <DeployTaskBatchBar
          selectedCount={selectedRowKeys.length}
          batchCancelDisabled={batchCancelDisabled}
          submitting={submitting}
          canCreate={canCreate}
          canExport={canExport}
          canCancel={canCancel}
          onClear={() => setSelectedRowKeys([])}
          onExport={() => {
            void exportDeployTasks({
              keyword: queryKeyword,
              status: queryStatus,
              businessScopeId: queryBusinessScopeId,
            });
          }}
          onOpenCreate={() => {
            void openCreate();
          }}
          onBatchCancel={handleBatchCancel}
        />
        <DeployTaskTableCard
          data={data}
          loading={loading}
          columns={columns}
          selectedRowKeys={selectedRowKeys}
          page={page}
          pageSize={pageSize}
          total={total}
          onSelectionChange={(rowKeys, selectedRows) => {
            setSelectedRowKeys(rowKeys);
            setSelectedRowMap((prev) => buildNextSelectedRowMap(prev, rowKeys, selectedRows));
          }}
          onPageChange={(nextPage, nextPageSize) => {
            setPage(nextPage || 1);
            if (nextPageSize && nextPageSize !== pageSize) {
              setPageSize(nextPageSize);
              setPage(1);
            }
          }}
        />
      </Space>
      <GovernanceInsightDrawer
        title={t('business.deploy.task.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.deploy.task.hero.sideLead')}
        noteDescription={t('business.deploy.task.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <DeployTaskWorkbenchModal
        t={t}
        visible={visible}
        editingTask={editingTask}
        persistedTask={persistedTask}
        form={form}
        onClose={closeTaskModal}
        onSaveDraftOnly={() => persistDraft(false)}
        onSaveAndConfirm={() => persistDraft(true)}
        onExecutionStarted={handleExecutionStarted}
        onBackToConfigure={() => {
          setFormStep(0);
          if (persistedTask) {
            markWorkbenchResumeHandled(`${persistedTask.id}:configure`);
            syncWorkbenchParams(persistedTask.id, 'configure', originHostId);
          }
        }}
        submitting={submitting}
        canStart={canStart}
        canUpdate={canUpdate}
        canListCredentials={canListCredentials}
        canViewCredentials={canListCredentials}
        credentials={credentialsForTask(credentials, persistedTask?.businessScopeId ?? selectedBusinessScopeId, isAdmin)}
        sourceKind={sourceKind}
        setSourceKind={setSourceKind}
        setSelectedTemplate={setSelectedTemplate}
        setSelectedPackage={setSelectedPackage}
        setTaskAction={setTaskAction}
        templates={templates}
        resolveTemplatePackage={resolveTemplatePackage}
        packages={packages}
        selectedRuntimePackage={selectedRuntimePackage}
        selectedTemplate={selectedTemplate}
        runtimeParameterSchema={runtimeParameterSchema}
        runtimeSecretFieldMap={runtimeSecretFieldMap}
        selectedRuntimeIsNginxTemplate={selectedRuntimeIsNginxTemplate}
        taskAction={taskAction}
        step={formStep}
        targetReady={targetReady}
        targetSummary={targetSummary}
        serviceLink={serviceLink}
        hostContext={hostContext}
        selectedEnvironment={selectedEnvironment}
        onSelectEnvironment={setSelectedEnvironment}
        onSwitchToManualTargets={() => {
          setHostContext(IDLE_HOST_CONTEXT);
          setOriginHostId(undefined);
        }}
        saveUnknownState={saveUnknownState}
        onRecheckUnknownDraft={handleRecheckUnknownDraft}
        onOpenTaskHistory={handleOpenTaskHistory}
        targetType={targetType}
        setTargetType={(type) => {
          setTargetResolution(null);
          setTargetType(type);
          if (type !== 'host') {
            setHostContext(IDLE_HOST_CONTEXT);
            setOriginHostId(undefined);
          }
        }}
        setSelectedBusinessScopeId={(id) => {
          setTargetResolution(null);
          setSelectedBusinessScopeId(id);
          if (hostContext.status === 'ready' && id !== hostContext.businessScopeId) {
            setHostContext(IDLE_HOST_CONTEXT);
            setOriginHostId(undefined);
          }
        }}
        setHosts={setHosts}
        loadScopedHosts={loadScopedHosts}
        scopeOptions={scopeOptions}
        selectedBusinessScopeId={selectedBusinessScopeId}
        targetOptions={targetOptions}
        executorTypeDisabled={false}
        canLinkService={canLinkService}
        canCreateService={canCreateService}
        canCreateMonitoring={canCreateMonitoring}
        applications={applications}
        postDeployLinkage={postDeployLinkage}
        onChangePostDeployLinkage={setPostDeployLinkage}
        targetSelector={
          visible && targetType === 'host' && selectedBusinessScopeId ? (
            <DeployTargetSelector
              key={`${selectedBusinessScopeId}:${editingTask?.id || 'new'}:${prefillHostIds.join('-')}`}
              scopeId={selectedBusinessScopeId}
              initial={editingTask?.targetSelection}
              initialHostIds={resolveInitialSelectorHostIds(
                editingTask,
                selectedBusinessScopeId,
                prefillHostIds,
              )}
              groups={flattenGroups(groups).map((group) => ({ id: group.id, label: group.name }))}
              onChange={(result) => {
                setTargetResolution(result);
                const nextIds = result?.hosts.map((host) => host.id) || [];
                form.setFieldValue('targetIds', nextIds);
                const leftVerifiedHost =
                  hostContext.status === 'ready' &&
                  hostContext.host &&
                  result &&
                  (nextIds.length !== 1 ||
                    nextIds[0] !== hostContext.host.id ||
                    result.selection.businessScopeId !== hostContext.businessScopeId);
                if (leftVerifiedHost) {
                  setHostContext(IDLE_HOST_CONTEXT);
                }
              }}
            />
          ) : undefined
        }
      />
      {previewRequest && <DeployTaskPreview key={`${previewRequest.taskId}:${JSON.stringify(previewRequest.payload)}`} taskId={previewRequest.taskId} payload={previewRequest.payload} canStart={canStart} onClose={() => setPreviewRequest(null)} onStarted={async () => { setPreviewRequest(null); Message.success(t('business.deploy.task.startSuccess')); await loadData(); }} />}
      <DeployTaskStartModal
        t={t}
        visible={startVisible}
        form={startForm}
        task={startingTask}
        credentials={credentialsForTask(credentials, startingTask?.businessScopeId, isAdmin)}
        submitting={startSubmitting}
        onClose={() => {
          setStartVisible(false);
          setStartingTask(null);
          startForm.resetFields();
        }}
        onCancel={() => {
          setStartVisible(false);
          setStartingTask(null);
        }}
        onSubmit={submitStart}
      />
      </AsyncContentState>
    </PageContainer>
  );
}
