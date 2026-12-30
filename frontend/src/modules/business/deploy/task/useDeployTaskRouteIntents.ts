import { useCallback, useEffect, useRef, useState } from 'react';
import { Message } from '@arco-design/web-react';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import type { TFunction } from 'i18next';
import type { NavigateFunction, SetURLSearchParams } from 'react-router-dom';
import { isForbiddenRequestError, isRequestError } from '../../../../api/request';
import { getBizScopeDetail, getEnvironmentOptions } from '../../bizscope/api';
import { getHostDetail, type HostRow } from '../../cmdb/host/api';
import {
  getApplicationList,
  getServiceInstanceList,
  type ApplicationRow,
} from '../../applications/api';
import {
  getDeployTaskDetail,
  resolveDeployTargets,
  type DeployAction,
  type DeployPackageRow,
  type DeployTaskRow,
  type DeployTargetResolution,
  type DeployTemplateRow,
} from '../api';
import {
  buildDeployTemplateDefaultParameters,
  getDeployFixedTemplateCatalogEntry,
} from '../catalog';
import type { PostDeployLinkageState, TaskFormValues } from './DeployTaskWorkbenchModal';
import { DEFAULT_POST_DEPLOY_LINKAGE } from './deployTaskListHelpers';
import {
  buildInitialTaskTemplateParams,
  deriveVerifiedEnvironment,
  isHostDeployableStatus,
  type HostContextStatus,
  type HostDeployContext,
} from './deployWorkbenchState';

export interface UseDeployTaskRouteIntentsOptions {
  readonly searchParams: URLSearchParams;
  readonly setSearchParams: SetURLSearchParams;
  readonly navigate: NavigateFunction;
  readonly form: FormInstance<TaskFormValues>;
  readonly t: TFunction;
  readonly canCreate: boolean;
  readonly canUpdate: boolean;
  readonly canDetail: boolean;
  readonly canStart: boolean;
  readonly canCreateService: boolean;
  readonly canViewBizScope: boolean;
  readonly canViewBizScopeEnv: boolean;
  readonly canViewServiceInstances: boolean;
  readonly templates: DeployTemplateRow[];
  readonly packages: DeployPackageRow[];
  readonly openCreate: (
    initialHostContext?: HostDeployContext,
  ) => Promise<{ packages: DeployPackageRow[]; templates: DeployTemplateRow[] }>;
  readonly openEdit: (
    row: DeployTaskRow,
    isCurrent?: () => boolean,
    initialStep?: number,
  ) => Promise<void>;
  readonly clearTaskEditIntent: () => void;
  readonly clearCreateIntent: () => void;
  readonly syncWorkbenchParams: (taskId?: number, stepName?: string, hostIdParam?: number) => void;
  readonly loadScopedHosts: (businessScopeId?: number) => Promise<void>;
  readonly setVisible: (visible: boolean) => void;
  readonly setHostContext: (context: HostDeployContext) => void;
  readonly setServiceLink: (
    link: { serviceId: number; serviceInstanceId: number } | null,
  ) => void;
  readonly setPrefillHostIds: (ids: number[]) => void;
  readonly setOriginHostId: (id: number | undefined) => void;
  readonly setSelectedBusinessScopeId: (id: number | undefined) => void;
  readonly setTargetResolution: (res: DeployTargetResolution | null) => void;
  readonly setSelectedEnvironment: (env: string | undefined) => void;
  readonly setPostDeployLinkage: (state: PostDeployLinkageState) => void;
  readonly setApplications: (apps: ApplicationRow[]) => void;
  readonly setSourceKind: (kind: 'template' | 'package') => void;
  readonly setTaskAction: (action: DeployAction) => void;
  readonly setSelectedTemplate: (tpl: DeployTemplateRow | null) => void;
  readonly setSelectedPackage: (pkg: DeployPackageRow | null) => void;
}

type CreateIntentCallbacks = {
  openCreate: UseDeployTaskRouteIntentsOptions['openCreate'];
  clearCreateIntent: () => void;
  loadScopedHosts: (businessScopeId?: number) => Promise<void>;
  form: FormInstance<TaskFormValues>;
  t: TFunction;
  canViewBizScope: boolean;
  canViewBizScopeEnv: boolean;
  canViewServiceInstances: boolean;
};

