import DeployTargetSelector from './DeployTargetSelector';
import DeployTaskPreview from './DeployTaskPreview';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Form,
  Input,
  Message,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography,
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
import { usePermission } from '../../../../hooks/usePermission';
import { getGroupList, type GroupRow } from '../../cmdb/group/api';
import { getHostList, type HostRow } from '../../cmdb/host/api';
import { getBizScopeOptions, type BizScopeOptionItem } from '../../bizscope/api';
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
  isDeploySecretSentinel,
} from '../catalog';
import PasswordInput from '../../../../components/patterns/forms/PasswordInput';
import { buildTaskColumns, statusColorMap } from './deployTaskListColumns';
import { buildTaskSecretFieldMap, buildTaskSecretSubmission } from './deployTaskSecretParams';
import { credentialsForTask } from './taskCredentials';
import { formatDateTime } from '../../../../core/format/dateTime';
import '../../../../assets/list-page.css';
import '../deploy.css';

type TaskFormValues = {
  name: string;
  sourceKind: 'template' | 'package';
  templateId?: number;
  packageId?: number;
  action: DeployAction;
  targetType: 'host' | 'group';
  businessScopeId?: number;
  targetIds: number[];
  executorType: 'manual' | 'simulated' | 'agent' | 'ssh';
  templateParams?: Record<string, string>;
  remark?: string;
};

