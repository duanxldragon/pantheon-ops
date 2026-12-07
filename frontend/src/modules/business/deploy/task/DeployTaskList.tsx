import DeployTargetSelector from './DeployTargetSelector';
import DeployTaskPreview from './DeployTaskPreview';
import DeployTaskWorkbenchModal, {
  type PostDeployLinkageState,
  type SaveUnknownState,
  type TaskFormValues,
} from './DeployTaskWorkbenchModal';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
} from '@arco-design/web-react';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import { IconClose, IconDownload, IconPlus, IconTool } from '@arco-design/web-react/icon';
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
  SubmitBar,
  TableBatchActionBar,
  buildStandardPagination,
  useGovernanceRail,
} from '../../../../components';
import { isForbiddenRequestError, isRequestError } from '../../../../api/request';
import { usePermission } from '../../../../hooks/usePermission';
import { getGroupList, type GroupRow } from '../../cmdb/group/api';
import { getHostDetail, getHostList, type HostRow } from '../../cmdb/host/api';
import {
  getBizScopeDetail,
  getBizScopeOptions,
  getEnvironmentOptions,
  type BizScopeOptionItem,
} from '../../bizscope/api';
import {
  createService,
  createServiceInstance,
  getApplicationList,
  getServiceInstanceList,
  type ApplicationRow,
} from '../../service/api';
import {
  cancelDeployTask,
  isDeployTaskCommandConflict,
  createDeployTask,
  deleteDeployTask,
  getDeployCredentialList,
  getDeployTaskDetail,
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
import { buildTaskColumns } from './deployTaskListColumns';
import { buildTaskSecretFieldMap, buildTaskSecretSubmission } from './deployTaskSecretParams';
import {
  buildInitialTaskTemplateParams,
  clearPendingStartIntent,
  deriveVerifiedEnvironment,
  findMatchingDraftAfterUnknownSave,
  isHostDeployableStatus,
  isUnknownTransportError,
  stringifyParamValue,
  writePendingMonitoringIntent,
  type HostDeployContext,
} from './deployWorkbenchState';
import { credentialsForTask } from './taskCredentials';
import { formatDateTime } from '../../../../core/format/dateTime';
import '../../../../assets/list-page.css';
import '../deploy.css';

const IDLE_HOST_CONTEXT: HostDeployContext = {
  status: 'idle',
  environment: { status: 'missing', options: [] },
  linkedInstances: [],
};

const DEFAULT_POST_DEPLOY_LINKAGE: PostDeployLinkageState = {
  linkServiceEnabled: false,
  serviceMode: 'existing',
  existingInstanceId: undefined,
  applicationId: undefined,
  newServiceName: '',
  enrollMonitoringEnabled: false,
  monitoringPort: 9100,
  monitoringMetricsPath: '/metrics',
};

function buildSafeServiceCode(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 32);
  return `${slug || 'svc'}-${Date.now().toString(36)}`;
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
  const [routeEditHandledId, setRouteEditHandledId] = useState<number | null>(null);
  const [serviceLink, setServiceLink] = useState<{ serviceId: number; serviceInstanceId: number } | null>(null);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [postDeployLinkage, setPostDeployLinkage] = useState<PostDeployLinkageState>(DEFAULT_POST_DEPLOY_LINKAGE);
  const [prefillHostIds, setPrefillHostIds] = useState<number[]>([]);
  const routeCreateFor = searchParams.get('createFor') ?? '';
  const routeCreateServiceId = Number(searchParams.get('serviceId') || 0);
  const routeCreateServiceInstanceId = Number(searchParams.get('serviceInstanceId') || 0);
  const routeCreateScopeId = Number(searchParams.get('businessScopeId') || 0);
  const routeCreateHostId = Number(searchParams.get('hostId') || 0);
  const routeCreateServiceName = searchParams.get('serviceName') || '';
  const routeWorkbenchTaskId = Number(searchParams.get('workbenchTaskId') || 0);
  const routeWorkbenchStep = searchParams.get('workbenchStep') ?? '';
  const routeOriginHostId = Number(searchParams.get('originHostId') || 0);
  const createIntentHandled = useRef('');
  const workbenchResumeHandled = useRef('');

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
  }, [routeKeyword, routeStatus, queryBusinessScopeId, queryCreatedFrom, queryCreatedTo]);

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
  }, [page, pageSize, queryBusinessScopeId, queryCreatedFrom, queryCreatedTo, queryKeyword, queryStatus, t]);

  const refreshDataSilently = useCallback(async () => {
    try {
      const result = await getDeployTaskList({
        page,
        pageSize,
        keyword: queryKeyword,
        status: queryStatus,
        businessScopeId: queryBusinessScopeId,
        createdFrom: queryCreatedFrom,
        createdTo: queryCreatedTo,
      });
      setData(result.items);
      setTotal(result.total);
      setError(null);
    } catch {
      // Keep the current table state stable during background polling.
    }
  }, [page, pageSize, queryBusinessScopeId, queryCreatedFrom, queryCreatedTo, queryKeyword, queryStatus]);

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

  useEffect(() => {
    if (!hasActiveTasks) {
      return;
    }
    const timer = globalThis.setInterval(() => {
      void refreshDataSilently();
    }, 5000);
    return () => globalThis.clearInterval(timer);
  }, [hasActiveTasks, refreshDataSilently]);

  // Keep cached snapshots of selected rows fresh across pagination so batch cancel works cross-page.
  useEffect(() => {
    if (data.length === 0) return;
    queueMicrotask(() => {
      setSelectedRowMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const row of data) {
          if (selectedRowKeys.includes(row.id) && next[row.id] !== row) {
            next[row.id] = row;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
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
      await loadScopedHosts(row.businessScopeId || undefined);
      if (row.businessScopeId && row.targetIds?.length) {
        try {
          const resolved = await resolveDeployTargets(
            row.targetSelection && row.targetSelection.businessScopeId === row.businessScopeId
              ? row.targetSelection
              : {
                  businessScopeId: row.businessScopeId,
                  hostIds: row.targetIds,
                  groupIds: [],
                  includeScope: false,
                  manual: [],
                  excludedIds: [],
                },
          );
          if (isCurrent()) {
            setTargetResolution(resolved);
          }
        } catch {
          // Operator can re-resolve in Step 1 if needed.
        }
      }
    } else {
      setHosts([]);
    }
    if (!isCurrent()) return;
    const initialParams = buildInitialTaskTemplateParams((row.templateParams as Record<string, unknown>) || {});
    const nextSchema = nextTemplate?.parameterSchema
      ? (nextTemplate.parameterSchema as Record<string, unknown>)
      : nextPackage
        ? buildDeployTemplateDefaultParameters(nextPackage.templateCode)
        : {};
    const nextSecretFields = buildTaskSecretFieldMap(nextSchema, nextPackage?.templateCode || nextTemplate?.templateCode);
    Object.keys(nextSecretFields).forEach((key) => { initialParams[key] = ''; });
    form.setFieldsValue({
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
    });
    if (initialStep === 1 && row.executorType === 'ssh') {
      await loadCredentialsForWorkbench();
    }
    if (!isCurrent()) return;
    setVisible(true);
  }, [form, loadCredentialsForWorkbench, loadOptions, loadScopedHosts]);

  // Hydrating translations or router callback identities must not cancel a
  // pending editor load for the same task. Only task/permission changes own it.
  const routeEditCallbacks = useRef({ openEdit, clearTaskEditIntent, t });
  useEffect(() => {
    routeEditCallbacks.current = { openEdit, clearTaskEditIntent, t };
  }, [openEdit, clearTaskEditIntent, t]);
  const routeEditId = Number(searchParams.get('editId') || 0);
  useEffect(() => {
    if (!Number.isSafeInteger(routeEditId) || routeEditId <= 0) {
      // Keep the intent consumed while navigation removes editId. Clearing it
      // in closeTaskModal can reopen the editor before that navigation commits.
      const timer = globalThis.setTimeout(() => setRouteEditHandledId(null), 0);
      return () => globalThis.clearTimeout(timer);
    }
    if (!canUpdate || routeEditHandledId === routeEditId) return;
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      // Read the detail even when a summary row is cached: selection provenance
      // and editability must reflect the current persisted task.
      void getDeployTaskDetail(routeEditId).then(async (row) => {
        if (cancelled) return;
        await routeEditCallbacks.current.openEdit(row, () => !cancelled);
        if (!cancelled) setRouteEditHandledId(routeEditId);
      }).catch(() => {
        if (!cancelled) { Message.error(routeEditCallbacks.current.t('common.loadFailed')); routeEditCallbacks.current.clearTaskEditIntent(); }
      });
    }, 0);
    return () => { cancelled = true; globalThis.clearTimeout(timer); };
  }, [canUpdate, routeEditHandledId, routeEditId]);

  // A service instance or CMDB host can hand off a create intent through the route.
  // Always validate host ownership, scope, and eligibility through real read APIs
  // before trusting route parameters.
  const routeCreateKey =
    routeCreateFor === 'service-instance' && routeCreateServiceInstanceId > 0
      ? `svc:${routeCreateServiceInstanceId}:${routeCreateScopeId}:${routeCreateHostId}`
      : routeCreateFor === 'cmdb-host' && routeCreateHostId > 0
        ? `host:${routeCreateHostId}:${routeCreateScopeId}`
        : '';
  const createIntentCallbacks = useRef({
    openCreate,
    clearCreateIntent,
    loadScopedHosts,
    form,
    t,
    canViewBizScope,
    canViewBizScopeEnv,
    canViewServiceInstances,
  });
  useEffect(() => {
    createIntentCallbacks.current = {
      openCreate,
      clearCreateIntent,
      loadScopedHosts,
      form,
      t,
      canViewBizScope,
      canViewBizScopeEnv,
      canViewServiceInstances,
    };
  });
  useEffect(() => {
    if (!routeCreateKey || !canCreate || createIntentHandled.current === routeCreateKey) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => {
      createIntentHandled.current = routeCreateKey;
      void (async () => {
        const current = createIntentCallbacks.current;
        if (routeCreateFor === 'service-instance') {
          await current.openCreate();
          if (cancelled) return;
          setServiceLink({ serviceId: routeCreateServiceId, serviceInstanceId: routeCreateServiceInstanceId });
          if (routeCreateHostId > 0) {
            setPrefillHostIds([routeCreateHostId]);
            setOriginHostId(routeCreateHostId);
          }
          if (routeCreateScopeId > 0) {
            setSelectedBusinessScopeId(routeCreateScopeId);
            await current.loadScopedHosts(routeCreateScopeId);
            if (cancelled) return;
            current.form.setFieldsValue({
              businessScopeId: routeCreateScopeId,
              ...(routeCreateServiceName ? { name: current.t('business.deploy.task.createForInstanceName', { name: routeCreateServiceName }) } : {}),
            });
          }
          current.clearCreateIntent();
          return;
        }

        // CMDB Host entry: keep hostContext in loading state during option load so manual selector never flashes.
        const loadingHostContext: HostDeployContext = {
          status: 'loading',
          hostId: routeCreateHostId,
          environment: { status: 'missing', options: [] },
          linkedInstances: [],
        };
        setHostContext(loadingHostContext);
        setVisible(true);
        await current.openCreate(loadingHostContext);
        if (cancelled) return;
        setOriginHostId(routeCreateHostId);

        try {
          const host = await getHostDetail(routeCreateHostId, controller.signal, true);
          if (cancelled) return;

          if (!host.businessScopeId || host.businessScopeId <= 0) {
            setHostContext({
              status: 'unassigned',
              hostId: host.id,
              host,
              environment: { status: 'missing', options: [] },
              linkedInstances: [],
            });
            current.clearCreateIntent();
            return;
          }

          if (routeCreateScopeId > 0 && routeCreateScopeId !== host.businessScopeId) {
            setHostContext({
              status: 'out-of-scope',
              hostId: host.id,
              host,
              businessScopeId: host.businessScopeId,
              businessScopeName: host.businessScopeName,
              environment: { status: 'missing', options: [] },
              linkedInstances: [],
            });
            current.clearCreateIntent();
            return;
          }

          if (!isHostDeployableStatus(host.status)) {
            setHostContext({
              status: 'ineligible',
              hostId: host.id,
              host,
              businessScopeId: host.businessScopeId,
              businessScopeName: host.businessScopeName,
              environment: { status: 'missing', options: [] },
              linkedInstances: [],
            });
            current.clearCreateIntent();
            return;
          }

          const [resolved, envOptions, scopeDetail, hostInstances] = await Promise.all([
            resolveDeployTargets(
              {
                businessScopeId: host.businessScopeId,
                hostIds: [host.id],
                groupIds: [],
                includeScope: false,
                manual: [],
                excludedIds: [],
              },
              controller.signal,
            ),
            current.canViewBizScopeEnv
              ? getEnvironmentOptions(host.businessScopeId, true).catch(() => [])
              : Promise.resolve([]),
            current.canViewBizScope
              ? getBizScopeDetail(host.businessScopeId, controller.signal).catch(() => null)
              : Promise.resolve(null),
            current.canViewServiceInstances
              ? getServiceInstanceList({ hostId: host.id, page: 1, pageSize: 20 }, controller.signal)
                .then((resp) => resp.items)
                .catch(() => [])
              : Promise.resolve([]),
          ]);
          if (cancelled) return;

          if (
            resolved.unavailableCount > 0 ||
            resolved.ineligibleCount > 0 ||
            resolved.hosts.length === 0 ||
            !resolved.hosts.some((item) => item.id === host.id)
          ) {
            setHostContext({
              status: resolved.unavailableCount > 0 ? 'out-of-scope' : 'ineligible',
              hostId: host.id,
              host,
              businessScopeId: host.businessScopeId,
              businessScopeName: scopeDetail?.name || host.businessScopeName,
              resolution: resolved,
              environment: { status: 'missing', options: [] },
              linkedInstances: hostInstances,
            });
            current.clearCreateIntent();
            return;
          }

          const envState = deriveVerifiedEnvironment({
            envOptions,
            scopeEnvironment: scopeDetail?.environment,
            host,
            hostInstances,
          });
          setSelectedBusinessScopeId(host.businessScopeId);
          setPrefillHostIds([host.id]);
          setTargetResolution(resolved);
          setSelectedEnvironment(envState.status === 'unique' ? envState.value : undefined);
          await current.loadScopedHosts(host.businessScopeId);
          if (cancelled) return;

          current.form.setFieldsValue({
            name: current.t('business.deploy.task.createForHostName', { name: host.hostname }),
            targetType: 'host',
            businessScopeId: host.businessScopeId,
            targetIds: [host.id],
          });

          setHostContext({
            status: 'ready',
            hostId: host.id,
            host,
            businessScopeId: host.businessScopeId,
            businessScopeName: scopeDetail?.name || host.businessScopeName,
            resolution: resolved,
            environment: envState,
            linkedInstances: hostInstances,
          });
          setPostDeployLinkage(DEFAULT_POST_DEPLOY_LINKAGE);
          if (canCreateService && host.businessScopeId > 0) {
            void getApplicationList({ businessScopeId: host.businessScopeId, status: 'active', page: 1, pageSize: 50 })
              .then((res) => {
                if (!cancelled) setApplications(res.items || []);
              })
              .catch(() => {
                if (!cancelled) setApplications([]);
              });
          }
          current.clearCreateIntent();
        } catch (err) {
          if (cancelled) return;
          const isMissing = isRequestError(err) && (err.status === 404 || err.code === 404);
          setHostContext({
            status: isForbiddenRequestError(err) ? 'forbidden' : isMissing ? 'not-found' : 'error',
            hostId: routeCreateHostId,
            environment: { status: 'missing', options: [] },
            linkedInstances: [],
          });
          current.clearCreateIntent();
        }
      })();
    }, 0);
    return () => {
      cancelled = true;
      controller.abort();
      globalThis.clearTimeout(timer);
    };
  }, [
    canCreate,
    canCreateService,
    routeCreateFor,
    routeCreateHostId,
    routeCreateKey,
    routeCreateScopeId,
    routeCreateServiceId,
    routeCreateServiceInstanceId,
    routeCreateServiceName,
  ]);

  // Resume an in-progress workbench confirmation by persisted task ID after page refresh.
  const workbenchResumeKey =
    Number.isSafeInteger(routeWorkbenchTaskId) && routeWorkbenchTaskId > 0
      ? `${routeWorkbenchTaskId}:${routeWorkbenchStep}`
      : '';
  useEffect(() => {
    if (!workbenchResumeKey) {
      workbenchResumeHandled.current = '';
      return;
    }
    if (workbenchResumeHandled.current === workbenchResumeKey) return;
    if (!canDetail) {
      syncWorkbenchParams();
      return;
    }
    const wantsConfirm = routeWorkbenchStep === 'confirm';
    const allowedInWorkbench = wantsConfirm ? (canStart || canUpdate) : canUpdate;
    if (!allowedInWorkbench) {
      workbenchResumeHandled.current = workbenchResumeKey;
      const detailParams = new URLSearchParams();
      if (routeOriginHostId > 0) detailParams.set('originHostId', String(routeOriginHostId));
      const suffix = detailParams.toString() ? `?${detailParams.toString()}` : '';
      navigate(`/business/deploy/task/${routeWorkbenchTaskId}${suffix}`, { replace: true });
      return;
    }
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      workbenchResumeHandled.current = workbenchResumeKey;
      void getDeployTaskDetail(routeWorkbenchTaskId)
        .then(async (row) => {
          if (cancelled) return;
          if (routeOriginHostId > 0) {
            setOriginHostId(routeOriginHostId);
          }
          if (row.status !== 'draft') {
            const detailParams = new URLSearchParams();
            if (row.status === 'pending') detailParams.set('accepted', '1');
            if (routeOriginHostId > 0) detailParams.set('originHostId', String(routeOriginHostId));
            const suffix = detailParams.toString() ? `?${detailParams.toString()}` : '';
            navigate(`/business/deploy/task/${row.id}${suffix}`, { replace: true });
            return;
          }
          await routeEditCallbacks.current.openEdit(
            row,
            () => !cancelled,
            wantsConfirm ? 1 : 0,
          );
        })
        .catch(() => {
          if (!cancelled) {
            Message.error(routeEditCallbacks.current.t('common.loadFailed'));
            syncWorkbenchParams();
          }
        });
    }, 0);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [canDetail, canStart, canUpdate, navigate, routeOriginHostId, routeWorkbenchStep, routeWorkbenchTaskId, syncWorkbenchParams, workbenchResumeKey]);

  // Support quick-deploy deep links from DeployPackageList (?packageId=) and DeployTemplateList (?templateId=).
  const routePrefillTemplateId = Number(searchParams.get('templateId') || 0);
  const routePrefillPackageId = Number(searchParams.get('packageId') || 0);
  const prefillSourceKey =
    routePrefillTemplateId > 0
      ? `tpl:${routePrefillTemplateId}`
      : routePrefillPackageId > 0
        ? `pkg:${routePrefillPackageId}`
        : '';
  const prefillSourceHandled = useRef('');
  useEffect(() => {
    if (!prefillSourceKey || !canCreate || prefillSourceHandled.current === prefillSourceKey) return;
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      prefillSourceHandled.current = prefillSourceKey;
      void (async () => {
        const current = createIntentCallbacks.current;
        await current.openCreate();
        if (cancelled) return;
        if (routePrefillTemplateId > 0) {
          setSourceKind('template');
          const matchedTemplate = templates.find((item) => item.id === routePrefillTemplateId) ?? null;
          setSelectedTemplate(matchedTemplate);
          setSelectedPackage(null);
          current.form.setFieldsValue({ sourceKind: 'template', templateId: routePrefillTemplateId, packageId: undefined });
        } else if (routePrefillPackageId > 0) {
          setSourceKind('package');
          const matchedPackage = packages.find((item) => item.id === routePrefillPackageId) ?? null;
          setSelectedPackage(matchedPackage);
          setSelectedTemplate(null);
          current.form.setFieldsValue({ sourceKind: 'package', packageId: routePrefillPackageId, templateId: undefined });
        }
        const next = new URLSearchParams(searchParams);
        next.delete('templateId');
        next.delete('packageId');
        setSearchParams(next, { replace: true });
      })();
    }, 0);
    return () => { cancelled = true; globalThis.clearTimeout(timer); };
  }, [canCreate, packages, prefillSourceKey, routePrefillPackageId, routePrefillTemplateId, searchParams, setSearchParams, templates]);

  const buildTaskPayloadFromForm = async (): Promise<DeployTaskPayload | null> => {
    const values = await form.validate();
    // When entering from a verified CMDB host with the manual target editor collapsed,
    // Arco Form.validate omits unmounted target fields; fall back to verified workbench state.
    const resolvedTargetType: 'host' | 'group' = values.targetType ?? targetType;
    const resolvedBusinessScopeId =
      resolvedTargetType === 'host'
        ? (values.businessScopeId ?? selectedBusinessScopeId ?? hostContext?.businessScopeId)
        : undefined;
    const resolvedTargetIds: number[] =
      Array.isArray(values.targetIds) && values.targetIds.length > 0
        ? values.targetIds
        : resolvedTargetType === 'host'
          ? (
            targetResolution?.hosts.map((item) => item.id) ??
            (hostContext?.status === 'ready' && typeof hostContext.hostId === 'number' && hostContext.hostId > 0
              ? [hostContext.hostId]
              : [])
          )
          : [];
    if (
      resolvedTargetType === 'host' &&
      (
        !targetResolution ||
        !resolvedBusinessScopeId ||
        targetResolution.selection.businessScopeId !== resolvedBusinessScopeId ||
        targetResolution.unavailableCount > 0 ||
        targetResolution.ineligibleCount > 0 ||
        targetResolution.hosts.length === 0 ||
        resolvedTargetIds.length === 0
      )
    ) {
      Message.warning(t('business.deploy.selection.required'));
      return null;
    }
    const payload: DeployTaskPayload = {
      name: values.name,
      action: values.action,
      targetType: resolvedTargetType,
      targetIds: resolvedTargetIds,
      executorType: values.executorType,
      targetSelection: resolvedTargetType === 'host' ? targetResolution?.selection : undefined,
      scopeVersion: resolvedTargetType === 'host' ? targetResolution?.scopeVersion : undefined,
      businessScopeId: resolvedTargetType === 'host' ? resolvedBusinessScopeId : undefined,
      remark: values.remark,
    };
    if (values.sourceKind === 'template') {
      payload.templateId = values.templateId;
    } else {
      payload.packageId = values.packageId as number;
    }
    const activeDraft = persistedTask || editingTask;
    if (Object.keys(runtimeParameterSchema).length > 0) {
      payload.templateParams = {
        action: values.action || 'install',
        ...buildTaskTemplateParams(values.templateParams, runtimeParameterSchema),
      };
    } else if (activeDraft) {
      payload.templateParams = {};
    }
    if (payload.templateParams) {
      const secretSubmission = buildTaskSecretSubmission(
        values.templateParams,
        runtimeSecretFieldMap,
        activeDraft,
      );
      Object.keys(runtimeSecretFieldMap).forEach((key) => {
        delete payload.templateParams![key];
      });
      Object.keys(secretSubmission.templateParams).forEach((key) => {
        payload.templateParams![key] = secretSubmission.templateParams[key];
      });
      if (Object.keys(secretSubmission.secretParams).length > 0) {
        payload.secretParams = secretSubmission.secretParams;
      }
    }
    return payload;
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
    setSubmitting(true);
    try {
      let saved: DeployTaskRow;
      if (activeDraft) {
        if (!canUpdate) {
          Message.warning(t('business.deploy.task.forbidden'));
          return;
        }
        const updatePayload: Partial<DeployTaskPayload> & { templateId?: number; packageId?: number } = { ...payload };
        if (sourceKind === 'template') {
          updatePayload.packageId = undefined;
        } else {
          updatePayload.templateId = 0;
        }
        saved = await updateDeployTask(activeDraft.id, updatePayload);
        clearPendingStartIntent(activeDraft.id);
        Message.success(t('common.updateSuccess'));
      } else {
        let resolvedServiceLink = serviceLink;
        if (!resolvedServiceLink && postDeployLinkage.linkServiceEnabled && hostContext.status === 'ready' && hostContext.host) {
          if (postDeployLinkage.serviceMode === 'existing') {
            if (!postDeployLinkage.existingInstanceId) {
              Message.warning(t('business.deploy.workbench.linkServiceSelectInstance'));
              return;
            }
            const matchedInst = hostContext.linkedInstances.find((inst) => inst.id === postDeployLinkage.existingInstanceId);
            if (!matchedInst) {
              Message.warning(t('business.deploy.workbench.linkServiceSelectInstance'));
              return;
            }
            resolvedServiceLink = { serviceId: matchedInst.serviceId, serviceInstanceId: matchedInst.id };
          } else if (postDeployLinkage.serviceMode === 'create' && canCreateService) {
            if (!postDeployLinkage.applicationId) {
              Message.warning(t('business.deploy.workbench.linkServiceSelectApp'));
              return;
            }
            if (!postDeployLinkage.newServiceName.trim()) {
              Message.warning(t('business.deploy.workbench.linkServiceNamePlaceholder'));
              return;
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
            resolvedServiceLink = { serviceId: createdSvc.id, serviceInstanceId: createdInst.id };
            setServiceLink(resolvedServiceLink);
          }
        }
        const createPayload: DeployTaskPayload = {
          ...payload,
          ...(resolvedServiceLink
            ? { serviceId: resolvedServiceLink.serviceId, serviceInstanceId: resolvedServiceLink.serviceInstanceId }
            : {}),
        };
        const submittedAtMs = Date.now();
        try {
          saved = await createDeployTask(createPayload);
          Message.success(t('common.createSuccess'));
        } catch (err) {
          if (!isUnknownTransportError(err)) {
            return;
          }
          setLastUnknownPayload({ payload: createPayload, submittedAtMs });
          const recovered = await recoverUnknownDraft(createPayload, submittedAtMs);
          if (!recovered) {
            return;
          }
          saved = recovered;
          Message.success(t('business.deploy.workbench.draftRecovered'));
        }
        if (
          canCreateMonitoring &&
          postDeployLinkage.enrollMonitoringEnabled &&
          hostContext.status === 'ready' &&
          hostContext.host &&
          hostContext.host.ip
        ) {
          writePendingMonitoringIntent({
            taskId: saved.id,
            hostId: hostContext.host.id,
            hostIp: hostContext.host.ip,
            hostname: hostContext.host.hostname,
            businessScopeId: hostContext.businessScopeId || hostContext.host.businessScopeId || 0,
            port: postDeployLinkage.monitoringPort || 9100,
            metricsPath: postDeployLinkage.monitoringMetricsPath.trim() || '/metrics',
          });
        }
      }

      setPersistedTask(saved);
      setEditingTask(saved);
      setSaveUnknownState(null);
      setLastUnknownPayload(null);
      void refreshDataSilently();

      if (enterConfirmAfterSave) {
        if (saved.executorType === 'ssh') {
          await loadCredentialsForWorkbench();
        }
        setFormStep(1);
        workbenchResumeHandled.current = `${saved.id}:confirm`;
        syncWorkbenchParams(saved.id, 'confirm', originHostId);
      } else {
        closeTaskModal();
        await loadData();
      }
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
    if (
      canCreateMonitoring &&
      postDeployLinkage.enrollMonitoringEnabled &&
      hostContext.status === 'ready' &&
      hostContext.host &&
      hostContext.host.ip
    ) {
      writePendingMonitoringIntent({
        taskId: recovered.id,
        hostId: hostContext.host.id,
        hostIp: hostContext.host.ip,
        hostname: hostContext.host.hostname,
        businessScopeId: hostContext.businessScopeId || hostContext.host.businessScopeId || 0,
        port: postDeployLinkage.monitoringPort || 9100,
        metricsPath: postDeployLinkage.monitoringMetricsPath.trim() || '/metrics',
      });
    }
    Message.success(t('business.deploy.workbench.draftRecovered'));
    if (recovered.executorType === 'ssh') {
      await loadCredentialsForWorkbench();
    }
    setFormStep(1);
    workbenchResumeHandled.current = `${recovered.id}:confirm`;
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

  const handleStart = async (row: DeployTaskRow, payload: StartDeployTaskPayload = {}) => {
    setPreviewRequest({ taskId: row.id, payload });
  };

  const openStart = (row: DeployTaskRow) => {
    if (!canStart || row.executorType === 'agent') return;
    if (row.executorType !== 'ssh') {
      void handleStart(row);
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
      await handleStart(startingTask, normalizedPayload);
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
          eyebrow={t('business.deploy.task.hero.eyebrow')}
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
        {commandFeedback && <Alert type="warning" role="status" content={t(commandFeedback === 'conflict' ? 'business.deploy.task.commandConflict' : 'business.deploy.task.commandPartialFailure')} />}
        {scopeOptionsError && (
          <Alert
            type="error"
            content={t('business.deploy.task.scopeOptionsFailed')}
            action={<Button size="small" onClick={() => { void loadScopeOptions(); }}>{t('common.retry')}</Button>}
          />
        )}
        {queryBusinessScopeId && <Alert type="info" content={t('business.dashboard.scopeFilter', { id: queryBusinessScopeId })} />}
        {(queryCreatedFrom || queryCreatedTo) && <Alert type="info" content={t('business.dashboard.timeFilter', { from: formatDateTime(queryCreatedFrom), to: formatDateTime(queryCreatedTo) })} />}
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
              {['draft', 'pending', 'running', 'success', 'failed', 'canceled', 'pause_requested', 'paused', 'cancel_requested'].map((item) => (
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
        <TableBatchActionBar
          selectedCount={selectedRowKeys.length}
          selectedText={t('common.selectedCount', { count: selectedRowKeys.length })}
          clearText={t('common.clearSelection')}
          clearSuccessText={t('common.clearSelectionSuccess')}
          onClear={() => setSelectedRowKeys([])}
          prefixActions={
            canCreate || canExport ? (
              <ListHeaderActions
                utility={
                  canExport ? (
                    <Button icon={<IconDownload />} onClick={() => { void exportDeployTasks({ keyword: queryKeyword, status: queryStatus, businessScopeId: queryBusinessScopeId }); }}>{t('common.export')}</Button>
                  ) : undefined
                }
                primary={
                  canCreate ? (
                    <Button type="primary" icon={<IconPlus />} onClick={() => openCreate()}>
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
                onOk={async () => {
                  await handleBatchCancel();
                }}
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
                onChange: (rowKeys, selectedRows) => {
                  setSelectedRowKeys(rowKeys);
                  setSelectedRowMap((prev) => {
                    const keySet = new Set(rowKeys.map(Number));
                    const next: Record<number, DeployTaskRow> = {};
                    Object.entries(prev).forEach(([k, v]) => {
                      const numKey = Number(k);
                      if (keySet.has(numKey)) next[numKey] = v;
                    });
                    (selectedRows || []).forEach((row) => {
                      if (row) next[row.id] = row;
                    });
                    return next;
                  });
                },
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
            workbenchResumeHandled.current = `${persistedTask.id}:configure`;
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
        targetSelector={visible && targetType === 'host' && selectedBusinessScopeId ? <DeployTargetSelector key={`${selectedBusinessScopeId}:${editingTask?.id || 'new'}:${prefillHostIds.join('-')}`} scopeId={selectedBusinessScopeId} initial={editingTask?.targetSelection} initialHostIds={editingTask?.businessScopeId === selectedBusinessScopeId ? editingTask.targetIds : (prefillHostIds.length > 0 ? prefillHostIds : undefined)} groups={flattenGroups(groups).map((group) => ({ id: group.id, label: group.name }))} onChange={(result) => {
          setTargetResolution(result);
          const nextIds = result?.hosts.map((host) => host.id) || [];
          form.setFieldValue('targetIds', nextIds);
          if (
            hostContext.status === 'ready' &&
            hostContext.host &&
            result &&
            (nextIds.length !== 1 || nextIds[0] !== hostContext.host.id || result.selection.businessScopeId !== hostContext.businessScopeId)
          ) {
            setHostContext(IDLE_HOST_CONTEXT);
          }
        }} /> : undefined}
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
  if (loading) {
    return <PageLoading />;
  }
  if (error) {
    return <PageError description={failedText} onRetry={onRetry} />;
  }
  if (empty) {
    return <PageEmpty description={emptyText} />;
  }
  return <>{children}</>;
}

interface DeployTaskStartModalProps {
  t: TFunction;
  visible: boolean;
  form: FormInstance<StartDeployTaskPayload>;
  task: DeployTaskRow | null;
  credentials: DeployCredentialRow[];
  submitting: boolean;
  onClose: () => void;
  onCancel: () => void;
  onSubmit: () => void;
}

function DeployTaskStartModal({ t, visible, form, task, credentials, submitting, onClose, onCancel, onSubmit }: Readonly<DeployTaskStartModalProps>) {
  return (
    <AppModal
      title={t('business.deploy.task.startSshTitle')}
      visible={visible}
      footer={null}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <div style={{ color: 'var(--text-tertiary)', marginBottom: 16 }}>
          {t('business.deploy.task.startSshHint')}
        </div>
        {task?.templateParams && Object.keys(task.templateParams).length > 0 ? (
          <div style={{ color: 'var(--text-tertiary)', marginBottom: 16 }}>
            {t('business.deploy.task.startSshTemplateHint')}
          </div>
        ) : null}
        <Form.Item field="credentialRefId" label={t('business.deploy.task.credentialRefId')} rules={[{ required: true, message: t('business.deploy.task.credentialRefIdRequired') }]}>
          <Select placeholder={t('business.deploy.task.credentialRefIdPlaceholder')}>
            {credentials.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.name}（{item.username} · {item.authMode === 'private_key' ? t('business.deploy.task.authMode.privateKey') : t('business.deploy.task.authMode.password')}）
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item
          field="hostFingerprint"
          label={t('business.deploy.task.hostFingerprint')}
          extra={t('business.deploy.workbench.hostKeyAutoPinNotice')}
        >
          <Input placeholder={t('business.deploy.task.hostFingerprintPlaceholder')} />
        </Form.Item>
        <SubmitBar
          loading={submitting}
          onCancel={onCancel}
          onSubmit={onSubmit}
        />
      </Form>
    </AppModal>
  );
}

function buildTaskTemplateParams(
  params: Record<string, string> | undefined,
  schema: Record<string, unknown>,
) {
  const result: Record<string, string> = {};
  Object.entries(schema || {}).forEach(([key, value]) => {
    const currentValue = params?.[key];
    if (typeof currentValue === 'string' && currentValue.trim()) {
      result[key] = currentValue.trim();
      return;
    }
    if (value != null) {
      const trimmed = stringifyParamValue(value, '').trim();
      if (trimmed) {
        result[key] = trimmed;
      }
    }
  });
  return result;
}

function flattenGroups(groups: GroupRow[]): GroupRow[] {
  return groups.flatMap((group) => [group, ...flattenGroups(group.children || [])]);
}