function buildRouteCreateKey(
  routeCreateFor: string,
  routeCreateServiceInstanceId: number,
  routeCreateScopeId: number,
  routeCreateHostId: number,
): string {
  if (routeCreateFor === 'service-instance' && routeCreateServiceInstanceId > 0) {
    return `svc:${routeCreateServiceInstanceId}:${routeCreateScopeId}:${routeCreateHostId}`;
  }
  if (routeCreateFor === 'cmdb-host' && routeCreateHostId > 0) {
    return `host:${routeCreateHostId}:${routeCreateScopeId}`;
  }
  return '';
}

function buildPrefillSourceKey(
  routePrefillTemplateId: number,
  routePrefillPackageId: number,
): string {
  if (routePrefillTemplateId > 0) return `tpl:${routePrefillTemplateId}`;
  if (routePrefillPackageId > 0) return `pkg:${routePrefillPackageId}`;
  return '';
}

function resolveHostContextErrorStatus(err: unknown): HostContextStatus {
  if (isForbiddenRequestError(err)) return 'forbidden';
  if (isRequestError(err) && (err.status === 404 || err.code === 404)) return 'not-found';
  return 'error';
}

function buildTaskDetailUrl(taskId: number, originHostId: number, accepted = false): string {
  const detailParams = new URLSearchParams();
  if (accepted) detailParams.set('accepted', '1');
  if (originHostId > 0) detailParams.set('originHostId', String(originHostId));
  const query = detailParams.toString();
  return query ? `/business/deploy/task/${taskId}?${query}` : `/business/deploy/task/${taskId}`;
}

async function handleServiceInstanceCreateIntent(args: {
  current: CreateIntentCallbacks;
  isCancelled: () => boolean;
  routeCreateServiceId: number;
  routeCreateServiceInstanceId: number;
  routeCreateHostId: number;
  routeCreateScopeId: number;
  routeCreateServiceName: string;
  setServiceLink: UseDeployTaskRouteIntentsOptions['setServiceLink'];
  setPrefillHostIds: (ids: number[]) => void;
  setOriginHostId: (id: number | undefined) => void;
  setSelectedBusinessScopeId: (id: number | undefined) => void;
}): Promise<void> {
  const { current, isCancelled } = args;
  await current.openCreate();
  if (isCancelled()) return;
  args.setServiceLink({
    serviceId: args.routeCreateServiceId,
    serviceInstanceId: args.routeCreateServiceInstanceId,
  });
  if (args.routeCreateHostId > 0) {
    args.setPrefillHostIds([args.routeCreateHostId]);
    args.setOriginHostId(args.routeCreateHostId);
  }
  if (args.routeCreateScopeId > 0) {
    args.setSelectedBusinessScopeId(args.routeCreateScopeId);
    await current.loadScopedHosts(args.routeCreateScopeId);
    if (isCancelled()) return;
    current.form.setFieldsValue({
      businessScopeId: args.routeCreateScopeId,
      ...(args.routeCreateServiceName
        ? {
            name: current.t('business.deploy.task.createForInstanceName', {
              name: args.routeCreateServiceName,
            }),
          }
        : {}),
    });
  }
  current.clearCreateIntent();
}

function checkHostDeployEligibility(
  host: HostRow,
  routeCreateScopeId: number,
): HostDeployContext | null {
  if (!host.businessScopeId || host.businessScopeId <= 0) {
    return {
      status: 'unassigned',
      hostId: host.id,
      host,
      environment: { status: 'missing', options: [] },
      linkedInstances: [],
    };
  }
  if (routeCreateScopeId > 0 && routeCreateScopeId !== host.businessScopeId) {
    return {
      status: 'out-of-scope',
      hostId: host.id,
      host,
      businessScopeId: host.businessScopeId,
      businessScopeName: host.businessScopeName,
      environment: { status: 'missing', options: [] },
      linkedInstances: [],
    };
  }
  if (!isHostDeployableStatus(host.status)) {
    return {
      status: 'ineligible',
      hostId: host.id,
      host,
      businessScopeId: host.businessScopeId,
      businessScopeName: host.businessScopeName,
      environment: { status: 'missing', options: [] },
      linkedInstances: [],
    };
  }
  return null;
}

