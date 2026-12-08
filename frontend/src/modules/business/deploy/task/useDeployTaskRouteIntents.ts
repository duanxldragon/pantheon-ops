import { useCallback, useEffect, useRef, useState } from 'react';
import { Message } from '@arco-design/web-react';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import type { TFunction } from 'i18next';
import type { NavigateFunction, SetURLSearchParams } from 'react-router-dom';
import { isForbiddenRequestError, isRequestError } from '../../../../api/request';
import { getBizScopeDetail, getEnvironmentOptions } from '../../bizscope/api';
import { getHostDetail } from '../../cmdb/host/api';
import {
  getApplicationList,
  getServiceInstanceList,
  type ApplicationRow,
} from '../../service/api';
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
          setServiceLink({
            serviceId: routeCreateServiceId,
            serviceInstanceId: routeCreateServiceInstanceId,
          });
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
              ...(routeCreateServiceName
                ? {
                    name: current.t('business.deploy.task.createForInstanceName', {
                      name: routeCreateServiceName,
                    }),
                  }
                : {}),
            });
          }
          current.clearCreateIntent();
          return;
        }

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
            void getApplicationList({
              businessScopeId: host.businessScopeId,
              status: 'active',
              page: 1,
              pageSize: 50,
            })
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
  const prefillSourceKey =
    routePrefillTemplateId > 0
      ? `tpl:${routePrefillTemplateId}`
      : routePrefillPackageId > 0
        ? `pkg:${routePrefillPackageId}`
        : '';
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
          setSourceKind('template');
          const matchedTemplate =
            availableTemplates.find((item) => item.id === routePrefillTemplateId) ?? null;
          const templatePkgId =
            matchedTemplate?.packageId || matchedTemplate?.steps?.[0]?.packageId;
          const matchedTemplatePkg = templatePkgId
            ? availablePackages.find((item) => item.id === templatePkgId) ?? null
            : null;
          const nextAction = (matchedTemplate?.defaultAction as DeployAction) || 'install';
          setSelectedTemplate(matchedTemplate);
          setSelectedPackage(null);
          setTaskAction(nextAction);
          current.form.setFieldsValue({
            sourceKind: 'template',
            templateId: routePrefillTemplateId,
            packageId: undefined,
            action: nextAction,
            executorType: getDeployFixedTemplateCatalogEntry(matchedTemplatePkg?.templateCode)
              ? 'ssh'
              : 'manual',
            templateParams: buildInitialTaskTemplateParams(
              matchedTemplate?.parameterSchema || {},
            ),
          });
        } else if (routePrefillPackageId > 0) {
          setSourceKind('package');
          const matchedPackage =
            availablePackages.find((item) => item.id === routePrefillPackageId) ?? null;
          const catalogEntry = getDeployFixedTemplateCatalogEntry(matchedPackage?.templateCode);
          setSelectedPackage(matchedPackage);
          setSelectedTemplate(null);
          current.form.setFieldsValue({
            sourceKind: 'package',
            packageId: routePrefillPackageId,
            templateId: undefined,
            executorType: catalogEntry ? 'ssh' : 'manual',
            templateParams: catalogEntry
              ? buildInitialTaskTemplateParams(
                  buildDeployTemplateDefaultParameters(catalogEntry.code),
                )
              : {},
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
