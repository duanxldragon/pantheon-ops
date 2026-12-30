import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Descriptions,
  List,
  Message,
  Space,
  Typography,
} from '@arco-design/web-react';
import { usePermission } from '@duanxldragon/pantheon-base-ui';
import {
  AppDrawer,
  PageEmpty,
  PageForbidden,
  PageLoading,
  PageRequestError,
  Status,
} from '../../../components';
import FormSection from '../../../components/patterns/feedback/FormSection';
import { deployTaskStatusTone } from '../shared/taskStatusTone';
import BusinessForbiddenNotice from '../shared/BusinessForbiddenNotice';
import { isForbiddenRequestError } from '../../../api/request';
import { formatDateTime } from '../../../core/format/dateTime';
import { getHostDetail, type HostRow } from '../cmdb/host/api';
import { getDeployTaskList, type DeployTaskRow } from '../deploy/api';
import {
  createMonitoringTarget,
  getMonitoringTargetList,
  probeMonitoringTarget,
  type MonitoringTargetRow,
} from '../observability/api';
import { getService, getServiceInstance, type ServiceInstanceDetail } from './api';

const KNOWN_OBSERVED_STATES = new Set([
  'running',
  'failed',
  'pending',
  'deploying',
  'stopped',
  'retired',
  'unknown',
]);
const KNOWN_HEALTH_STATES = new Set(['healthy', 'unhealthy', 'degraded', 'unknown']);

function translateObservedState(t: (key: string) => string, value?: string) {
  const normalized = (value || '').trim().toLowerCase();
  if (KNOWN_OBSERVED_STATES.has(normalized)) {
    return t(`business.service.instance.state.${normalized}`);
  }
  return value || '-';
}

function translateHealthState(t: (key: string) => string, value?: string) {
  const normalized = (value || '').trim().toLowerCase();
  if (KNOWN_HEALTH_STATES.has(normalized)) {
    return t(`business.service.instance.health.${normalized}`);
  }
  return value || '-';
}