function fetchHostDeployContextInputs(
  host: HostRow,
  current: CreateIntentCallbacks,
  signal: AbortSignal,
) {
  const businessScopeId = host.businessScopeId as number;
  return Promise.all([
    resolveDeployTargets(
      {
        businessScopeId,
        hostIds: [host.id],
        groupIds: [],
        includeScope: false,
        manual: [],
        excludedIds: [],
      },
      signal,
    ),
    current.canViewBizScopeEnv
      ? getEnvironmentOptions(businessScopeId, true).catch(() => [])
      : Promise.resolve([]),
    current.canViewBizScope
      ? getBizScopeDetail(businessScopeId, signal).catch(() => null)
      : Promise.resolve(null),
    current.canViewServiceInstances
      ? getServiceInstanceList({ hostId: host.id, page: 1, pageSize: 20 }, signal)
          .then((resp) => resp.items)
          .catch(() => [])
      : Promise.resolve([]),
  ]);
}

function isResolvedTargetRejected(resolved: DeployTargetResolution, hostId: number): boolean {
  return (
    resolved.unavailableCount > 0 ||
    resolved.ineligibleCount > 0 ||
    resolved.hosts.length === 0 ||
    !resolved.hosts.some((item) => item.id === hostId)
  );
}

function loadActiveApplicationsForScope(
  businessScopeId: number,
  isCancelled: () => boolean,
  setApplications: (apps: ApplicationRow[]) => void,
): void {
  void getApplicationList({
    businessScopeId,
    status: 'active',
    page: 1,
    pageSize: 50,
  })
    .then((res) => {
      if (!isCancelled()) setApplications(res.items || []);
    })
    .catch(() => {
      if (!isCancelled()) setApplications([]);
    });
}

async function finalizeReadyCmdbHostContext(args: {
  host: HostRow;
  businessScopeId: number;
  scopeName: string | undefined;
  scopeEnvironment: string | undefined;
  resolved: DeployTargetResolution;
  envOptions: Awaited<ReturnType<typeof getEnvironmentOptions>>;
  hostInstances: Awaited<ReturnType<typeof getServiceInstanceList>>['items'];
  current: CreateIntentCallbacks;
  isCancelled: () => boolean;
  canCreateService: boolean;
  setHostContext: (context: HostDeployContext) => void;
  setSelectedBusinessScopeId: (id: number | undefined) => void;
  setPrefillHostIds: (ids: number[]) => void;
  setTargetResolution: (res: DeployTargetResolution | null) => void;
  setSelectedEnvironment: (env: string | undefined) => void;
  setPostDeployLinkage: (state: PostDeployLinkageState) => void;
  setApplications: (apps: ApplicationRow[]) => void;
}): Promise<void> {
  const { host, businessScopeId, current, isCancelled } = args;
  const envState = deriveVerifiedEnvironment({
    envOptions: args.envOptions,
    scopeEnvironment: args.scopeEnvironment,
    host,
    hostInstances: args.hostInstances,
  });
  args.setSelectedBusinessScopeId(businessScopeId);
  args.setPrefillHostIds([host.id]);
  args.setTargetResolution(args.resolved);
  args.setSelectedEnvironment(envState.status === 'unique' ? envState.value : undefined);
  await current.loadScopedHosts(businessScopeId);
  if (isCancelled()) return;

  current.form.setFieldsValue({
    name: current.t('business.deploy.task.createForHostName', { name: host.hostname }),
    targetType: 'host',
    businessScopeId,
    targetIds: [host.id],
  });

  args.setHostContext({
    status: 'ready',
    hostId: host.id,
    host,
    businessScopeId,
    businessScopeName: args.scopeName,
    resolution: args.resolved,
    environment: envState,
    linkedInstances: args.hostInstances,
  });
  args.setPostDeployLinkage(DEFAULT_POST_DEPLOY_LINKAGE);
  if (args.canCreateService && businessScopeId > 0) {
    loadActiveApplicationsForScope(businessScopeId, isCancelled, args.setApplications);
  }
  current.clearCreateIntent();
}