export default function DeployTaskList() {
  const { t } = useTranslation();
  const { hasPerm, isAdmin } = usePermission();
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
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTask, setDetailTask] = useState<DeployTaskRow | null>(null);
  const [routeEditHandledId, setRouteEditHandledId] = useState<number | null>(null);
  const [serviceLink, setServiceLink] = useState<{ serviceId: number; serviceInstanceId: number } | null>(null);
  const [prefillHostIds, setPrefillHostIds] = useState<number[]>([]);
  const routeCreateFor = searchParams.get('createFor') ?? '';
  const routeCreateServiceId = Number(searchParams.get('serviceId') || 0);
  const routeCreateServiceInstanceId = Number(searchParams.get('serviceInstanceId') || 0);
  const routeCreateScopeId = Number(searchParams.get('businessScopeId') || 0);
  const routeCreateHostId = Number(searchParams.get('hostId') || 0);
  const routeCreateServiceName = searchParams.get('serviceName') || '';
  const createIntentHandled = useRef('');

  useEffect(() => {
    let current = true;
    queueMicrotask(() => {
      if (!current) return;
      setQueryKeyword(routeKeyword);
      setQueryStatus(routeStatus);
      setSelectedRowKeys([]);
      setPage(1);
    });
    return () => { current = false; };
  }, [routeKeyword, routeStatus, queryBusinessScopeId, queryCreatedFrom, queryCreatedTo]);

  const canCreate = hasPerm('business:deploy:task:create');
  const canExport = hasPerm('business:deploy:task:export');
  const canDetail = hasPerm('business:deploy:task:detail');
  const canUpdate = hasPerm('business:deploy:task:update');
  const canDelete = hasPerm('business:deploy:task:delete');
  const canStart = hasPerm('business:deploy:task:start');
  const canCancel = hasPerm('business:deploy:task:cancel');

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
      setScopeOptions(await getBizScopeOptions());
      setScopeOptionsError(false);
    } catch {
      // Keep the form usable: the retry action re-reads only the scope list.
      setScopeOptionsError(true);
    }
  }, []);

  const loadOptions = useCallback(async () => {
    const [packageResp, templateResp, groupResp] = await Promise.all([
      getDeployPackageList({ page: 1, pageSize: 100, status: 'enabled' }),
      getDeployTemplateList({ page: 1, pageSize: 100, status: 'enabled' }),
      getGroupList(),
    ]);
    setPackages(packageResp.items);
    setTemplates(templateResp.items);
    setGroups(flattenGroups(groupResp));
    void loadScopeOptions();
    return {
      packages: packageResp.items,
      templates: templateResp.items,
    };
  }, [loadScopeOptions]);

  const loadScopedHosts = useCallback(async (businessScopeId?: number) => {
    if (!businessScopeId) {
      setHosts([]);
      return;
    }
    const hostResp = await getHostList({
      page: 1,
      pageSize: 100,
      businessScopeId,
    });
    setHosts(hostResp.items.filter((item) => item.status === 'assigned' || item.status === 'online'));
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  useEffect(() => {
    if (!data.some((item) => item.status === 'pending' || item.status === 'running')) {
      return;
    }
    const timer = globalThis.setInterval(() => {
      void refreshDataSilently();
    }, 5000);
    return () => globalThis.clearInterval(timer);
  }, [data, refreshDataSilently]);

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
    if (!searchParams.has('editId')) {
      return;
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('editId');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const clearCreateIntent = useCallback(() => {
    const keys = ['createFor', 'serviceId', 'serviceInstanceId', 'hostId', 'serviceName'];
    if (!keys.some((key) => searchParams.has(key))) {
      return;
    }
    const nextParams = new URLSearchParams(searchParams);
    for (const key of keys) {
      nextParams.delete(key);
    }
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const closeTaskModal = useCallback(() => {
    setTargetResolution(null);
    setFormStep(0);
    setVisible(false);
    setEditingTask(null);
    setSelectedBusinessScopeId(undefined);
    setSelectedPackage(null);
    setSelectedTemplate(null);
    setHosts([]);
    setServiceLink(null);
    setPrefillHostIds([]);
    form.resetFields();
    clearTaskEditIntent();
  }, [clearTaskEditIntent, form]);

  const openCreate = async () => {
    setTargetResolution(null);
    setFormStep(0);
    setServiceLink(null);
    setPrefillHostIds([]);
    setEditingTask(null);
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
      executorType: nextPackage?.templateCode === 'nginx_systemd' ? 'ssh' : 'manual',
      action: defaultTemplate?.defaultAction || 'install',
      templateParams: buildInitialTaskTemplateParams(defaultTemplate?.parameterSchema || {}),
      targetIds: [],
    });
    setSourceKind(defaultTemplate ? 'template' : 'package');
    setTaskAction((defaultTemplate?.defaultAction as TaskFormValues['action']) || 'install');
    setVisible(true);
  };

  const openEdit = useCallback(async (row: DeployTaskRow, isCurrent: () => boolean = () => true) => {
    setTargetResolution(null);
    setFormStep(0);
    setEditingTask(row);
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
    setVisible(true);
  }, [form, loadOptions, loadScopedHosts]);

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

  // A service instance can hand off a create intent through the route. Consume it
  // once: open the existing create modal, bind the service/instance linkage and
  // scope the target selector to the instance host, then strip the intent params.
  const routeCreateKey = routeCreateFor === 'service-instance' && routeCreateServiceInstanceId > 0
    ? `${routeCreateServiceInstanceId}:${routeCreateScopeId}:${routeCreateHostId}`
    : '';
  const createIntentCallbacks = useRef({ openCreate, clearCreateIntent, loadScopedHosts, form, t });
  useEffect(() => {
    createIntentCallbacks.current = { openCreate, clearCreateIntent, loadScopedHosts, form, t };
  });
  useEffect(() => {
    if (!routeCreateKey || !canCreate || createIntentHandled.current === routeCreateKey) return;
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      // Mark the intent as consumed only when it actually starts running; React
      // StrictMode re-invokes this effect and would otherwise cancel the timer
      // after the marker was already set, leaving the modal closed.
      createIntentHandled.current = routeCreateKey;
      void (async () => {
        const current = createIntentCallbacks.current;
        await current.openCreate();
        if (cancelled) return;
        setServiceLink({ serviceId: routeCreateServiceId, serviceInstanceId: routeCreateServiceInstanceId });
        if (routeCreateHostId > 0) {
          setPrefillHostIds([routeCreateHostId]);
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
      })();
    }, 0);
    return () => { cancelled = true; globalThis.clearTimeout(timer); };
  }, [canCreate, routeCreateHostId, routeCreateKey, routeCreateScopeId, routeCreateServiceId, routeCreateServiceInstanceId, routeCreateServiceName]);

  const handleSubmit = async () => {
    const values = await form.validate();
    if (values.targetType === 'host' && (!targetResolution || targetResolution.selection.businessScopeId !== values.businessScopeId || targetResolution.unavailableCount > 0 || targetResolution.ineligibleCount > 0 || targetResolution.hosts.length === 0)) {
      Message.warning(t('business.deploy.selection.required')); return;
    }
    const payload: DeployTaskPayload = {
      name: values.name,
      action: values.action,
      targetType: values.targetType,
      targetIds: values.targetIds,
      executorType: values.executorType,
      targetSelection: values.targetType === 'host' ? targetResolution?.selection : undefined,
      scopeVersion: values.targetType === 'host' ? targetResolution?.scopeVersion : undefined,
      businessScopeId: values.targetType === 'host' ? values.businessScopeId : undefined,
      remark: values.remark,
    };
    if (values.sourceKind === 'template') {
      payload.templateId = values.templateId;
    } else {
      payload.packageId = values.packageId as number;
    }
    if (Object.keys(runtimeParameterSchema).length > 0) {
      payload.templateParams = {
        action: values.action || 'install',
        ...buildTaskTemplateParams(values.templateParams, runtimeParameterSchema),
      };
    } else if (editingTask) {
      payload.templateParams = {};
    }
    if (payload.templateParams) {
      const secretSubmission = buildTaskSecretSubmission(
        values.templateParams,
        runtimeSecretFieldMap,
        editingTask,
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
    setSubmitting(true);
    try {
      if (editingTask) {
        if (values.sourceKind === 'template') {
          payload.packageId = undefined;
        } else {
          payload.templateId = 0;
        }
        await updateDeployTask(editingTask.id, payload);
        Message.success(t('common.updateSuccess'));
      } else {
        await createDeployTask({
          ...payload,
          ...(serviceLink ? { serviceId: serviceLink.serviceId, serviceInstanceId: serviceLink.serviceInstanceId } : {}),
        });
        Message.success(t('common.createSuccess'));
      }
      closeTaskModal();
      await loadData();
    } finally {
      setSubmitting(false);
    }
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
    void getDeployCredentialList()
      .then(setCredentials)
      .catch(() => setCredentials([]));
  };

  const submitStart = async () => {
    if (!startingTask) {
      return;
    }
    const values = await startForm.validate();
    setStartSubmitting(true);
    try {
      await handleStart(startingTask, values);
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

  const handleBatchCancel = async () => {
    if (selectedRowKeys.length === 0) {
      return;
    }
    setSubmitting(true);
    try {
      const candidates = data.filter(
        (item) =>
          selectedRowKeys.includes(item.id) && ['pending', 'running'].includes(item.status),
      );
      setCommandFeedback(null);
      const results = await Promise.allSettled(candidates.map((item) => cancelDeployTask(item.id, item.stateVersion)));
      const succeeded = candidates.filter((_, index) => results[index].status === 'fulfilled').map((item) => item.id);
      setSelectedRowKeys((current) => current.filter((key) => !succeeded.includes(Number(key))));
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

  const openDetail = async (id: number) => {
    setDetailVisible(true);
    setDetailLoading(true);
    try {
      setDetailTask(await getDeployTaskDetail(id));
    } finally {
      setDetailLoading(false);
    }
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
    () =>
      selectedRowKeys.length === 0 ||
      !data.some(
        (item) =>
          selectedRowKeys.includes(item.id) &&
          ['pending', 'running'].includes(item.status),
      ) ||
      submitting,
    [data, selectedRowKeys, submitting],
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
            canCreate ? (
              <ListHeaderActions
                utility={(
                  <Button icon={<IconDownload />} disabled={!canExport} onClick={() => { void exportDeployTasks({ keyword: queryKeyword, status: queryStatus, businessScopeId: queryBusinessScopeId }); }}>{t('common.export')}</Button>
                )}
                primary={
                  <Button type="primary" icon={<IconPlus />} onClick={() => openCreate()}>
                    {t('common.add')}
                  </Button>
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
        title={t('business.deploy.task.hero.summaryTitle')}
        visible={governanceRail.expanded}
        onClose={governanceRail.close}
        noteTitle={t('business.deploy.task.hero.sideLead')}
        noteDescription={t('business.deploy.task.hero.sideDesc')}
      >
        <GovernanceRailSummary items={governanceSummaryItems} />
      </GovernanceInsightDrawer>
      <DeployTaskDetailModal
        t={t}
        visible={detailVisible}
        loading={detailLoading}
        task={detailTask}
        onClose={() => {
          setDetailVisible(false);
          setDetailTask(null);
        }}
      />
      <DeployTaskFormModal
        t={t}
        visible={visible}
        editingTask={editingTask}
        form={form}
        onClose={closeTaskModal}
        onSubmit={handleSubmit}
        submitting={submitting}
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
        setStep={setFormStep}
        targetReady={targetReady}
        targetSummary={targetSummary}
        serviceLink={serviceLink}
        targetType={targetType}
        setTargetType={(type) => { setTargetResolution(null); setTargetType(type); }}
        setSelectedBusinessScopeId={(id) => { setTargetResolution(null); setSelectedBusinessScopeId(id); }}
        setHosts={setHosts}
        loadScopedHosts={loadScopedHosts}
        scopeOptions={scopeOptions}
        selectedBusinessScopeId={selectedBusinessScopeId}
        targetOptions={targetOptions}
        executorTypeDisabled={Boolean(selectedRuntimeTemplateEntry)}
        targetSelector={visible && targetType === 'host' && selectedBusinessScopeId ? <DeployTargetSelector key={`${selectedBusinessScopeId}:${editingTask?.id || 'new'}:${prefillHostIds.join('-')}`} scopeId={selectedBusinessScopeId} initial={editingTask?.targetSelection} initialHostIds={editingTask?.businessScopeId === selectedBusinessScopeId ? editingTask.targetIds : (prefillHostIds.length > 0 ? prefillHostIds : undefined)} groups={flattenGroups(groups).map((group) => ({ id: group.id, label: group.name }))} onChange={(result) => { setTargetResolution(result); form.setFieldValue('targetIds', result?.hosts.map((host) => host.id) || []); }} /> : undefined}
      />
      {previewRequest && <DeployTaskPreview key={`${previewRequest.taskId}:${JSON.stringify(previewRequest.payload)}`} taskId={previewRequest.taskId} payload={previewRequest.payload} onClose={() => setPreviewRequest(null)} onStarted={async () => { setPreviewRequest(null); Message.success(t('business.deploy.task.startSuccess')); await loadData(); }} />}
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

interface DeployTaskDetailModalProps {
  t: TFunction;
  visible: boolean;
  loading: boolean;
  task: DeployTaskRow | null;
  onClose: () => void;
}

function DeployTaskDetailModal({ t, visible, loading, task, onClose }: Readonly<DeployTaskDetailModalProps>) {
  return (
    <AppModal
      title={task?.name || t('operations.deploy.task.detail')}
      visible={visible}
      footer={null}
      size="detail"
      onCancel={onClose}
    >
      {loading ? <PageLoading /> : null}
      {!loading && !task ? (
        <PageEmpty description={t('common.loadFailedDesc')} />
      ) : null}
      {!loading && task ? (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Descriptions
            column={2}
            data={[
              {
                label: t('business.deploy.task.source'),
                value: task.templateName
                  ? `${task.templateName} ${task.templateVersion}`
                  : t('business.deploy.task.sourcePackage'),
              },
              {
                label: t('business.deploy.task.package'),
                value: `${task.packageName} ${task.packageVersion}`,
              },
              {
                label: t('business.deploy.task.action'),
                value: t(`business.deploy.task.action.${task.action || 'install'}`),
              },
              {
                label: t('business.deploy.task.status'),
                value: t(`business.deploy.task.status.${task.status}`),
              },
              {
                label: t('business.deploy.task.targetType'),
                value: t(`business.deploy.task.targetType.${task.targetType}`),
              },
              {
                label: t('business.deploy.task.businessScope'),
                value: task.businessScopeName || '-',
              },
              {
                label: t('business.deploy.task.executorType'),
                value: t(`business.deploy.task.executorType.${task.executorType}`),
              },
              {
                label: t('business.deploy.task.startedAt'),
                value: task.startedAt || '-',
              },
              {
                label: t('business.deploy.task.finishedAt'),
                value: task.finishedAt || '-',
              },
              {
                label: t('business.deploy.task.duration'),
                value: task.durationSeconds ? `${task.durationSeconds}s` : '-',
              },
              { label: t('business.deploy.task.hostCount'), value: task.hostCount || 0 },
              { label: t('business.deploy.task.remark'), value: task.remark || '-' },
            ]}
          />
          {(task.hosts || []).length > 0 ? (
            task.hosts.map((host) => (
              <Card key={host.id} className="page-panel">
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <Space direction="vertical" size={2}>
                      <Typography.Text style={{ fontWeight: 600 }}>{host.hostname}</Typography.Text>
                      <Typography.Text type="secondary">
                        {host.hostIp}
                        {host.startedAt ? ` / ${formatDateTime(host.startedAt)}` : ''}
                        {host.durationSeconds ? ` / ${host.durationSeconds}s` : ''}
                      </Typography.Text>
                    </Space>
                    <Tag color={statusColorMap[host.status] || 'gray'}>
                      {t(`business.deploy.task.hostStatus.${host.status}`)}
                    </Tag>
                  </div>
                  <AppTable
                    rowKey={(item) => `${host.id}-${item.phase || ''}-${item.at || ''}`}
                    columns={[
                      {
                        title: t('business.deploy.task.step'),
                        width: 220,
                        render: (_: unknown, row: Record<string, string | undefined>) => (
                          <Space direction="vertical" size={2}>
                            <span>{row.stepName || row.packageName || '-'}</span>
                            <Typography.Text type="secondary">
                              {row.action ? t(`business.deploy.task.action.${row.action}`) : '-'}
                            </Typography.Text>
                          </Space>
                        ),
                      },
                      {
                        title: t('business.deploy.task.phase'),
                        dataIndex: 'phase',
                        width: 120,
                        render: (value: unknown) =>
                          value ? <Tag>{t(`business.deploy.task.phase.${stringifyValue(value, '')}`)}</Tag> : '-',
                      },
                      {
                        title: t('business.deploy.task.startedAt'),
                        dataIndex: 'at',
                        width: 180,
                        render: (value: unknown) =>
                          value ? formatDateTime(stringifyValue(value, '')) : '-',
                      },
                      { title: t('business.deploy.task.message'), dataIndex: 'message', ellipsis: true },
                    ]}
                    data={host.traceSteps || []}
                    pagination={false}
                    size="small"
                  />
                  <Divider style={{ margin: '0' }} />
                  <Descriptions
                    column={1}
                    data={[
                      {
                        label: t('business.deploy.task.stdout'),
                        value: (
                          <Typography.Paragraph className="deploy-page__log" copyable={Boolean(host.stdout)}>
                            {host.stdout || '-'}
                          </Typography.Paragraph>
                        ),
                      },
                      {
                        label: t('business.deploy.task.stderr'),
                        value: (
                          <Typography.Paragraph className="deploy-page__log" copyable={Boolean(host.stderr)}>
                            {host.stderr || '-'}
                          </Typography.Paragraph>
                        ),
                      },
                    ]}
                  />
                </Space>
              </Card>
            ))
          ) : (
            <PageEmpty description={t('business.deploy.task.hostEmpty')} />
          )}
        </Space>
      ) : null}
    </AppModal>
  );
}

interface DeployTaskFormModalProps {
  t: TFunction;
  visible: boolean;
  editingTask: DeployTaskRow | null;
  form: FormInstance<TaskFormValues>;
  onClose: () => void;
  onSubmit: () => void;
  submitting: boolean;
  sourceKind: 'template' | 'package';
  setSourceKind: (kind: 'template' | 'package') => void;
  setSelectedTemplate: (template: DeployTemplateRow | null) => void;
  setSelectedPackage: (pkg: DeployPackageRow | null) => void;
  setTaskAction: (action: DeployAction) => void;
  templates: DeployTemplateRow[];
  resolveTemplatePackage: (template?: DeployTemplateRow | null) => DeployPackageRow | null;
  packages: DeployPackageRow[];
  selectedRuntimePackage: DeployPackageRow | null;
  selectedTemplate: DeployTemplateRow | null;
  runtimeParameterSchema: Record<string, unknown>;
  runtimeSecretFieldMap: Record<string, string>;
  selectedRuntimeIsNginxTemplate: boolean;
  taskAction: DeployAction;
  step: number;
  setStep: (step: number) => void;
  targetReady: boolean;
  targetSummary: string;
  serviceLink: { serviceId: number; serviceInstanceId: number } | null;
  targetType: 'host' | 'group';
  setTargetType: (type: 'host' | 'group') => void;
  setSelectedBusinessScopeId: (id: number | undefined) => void;
  setHosts: (hosts: HostRow[]) => void;
  loadScopedHosts: (businessScopeId?: number) => Promise<void>;
  scopeOptions: BizScopeOptionItem[];
  selectedBusinessScopeId: number | undefined;
  targetOptions: Array<{ id: number; label: string }>;
  executorTypeDisabled: boolean;
  targetSelector?: ReactNode;
}

function DeployTaskFormModal({
  t,
  visible,
  editingTask,
  form,
  onClose,
  onSubmit,
  submitting,
  sourceKind,
  setSourceKind,
  setSelectedTemplate,
  setSelectedPackage,
  setTaskAction,
  templates,
  resolveTemplatePackage,
  packages,
  selectedRuntimePackage,
  selectedTemplate,
  runtimeParameterSchema,
  runtimeSecretFieldMap,
  selectedRuntimeIsNginxTemplate,
  taskAction,
  step,
  setStep,
  targetReady,
  targetSummary,
  serviceLink,
  targetType,
  setTargetType,
  setSelectedBusinessScopeId,
  setHosts,
  loadScopedHosts,
  scopeOptions,
  selectedBusinessScopeId,
  targetOptions,
  executorTypeDisabled,
  targetSelector,
}: Readonly<DeployTaskFormModalProps>) {
  const stepTitles = [
    t('business.deploy.task.wizard.stepSource'),
    t('business.deploy.task.wizard.stepTargets'),
    t('business.deploy.task.wizard.stepReview'),
  ];
  const validateStep = async (): Promise<boolean> => {
    if (step === 0) {
      const fields = [
        'name',
        'sourceKind',
        sourceKind === 'template' ? 'templateId' : 'packageId',
        'action',
        ...Object.keys(runtimeParameterSchema).map((key) => `templateParams.${key}`),
      ];
      try { await form.validate(fields as (keyof TaskFormValues)[]); } catch { return false; }
    }
    if (step === 1) {
      try { await form.validate(['targetType', 'businessScopeId', 'targetIds', 'executorType']); } catch { return false; }
      if (targetType === 'host' && !targetReady) { Message.warning(t('business.deploy.selection.required')); return false; }
    }
    return true;
  };
  const goToStep = async (next: number) => {
    if (next > step && !(await validateStep())) return;
    setStep(next);
  };
  const values = form.getFieldsValue() as Partial<TaskFormValues>;
  const summarySource = selectedRuntimePackage;
  const parameterKeys = Object.keys(runtimeParameterSchema);
  return (
    <AppModal
      title={editingTask ? t('business.deploy.task.editTitle') : t('business.deploy.task.createTitle')}
      visible={visible}
      footer={null}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <ol className="deploy-wizard-steps" aria-label={t('business.deploy.task.wizard.progress')}>
          {stepTitles.map((title, index) => (
            <li key={title} className={index === step ? 'is-active' : index < step ? 'is-complete' : undefined} aria-current={index === step ? 'step' : undefined}>
              <span className="deploy-wizard-steps__index" aria-hidden="true">{index + 1}</span>
              <span>{title}</span>
            </li>
          ))}
        </ol>
        {serviceLink && <Alert type="success" content={t('business.deploy.task.wizard.instanceLinked', { id: serviceLink.serviceInstanceId })} />}
        <div hidden={step !== 0}>
        <Form.Item field="name" label={t('business.deploy.task.name')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item field="sourceKind" label={t('business.deploy.task.source')} initialValue="template">
          <Select
            onChange={(value) => {
              const nextSource = value as 'template' | 'package';
              setSourceKind(nextSource);
              setSelectedTemplate(null);
              setSelectedPackage(null);
              form.setFieldValue('templateId', undefined);
              form.setFieldValue('packageId', undefined);
              form.setFieldValue('templateParams', {});
              form.setFieldValue('executorType', 'manual');
              form.setFieldValue('action', 'install');
              setTaskAction('install');
            }}
          >
            <Select.Option value="template">{t('business.deploy.task.sourceTemplate')}</Select.Option>
            <Select.Option value="package">{t('business.deploy.task.sourcePackage')}</Select.Option>
          </Select>
        </Form.Item>
        {sourceKind === 'template' ? (
          <Form.Item field="templateId" label={t('operations.deploy.template.menu')} rules={[{ required: true }]}>
            <Select
              showSearch
              allowClear
              onChange={(value) => {
                const nextTemplate = templates.find((item) => item.id === value) || null;
                const nextPackage = resolveTemplatePackage(nextTemplate);
                setSelectedTemplate(nextTemplate);
                setSelectedPackage(null);
                form.setFieldValue('action', nextTemplate?.defaultAction || 'install');
                form.setFieldValue('executorType', nextPackage?.templateCode === 'nginx_systemd' ? 'ssh' : 'manual');
                form.setFieldValue('templateParams', buildInitialTaskTemplateParams(nextTemplate?.parameterSchema || {}));
                setTaskAction((nextTemplate?.defaultAction as TaskFormValues['action']) || 'install');
              }}
            >
              {templates.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name} {item.version}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
        ) : (
          <Form.Item field="packageId" label={t('business.deploy.task.package')} rules={[{ required: true }]}>
            <Select
              showSearch
              allowClear
              onChange={(value) => {
                const nextPackage = packages.find((item) => item.id === value) || null;
                setSelectedPackage(nextPackage);
                setSelectedTemplate(null);
                const nextTemplateEntry = getDeployFixedTemplateCatalogEntry(nextPackage?.templateCode);
                if (nextTemplateEntry) {
                  form.setFieldValue('executorType', 'ssh');
                  form.setFieldValue('templateParams', buildInitialTaskTemplateParams(buildDeployTemplateDefaultParameters(nextTemplateEntry.code)));
                } else {
                  form.setFieldValue('executorType', 'manual');
                  form.setFieldValue('templateParams', {});
                }
              }}
            >
              {packages.map((item) => (
                <Select.Option key={item.id} value={item.id}>{item.name} {item.version}</Select.Option>
              ))}
            </Select>
          </Form.Item>
        )}
        {selectedRuntimePackage ? (
          <div style={{ marginBottom: 16, padding: 12, borderRadius: 6, background: 'var(--panel-muted)' }}>
            <Space direction="vertical" size={4}>
              <Typography.Text style={{ fontWeight: 500 }}>
                {`${selectedRuntimePackage.name} ${selectedRuntimePackage.version}`}
              </Typography.Text>
              <Typography.Text type="secondary">
                {sourceKind === 'template'
                  ? t('business.deploy.task.templateSourceHint', { count: selectedTemplate?.stepCount || 0 })
                  : t('business.deploy.task.packageSourceHint')}
              </Typography.Text>
            </Space>
          </div>
        ) : null}
        <Form.Item field="action" label={t('business.deploy.task.action')} initialValue="install">
          <Select
            onChange={(value) => {
              const nextAction = value as TaskFormValues['action'];
              setTaskAction(nextAction);
            }}
          >
            <Select.Option value="install">{t('business.deploy.task.action.install')}</Select.Option>
            <Select.Option value="uninstall">{t('business.deploy.task.action.uninstall')}</Select.Option>
            <Select.Option value="upgrade">{t('business.deploy.task.action.upgrade')}</Select.Option>
            <Select.Option value="reinstall">{t('business.deploy.task.action.reinstall')}</Select.Option>
          </Select>
        </Form.Item>
        {Object.keys(runtimeParameterSchema).length > 0 ? (
          <>
            <div style={{ marginBottom: 16, padding: 12, borderRadius: 6, background: 'var(--panel-muted)', color: 'var(--text-tertiary)', fontSize: 12 }}>
              {selectedRuntimeIsNginxTemplate
                ? t('business.deploy.task.templateParams.nginxHint')
                : t('business.deploy.task.templateParams.dynamicHint')}
            </div>
            {Object.entries(runtimeParameterSchema).map(([key, value]) => {
              const secretKey = runtimeSecretFieldMap[key];
              const persisted = editingTask?.templateParams?.[key];
              const hasExistingSecret = Boolean(secretKey && (
                editingTask?.secretPresence?.some((item) => item.key === secretKey && item.present) ||
                isDeploySecretSentinel(persisted) ||
                (typeof persisted === 'string' && persisted.trim() !== '')
              ));
              return (
                <Form.Item
                  key={key}
                  field={`templateParams.${key}`}
                  label={buildTemplateParamLabel(t, key)}
                  rules={taskAction === 'uninstall' || hasExistingSecret ? [] : [{ required: true }]}
                  extra={hasExistingSecret ? t('business.deploy.task.templateParams.secretKeepHint') : undefined}
                >
                  {secretKey
                    ? <PasswordInput autoComplete="new-password" />
                    : <Input placeholder={stringifyValue(value, '')} />}
                </Form.Item>
              );
            })}
          </>
        ) : null}
        </div>
        <div hidden={step !== 1}>
        <Form.Item field="targetType" label={t('business.deploy.task.targetType')} initialValue="host">
          <Select
            onChange={(value) => {
              const nextType = value as 'host' | 'group';
              setTargetType(nextType);
              setSelectedBusinessScopeId(undefined);
              setHosts([]);
              form.setFieldValue('businessScopeId', undefined);
              form.setFieldValue('targetIds', []);
            }}
          >
            <Select.Option value="host">{t('business.deploy.task.targetType.host')}</Select.Option>
            <Select.Option value="group">{t('business.deploy.task.targetType.group')}</Select.Option>
          </Select>
        </Form.Item>
        {targetType === 'host' ? (
          <Form.Item
            field="businessScopeId"
            label={t('business.deploy.task.businessScope')}
            rules={[{ required: true }]}
          >
            <Select
              allowClear
              placeholder={t('business.deploy.task.businessScopePlaceholder')}
              onChange={(value) => {
                const nextScopeId = value || undefined;
                setSelectedBusinessScopeId(nextScopeId);
                form.setFieldValue('targetIds', []);
                void loadScopedHosts(nextScopeId);
              }}
            >
              {scopeOptions.map((item) => (
                <Select.Option key={item.id} value={item.id}>
                  {item.name}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
        ) : null}
        {targetSelector || (
        <Form.Item field="targetIds" label={t('business.deploy.task.targets')} rules={[{ required: true }]}>
          <Select
            mode="multiple"
            disabled={targetType === 'host' && !selectedBusinessScopeId}
            placeholder={
              targetType === 'host' && !selectedBusinessScopeId
                ? t('business.deploy.task.targetsPlaceholder')
                : undefined
            }
          >
            {targetOptions.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.label}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        )}
        <Form.Item field="executorType" label={t('business.deploy.task.executorType')} initialValue="manual">
          <Select disabled={executorTypeDisabled}>
            <Select.Option value="manual">{t('business.deploy.task.executorType.manual')}</Select.Option>
            <Select.Option value="simulated">{t('business.deploy.task.executorType.simulated')}</Select.Option>
            <Select.Option value="ssh">{t('business.deploy.task.executorType.ssh')}</Select.Option>
          </Select>
        </Form.Item>
        <Form.Item field="remark" label={t('business.deploy.task.remark')}>
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
        </Form.Item>
        </div>
        <div hidden={step !== 2}>
          <Descriptions
            column={1}
            data={[
              // Review step intentionally omits a wrapper title; the step indicator names it.
              { label: t('business.deploy.task.name'), value: values.name || '—' },
              { label: t('business.deploy.task.source'), value: t(`business.deploy.task.source${sourceKind === 'template' ? 'Template' : 'Package'}`) },
              {
                label: sourceKind === 'template' ? t('operations.deploy.template.menu') : t('business.deploy.task.package'),
                value: summarySource ? `${summarySource.name} ${summarySource.version}` : '—',
              },
              { label: t('business.deploy.task.action'), value: t(`business.deploy.task.action.${values.action || 'install'}`) },
              {
                label: t('business.deploy.task.businessScope'),
                value: targetType === 'host' ? scopeOptions.find((item) => item.id === selectedBusinessScopeId)?.name || '—' : '—',
              },
              {
                label: t('business.deploy.task.targets'),
                value: (
                  <Space direction="vertical" size={2}>
                    <span>{targetSummary || '—'}</span>
                    {targetType === 'host' && !targetReady ? <Typography.Text type="warning">{t('business.deploy.selection.required')}</Typography.Text> : null}
                  </Space>
                ),
              },
              {
                label: t('business.deploy.task.executorType'),
                value: values.executorType ? t(`business.deploy.task.executorType.${values.executorType}`) : '—',
              },
              ...(parameterKeys.length > 0 ? [{
                label: t('business.deploy.task.wizard.parameters'),
                value: (
                  <Space direction="vertical" size={2}>
                    {parameterKeys.map((key) => {
                      const secretKey = runtimeSecretFieldMap[key];
                      const current = (values.templateParams as Record<string, string> | undefined)?.[key];
                      const existing = editingTask?.secretPresence?.some((item) => item.key === secretKey && item.present);
                      const display = secretKey
                        ? (current?.trim() ? t('business.deploy.task.wizard.maskedSecret') : existing ? t('business.deploy.task.wizard.keptSecret') : '—')
                        : (current ?? '—');
                      return <span key={key}>{`${buildTemplateParamLabel(t, key)}：${display}`}</span>;
                    })}
                  </Space>
                ),
              }] : []),
              ...(values.remark ? [{ label: t('business.deploy.task.remark'), value: values.remark }] : []),
            ]}
          />
          <Alert type="info" content={t('business.deploy.task.wizard.previewHint')} />
        </div>
        <div className="deploy-wizard-actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Space>
            {step > 0 ? <Button onClick={() => setStep(step - 1)}>{t('business.deploy.task.wizard.back')}</Button> : null}
            {step < 2 ? <Button type="primary" onClick={() => void goToStep(step + 1)}>{t('business.deploy.task.wizard.next')}</Button> : null}
            {step === 2 ? (
              <Button type="primary" loading={submitting} onClick={onSubmit}>
                {editingTask ? t('business.deploy.task.wizard.submitUpdate') : t('business.deploy.task.wizard.submitCreate')}
              </Button>
            ) : null}
          </Space>
        </div>
      </Form>
    </AppModal>
  );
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
        <Form.Item field="hostFingerprint" label={t('business.deploy.task.hostFingerprint')} rules={[{ required: true }]}>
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

function stringifyValue(value: unknown, fallback: string): string {
  if (value == null) {
    return fallback;
  }
  if (typeof value === 'object' || typeof value === 'function') {
    return JSON.stringify(value) ?? fallback;
  }
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint' ||
    typeof value === 'symbol'
  ) {
    return String(value);
  }
  return fallback;
}

function buildInitialTaskTemplateParams(schema: Record<string, unknown>) {
  const result: Record<string, string> = {};
  Object.entries(schema || {}).forEach(([key, value]) => {
    if (value == null) {
      return;
    }
    result[key] = stringifyValue(value, '');
  });
  return result;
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
      const trimmed = stringifyValue(value, '').trim();
      if (trimmed) {
        result[key] = trimmed;
      }
    }
  });
  return result;
}

function buildTemplateParamLabel(t: (key: string) => string, key: string) {
  if (key === 'installRoot') {
    return t('business.deploy.task.templateParams.installRoot');
  }
  if (key === 'serviceName') {
    return t('business.deploy.task.templateParams.serviceName');
  }
  if (key === 'dataRoot') {
    return t('business.deploy.task.templateParams.dataRoot');
  }
  if (key === 'port') {
    return t('business.deploy.task.templateParams.port');
  }
  if (key === 'version') {
    return t('business.deploy.task.templateParams.version');
  }
  if (key === 'rootPassword') {
    return t('business.deploy.task.templateParams.rootPassword');
  }
  if (key === 'requirePassword') {
    return t('business.deploy.task.templateParams.requirePassword');
  }
  if (key === 'adminPassword') {
    return t('business.deploy.task.templateParams.adminPassword');
  }
  return key;
}

function flattenGroups(groups: GroupRow[]): GroupRow[] {
  return groups.flatMap((group) => [group, ...flattenGroups(group.children || [])]);
}
