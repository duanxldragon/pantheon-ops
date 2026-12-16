import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Form,
  Message,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from '@arco-design/web-react';
import {
  IconArrowLeft,
  IconDelete,
  IconEdit,
  IconEye,
  IconPlayArrow,
  IconRefresh,
} from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  GovernanceSummaryBar,
  PageContainer,
  PageForbidden,
  Status,
  SystemRowActions,
  TABLE_ACTION_COLUMN_WIDTH,
} from '../../../components';
import { isRequestError } from '../../../api/request';
import { usePermission } from '@duanxldragon/pantheon-base-ui';
import {
  getBizScopeOptions,
  getEnvironmentOptions,
  type BizScopeOptionItem,
  type EnvironmentOption,
} from '../bizscope/api';
import { getHostList, type HostRow } from '../cmdb/host/api';
import {
  getK8sClusterList,
  getK8sNamespaces,
  getK8sWorkloadList,
  type K8sClusterRow,
  type K8sNamespaceRow,
  type K8sWorkloadRow,
} from '../k8s/api';
import {
  createApplication,
  createService,
  createServiceInstance,
  deleteApplication,
  deleteService,
  deleteServiceInstance,
  getApplicationList,
  getServiceInstanceList,
  getService,
  getServiceList,
  reconcileServiceInstance,
  updateApplication,
  updateService,
  updateServiceInstance,
  type ApplicationRow,
  type ServiceInstanceRow,
  type ServiceRow,
} from './api';
import '../../../assets/list-page.css';
import '../shared/ops-shared.css';
import ServiceInstanceDetails from './ServiceInstanceDetails';
import {
  ApplicationFormModal,
  CatalogLookupNotice,
  CatalogStateNotices,
  CatalogTabPanel,
  InstanceFormModal,
  ServiceFormModal,
} from './ServiceCatalogModals';
import {
  canDeployInstance,
  initialQuery,
  legacyEnvironmentOptions,
  resolveAllowedTargetTypes,
  translateHealthState,
  translateObservedState,
  translateRuntimeType,
  type ApplicationFormValues,
  type CatalogQuery,
  type InstanceFormValues,
  type ServiceFormValues,
} from './serviceCatalogHelpers';
import { useCatalogOptions } from './useCatalogOptions';

function buildInstanceMonitoringDeepLink(row: ServiceInstanceRow): string {
  if (row.targetType === 'vm' && row.hostId > 0) {
    const params = new URLSearchParams({
      tab: 'queries',
      hostId: String(row.hostId),
      serviceId: String(row.serviceId),
      serviceInstanceId: String(row.id),
      ...(row.serviceName ? { serviceName: row.serviceName } : {}),
    });
    return `/business/observability/monitoring?${params.toString()}`;
  }
  if (row.targetType === 'k8s' && row.k8sClusterId > 0 && row.namespace && row.workloadName) {
    const params = new URLSearchParams({
      tab: 'queries',
      namespace: row.namespace,
      workload: row.workloadName,
      serviceId: String(row.serviceId),
      serviceInstanceId: String(row.id),
      ...(row.serviceName ? { serviceName: row.serviceName } : {}),
    });
    return `/business/observability/monitoring?${params.toString()}`;
  }
  return '';
}

type CatalogTabKey = 'applications' | 'services' | 'instances';