async function handleCmdbHostCreateIntent(args: {
  current: CreateIntentCallbacks;
  signal: AbortSignal;
  isCancelled: () => boolean;
  canCreateService: boolean;
  routeCreateHostId: number;
  routeCreateScopeId: number;
  setVisible: (visible: boolean) => void;
  setHostContext: (context: HostDeployContext) => void;
  setOriginHostId: (id: number | undefined) => void;
  setSelectedBusinessScopeId: (id: number | undefined) => void;
  setPrefillHostIds: (ids: number[]) => void;
  setTargetResolution: (res: DeployTargetResolution | null) => void;
  setSelectedEnvironment: (env: string | undefined) => void;
  setPostDeployLinkage: (state: PostDeployLinkageState) => void;
  setApplications: (apps: ApplicationRow[]) => void;
}): Promise<void> {
  const { current, isCancelled } = args;
  const loadingHostContext: HostDeployContext = {
    status: 'loading',
    hostId: args.routeCreateHostId,
    environment: { status: 'missing', options: [] },
    linkedInstances: [],
  };
  args.setHostContext(loadingHostContext);
  args.setVisible(true);
  await current.openCreate(loadingHostContext);
  if (isCancelled()) return;
  args.setOriginHostId(args.routeCreateHostId);

  try {
    const host = await getHostDetail(args.routeCreateHostId, args.signal, true);
    if (isCancelled()) return;

    const ineligibleContext = checkHostDeployEligibility(host, args.routeCreateScopeId);
    if (ineligibleContext) {
      args.setHostContext(ineligibleContext);
      current.clearCreateIntent();
      return;
    }

    const businessScopeId = host.businessScopeId as number;
    const [resolved, envOptions, scopeDetail, hostInstances] = await fetchHostDeployContextInputs(
      host,
      current,
      args.signal,
    );
    if (isCancelled()) return;

    const scopeName = scopeDetail?.name || host.businessScopeName;
    if (isResolvedTargetRejected(resolved, host.id)) {
      args.setHostContext({
        status: resolved.unavailableCount > 0 ? 'out-of-scope' : 'ineligible',
        hostId: host.id,
        host,
        businessScopeId,
        businessScopeName: scopeName,
        resolution: resolved,
        environment: { status: 'missing', options: [] },
        linkedInstances: hostInstances,
      });
      current.clearCreateIntent();
      return;
    }

    await finalizeReadyCmdbHostContext({
      host,
      businessScopeId,
      scopeName,
      scopeEnvironment: scopeDetail?.environment,
      resolved,
      envOptions,
      hostInstances,
      current,
      isCancelled,
      canCreateService: args.canCreateService,
      setHostContext: args.setHostContext,
      setSelectedBusinessScopeId: args.setSelectedBusinessScopeId,
      setPrefillHostIds: args.setPrefillHostIds,
      setTargetResolution: args.setTargetResolution,
      setSelectedEnvironment: args.setSelectedEnvironment,
      setPostDeployLinkage: args.setPostDeployLinkage,
      setApplications: args.setApplications,
    });
  } catch (err) {
    if (isCancelled()) return;
    args.setHostContext({
      status: resolveHostContextErrorStatus(err),
      hostId: args.routeCreateHostId,
      environment: { status: 'missing', options: [] },
      linkedInstances: [],
    });
    current.clearCreateIntent();
  }
}

function applyTemplateSourcePrefill(args: {
  templateId: number;
  availableTemplates: DeployTemplateRow[];
  availablePackages: DeployPackageRow[];
  form: FormInstance<TaskFormValues>;
  setSourceKind: (kind: 'template' | 'package') => void;
  setSelectedTemplate: (tpl: DeployTemplateRow | null) => void;
  setSelectedPackage: (pkg: DeployPackageRow | null) => void;
  setTaskAction: (action: DeployAction) => void;
}) {
  args.setSourceKind('template');
  const matchedTemplate =
    args.availableTemplates.find((item) => item.id === args.templateId) ?? null;
  const templatePkgId = matchedTemplate?.packageId || matchedTemplate?.steps?.[0]?.packageId;
  const matchedTemplatePkg = templatePkgId
    ? (args.availablePackages.find((item) => item.id === templatePkgId) ?? null)
    : null;
  const nextAction = (matchedTemplate?.defaultAction as DeployAction) || 'install';
  args.setSelectedTemplate(matchedTemplate);
  args.setSelectedPackage(null);
  args.setTaskAction(nextAction);
  args.form.setFieldsValue({
    sourceKind: 'template',
    templateId: args.templateId,
    packageId: undefined,
    action: nextAction,
    executorType: getDeployFixedTemplateCatalogEntry(matchedTemplatePkg?.templateCode)
      ? 'ssh'
      : 'manual',
    templateParams: buildInitialTaskTemplateParams(matchedTemplate?.parameterSchema || {}),
  });
}