function extractEndpointHost(endpoint?: string): string {
  if (!endpoint) return '';
  const trimmed = endpoint.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`);
    return parsed.hostname;
  } catch {
    return '';
  }
}

function hasValidBoundTarget(instance: ServiceInstanceDetail): boolean {
  if (instance.targetType === 'vm') {
    return Boolean(instance.hostId && instance.hostId > 0);
  }
  if (instance.targetType === 'k8s') {
    return Boolean(
      instance.k8sClusterId &&
      instance.k8sClusterId > 0 &&
      instance.namespace &&
      instance.workloadName,
    );
  }
  return false;
}

function isMonitoringHealthy(status?: string): boolean {
  const normalized = (status || '').toLowerCase();
  return normalized === 'up' || normalized === 'healthy';
}

function resolveHealthAlertType(healthState?: string): 'error' | 'success' | 'warning' {
  if (healthState === 'unhealthy') {
    return 'error';
  }
  if (healthState === 'healthy') {
    return 'success';
  }
  return 'warning';
}

async function enrollVmMonitoringTarget(
  instance: ServiceInstanceDetail,
  canProbeMonitoring: boolean,
  t: (key: string) => string,
): Promise<boolean> {
  try {
    const created = await createMonitoringTarget({
      hostId: instance.hostId,
      businessScopeId: instance.businessScopeId > 0 ? instance.businessScopeId : undefined,
      targetType: 'host',
      metricsPath: '/metrics',
    });
    if (!canProbeMonitoring || !created?.id) {
      Message.success(t('business.observability.monitoring.targetCreateSuccess'));
      return true;
    }
    try {
      const probeRes = await probeMonitoringTarget(created.id);
      const probeHealth = probeRes.healthStatus || probeRes.status;
      Message.success(
        t(
          isMonitoringHealthy(probeHealth)
            ? 'business.cmdb.host.monitoringRegisteredUp'
            : 'business.cmdb.host.monitoringRegisteredProbePending',
        ),
      );
    } catch {
      Message.info(t('business.cmdb.host.monitoringRegisteredProbePending'));
    }
    return true;
  } catch {
    Message.error(t('business.observability.monitoring.targetCreateFailed'));
    return false;
  }
}

function resolveVmMonitoringContext(
  instance: ServiceInstanceDetail,
  hostInfo: HostRow | null,
  targets: MonitoringTargetRow[],
  serviceName: string,
) {
  const primaryTarget = targets[0];
  const resolvedIp =
    hostInfo?.ip || primaryTarget?.hostIp || extractEndpointHost(primaryTarget?.endpoint) || '';
  const resolvedHost =
    hostInfo?.hostname || primaryTarget?.hostName || primaryTarget?.targetName || resolvedIp;
  const anyTargetUp = targets.some((target) =>
    isMonitoringHealthy(target.healthStatus || target.status),
  );
  const keyword = resolvedIp || resolvedHost;

  const targetsParams = new URLSearchParams({
    tab: 'targets',
    hostId: String(instance.hostId),
    serviceId: String(instance.serviceId),
    serviceInstanceId: String(instance.id),
    serviceName,
    ...(keyword ? { keyword } : {}),
  });
  const metricsParams = new URLSearchParams({
    tab: 'queries',
    hostId: String(instance.hostId),
    serviceId: String(instance.serviceId),
    serviceInstanceId: String(instance.id),
    serviceName,
    ...(resolvedIp ? { ip: resolvedIp } : {}),
    ...(resolvedHost ? { host: resolvedHost } : {}),
  });

  return {
    resolvedIp,
    resolvedHost,
    anyTargetUp,
    targetsQuery: targetsParams.toString(),
    metricsQuery: metricsParams.toString(),
  };
}

function useVmMonitoringTargets(hostId: number, enabled: boolean) {
  const [targets, setTargets] = useState<MonitoringTargetRow[]>();
  const [targetsError, setTargetsError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) {
      queueMicrotask(() => {
        setTargets(undefined);
        setTargetsError(undefined);
      });
      return;
    }
    const controller = new AbortController();
    void getMonitoringTargetList(controller.signal, true, hostId)
      .then((resp) => {
        if (!controller.signal.aborted) {
          setTargets((resp.items || []).filter((item) => item.hostId === hostId));
        }
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setTargetsError(requestError);
        }
      });
    return () => controller.abort();
  }, [attempt, enabled, hostId]);

  const reloadTargets = useCallback(() => {
    setTargetsError(undefined);
    setAttempt((prev) => prev + 1);
  }, []);

  return { targets, targetsError, reloadTargets };
}

interface MonitoringFallbackActionsProps {
  readonly fallbackKeyword: string;
  readonly canViewLogs: boolean;
  readonly canViewAlerts: boolean;
}

function MonitoringFallbackActions({
  fallbackKeyword,
  canViewLogs,
  canViewAlerts,
}: Readonly<MonitoringFallbackActionsProps>) {
  const { t } = useTranslation();
  const hasLinks = Boolean(fallbackKeyword) && (canViewLogs || canViewAlerts);
  let linksNode: ReactNode = null;
  if (hasLinks) {
    const encodedKeyword = encodeURIComponent(fallbackKeyword);
    linksNode = (
      <Space wrap size={8}>
        {canViewLogs ? (
          <Link to={`/business/observability/logs?keyword=${encodedKeyword}`}>
            <Button size="small">
              {t('business.observability.alertCenter.eventDetail.openLogs')}
            </Button>
          </Link>
        ) : null}
        {canViewAlerts ? (
          <Link to={`/business/observability/alerts?keyword=${encodedKeyword}`}>
            <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
          </Link>
        ) : null}
      </Space>
    );
  }
  return (
    <Space direction="vertical" size={10} className="ops-full-width">
      <Alert type="info" content={t('business.service.instance.monitoringNoPermission')} />
      {linksNode}
    </Space>
  );
}

interface K8sInstanceMonitoringContentProps {
  readonly instance: ServiceInstanceDetail;
  readonly serviceName: string;
  readonly canViewLogs: boolean;
  readonly canViewAlerts: boolean;
}

function K8sInstanceMonitoringContent({
  instance,
  serviceName,
  canViewLogs,
  canViewAlerts,
}: Readonly<K8sInstanceMonitoringContentProps>) {
  const { t } = useTranslation();
  const metricsParams = new URLSearchParams({
    tab: 'queries',
    namespace: instance.namespace,
    workload: instance.workloadName,
    serviceId: String(instance.serviceId),
    serviceInstanceId: String(instance.id),
    serviceName,
  });
  return (
    <Space direction="vertical" size={10} className="ops-full-width">
      <Space wrap size={8} align="center">
        <Status
          status="info"
          label={`${instance.namespace}/${instance.workloadKind}/${instance.workloadName}`}
          variant="tag"
          size="small"
          showDot={false}
        />
        <Typography.Text type="secondary">
          {t('business.service.instance.monitoringK8sHint')}
        </Typography.Text>
      </Space>
      <Space wrap size={8}>
        <Link to={`/business/observability/monitoring?${metricsParams.toString()}`}>
          <Button size="small" type="primary">
            {t('business.service.instance.openMetrics')}
          </Button>
        </Link>
        {canViewLogs ? (
          <Link
            to={`/business/observability/logs?keyword=${encodeURIComponent(instance.workloadName)}`}
          >
            <Button size="small">
              {t('business.observability.alertCenter.eventDetail.openLogs')}
            </Button>
          </Link>
        ) : null}
        {canViewAlerts ? (
          <Link
            to={`/business/observability/alerts?keyword=${encodeURIComponent(instance.workloadName)}`}
          >
            <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
          </Link>
        ) : null}
      </Space>
    </Space>
  );
}

interface VmMonitoringTargetItemProps {
  readonly target: MonitoringTargetRow;
  readonly canProbe: boolean;
  readonly probing: boolean;
  readonly onProbe: (targetId: number) => void;
}

function VmMonitoringTargetItem({
  target,
  canProbe,
  probing,
  onProbe,
}: Readonly<VmMonitoringTargetItemProps>) {
  const { t } = useTranslation();
  const health = target.healthStatus || target.status || 'unknown';
  const healthy = isMonitoringHealthy(health);
  return (
    <Space wrap size={8} align="center">
      <Status
        status={healthy ? 'success' : 'warning'}
        label={`${target.endpoint}${target.metricsPath || '/metrics'} · ${health}`}
        size="small"
      />
      {target.lastProbeAt ? (
        <Typography.Text type="secondary">
          {`${t('business.observability.monitoring.lastProbeAt')}: ${formatDateTime(target.lastProbeAt)}`}
        </Typography.Text>
      ) : null}
      {canProbe ? (
        <Button size="mini" loading={probing} onClick={() => onProbe(target.id)}>
          {t('business.cmdb.host.monitoringProbeNow')}
        </Button>
      ) : null}
    </Space>
  );
}

interface VmInstanceMonitoringTargetsContentProps {
  readonly instance: ServiceInstanceDetail;
  readonly hostInfo: HostRow | null;
  readonly serviceName: string;
  readonly targets: MonitoringTargetRow[];
  readonly canCreateMonitoring: boolean;
  readonly canProbeMonitoring: boolean;
  readonly canViewLogs: boolean;
  readonly canViewAlerts: boolean;
  readonly enrolling: boolean;
  readonly probingId: number | null;
  readonly onEnroll: () => void;
  readonly onProbe: (targetId: number) => void;
}

function VmInstanceMonitoringTargetsContent({
  instance,
  hostInfo,
  serviceName,
  targets,
  canCreateMonitoring,
  canProbeMonitoring,
  canViewLogs,
  canViewAlerts,
  enrolling,
  probingId,
  onEnroll,
  onProbe,
}: Readonly<VmInstanceMonitoringTargetsContentProps>) {
  const { t } = useTranslation();
  const { resolvedIp, resolvedHost, anyTargetUp, targetsQuery, metricsQuery } =
    resolveVmMonitoringContext(instance, hostInfo, targets, serviceName);

  if (targets.length === 0) {
    return (
      <Space direction="vertical" size={10} className="ops-full-width">
        <Space wrap size={8} align="center">
          <Status
            status="neutral"
            label={t('business.cmdb.host.monitoringNotManaged')}
            size="small"
          />
          <Typography.Text type="secondary">
            {t('business.service.instance.monitoringNotEnrolledHint')}
          </Typography.Text>
        </Space>
        <Space wrap size={8}>
          {canCreateMonitoring ? (
            <Button size="small" type="primary" loading={enrolling} onClick={onEnroll}>
              {t('business.cmdb.host.monitoringEnrollOneClick')}
            </Button>
          ) : null}
          <Link to={`/business/observability/monitoring?${targetsQuery}`}>
            <Button size="small">{t('business.service.instance.openTargets')}</Button>
          </Link>
        </Space>
      </Space>
    );
  }

  const obsKeyword = resolvedHost || resolvedIp;
  return (
    <Space direction="vertical" size={10} className="ops-full-width">
      <Space direction="vertical" size={6} className="ops-full-width">
        {targets.map((target) => (
          <VmMonitoringTargetItem
            key={target.id}
            target={target}
            canProbe={canProbeMonitoring}
            probing={probingId === target.id}
            onProbe={onProbe}
          />
        ))}
      </Space>
      {!anyTargetUp ? (
        <Alert type="warning" content={t('business.service.instance.monitoringProbePendingHint')} />
      ) : null}
      <Space wrap size={8}>
        <Link to={`/business/observability/monitoring?${metricsQuery}`}>
          <Button size="small" type="primary">
            {t('business.service.instance.openMetrics')}
          </Button>
        </Link>
        <Link to={`/business/observability/monitoring?${targetsQuery}`}>
          <Button size="small">{t('business.service.instance.openTargets')}</Button>
        </Link>
        {canViewLogs && obsKeyword ? (
          <Link to={`/business/observability/logs?host=${encodeURIComponent(obsKeyword)}`}>
            <Button size="small">
              {t('business.observability.alertCenter.eventDetail.openLogs')}
            </Button>
          </Link>
        ) : null}
        {canViewAlerts && obsKeyword ? (
          <Link to={`/business/observability/alerts?keyword=${encodeURIComponent(obsKeyword)}`}>
            <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
          </Link>
        ) : null}
      </Space>
    </Space>
  );
}

interface InstanceMonitoringSectionProps {
  readonly instance: ServiceInstanceDetail;
  readonly hostInfo: HostRow | null;
  readonly hostMissing?: boolean;
  readonly serviceName: string;
}

function InstanceMonitoringSection({
  instance,
  hostInfo,
  hostMissing = false,
  serviceName,
}: Readonly<InstanceMonitoringSectionProps>) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canViewMonitoring = hasPerm('business:observability:metric_source:view');
  const canCreateMonitoring = hasPerm('business:observability:metric_source:create');
  const canProbeMonitoring = hasPerm('business:observability:metric_source:update');
  const canViewLogs = hasPerm('business:observability:logs:view');
  const canViewAlerts = hasPerm('business:observability:alert_rule:view');

  const [enrolling, setEnrolling] = useState(false);
  const [probingId, setProbingId] = useState<number | null>(null);

  const targetBound = hasValidBoundTarget(instance) && !hostMissing;
  const shouldFetchVmTargets = targetBound && instance.targetType === 'vm' && canViewMonitoring;
  const { targets, targetsError, reloadTargets } = useVmMonitoringTargets(
    instance.hostId,
    shouldFetchVmTargets,
  );

  const handleOneClickEnroll = useCallback(async () => {
    if (instance.targetType !== 'vm' || !instance.hostId) return;
    setEnrolling(true);
    try {
      const ok = await enrollVmMonitoringTarget(instance, canProbeMonitoring, t);
      if (ok) reloadTargets();
    } finally {
      setEnrolling(false);
    }
  }, [canProbeMonitoring, instance, reloadTargets, t]);

  const handleProbe = useCallback(
    async (targetId: number) => {
      setProbingId(targetId);
      try {
        const res = await probeMonitoringTarget(targetId);
        const health = res.healthStatus || res.status || 'ok';
        Message.success(t('business.observability.monitoring.probeSuccess', { status: health }));
        reloadTargets();
      } catch {
        Message.error(t('business.observability.monitoring.probeFailed'));
      } finally {
        setProbingId(null);
      }
    },
    [reloadTargets, t],
  );

  const sectionTitle = t('business.service.instance.monitoringSectionTitle');

  if (!targetBound) {
    return (
      <FormSection title={sectionTitle}>
        <PageEmpty description={t('business.service.instance.monitoringUnbound')} />
      </FormSection>
    );
  }

  if (!canViewMonitoring) {
    const fallbackKeyword =
      instance.targetType === 'vm'
        ? hostInfo?.hostname || hostInfo?.ip || ''
        : instance.workloadName;
    return (
      <FormSection title={sectionTitle}>
        <MonitoringFallbackActions
          fallbackKeyword={fallbackKeyword}
          canViewLogs={canViewLogs}
          canViewAlerts={canViewAlerts}
        />
      </FormSection>
    );
  }

  if (instance.targetType === 'k8s') {
    return (
      <FormSection title={sectionTitle}>
        <K8sInstanceMonitoringContent
          instance={instance}
          serviceName={serviceName}
          canViewLogs={canViewLogs}
          canViewAlerts={canViewAlerts}
        />
      </FormSection>
    );
  }

  if (targetsError) {
    return (
      <FormSection title={sectionTitle}>
        {isForbiddenRequestError(targetsError) ? (
          <BusinessForbiddenNotice
            description={t('business.service.instance.monitoringNoPermission')}
          />
        ) : (
          <PageRequestError
            error={targetsError}
            description={t('business.service.instance.monitoringLoadFailed')}
            onRetry={reloadTargets}
          />
        )}
      </FormSection>
    );
  }

  if (targets === undefined) {
    return (
      <FormSection title={sectionTitle}>
        <PageLoading />
      </FormSection>
    );
  }

  return (
    <FormSection title={sectionTitle}>
      <VmInstanceMonitoringTargetsContent
        instance={instance}
        hostInfo={hostInfo}
        serviceName={serviceName}
        targets={targets}
        canCreateMonitoring={canCreateMonitoring}
        canProbeMonitoring={canProbeMonitoring}
        canViewLogs={canViewLogs}
        canViewAlerts={canViewAlerts}
        enrolling={enrolling}
        probingId={probingId}
        onEnroll={() => void handleOneClickEnroll()}
        onProbe={(targetId) => void handleProbe(targetId)}
      />
    </FormSection>
  );
}

function InstanceDeployments({ id, canOpenTask }: Readonly<{ id: number; canOpenTask: boolean }>) {
  const { t } = useTranslation();
  const [tasks, setTasks] = useState<DeployTaskRow[]>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    void getDeployTaskList({ serviceInstanceId: id, page: 1, pageSize: 5 })
      .then(({ items }) => {
        if (current) setTasks(items);
      })
      .catch((requestError: unknown) => {
        if (current) setError(requestError);
      });
    return () => {
      current = false;
    };
  }, [attempt, id]);

  const retry = () => {
    setError(undefined);
    setAttempt((value) => value + 1);
  };

  let content: ReactNode;
  if (error) {
    content = isForbiddenRequestError(error) ? (
      <BusinessForbiddenNotice />
    ) : (
      <PageRequestError
        error={error}
        description={t('business.cmdb.host.recentDeploysFailed')}
        onRetry={retry}
      />
    );
  } else if (tasks === undefined) {
    content = <PageLoading />;
  } else if (tasks.length === 0) {
    content = <PageEmpty description={t('business.cmdb.host.recentDeploysEmpty')} />;
  } else {
    content = (
      <List
        size="small"
        dataSource={tasks}
        render={(task) => (
          <List.Item key={task.id}>
            <Space wrap>
              {canOpenTask ? (
                <Link to={`/business/deploy/task/${task.id}`}>{task.name}</Link>
              ) : (
                <span>{task.name}</span>
              )}
              <Status
                status={deployTaskStatusTone(task.status)}
                label={t(`business.deploy.task.status.${task.status}`)}
                size="small"
              />
              {task.finishedAt ? (
                <Typography.Text type="secondary">
                  {formatDateTime(task.finishedAt)}
                </Typography.Text>
              ) : null}
            </Space>
          </List.Item>
        )}
      />
    );
  }

  return <FormSection title={t('business.cmdb.host.recentDeploys')}>{content}</FormSection>;
}

// The instance keeps the stable identifiers for its runtime object. Links are
// only rendered for a permission that can actually open the target page; a
// missing target or permission falls back to plain text.
function renderInstanceTarget(
  row: ServiceInstanceDetail,
  options: {
    hostInfo: HostRow | null;
    hostMissing: boolean;
    canOpenHost: boolean;
    canOpenWorkload: boolean;
    t: TFunction;
  },
): ReactNode {
  const { hostInfo, hostMissing, canOpenHost, canOpenWorkload, t } = options;
  if (row.targetType === 'vm') {
    const label = hostInfo
      ? `${hostInfo.hostname} (${hostInfo.ip})`
      : t('business.service.catalog.hostBinding', { id: row.hostId });
    return !hostMissing && canOpenHost && row.hostId ? (
      <Link to={`/business/cmdb/host/${row.hostId}`}>{label}</Link>
    ) : (
      label
    );
  }
  const label = `${row.namespace}/${row.workloadKind}/${row.workloadName}`;
  if (!canOpenWorkload || !row.k8sClusterId || !row.namespace || !row.workloadName) {
    return label;
  }
  const query = new URLSearchParams({
    clusterId: String(row.k8sClusterId),
    namespace: row.namespace,
    kind: row.workloadKind,
    name: row.workloadName,
  });
  return <Link to={`/business/k8s/workload?${query.toString()}`}>{label}</Link>;
}

function useResolvedServiceName(
  instance: ServiceInstanceDetail | undefined,
  serviceName: string | undefined,
  canReadCatalog: boolean,
): string {
  const [fetchedServiceName, setFetchedServiceName] = useState<string>('');

  useEffect(() => {
    if (serviceName || !instance?.serviceId || !canReadCatalog) {
      queueMicrotask(() => setFetchedServiceName(''));
      return;
    }
    const controller = new AbortController();
    void getService(instance.serviceId, controller.signal)
      .then((row) => {
        if (!controller.signal.aborted) setFetchedServiceName(row.name || '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setFetchedServiceName('');
      });
    return () => controller.abort();
  }, [canReadCatalog, instance?.serviceId, serviceName]);

  return serviceName || fetchedServiceName || (instance ? `#${instance.serviceId}` : '');
}