function parsePositiveQueryParam(searchParams: URLSearchParams, key: string): number | undefined {
  const value = Number(searchParams.get(key) || 0);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function resolveCatalogHeroTitleKey(
  isDedicatedChildRoute: boolean,
  activeTab: CatalogTabKey,
): string {
  if (!isDedicatedChildRoute) {
    return 'operations.service.menu';
  }
  if (activeTab === 'applications') {
    return 'operations.service.application.menu';
  }
  if (activeTab === 'services') {
    return 'operations.service.service.menu';
  }
  return 'operations.service.instance.menu';
}

function resolveCatalogRoute(pathname: string): {
  activeTab: CatalogTabKey;
  heroTitleKey: string;
} {
  const suffix = pathname.split('/').pop();
  const isDedicatedChildRoute =
    suffix === 'applications' || suffix === 'services' || suffix === 'instances';
  const activeTab: CatalogTabKey = isDedicatedChildRoute ? suffix : 'applications';
  const heroTitleKey = resolveCatalogHeroTitleKey(isDedicatedChildRoute, activeTab);
  return { activeTab, heroTitleKey };
}

function buildEnvironmentFilterOptions(
  selectedScopeId: number | undefined,
  scopeEnvOptions: EnvironmentOption[],
): Array<{ value: string; label: string }> {
  if (selectedScopeId && scopeEnvOptions.length > 0) {
    return scopeEnvOptions.map((item) => ({ value: item.value, label: item.label || item.name }));
  }
  return legacyEnvironmentOptions.map((item) => ({ value: item.value, label: item.label }));
}

function buildCatalogBackUrls(selectedScopeId?: number): {
  backToApplicationsUrl: string;
  backToServicesUrl: string;
} {
  if (!selectedScopeId) {
    return {
      backToApplicationsUrl: '/business/service-catalog/applications',
      backToServicesUrl: '/business/service-catalog/services',
    };
  }
  return {
    backToApplicationsUrl: `/business/service-catalog/applications?businessScopeId=${selectedScopeId}`,
    backToServicesUrl: `/business/service-catalog/services?businessScopeId=${selectedScopeId}`,
  };
}

function hasActiveInstanceFilters(query: CatalogQuery): boolean {
  return Boolean(query.serviceId || query.environment || query.targetType || query.status);
}

function shouldShowInstanceDetails(activeTab: CatalogTabKey, instanceDetailId: number): boolean {
  return (
    activeTab === 'instances' && Number.isSafeInteger(instanceDetailId) && instanceDetailId > 0
  );
}

function syncApplicationQueryFromUrl(current: CatalogQuery, urlScopeId?: number): CatalogQuery {
  if (current.businessScopeId === urlScopeId) {
    return current;
  }
  return { ...current, page: 1, businessScopeId: urlScopeId };
}

function syncServiceQueryFromUrl(
  current: CatalogQuery,
  urlScopeId?: number,
  urlApplicationId?: number,
): CatalogQuery {
  if (current.applicationId === urlApplicationId && current.businessScopeId === urlScopeId) {
    return current;
  }
  return { ...current, page: 1, applicationId: urlApplicationId, businessScopeId: urlScopeId };
}

function syncInstanceQueryFromUrl(
  current: CatalogQuery,
  urlScopeId?: number,
  urlServiceId?: number,
): CatalogQuery {
  if (current.serviceId === urlServiceId && current.businessScopeId === urlScopeId) {
    return current;
  }
  const scopeChanged = current.businessScopeId !== urlScopeId;
  return {
    ...current,
    page: 1,
    serviceId: urlServiceId,
    businessScopeId: urlScopeId,
    ...(scopeChanged ? { environment: undefined } : {}),
  };
}

function isValidK8sTargetSelection(
  values: InstanceFormValues,
  clusters: K8sClusterRow[],
  namespaces: K8sNamespaceRow[],
  workloads: K8sWorkloadRow[],
): boolean {
  const hasCluster = clusters.some((item) => item.id === values.k8sClusterId);
  const hasNamespace = namespaces.some((item) => item.name === values.namespace);
  const hasWorkload = workloads.some(
    (item) =>
      item.name === values.workloadName &&
      item.namespace === values.namespace &&
      item.kind === values.workloadKind,
  );
  return hasCluster && hasNamespace && hasWorkload;
}

function isValidInstanceTargetSelection(
  values: InstanceFormValues,
  context: {
    targetService?: ServiceRow;
    optionsReady: boolean;
    hosts: HostRow[];
    clusters: K8sClusterRow[];
    namespaces: K8sNamespaceRow[];
    workloads: K8sWorkloadRow[];
  },
): boolean {
  if (!context.optionsReady || !context.targetService) {
    return false;
  }
  if (!resolveAllowedTargetTypes(context.targetService.runtimeType).includes(values.targetType)) {
    return false;
  }
  if (values.targetType === 'vm') {
    return context.hosts.some((item) => item.id === values.hostId);
  }
  return isValidK8sTargetSelection(values, context.clusters, context.namespaces, context.workloads);
}

function validateInstanceSubmission(
  values: InstanceFormValues,
  options: {
    editingInstance?: ServiceInstanceRow;
    changingInstanceTarget: boolean;
    targetService?: ServiceRow;
    optionsReady: boolean;
    hosts: HostRow[];
    clusters: K8sClusterRow[];
    namespaces: K8sNamespaceRow[];
    workloads: K8sWorkloadRow[];
    environmentDefined: boolean;
    environmentOptions: EnvironmentOption[];
  },
): string | null {
  const validatingTarget = !options.editingInstance || options.changingInstanceTarget;
  if (validatingTarget && !isValidInstanceTargetSelection(values, options)) {
    return 'business.service.catalog.targetUnavailable';
  }
  if (!options.editingInstance) {
    const allowedEnvironments = options.environmentDefined
      ? options.environmentOptions
      : legacyEnvironmentOptions;
    if (!allowedEnvironments.some((option) => option.value === values.environment)) {
      return 'business.service.catalog.environmentUnavailable';
    }
  }
  return null;
}

function buildInstanceTargetUpdatePayload(values: InstanceFormValues) {
  if (values.targetType === 'vm') {
    return { targetType: values.targetType, hostId: values.hostId };
  }
  return {
    targetType: values.targetType,
    k8sClusterId: values.k8sClusterId,
    namespace: values.namespace,
    workloadKind: values.workloadKind,
    workloadName: values.workloadName,
  };
}

interface ApplicationRowActionsProps {
  readonly row: ApplicationRow;
  readonly servicesUrl: string;
  readonly canUpdate: boolean;
  readonly canDelete: boolean;
  readonly onEdit: (row: ApplicationRow) => void;
  readonly onDelete: (row: ApplicationRow) => Promise<void>;
}

function ApplicationRowActions({
  row,
  servicesUrl,
  canUpdate,
  canDelete,
  onEdit,
  onDelete,
}: Readonly<ApplicationRowActionsProps>) {
  const { t } = useTranslation();
  return (
    <Space>
      <Link to={servicesUrl} className="arco-link">
        <IconEye /> {t('business.service.catalog.viewServices')}
      </Link>
      {canUpdate ? (
        <Button type="text" icon={<IconEdit />} onClick={() => onEdit(row)}>
          {t('common.edit')}
        </Button>
      ) : null}
      {canDelete ? (
        <Popconfirm
          title={t('business.service.catalog.applicationDeleteConfirm', { name: row.name })}
          onOk={() => onDelete(row)}
        >
          <Button type="text" status="danger" icon={<IconDelete />}>
            {t('common.delete')}
          </Button>
        </Popconfirm>
      ) : null}
    </Space>
  );
}

interface ServiceRowActionsProps {
  readonly row: ServiceRow;
  readonly instancesUrl: string;
  readonly canUpdate: boolean;
  readonly canDelete: boolean;
  readonly onEdit: (row: ServiceRow) => void;
  readonly onDelete: (row: ServiceRow) => Promise<void>;
}

function ServiceRowActions({
  row,
  instancesUrl,
  canUpdate,
  canDelete,
  onEdit,
  onDelete,
}: Readonly<ServiceRowActionsProps>) {
  const { t } = useTranslation();
  return (
    <Space>
      <Link to={instancesUrl} className="arco-link">
        <IconEye /> {t('business.service.catalog.viewInstances')}
      </Link>
      {canUpdate ? (
        <Button type="text" icon={<IconEdit />} onClick={() => onEdit(row)}>
          {t('common.edit')}
        </Button>
      ) : null}
      {canDelete ? (
        <Popconfirm
          title={t('business.service.catalog.serviceDeleteConfirm', { name: row.name })}
          onOk={() => onDelete(row)}
        >
          <Button type="text" status="danger" icon={<IconDelete />}>
            {t('common.delete')}
          </Button>
        </Popconfirm>
      ) : null}
    </Space>
  );
}

interface InstanceServiceNameCellProps {
  readonly value: string;
  readonly instanceId: number;
  readonly searchParams: URLSearchParams;
  readonly canReadInstances: boolean;
}

function InstanceServiceNameCell({
  value,
  instanceId,
  searchParams,
  canReadInstances,
}: Readonly<InstanceServiceNameCellProps>) {
  if (!canReadInstances) {
    return <>{value}</>;
  }
  const params = new URLSearchParams(searchParams);
  params.set('instanceId', String(instanceId));
  return <Link to={{ search: params.toString() }}>{value}</Link>;
}

interface InstanceBindingCellProps {
  readonly row: ServiceInstanceRow;
  readonly canViewHosts: boolean;
  readonly canOpenWorkload: boolean;
}

function InstanceBindingCell({
  row,
  canViewHosts,
  canOpenWorkload,
}: Readonly<InstanceBindingCellProps>) {
  const { t } = useTranslation();
  if (row.targetType === 'vm') {
    const label = t('business.service.catalog.hostBinding', { id: row.hostId });
    return row.hostId && canViewHosts ? (
      <Link to={`/business/cmdb/host/${row.hostId}`}>{label}</Link>
    ) : (
      <>{label}</>
    );
  }
  const label = `${row.namespace}/${row.workloadKind}/${row.workloadName}`;
  if (canOpenWorkload && row.k8sClusterId && row.namespace && row.workloadName) {
    const query = new URLSearchParams({
      clusterId: String(row.k8sClusterId),
      namespace: row.namespace,
      kind: row.workloadKind,
      name: row.workloadName,
    });
    return <Link to={`/business/k8s/workload?${query.toString()}`}>{label}</Link>;
  }
  return <>{label}</>;
}

interface InstanceHealthCellProps {
  readonly healthState: string;
  readonly healthMessage?: string;
}

function InstanceHealthCell({ healthState, healthMessage }: Readonly<InstanceHealthCellProps>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={2}>
      <Status
        status={
          healthState === 'healthy' ? 'success' : healthState === 'unhealthy' ? 'error' : 'neutral'
        }
        label={translateHealthState(t, healthState)}
        size="small"
      />
      {healthMessage ? (
        <Tooltip content={healthMessage}>
          <Typography.Text type="secondary" className="ops-health-ellipsis" ellipsis>
            {healthMessage}
          </Typography.Text>
        </Tooltip>
      ) : null}
    </Space>
  );
}

interface InstanceRowActionsProps {
  readonly row: ServiceInstanceRow;
  readonly canDeploy: boolean;
  readonly canUpdate: boolean;
  readonly canDelete: boolean;
  readonly canViewMonitoring: boolean;
  readonly onNavigate: (url: string) => void;
  readonly onEdit: (row: ServiceInstanceRow) => void;
  readonly onReconcile: (row: ServiceInstanceRow) => Promise<void>;
  readonly onDelete: (row: ServiceInstanceRow) => Promise<void>;
}