function applyPackageSourcePrefill(args: {
  packageId: number;
  availablePackages: DeployPackageRow[];
  form: FormInstance<TaskFormValues>;
  setSourceKind: (kind: 'template' | 'package') => void;
  setSelectedTemplate: (tpl: DeployTemplateRow | null) => void;
  setSelectedPackage: (pkg: DeployPackageRow | null) => void;
}) {
  args.setSourceKind('package');
  const matchedPackage =
    args.availablePackages.find((item) => item.id === args.packageId) ?? null;
  const catalogEntry = getDeployFixedTemplateCatalogEntry(matchedPackage?.templateCode);
  args.setSelectedPackage(matchedPackage);
  args.setSelectedTemplate(null);
  args.form.setFieldsValue({
    sourceKind: 'package',
    packageId: args.packageId,
    templateId: undefined,
    executorType: catalogEntry ? 'ssh' : 'manual',
    templateParams: catalogEntry
      ? buildInitialTaskTemplateParams(buildDeployTemplateDefaultParameters(catalogEntry.code))
      : {},
  });
}

export function useDeployTaskRouteIntents({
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
}: UseDeployTaskRouteIntentsOptions): (key: string) => void {
  const [routeEditHandledId, setRouteEditHandledId] = useState<number | null>(null);
  const createIntentHandled = useRef('');
  const prefillSourceHandled = useRef('');
  const workbenchResumeHandled = useRef('');
  const markWorkbenchResumeHandled = useCallback((key: string) => {
    workbenchResumeHandled.current = key;
  }, []);

  const routeCreateFor = searchParams.get('createFor') ?? '';
  const routeCreateServiceId = Number(searchParams.get('serviceId') || 0);
  const routeCreateServiceInstanceId = Number(searchParams.get('serviceInstanceId') || 0);
  const routeCreateScopeId = Number(searchParams.get('businessScopeId') || 0);
  const routeCreateHostId = Number(searchParams.get('hostId') || 0);
  const routeCreateServiceName = searchParams.get('serviceName') || '';
  const routeWorkbenchTaskId = Number(searchParams.get('workbenchTaskId') || 0);
  const routeWorkbenchStep = searchParams.get('workbenchStep') ?? '';
  const routeOriginHostId = Number(searchParams.get('originHostId') || 0);

  const routeEditCallbacks = useRef({ openEdit, clearTaskEditIntent, t });
  useEffect(() => {
    routeEditCallbacks.current = { openEdit, clearTaskEditIntent, t };
  }, [openEdit, clearTaskEditIntent, t]);

  const routeEditId = Number(searchParams.get('editId') || 0);
  useEffect(() => {
    if (!Number.isSafeInteger(routeEditId) || routeEditId <= 0) {
      const timer = globalThis.setTimeout(() => setRouteEditHandledId(null), 0);
      return () => globalThis.clearTimeout(timer);
    }
    if (!canUpdate || routeEditHandledId === routeEditId) return;
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      void getDeployTaskDetail(routeEditId)
        .then(async (row) => {
          if (cancelled) return;
          await routeEditCallbacks.current.openEdit(row, () => !cancelled);
          if (!cancelled) setRouteEditHandledId(routeEditId);
        })
        .catch(() => {
          if (!cancelled) {
            Message.error(routeEditCallbacks.current.t('common.loadFailed'));
            routeEditCallbacks.current.clearTaskEditIntent();
          }
        });
    }, 0);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [canUpdate, routeEditHandledId, routeEditId]);

  const routeCreateKey = buildRouteCreateKey(
    routeCreateFor,
    routeCreateServiceInstanceId,
    routeCreateScopeId,
    routeCreateHostId,
  );

  const createIntentCallbacks = useRef<CreateIntentCallbacks>({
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
    const isCancelled = () => cancelled;
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => {
      createIntentHandled.current = routeCreateKey;
      const current = createIntentCallbacks.current;
      if (routeCreateFor === 'service-instance') {
        void handleServiceInstanceCreateIntent({
          current,
          isCancelled,
          routeCreateServiceId,
          routeCreateServiceInstanceId,
          routeCreateHostId,
          routeCreateScopeId,
          routeCreateServiceName,
          setServiceLink,
          setPrefillHostIds,
          setOriginHostId,
          setSelectedBusinessScopeId,
        });
        return;
      }
      void handleCmdbHostCreateIntent({
        current,
        signal: controller.signal,
        isCancelled,
        canCreateService,
        routeCreateHostId,
        routeCreateScopeId,
        setVisible,
        setHostContext,
        setOriginHostId,
        setSelectedBusinessScopeId,
        setPrefillHostIds,
        setTargetResolution,
        setSelectedEnvironment,
        setPostDeployLinkage,
        setApplications,
      });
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
    setApplications,
    setHostContext,
    setOriginHostId,
    setPostDeployLinkage,
    setPrefillHostIds,
    setSelectedBusinessScopeId,
    setSelectedEnvironment,
    setServiceLink,
    setTargetResolution,
    setVisible,
  ]);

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
    const allowedInWorkbench = wantsConfirm ? canStart || canUpdate : canUpdate;
    if (!allowedInWorkbench) {
      workbenchResumeHandled.current = workbenchResumeKey;
      navigate(buildTaskDetailUrl(routeWorkbenchTaskId, routeOriginHostId), { replace: true });
      return;
    }
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      workbenchResumeHandled.current = workbenchResumeKey;
      void getDeployTaskDetail(routeWorkbenchTaskId)
        .then(async (row) => {
          if (cancelled) return;
          if (routeOriginHostId > 0) setOriginHostId(routeOriginHostId);
          if (row.status !== 'draft') {
            navigate(
              buildTaskDetailUrl(row.id, routeOriginHostId, row.status === 'pending'),
              { replace: true },
            );
            return;
          }
          await routeEditCallbacks.current.openEdit(row, () => !cancelled, wantsConfirm ? 1 : 0);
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
  }, [
    canDetail,
    canStart,
    canUpdate,
    navigate,
    routeOriginHostId,
    routeWorkbenchStep,
    routeWorkbenchTaskId,
    setOriginHostId,
    syncWorkbenchParams,
    workbenchResumeKey,
  ]);

  const routePrefillTemplateId = Number(searchParams.get('templateId') || 0);
  const routePrefillPackageId = Number(searchParams.get('packageId') || 0);
  const prefillSourceKey = buildPrefillSourceKey(routePrefillTemplateId, routePrefillPackageId);
  useEffect(() => {
    if (!prefillSourceKey || !canCreate || prefillSourceHandled.current === prefillSourceKey)
      return;
    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      prefillSourceHandled.current = prefillSourceKey;
      void (async () => {
        const current = createIntentCallbacks.current;
        const loaded = await current.openCreate();
        if (cancelled) return;
        const availableTemplates = loaded?.templates ?? templates;
        const availablePackages = loaded?.packages ?? packages;
        if (routePrefillTemplateId > 0) {
          applyTemplateSourcePrefill({
            templateId: routePrefillTemplateId,
            availableTemplates,
            availablePackages,
            form: current.form,
            setSourceKind,
            setSelectedTemplate,
            setSelectedPackage,
            setTaskAction,
          });
        } else if (routePrefillPackageId > 0) {
          applyPackageSourcePrefill({
            packageId: routePrefillPackageId,
            availablePackages,
            form: current.form,
            setSourceKind,
            setSelectedTemplate,
            setSelectedPackage,
          });
        }
        const next = new URLSearchParams(searchParams);
        next.delete('templateId');
        next.delete('packageId');
        setSearchParams(next, { replace: true });
      })();
    }, 0);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [
    canCreate,
    packages,
    prefillSourceKey,
    routePrefillPackageId,
    routePrefillTemplateId,
    searchParams,
    setSearchParams,
    setSelectedPackage,
    setSelectedTemplate,
    setSourceKind,
    setTaskAction,
    templates,
  ]);

  return markWorkbenchResumeHandled;
}