function useInstanceHostLookup(instance: ServiceInstanceDetail | undefined, canOpenHost: boolean) {
  const [hostInfo, setHostInfo] = useState<HostRow | null>(null);
  const [hostMissing, setHostMissing] = useState(false);

  useEffect(() => {
    if (instance?.targetType !== 'vm' || !instance.hostId || !canOpenHost) {
      queueMicrotask(() => {
        setHostInfo(null);
        setHostMissing(false);
      });
      return;
    }
    const controller = new AbortController();
    void getHostDetail(instance.hostId, controller.signal, true)
      .then((row) => {
        if (!controller.signal.aborted) {
          setHostInfo(row);
          setHostMissing(false);
        }
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          const errObj = requestError as { code?: number; status?: number } | null;
          setHostInfo(null);
          setHostMissing(errObj?.code === 404 || errObj?.status === 404);
        }
      });
    return () => controller.abort();
  }, [canOpenHost, instance]);

  return { hostInfo, hostMissing };
}

interface ServiceInstanceDetailsProps {
  readonly id: number;
  readonly serviceName?: string;
  readonly onClose: () => void;
}

export default function ServiceInstanceDetails({
  id,
  serviceName,
  onClose,
}: Readonly<ServiceInstanceDetailsProps>) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canReadCatalog = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canOpenWorkload = hasPerm('business:k8s:workload:list');
  const canOpenHost = hasPerm('business:cmdb:host:detail');
  const [instance, setInstance] = useState<ServiceInstanceDetail>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void getServiceInstance(id, controller.signal)
      .then((row) => {
        if (!controller.signal.aborted) setInstance(row);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(requestError);
      });
    return () => controller.abort();
  }, [attempt, id]);

  const resolvedServiceName = useResolvedServiceName(instance, serviceName, canReadCatalog);
  const { hostInfo, hostMissing } = useInstanceHostLookup(instance, canOpenHost);

  const retry = () => {
    setError(undefined);
    setAttempt((value) => value + 1);
  };

  let drawerContent: ReactNode;
  if (error) {
    drawerContent = isForbiddenRequestError(error) ? (
      <PageForbidden />
    ) : (
      <PageRequestError
        error={error}
        description={t('business.service.instancesLoadFailed')}
        onRetry={retry}
      />
    );
  } else if (!instance) {
    drawerContent = <PageLoading />;
  } else {
    drawerContent = (
      <Space direction="vertical" size={16} className="ops-full-width">
        {instance.healthMessage ? (
          <Alert
            type={resolveHealthAlertType(instance.healthState)}
            title={t('business.service.instance.healthMessage')}
            content={instance.healthMessage}
          />
        ) : null}
        <Descriptions
          column={1}
          data={[
            { label: t('business.service.instance.service'), value: resolvedServiceName },
            { label: t('business.service.instance.environment'), value: instance.environment },
            {
              label: t('business.service.instance.target'),
              value: renderInstanceTarget(instance, {
                hostInfo,
                hostMissing,
                canOpenHost,
                canOpenWorkload,
                t,
              }),
            },
            {
              label: t('business.service.instance.currentVersion'),
              value: instance.currentVersion || '-',
            },
            {
              label: t('business.service.instance.observed'),
              value: translateObservedState(t, instance.observedState),
            },
            {
              label: t('business.service.instance.health'),
              value: translateHealthState(t, instance.healthState),
            },
          ]}
        />
        <InstanceMonitoringSection
          instance={instance}
          hostInfo={hostInfo}
          hostMissing={hostMissing}
          serviceName={resolvedServiceName}
        />
        {hasPerm('business:deploy:task:view') ? (
          <InstanceDeployments
            id={instance.id}
            canOpenTask={hasPerm('business:deploy:task:detail')}
          />
        ) : null}
      </Space>
    );
  }

  return (
    <AppDrawer
      visible
      title={`${t('business.service.instancesTitle')} #${id}`}
      width="min(720px, 100vw)"
      footer={null}
      onCancel={onClose}
    >
      {drawerContent}
    </AppDrawer>
  );
}