function InstanceRowActions({
  row,
  canDeploy,
  canUpdate,
  canDelete,
  canViewMonitoring,
  onNavigate,
  onEdit,
  onReconcile,
  onDelete,
}: Readonly<InstanceRowActionsProps>) {
  const { t } = useTranslation();
  const monitoringUrl = buildInstanceMonitoringDeepLink(row);
  return (
    <SystemRowActions
      maxInlineActions={2}
      actions={[
        {
          key: 'deploy',
          text: t('business.service.catalog.deployAction'),
          icon: <IconPlayArrow />,
          hidden: !(canDeploy && canDeployInstance(row)),
          onClick: () =>
            onNavigate(
              `/business/deploy/task?createFor=service-instance&serviceId=${row.serviceId}&serviceInstanceId=${row.id}&businessScopeId=${row.businessScopeId}&hostId=${row.hostId}&serviceName=${encodeURIComponent(row.serviceName)}`,
            ),
        },
        {
          key: 'edit',
          text: t('common.edit'),
          icon: <IconEdit />,
          hidden: !canUpdate,
          onClick: () => onEdit(row),
        },
        {
          key: 'monitoring',
          text: t('business.service.instance.openMonitoring'),
          icon: <IconEye />,
          hidden: !(canViewMonitoring && monitoringUrl),
          onClick: () => onNavigate(monitoringUrl),
        },
        {
          key: 'reconcile',
          text: t('business.service.instance.reconcile'),
          icon: <IconRefresh />,
          hidden: !canUpdate,
          onClick: () => void onReconcile(row),
        },
        {
          key: 'delete',
          text: t('common.delete'),
          icon: <IconDelete />,
          status: 'danger',
          hidden: !canDelete,
          confirm: {
            title: t('business.service.catalog.instanceDeleteConfirm'),
            onOk: () => onDelete(row),
          },
        },
      ]}
    />
  );
}

interface ServiceDrilldownFiltersProps {
  readonly applicationId?: number;
  readonly applications: ApplicationRow[];
  readonly backToApplicationsUrl: string;
  readonly onClearApplication: () => void;
}

function ServiceDrilldownFilters({
  applicationId,
  applications,
  backToApplicationsUrl,
  onClearApplication,
}: Readonly<ServiceDrilldownFiltersProps>) {
  const { t } = useTranslation();
  if (!applicationId) {
    return null;
  }
  const appName =
    applications.find((item) => item.id === applicationId)?.name ?? `#${applicationId}`;
  return (
    <Space size={8} wrap>
      <Tag closable color="arcoblue" onClose={onClearApplication}>
        {t('business.service.catalog.filter.applicationTag', { name: appName })}
      </Tag>
      <Link to={backToApplicationsUrl} className="arco-link">
        <IconArrowLeft /> {t('business.service.catalog.backToApplications')}
      </Link>
    </Space>
  );
}

interface InstanceToolbarFiltersProps {
  readonly query: CatalogQuery;
  readonly services: ServiceRow[];
  readonly backToServicesUrl: string;
  readonly environmentOptions: Array<{ value: string; label: string }>;
  readonly onClearService: () => void;
  readonly onQueryChange: (nextQuery: CatalogQuery) => void;
}

function InstanceToolbarFilters({
  query,
  services,
  backToServicesUrl,
  environmentOptions,
  onClearService,
  onQueryChange,
}: Readonly<InstanceToolbarFiltersProps>) {
  const { t } = useTranslation();
  const serviceName = query.serviceId
    ? (services.find((item) => item.id === query.serviceId)?.name ?? `#${query.serviceId}`)
    : '';
  return (
    <>
      {query.serviceId ? (
        <Space size={8} wrap>
          <Tag closable color="arcoblue" onClose={onClearService}>
            {t('business.service.catalog.filter.serviceTag', { name: serviceName })}
          </Tag>
          <Link to={backToServicesUrl} className="arco-link">
            <IconArrowLeft /> {t('business.service.catalog.backToServices')}
          </Link>
        </Space>
      ) : null}
      <Select
        allowClear
        value={query.environment}
        placeholder={t('business.service.catalog.filter.environment')}
        className="ops-select-sm"
        onChange={(value?: string) => onQueryChange({ ...query, page: 1, environment: value })}
      >
        {environmentOptions.map((option) => (
          <Select.Option key={option.value} value={option.value}>
            {option.label}
          </Select.Option>
        ))}
      </Select>
      <Select
        allowClear
        value={query.targetType}
        placeholder={t('business.service.catalog.filter.targetType')}
        className="ops-select-sm"
        onChange={(value?: string) => onQueryChange({ ...query, page: 1, targetType: value })}
      >
        {['vm', 'k8s'].map((value) => (
          <Select.Option key={value} value={value}>
            {translateRuntimeType(t, value)}
          </Select.Option>
        ))}
      </Select>
      <Select
        allowClear
        value={query.status}
        placeholder={t('business.service.catalog.filter.status')}
        className="ops-select-sm"
        onChange={(value?: string) => onQueryChange({ ...query, page: 1, status: value })}
      >
        <Select.Option value="active">{t('business.service.catalog.status.active')}</Select.Option>
        <Select.Option value="disabled">
          {t('business.service.catalog.status.inactive')}
        </Select.Option>
      </Select>
    </>
  );
}

function useDebouncedValue(value: string, delayMs = 250): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setDebounced(value), delayMs);
    return () => globalThis.clearTimeout(timer);
  }, [delayMs, value]);
  return debounced;
}

function useScopeEnvironmentOptions(selectedScopeId?: number): EnvironmentOption[] {
  const [scopeEnvOptions, setScopeEnvOptions] = useState<EnvironmentOption[]>([]);
  useEffect(() => {
    if (!selectedScopeId) {
      queueMicrotask(() => setScopeEnvOptions([]));
      return undefined;
    }
    let active = true;
    queueMicrotask(() => setScopeEnvOptions([]));
    getEnvironmentOptions(selectedScopeId, true)
      .then((items) => {
        if (active) setScopeEnvOptions(items ?? []);
      })
      .catch(() => {
        if (active) setScopeEnvOptions([]);
      });
    return () => {
      active = false;
    };
  }, [selectedScopeId]);
  return scopeEnvOptions;
}

// Instance creation follows the selected service's own scope definitions.
// Switching services clears both the option list and the chosen value.
function useInstanceServiceEnvironments(instanceVisible: boolean, selectedService?: ServiceRow) {
  const [options, setOptions] = useState<EnvironmentOption[]>([]);
  const [defined, setDefined] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const activeSelection = Boolean(instanceVisible && selectedService);
    queueMicrotask(() => {
      setOptions([]);
      setDefined(false);
      setError(null);
      setLoading(activeSelection);
    });
    if (!instanceVisible || !selectedService) {
      return undefined;
    }
    let active = true;
    Promise.all([
      getEnvironmentOptions(selectedService.businessScopeId, true),
      getEnvironmentOptions(selectedService.businessScopeId, false),
    ])
      .then(([activeOptions, allOptions]) => {
        if (!active) return;
        setDefined((allOptions ?? []).length > 0);
        setOptions(activeOptions ?? []);
      })
      .catch((err) => {
        if (active) setError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [instanceVisible, selectedService]);

  return { options, defined, loading, error };
}

function useCatalogListData(options: {
  canReadInstances: boolean;
  applicationQuery: CatalogQuery;
  serviceQuery: CatalogQuery;
  instanceQuery: CatalogQuery;
}) {
  const { canReadInstances, applicationQuery, serviceQuery, instanceQuery } = options;
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [instances, setInstances] = useState<ServiceInstanceRow[]>([]);
  const [totals, setTotals] = useState({ applications: 0, services: 0, instances: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const appAbort = useRef<AbortController | null>(null);
  const serviceAbort = useRef<AbortController | null>(null);
  const instanceAbort = useRef<AbortController | null>(null);

  const debouncedAppKeyword = useDebouncedValue(applicationQuery.keyword ?? '');
  const debouncedServiceKeyword = useDebouncedValue(serviceQuery.keyword ?? '');

  const loadApplications = useCallback(async () => {
    if (!canReadInstances) return;
    appAbort.current?.abort();
    const controller = new AbortController();
    appAbort.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response = await getApplicationList(
        {
          page: applicationQuery.page,
          pageSize: applicationQuery.pageSize,
          keyword: debouncedAppKeyword || undefined,
          status: applicationQuery.status,
          businessScopeId: applicationQuery.businessScopeId,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setApplications(response.items);
      setTotals((prev) => ({ ...prev, applications: response.total }));
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [
    applicationQuery.businessScopeId,
    applicationQuery.page,
    applicationQuery.pageSize,
    applicationQuery.status,
    canReadInstances,
    debouncedAppKeyword,
  ]);

  const loadServices = useCallback(async () => {
    if (!canReadInstances) return;
    serviceAbort.current?.abort();
    const controller = new AbortController();
    serviceAbort.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response = await getServiceList(
        {
          page: serviceQuery.page,
          pageSize: serviceQuery.pageSize,
          keyword: debouncedServiceKeyword || undefined,
          applicationId: serviceQuery.applicationId,
          status: serviceQuery.status,
          businessScopeId: serviceQuery.businessScopeId,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setServices(response.items);
      setTotals((prev) => ({ ...prev, services: response.total }));
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [
    canReadInstances,
    debouncedServiceKeyword,
    serviceQuery.applicationId,
    serviceQuery.businessScopeId,
    serviceQuery.page,
    serviceQuery.pageSize,
    serviceQuery.status,
  ]);

  const loadInstances = useCallback(async () => {
    if (!canReadInstances) return;
    instanceAbort.current?.abort();
    const controller = new AbortController();
    instanceAbort.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response = await getServiceInstanceList(
        {
          page: instanceQuery.page,
          pageSize: instanceQuery.pageSize,
          serviceId: instanceQuery.serviceId,
          environment: instanceQuery.environment,
          targetType: instanceQuery.targetType,
          status: instanceQuery.status,
          businessScopeId: instanceQuery.businessScopeId,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setInstances(response.items);
      setTotals((prev) => ({ ...prev, instances: response.total }));
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [
    canReadInstances,
    instanceQuery.businessScopeId,
    instanceQuery.environment,
    instanceQuery.page,
    instanceQuery.pageSize,
    instanceQuery.serviceId,
    instanceQuery.status,
    instanceQuery.targetType,
  ]);

  const load = useCallback(async () => {
    await Promise.all([loadApplications(), loadServices(), loadInstances()]);
  }, [loadApplications, loadInstances, loadServices]);

  const resetLists = useCallback(() => {
    setApplications([]);
    setServices([]);
    setInstances([]);
    setTotals({ applications: 0, services: 0, instances: 0 });
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadApplications();
    });
    return () => {
      active = false;
      appAbort.current?.abort();
    };
  }, [loadApplications]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadServices();
    });
    return () => {
      active = false;
      serviceAbort.current?.abort();
    };
  }, [loadServices]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadInstances();
    });
    return () => {
      active = false;
      instanceAbort.current?.abort();
    };
  }, [loadInstances]);

  return {
    applications,
    services,
    instances,
    totals,
    loading,
    error,
    load,
    resetLists,
  };
}

function useAppAndServiceModals(options: {
  scopeLookup: () => Promise<BizScopeOptionItem[]>;
  load: () => Promise<void>;
  operationFailed: (err: unknown) => void;
  t: (key: string) => string;
}) {
  const { scopeLookup, load, operationFailed, t } = options;
  const [submitting, setSubmitting] = useState(false);
  const [applicationVisible, setApplicationVisible] = useState(false);
  const [serviceVisible, setServiceVisible] = useState(false);
  const [editingApplication, setEditingApplication] = useState<ApplicationRow>();
  const [editingService, setEditingService] = useState<ServiceRow>();
  const [applicationKeyword, setApplicationKeyword] = useState('');
  const [applicationForm] = Form.useForm<ApplicationFormValues>();
  const [serviceForm] = Form.useForm<ServiceFormValues>();

  const scopes = useCatalogOptions(applicationVisible && !editingApplication, scopeLookup);
  const applicationLookup = useCallback(
    (signal: AbortSignal) =>
      getApplicationList(
        { page: 1, pageSize: 25, status: 'active', keyword: applicationKeyword },
        signal,
      ).then((result) => result.items),
    [applicationKeyword],
  );
  const applicationOptions = useCatalogOptions(
    serviceVisible && !editingService,
    applicationLookup,
  );

  const openApplication = useCallback(
    (row?: ApplicationRow) => {
      setEditingApplication(row);
      applicationForm.resetFields();
      if (row) applicationForm.setFieldsValue(row);
      setApplicationVisible(true);
    },
    [applicationForm],
  );

  const openService = useCallback(
    (row?: ServiceRow) => {
      setEditingService(row);
      setApplicationKeyword('');
      serviceForm.resetFields();
      if (row) serviceForm.setFieldsValue(row);
      setServiceVisible(true);
    },
    [serviceForm],
  );

  const submitApplication = async () => {
    const values = await applicationForm.validate();
    setSubmitting(true);
    try {
      if (editingApplication) {
        await updateApplication(editingApplication.id, {
          name: values.name,
          owner: values.owner,
          remark: values.remark,
        });
      } else {
        await createApplication({ ...values, status: 'active' });
      }
      Message.success(
        t(
          editingApplication
            ? 'business.service.catalog.saveSuccess'
            : 'business.service.catalog.applicationCreateSuccess',
        ),
      );
      setApplicationVisible(false);
      applicationForm.resetFields();
      await load();
    } catch (requestError) {
      operationFailed(requestError);
    } finally {
      setSubmitting(false);
    }
  };

  const submitService = async () => {
    const values = await serviceForm.validate();
    setSubmitting(true);
    try {
      if (editingService) {
        await updateService(editingService.id, {
          name: values.name,
          runtimeType: values.runtimeType,
          description: values.description,
        });
      } else {
        await createService({ ...values, status: 'active' });
      }
      Message.success(
        t(
          editingService
            ? 'business.service.catalog.saveSuccess'
            : 'business.service.catalog.serviceCreateSuccess',
        ),
      );
      setServiceVisible(false);
      serviceForm.resetFields();
      await load();
    } catch (requestError) {
      operationFailed(requestError);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    applicationVisible,
    setApplicationVisible,
    editingApplication,
    applicationForm,
    scopes,
    openApplication,
    submitApplication,
    serviceVisible,
    setServiceVisible,
    editingService,
    setApplicationKeyword,
    serviceForm,
    applicationOptions,
    openService,
    submitService,
  };
}

function useInstanceModal(options: {
  load: () => Promise<void>;
  operationFailed: (err: unknown) => void;
  t: (key: string) => string;
}) {
  const { load, operationFailed, t } = options;
  const [submitting, setSubmitting] = useState(false);
  const [instanceVisible, setInstanceVisible] = useState(false);
  const [editingInstance, setEditingInstance] = useState<ServiceInstanceRow>();
  const [changingInstanceTarget, setChangingInstanceTarget] = useState(false);
  const [instanceTargetType, setInstanceTargetType] = useState<'vm' | 'k8s'>('vm');
  const [selectedService, setSelectedService] = useState<ServiceRow>();
  const [selectedClusterId, setSelectedClusterId] = useState<number>();
  const [selectedNamespace, setSelectedNamespace] = useState<string>();
  const [selectedWorkloadKind, setSelectedWorkloadKind] = useState<string>();
  const [serviceKeyword, setServiceKeyword] = useState('');
  const [targetKeyword, setTargetKeyword] = useState('');
  const [instanceForm] = Form.useForm<InstanceFormValues>();

  const instanceEnv = useInstanceServiceEnvironments(instanceVisible, selectedService);

  const serviceLookup = useCallback(
    (signal: AbortSignal) =>
      getServiceList(
        { page: 1, pageSize: 25, status: 'active', keyword: serviceKeyword },
        signal,
      ).then((result) => result.items),
    [serviceKeyword],
  );
  const serviceOptions = useCatalogOptions(instanceVisible && !editingInstance, serviceLookup);
  const editingServiceLookup = useCallback(
    (signal: AbortSignal) =>
      getService(editingInstance?.serviceId ?? 0, signal).then((row) => [row]),
    [editingInstance?.serviceId],
  );
  const editingServiceOptions = useCatalogOptions(
    instanceVisible && Boolean(editingInstance) && changingInstanceTarget,
    editingServiceLookup,
  );
  const targetService = editingInstance ? editingServiceOptions.rows[0] : selectedService;
  const scopeId = targetService?.businessScopeId;
  const selectingTarget = instanceVisible && (!editingInstance || changingInstanceTarget);
  const hostLookup = useCallback(
    (signal: AbortSignal) =>
      getHostList(
        { page: 1, pageSize: 25, businessScopeId: scopeId, keyword: targetKeyword },
        signal,
      ).then((result) => result.items.filter((item) => item.businessScopeId === scopeId)),
    [scopeId, targetKeyword],
  );
  const hostOptions = useCatalogOptions(
    selectingTarget && Boolean(scopeId) && instanceTargetType === 'vm',
    hostLookup,
  );
  const clusterLookup = useCallback(
    () =>
      getK8sClusterList({
        page: 1,
        pageSize: 25,
        businessScopeId: scopeId,
        keyword: targetKeyword,
      }).then((result) => result.items.filter((item) => item.businessScopeId === scopeId)),
    [scopeId, targetKeyword],
  );
  const clusterOptions = useCatalogOptions(
    selectingTarget && Boolean(scopeId) && instanceTargetType === 'k8s',
    clusterLookup,
  );
  const namespaceLookup = useCallback(
    () => getK8sNamespaces(selectedClusterId ?? 0).then((result) => result.items),
    [selectedClusterId],
  );
  const namespaceOptions = useCatalogOptions(
    selectingTarget && instanceTargetType === 'k8s' && Boolean(selectedClusterId),
    namespaceLookup,
  );
  const workloadLookup = useCallback(
    () =>
      getK8sWorkloadList({
        clusterId: selectedClusterId ?? 0,
        namespace: selectedNamespace,
        kind: selectedWorkloadKind,
      }).then((result) =>
        result.items.filter(
          (item) => item.namespace === selectedNamespace && item.kind === selectedWorkloadKind,
        ),
      ),
    [selectedClusterId, selectedNamespace, selectedWorkloadKind],
  );
  const workloadOptions = useCatalogOptions(
    selectingTarget &&
      instanceTargetType === 'k8s' &&
      Boolean(selectedClusterId && selectedNamespace && selectedWorkloadKind),
    workloadLookup,
  );
  const instanceLookups = [
    serviceOptions,
    editingServiceOptions,
    hostOptions,
    clusterOptions,
    namespaceOptions,
    workloadOptions,
  ];
  const instanceOptionsError = instanceLookups.find((result) => result.error)?.error;
  const instanceOptionsLoading = instanceLookups.some((result) => result.loading);

  const openInstance = useCallback(
    (row?: ServiceInstanceRow) => {
      setEditingInstance(row);
      setChangingInstanceTarget(false);
      setSelectedService(undefined);
      setSelectedClusterId(undefined);
      setSelectedNamespace(undefined);
      setSelectedWorkloadKind(undefined);
      setServiceKeyword('');
      setTargetKeyword('');
      setInstanceTargetType('vm');
      instanceForm.resetFields();
      if (row) instanceForm.setFieldsValue({ desiredVersion: row.desiredVersion });
      setInstanceVisible(true);
    },
    [instanceForm],
  );

  const clearTarget = () => {
    setSelectedClusterId(undefined);
    setSelectedNamespace(undefined);
    setSelectedWorkloadKind(undefined);
    setTargetKeyword('');
    instanceForm.setFieldsValue({
      hostId: undefined,
      k8sClusterId: undefined,
      namespace: undefined,
      workloadKind: undefined,
      workloadName: undefined,
    });
  };

  const handleServiceChange = (serviceId: number) => {
    const service = serviceOptions.rows.find((item) => item.id === serviceId);
    const targetType = service?.runtimeType === 'k8s' ? 'k8s' : 'vm';
    setSelectedService(service);
    setInstanceTargetType(targetType);
    clearTarget();
    instanceForm.setFieldsValue({ serviceId, targetType, environment: undefined });
  };

  const submitInstance = async () => {
    const values = await instanceForm.validate();
    const optionsReady = !(
      instanceOptionsLoading ||
      Boolean(instanceOptionsError) ||
      instanceEnv.loading ||
      Boolean(instanceEnv.error)
    );
    const validationErrorKey = validateInstanceSubmission(values, {
      editingInstance,
      changingInstanceTarget,
      targetService,
      optionsReady,
      hosts: hostOptions.rows,
      clusters: clusterOptions.rows,
      namespaces: namespaceOptions.rows,
      workloads: workloadOptions.rows,
      environmentDefined: instanceEnv.defined,
      environmentOptions: instanceEnv.options,
    });
    if (validationErrorKey) {
      Message.error(t(validationErrorKey));
      return;
    }
    setSubmitting(true);
    try {
      if (editingInstance) {
        await updateServiceInstance(editingInstance.id, {
          desiredVersion: values.desiredVersion ?? '',
          expectedLifecycleVersion: editingInstance.lifecycleVersion,
          ...(changingInstanceTarget ? { target: buildInstanceTargetUpdatePayload(values) } : {}),
        });
      } else {
        await createServiceInstance({ ...values, status: 'active' });
      }
      Message.success(
        t(
          editingInstance
            ? 'business.service.catalog.saveSuccess'
            : 'business.service.catalog.instanceCreateSuccess',
        ),
      );
      setInstanceVisible(false);
      instanceForm.resetFields();
      await load();
    } catch (requestError) {
      operationFailed(requestError);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    instanceVisible,
    setInstanceVisible,
    editingInstance,
    changingInstanceTarget,
    setChangingInstanceTarget,
    instanceTargetType,
    setInstanceTargetType,
    selectedClusterId,
    setSelectedClusterId,
    selectedNamespace,
    setSelectedNamespace,
    selectedWorkloadKind,
    setSelectedWorkloadKind,
    setServiceKeyword,
    setTargetKeyword,
    instanceForm,
    instanceEnv,
    serviceOptions,
    hostOptions,
    clusterOptions,
    namespaceOptions,
    workloadOptions,
    targetService,
    combinedOptionsError: instanceOptionsError || instanceEnv.error,
    combinedOptionsLoading: instanceOptionsLoading || instanceEnv.loading,
    openInstance,
    clearTarget,
    handleServiceChange,
    submitInstance,
  };
}

export default function ServiceCatalog() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const instanceDetailId = Number(searchParams.get('instanceId'));
  const { activeTab, heroTitleKey } = resolveCatalogRoute(location.pathname);
  const urlScopeId = parsePositiveQueryParam(searchParams, 'businessScopeId');
  const urlApplicationId = parsePositiveQueryParam(searchParams, 'applicationId');
  const urlServiceId = parsePositiveQueryParam(searchParams, 'serviceId');

  const [applicationQuery, setApplicationQuery] = useState<CatalogQuery>(() =>
    urlScopeId ? { ...initialQuery, businessScopeId: urlScopeId } : initialQuery,
  );
  const [serviceQuery, setServiceQuery] = useState<CatalogQuery>(() => ({
    ...initialQuery,
    ...(urlScopeId ? { businessScopeId: urlScopeId } : {}),
    ...(urlApplicationId ? { applicationId: urlApplicationId } : {}),
  }));
  const [instanceQuery, setInstanceQuery] = useState<CatalogQuery>(() => ({
    ...initialQuery,
    ...(urlScopeId ? { businessScopeId: urlScopeId } : {}),
    ...(urlServiceId ? { serviceId: urlServiceId } : {}),
  }));

  const canCreate = hasPerm('business:service:create');
  const canUpdate = hasPerm('business:service:update');
  const canDelete = hasPerm('business:service:delete');
  const canDeploy = hasPerm('business:deploy:task:create');
  const canReadInstances = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canViewHosts = hasPerm('business:cmdb:host:detail');
  const canOpenWorkload = hasPerm('business:k8s:workload:list');
  const canViewMonitoring = hasPerm('business:observability:metric_source:view');

  const { applications, services, instances, totals, loading, error, load, resetLists } =
    useCatalogListData({
      canReadInstances,
      applicationQuery,
      serviceQuery,
      instanceQuery,
    });

  const detailInstance = instances.find((row) => row.id === instanceDetailId);
  const detailServiceName =
    detailInstance?.serviceName ||
    services.find((item) => item.id === (detailInstance?.serviceId ?? urlServiceId))?.name;

  // Sync deep-link / drill-down URL parameters into view query states,
  // including clearing drill-down filters when switching via sidebar links.
  useEffect(() => {
    queueMicrotask(() => {
      setApplicationQuery((current) => syncApplicationQueryFromUrl(current, urlScopeId));
      setServiceQuery((current) => syncServiceQueryFromUrl(current, urlScopeId, urlApplicationId));
      setInstanceQuery((current) => syncInstanceQueryFromUrl(current, urlScopeId, urlServiceId));
    });
  }, [urlApplicationId, urlScopeId, urlServiceId]);

  const deleteSearchParam = useCallback(
    (key: string) => {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete(key);
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const operationFailed = useCallback(
    (requestError: unknown) => {
      // C03 mutation wrappers keep the shared default error feedback enabled.
      // RequestError itself is not a global marker that feedback was displayed.
      if (isRequestError(requestError)) return;
      Message.error(t('business.service.catalog.operationFailed'));
    },
    [t],
  );

  const scopeLookup = useCallback(() => getBizScopeOptions(), []);
  const filterScopes = useCatalogOptions(true, scopeLookup);
  const selectedScopeId = applicationQuery.businessScopeId;
  const scopeEnvOptions = useScopeEnvironmentOptions(selectedScopeId);

  const appServiceModals = useAppAndServiceModals({
    scopeLookup,
    load,
    operationFailed,
    t,
  });

  const instanceModal = useInstanceModal({
    load,
    operationFailed,
    t,
  });

  // Same vocabulary as the scope's own environment definitions; dev/test/prod
  // when no scope is chosen or its definitions are unreadable/unset.
  const environmentFilterOptions = buildEnvironmentFilterOptions(selectedScopeId, scopeEnvOptions);

  // A scope switch clears the visible rows before the next fetch so the
  // previous scope's rows never linger under the new filter.
  const changeScope = useCallback(
    (value?: number) => {
      setApplicationQuery((query) => ({ ...query, page: 1, businessScopeId: value }));
      setServiceQuery((query) => ({ ...query, page: 1, businessScopeId: value }));
      setInstanceQuery((query) => ({
        ...query,
        page: 1,
        businessScopeId: value,
        environment: undefined,
      }));
      const nextParams = new URLSearchParams(searchParams);
      if (value && value > 0) {
        nextParams.set('businessScopeId', String(value));
      } else {
        nextParams.delete('businessScopeId');
      }
      setSearchParams(nextParams, { replace: true });
      resetLists();
    },
    [resetLists, searchParams, setSearchParams],
  );

  const toggleApplication = useCallback(
    async (row: ApplicationRow, active: boolean) => {
      try {
        await updateApplication(row.id, { status: active ? 'active' : 'inactive' });
        await load();
      } catch (requestError) {
        operationFailed(requestError);
      }
    },
    [load, operationFailed],
  );

  const toggleService = useCallback(
    async (row: ServiceRow, active: boolean) => {
      try {
        await updateService(row.id, { status: active ? 'active' : 'inactive' });
        await load();
      } catch (requestError) {
        operationFailed(requestError);
      }
    },
    [load, operationFailed],
  );

  const buildServicesUrl = useCallback(
    (appId: number) => {
      const params = new URLSearchParams();
      if (selectedScopeId) params.set('businessScopeId', String(selectedScopeId));
      params.set('applicationId', String(appId));
      return `/business/service-catalog/services?${params.toString()}`;
    },
    [selectedScopeId],
  );

  const buildInstancesUrl = useCallback(
    (serviceId: number) => {
      const params = new URLSearchParams();
      if (selectedScopeId) params.set('businessScopeId', String(selectedScopeId));
      params.set('serviceId', String(serviceId));
      return `/business/service-catalog/instances?${params.toString()}`;
    },
    [selectedScopeId],
  );

  const { openApplication, openService } = appServiceModals;
  const { openInstance } = instanceModal;

  const applicationColumns = useMemo<ColumnProps<ApplicationRow>[]>(
    () => [
      {
        title: t('business.service.catalog.field.code'),
        dataIndex: 'code',
        width: 150,
        render: (value: string) => <Tag color="arcoblue">{value}</Tag>,
      },
      {
        title: t('business.service.catalog.field.application'),
        dataIndex: 'name',
        width: 200,
        render: (_: unknown, row) => <Link to={buildServicesUrl(row.id)}>{row.name}</Link>,
      },
      {
        title: t('business.service.catalog.field.scope'),
        dataIndex: 'businessScopeName',
        width: 180,
      },
      {
        title: t('business.service.catalog.field.owner'),
        dataIndex: 'owner',
        width: 140,
      },
      {
        title: t('business.service.catalog.field.services'),
        dataIndex: 'serviceCount',
        width: 100,
        render: (value: number, row) => <Link to={buildServicesUrl(row.id)}>{value}</Link>,
      },
      {
        title: t('business.service.catalog.field.active'),
        dataIndex: 'status',
        width: 90,
        render: (_: unknown, row) => (
          <Switch
            checked={row.status === 'active'}
            disabled={!canUpdate}
            onChange={(active) => void toggleApplication(row, active)}
          />
        ),
      },
      {
        title: t('common.action'),
        width: 260,
        fixed: 'right',
        render: (_: unknown, row) => (
          <ApplicationRowActions
            row={row}
            servicesUrl={buildServicesUrl(row.id)}
            canUpdate={canUpdate}
            canDelete={canDelete}
            onEdit={openApplication}
            onDelete={async (target) => {
              await deleteApplication(target.id);
              await load();
            }}
          />
        ),
      },
    ],
    [buildServicesUrl, canDelete, canUpdate, load, openApplication, t, toggleApplication],
  );

  const serviceColumns = useMemo<ColumnProps<ServiceRow>[]>(
    () => [
      {
        title: t('business.service.catalog.field.code'),
        dataIndex: 'code',
        width: 150,
        render: (value: string) => <Tag color="arcoblue">{value}</Tag>,
      },
      {
        title: t('business.service.catalog.field.service'),
        dataIndex: 'name',
        width: 190,
        render: (_: unknown, row) => <Link to={buildInstancesUrl(row.id)}>{row.name}</Link>,
      },
      {
        title: t('business.service.catalog.field.application'),
        dataIndex: 'applicationName',
        width: 190,
      },
      {
        title: t('business.service.catalog.field.runtime'),
        dataIndex: 'runtimeType',
        width: 120,
        render: (value: string) => (
          <Status
            status={value === 'k8s' ? 'info' : 'neutral'}
            label={translateRuntimeType(t, value)}
            variant="tag"
            size="small"
            showDot={false}
          />
        ),
      },
      {
        title: t('business.service.catalog.field.instances'),
        dataIndex: 'instanceCount',
        width: 100,
        render: (value: number, row) => <Link to={buildInstancesUrl(row.id)}>{value}</Link>,
      },
      {
        title: t('business.service.catalog.field.active'),
        dataIndex: 'status',
        width: 90,
        render: (_: unknown, row) => (
          <Switch
            checked={row.status === 'active'}
            disabled={!canUpdate}
            onChange={(active) => void toggleService(row, active)}
          />
        ),
      },
      {
        title: t('common.action'),
        width: 260,
        fixed: 'right',
        render: (_: unknown, row) => (
          <ServiceRowActions
            row={row}
            instancesUrl={buildInstancesUrl(row.id)}
            canUpdate={canUpdate}
            canDelete={canDelete}
            onEdit={openService}
            onDelete={async (target) => {
              await deleteService(target.id);
              await load();
            }}
          />
        ),
      },
    ],
    [buildInstancesUrl, canDelete, canUpdate, load, openService, t, toggleService],
  );

  const instanceColumns = useMemo<ColumnProps<ServiceInstanceRow>[]>(
    () => [
      {
        title: t('business.service.catalog.field.service'),
        dataIndex: 'serviceName',
        width: 180,
        render: (value: string, row) => (
          <InstanceServiceNameCell
            value={value}
            instanceId={row.id}
            searchParams={searchParams}
            canReadInstances={canReadInstances}
          />
        ),
      },
      {
        title: t('business.service.instance.environment'),
        dataIndex: 'environment',
        width: 110,
      },
      {
        title: t('business.service.instance.target'),
        dataIndex: 'targetType',
        width: 110,
        render: (value: string) => (
          <Status
            status={value === 'k8s' ? 'info' : 'neutral'}
            label={translateRuntimeType(t, value)}
            variant="tag"
            size="small"
            showDot={false}
          />
        ),
      },
      {
        title: t('business.service.catalog.field.binding'),
        width: 280,
        render: (_: unknown, row) => (
          <InstanceBindingCell
            row={row}
            canViewHosts={canViewHosts}
            canOpenWorkload={canOpenWorkload}
          />
        ),
      },
      {
        title: t('business.service.instance.currentVersion'),
        dataIndex: 'currentVersion',
        width: 120,
        render: (value: string) => value || '-',
      },
      {
        title: t('business.service.instance.observed'),
        dataIndex: 'observedState',
        width: 120,
        render: (value: string) => (
          <Status
            status={value === 'running' ? 'success' : value === 'failed' ? 'error' : 'warning'}
            label={translateObservedState(t, value)}
            size="small"
          />
        ),
      },
      {
        title: t('business.service.instance.health'),
        dataIndex: 'healthState',
        width: 220,
        render: (value: string, row) => (
          <InstanceHealthCell healthState={value} healthMessage={row.healthMessage} />
        ),
      },
      {
        title: t('common.action'),
        width: TABLE_ACTION_COLUMN_WIDTH.medium,
        fixed: 'right',
        render: (_: unknown, row) => (
          <InstanceRowActions
            row={row}
            canDeploy={canDeploy}
            canUpdate={canUpdate}
            canDelete={canDelete}
            canViewMonitoring={canViewMonitoring}
            onNavigate={(url) => void navigate(url)}
            onEdit={openInstance}
            onReconcile={async (target) => {
              await reconcileServiceInstance(target.id);
              await load();
            }}
            onDelete={async (target) => {
              await deleteServiceInstance(target.id);
              await load();
            }}
          />
        ),
      },
    ],
    [
      canDelete,
      canDeploy,
      canOpenWorkload,
      canReadInstances,
      canUpdate,
      canViewHosts,
      canViewMonitoring,
      load,
      navigate,
      openInstance,
      searchParams,
      t,
    ],
  );

  const allowedTargetTypes = resolveAllowedTargetTypes(instanceModal.targetService?.runtimeType);
  const { backToApplicationsUrl, backToServicesUrl } = buildCatalogBackUrls(selectedScopeId);

  const handleServiceQueryChange = useCallback(
    (nextQuery: CatalogQuery) => {
      setServiceQuery(nextQuery);
      if (!nextQuery.applicationId && searchParams.has('applicationId')) {
        deleteSearchParam('applicationId');
      }
    },
    [deleteSearchParam, searchParams],
  );

  const handleInstanceQueryChange = useCallback(
    (nextQuery: CatalogQuery) => {
      setInstanceQuery(nextQuery);
      if (!nextQuery.serviceId && searchParams.has('serviceId')) {
        deleteSearchParam('serviceId');
      }
    },
    [deleteSearchParam, searchParams],
  );

  if (!canReadInstances) {
    return (
      <PageContainer>
        <PageForbidden />
      </PageContainer>
    );
  }

  const panelByTab: Record<CatalogTabKey, ReactNode> = {
    applications: (
      <CatalogTabPanel
        rows={applications}
        columns={applicationColumns}
        rowKey="id"
        loading={loading}
        canCreate={canCreate}
        addDisabled={false}
        addLabel={t('business.service.catalog.addApplication')}
        emptyText={t('business.service.catalog.applicationEmpty')}
        onAdd={() => openApplication()}
        query={applicationQuery}
        total={totals.applications}
        onQueryChange={setApplicationQuery}
        keywordPlaceholder={t('business.service.catalog.applicationKeyword')}
      />
    ),
    services: (
      <CatalogTabPanel
        rows={services}
        columns={serviceColumns}
        rowKey="id"
        loading={loading}
        canCreate={canCreate}
        addDisabled={false}
        addLabel={t('business.service.catalog.addService')}
        emptyText={t('business.service.catalog.serviceEmpty')}
        onAdd={() => openService()}
        query={serviceQuery}
        total={totals.services}
        onQueryChange={handleServiceQueryChange}
        keywordPlaceholder={t('business.service.catalog.serviceKeyword')}
        filters={
          <ServiceDrilldownFilters
            applicationId={serviceQuery.applicationId}
            applications={applications}
            backToApplicationsUrl={backToApplicationsUrl}
            onClearApplication={() => {
              setServiceQuery((current) => ({ ...current, page: 1, applicationId: undefined }));
              deleteSearchParam('applicationId');
            }}
          />
        }
        filtersActive={Boolean(serviceQuery.applicationId)}
      />
    ),
    instances: (
      <CatalogTabPanel
        rows={instances}
        columns={instanceColumns}
        rowKey="id"
        loading={loading}
        canCreate={canCreate}
        addDisabled={false}
        addLabel={t('business.service.catalog.addInstance')}
        emptyText={t('business.service.catalog.instanceEmpty')}
        onAdd={() => openInstance()}
        query={instanceQuery}
        total={totals.instances}
        onQueryChange={handleInstanceQueryChange}
        filters={
          <InstanceToolbarFilters
            query={instanceQuery}
            services={services}
            backToServicesUrl={backToServicesUrl}
            environmentOptions={environmentFilterOptions}
            onClearService={() => {
              setInstanceQuery((current) => ({ ...current, page: 1, serviceId: undefined }));
              deleteSearchParam('serviceId');
            }}
            onQueryChange={setInstanceQuery}
          />
        }
        filtersActive={hasActiveInstanceFilters(instanceQuery)}
      />
    ),
  };

  const activePanel = panelByTab[activeTab];
  const showInstanceDetails = shouldShowInstanceDetails(activeTab, instanceDetailId);

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t(heroTitleKey)}
          description={t('business.service.catalog.hero.title')}
          metrics={[
            {
              key: 'applications',
              label: t('business.service.catalog.hero.applications'),
              value: totals.applications,
            },
            {
              key: 'services',
              label: t('business.service.catalog.hero.services'),
              value: totals.services,
            },
            {
              key: 'instances',
              label: t('business.service.catalog.hero.instances'),
              value: totals.instances,
            },
            {
              key: 'healthy',
              label: t('business.service.catalog.healthyOnPage'),
              value: instances.filter((item) => item.healthState === 'healthy').length,
            },
          ]}
        />
        <CatalogStateNotices
          loading={loading}
          error={error}
          applicationCount={applications.length}
          serviceCount={services.length}
          onRetry={() => void load()}
        />
        {!error ? (
          <>
            <Space wrap>
              <Select
                allowClear
                value={selectedScopeId}
                placeholder={t('business.service.catalog.filter.scope')}
                className="ops-select-md"
                loading={filterScopes.loading}
                onChange={(value?: number) => changeScope(value)}
              >
                {filterScopes.rows.map((item) => (
                  <Select.Option key={item.id} value={item.id}>
                    {item.name}
                  </Select.Option>
                ))}
              </Select>
              <CatalogLookupNotice error={filterScopes.error} />
            </Space>
            {activePanel}
          </>
        ) : null}
      </Space>

      {showInstanceDetails ? (
        <ServiceInstanceDetails
          key={instanceDetailId}
          id={instanceDetailId}
          serviceName={detailServiceName}
          onClose={() => deleteSearchParam('instanceId')}
        />
      ) : null}

      <ApplicationFormModal
        visible={appServiceModals.applicationVisible}
        submitting={appServiceModals.submitting}
        form={appServiceModals.applicationForm}
        bizScopes={appServiceModals.scopes.rows}
        editing={appServiceModals.editingApplication}
        optionsLoading={appServiceModals.scopes.loading}
        optionsError={appServiceModals.scopes.error}
        onOk={() => void appServiceModals.submitApplication()}
        onCancel={() => appServiceModals.setApplicationVisible(false)}
      />
      <ServiceFormModal
        visible={appServiceModals.serviceVisible}
        submitting={appServiceModals.submitting}
        form={appServiceModals.serviceForm}
        applications={appServiceModals.applicationOptions.rows}
        editing={appServiceModals.editingService}
        optionsLoading={appServiceModals.applicationOptions.loading}
        optionsError={appServiceModals.applicationOptions.error}
        onApplicationSearch={appServiceModals.setApplicationKeyword}
        onOk={() => void appServiceModals.submitService()}
        onCancel={() => appServiceModals.setServiceVisible(false)}
      />
      <InstanceFormModal
        visible={instanceModal.instanceVisible}
        submitting={instanceModal.submitting}
        form={instanceModal.instanceForm}
        services={instanceModal.serviceOptions.rows}
        environmentOptions={instanceModal.instanceEnv.options}
        environmentDefined={instanceModal.instanceEnv.defined}
        environmentLoading={instanceModal.instanceEnv.loading}
        clusters={instanceModal.clusterOptions.rows}
        hosts={instanceModal.hostOptions.rows}
        namespaces={instanceModal.namespaceOptions.rows}
        workloads={instanceModal.workloadOptions.rows}
        editing={instanceModal.editingInstance}
        changingTarget={instanceModal.changingInstanceTarget}
        onChangingTarget={(enabled) => {
          instanceModal.clearTarget();
          instanceModal.setChangingInstanceTarget(enabled);
          const targetType = instanceModal.editingInstance?.targetType === 'k8s' ? 'k8s' : 'vm';
          instanceModal.setInstanceTargetType(targetType);
          instanceModal.instanceForm.setFieldsValue({ targetType });
        }}
        optionsLoading={instanceModal.combinedOptionsLoading}
        optionsError={instanceModal.combinedOptionsError}
        clusterId={instanceModal.selectedClusterId}
        namespace={instanceModal.selectedNamespace}
        workloadKind={instanceModal.selectedWorkloadKind}
        onServiceSearch={instanceModal.setServiceKeyword}
        onTargetSearch={instanceModal.setTargetKeyword}
        onClusterChange={(id) => {
          instanceModal.setSelectedClusterId(id);
          instanceModal.setSelectedNamespace(undefined);
          instanceModal.setSelectedWorkloadKind(undefined);
          instanceModal.instanceForm.setFieldsValue({
            namespace: undefined,
            workloadKind: undefined,
            workloadName: undefined,
          });
        }}
        onNamespaceChange={(name) => {
          instanceModal.setSelectedNamespace(name);
          instanceModal.setSelectedWorkloadKind(undefined);
          instanceModal.instanceForm.setFieldsValue({
            workloadKind: undefined,
            workloadName: undefined,
          });
        }}
        onWorkloadKindChange={(kind) => {
          instanceModal.setSelectedWorkloadKind(kind);
          instanceModal.instanceForm.setFieldsValue({ workloadName: undefined });
        }}
        allowedTargetTypes={allowedTargetTypes}
        targetType={instanceModal.instanceTargetType}
        onOk={() => void instanceModal.submitInstance()}
        onCancel={() => instanceModal.setInstanceVisible(false)}
        onServiceChange={instanceModal.handleServiceChange}
        onTargetTypeChange={(value) => {
          instanceModal.clearTarget();
          instanceModal.setInstanceTargetType(value);
        }}
      />
    </PageContainer>
  );
}
