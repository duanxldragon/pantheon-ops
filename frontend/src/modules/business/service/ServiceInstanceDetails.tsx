import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Descriptions, List, Message, Space, Tag, Typography } from '@arco-design/web-react';
import { usePermission } from '@duanxldragon/pantheon-base-ui';
import { AppDrawer, PageEmpty, PageForbidden, PageLoading, PageRequestError } from '../../../components';
import FormSection from '../../../components/patterns/feedback/FormSection';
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

const KNOWN_OBSERVED_STATES = new Set(['running', 'failed', 'pending', 'deploying', 'stopped', 'retired', 'unknown']);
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
}: InstanceMonitoringSectionProps) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canViewMonitoring = hasPerm('business:observability:metric_source:view');
  const canCreateMonitoring = hasPerm('business:observability:metric_source:create');
  const canProbeMonitoring = hasPerm('business:observability:metric_source:update');
  const canViewLogs = hasPerm('business:observability:logs:view');
  const canViewAlerts = hasPerm('business:observability:alert_rule:view');

  const [targets, setTargets] = useState<MonitoringTargetRow[]>();
  const [targetsError, setTargetsError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const [enrolling, setEnrolling] = useState(false);
  const [probingId, setProbingId] = useState<number | null>(null);

  const targetBound = hasValidBoundTarget(instance) && !hostMissing;
  const shouldFetchVmTargets =
    targetBound && instance.targetType === 'vm' && canViewMonitoring;

  useEffect(() => {
    if (!shouldFetchVmTargets) {
      queueMicrotask(() => {
        setTargets(undefined);
        setTargetsError(undefined);
      });
      return;
    }
    const controller = new AbortController();
    void getMonitoringTargetList(controller.signal, true, instance.hostId)
      .then((resp) => {
        if (!controller.signal.aborted) {
          setTargets((resp.items || []).filter((item) => item.hostId === instance.hostId));
        }
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setTargetsError(requestError);
        }
      });
    return () => controller.abort();
  }, [attempt, instance.hostId, shouldFetchVmTargets]);

  const reloadTargets = useCallback(() => {
    setTargetsError(undefined);
    setAttempt((prev) => prev + 1);
  }, []);

  const handleOneClickEnroll = useCallback(async () => {
    if (instance.targetType !== 'vm' || !instance.hostId) return;
    setEnrolling(true);
    try {
      const created = await createMonitoringTarget({
        hostId: instance.hostId,
        businessScopeId: instance.businessScopeId > 0 ? instance.businessScopeId : undefined,
        targetType: 'host',
        metricsPath: '/metrics',
      });
      if (canProbeMonitoring && created?.id) {
        try {
          const probeRes = await probeMonitoringTarget(created.id);
          const probeHealth = probeRes.healthStatus || probeRes.status;
          Message.success(
            t(
              probeHealth === 'up' || probeHealth === 'healthy'
                ? 'business.cmdb.host.monitoringRegisteredUp'
                : 'business.cmdb.host.monitoringRegisteredProbePending',
            ),
          );
        } catch {
          Message.info(t('business.cmdb.host.monitoringRegisteredProbePending'));
        }
      } else {
        Message.success(t('business.observability.monitoring.targetCreateSuccess'));
      }
      reloadTargets();
    } catch {
      Message.error(t('business.observability.monitoring.targetCreateFailed'));
    } finally {
      setEnrolling(false);
    }
  }, [canProbeMonitoring, instance.businessScopeId, instance.hostId, instance.targetType, reloadTargets, t]);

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

  if (!targetBound) {
    return (
      <FormSection title={t('business.service.instance.monitoringSectionTitle')}>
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
      <FormSection title={t('business.service.instance.monitoringSectionTitle')}>
        <Space direction="vertical" size={10} className="ops-full-width">
          <Alert type="info" content={t('business.service.instance.monitoringNoPermission')} />
          {fallbackKeyword && (canViewLogs || canViewAlerts) ? (
            <Space wrap size={8}>
              {canViewLogs ? (
                <Link to={`/business/observability/logs?keyword=${encodeURIComponent(fallbackKeyword)}`}>
                  <Button size="small">{t('business.observability.alertCenter.eventDetail.openLogs')}</Button>
                </Link>
              ) : null}
              {canViewAlerts ? (
                <Link to={`/business/observability/alerts?keyword=${encodeURIComponent(fallbackKeyword)}`}>
                  <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
                </Link>
              ) : null}
            </Space>
          ) : null}
        </Space>
      </FormSection>
    );
  }

  if (instance.targetType === 'k8s') {
    const metricsParams = new URLSearchParams({
      tab: 'queries',
      namespace: instance.namespace,
      workload: instance.workloadName,
      serviceId: String(instance.serviceId),
      serviceInstanceId: String(instance.id),
      serviceName,
    });
    return (
      <FormSection title={t('business.service.instance.monitoringSectionTitle')}>
        <Space direction="vertical" size={10} className="ops-full-width">
          <Space wrap size={8} align="center">
            <Tag color="purple">{`${instance.namespace}/${instance.workloadKind}/${instance.workloadName}`}</Tag>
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
              <Link to={`/business/observability/logs?keyword=${encodeURIComponent(instance.workloadName)}`}>
                <Button size="small">{t('business.observability.alertCenter.eventDetail.openLogs')}</Button>
              </Link>
            ) : null}
            {canViewAlerts ? (
              <Link to={`/business/observability/alerts?keyword=${encodeURIComponent(instance.workloadName)}`}>
                <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
              </Link>
            ) : null}
          </Space>
        </Space>
      </FormSection>
    );
  }

  if (targetsError) {
    return (
      <FormSection title={t('business.service.instance.monitoringSectionTitle')}>
        {isForbiddenRequestError(targetsError) ? (
          <BusinessForbiddenNotice description={t('business.service.instance.monitoringNoPermission')} />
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
      <FormSection title={t('business.service.instance.monitoringSectionTitle')}>
        <PageLoading />
      </FormSection>
    );
  }

  const primaryTarget = targets[0];
  const resolvedIp =
    hostInfo?.ip || primaryTarget?.hostIp || extractEndpointHost(primaryTarget?.endpoint) || '';
  const resolvedHost =
    hostInfo?.hostname || primaryTarget?.hostName || primaryTarget?.targetName || resolvedIp;
  const anyTargetUp = targets.some((target) => {
    const health = (target.healthStatus || target.status || '').toLowerCase();
    return health === 'up' || health === 'healthy';
  });

  const targetsParams = new URLSearchParams({
    tab: 'targets',
    hostId: String(instance.hostId),
    serviceId: String(instance.serviceId),
    serviceInstanceId: String(instance.id),
    serviceName,
    ...(resolvedIp || resolvedHost ? { keyword: resolvedIp || resolvedHost } : {}),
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

  return (
    <FormSection title={t('business.service.instance.monitoringSectionTitle')}>
      <Space direction="vertical" size={10} className="ops-full-width">
        {targets.length === 0 ? (
          <>
            <Space wrap size={8} align="center">
              <Tag color="gray">{t('business.cmdb.host.monitoringNotManaged')}</Tag>
              <Typography.Text type="secondary">
                {t('business.service.instance.monitoringNotEnrolledHint')}
              </Typography.Text>
            </Space>
            <Space wrap size={8}>
              {canCreateMonitoring ? (
                <Button
                  size="small"
                  type="primary"
                  loading={enrolling}
                  onClick={() => void handleOneClickEnroll()}
                >
                  {t('business.cmdb.host.monitoringEnrollOneClick')}
                </Button>
              ) : null}
              <Link to={`/business/observability/monitoring?${targetsParams.toString()}`}>
                <Button size="small">{t('business.service.instance.openTargets')}</Button>
              </Link>
            </Space>
          </>
        ) : (
          <>
            <Space direction="vertical" size={6} className="ops-full-width">
              {targets.map((target) => {
                const health = target.healthStatus || target.status || 'unknown';
                const healthy = health === 'up' || health === 'healthy';
                return (
                  <Space key={target.id} wrap size={8} align="center">
                    <Tag color={healthy ? 'green' : 'orange'}>
                      {`${target.endpoint}${target.metricsPath || '/metrics'} · ${health}`}
                    </Tag>
                    {target.lastProbeAt ? (
                      <Typography.Text type="secondary">
                        {`${t('business.observability.monitoring.lastProbeAt')}: ${formatDateTime(target.lastProbeAt)}`}
                      </Typography.Text>
                    ) : null}
                    {canProbeMonitoring ? (
                      <Button
                        size="mini"
                        loading={probingId === target.id}
                        onClick={() => void handleProbe(target.id)}
                      >
                        {t('business.cmdb.host.monitoringProbeNow')}
                      </Button>
                    ) : null}
                  </Space>
                );
              })}
            </Space>
            {!anyTargetUp ? (
              <Alert type="warning" content={t('business.service.instance.monitoringProbePendingHint')} />
            ) : null}
            <Space wrap size={8}>
              <Link to={`/business/observability/monitoring?${metricsParams.toString()}`}>
                <Button size="small" type="primary">
                  {t('business.service.instance.openMetrics')}
                </Button>
              </Link>
              <Link to={`/business/observability/monitoring?${targetsParams.toString()}`}>
                <Button size="small">{t('business.service.instance.openTargets')}</Button>
              </Link>
              {canViewLogs && (resolvedHost || resolvedIp) ? (
                <Link to={`/business/observability/logs?host=${encodeURIComponent(resolvedHost || resolvedIp)}`}>
                  <Button size="small">{t('business.observability.alertCenter.eventDetail.openLogs')}</Button>
                </Link>
              ) : null}
              {canViewAlerts && (resolvedHost || resolvedIp) ? (
                <Link to={`/business/observability/alerts?keyword=${encodeURIComponent(resolvedHost || resolvedIp)}`}>
                  <Button size="small">{t('operations.observability.alertCenter.menu')}</Button>
                </Link>
              ) : null}
            </Space>
          </>
        )}
      </Space>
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
      .then(({ items }) => { if (current) setTasks(items); })
      .catch((requestError: unknown) => { if (current) setError(requestError); });
    return () => { current = false; };
  }, [attempt, id]);

  const retry = () => {
    setError(undefined);
    setAttempt((value) => value + 1);
  };

  return (
    <FormSection title={t('business.cmdb.host.recentDeploys')}>
      {error ? (
        isForbiddenRequestError(error)
          ? <BusinessForbiddenNotice />
          : <PageRequestError error={error} description={t('business.cmdb.host.recentDeploysFailed')} onRetry={retry} />
      ) : tasks === undefined ? <PageLoading /> : tasks.length === 0 ? (
        <PageEmpty description={t('business.cmdb.host.recentDeploysEmpty')} />
      ) : (
        <List
          size="small"
          dataSource={tasks}
          render={(task) => (
            <List.Item key={task.id}>
              <Space wrap>
                {canOpenTask ? <Link to={`/business/deploy/task/${task.id}`}>{task.name}</Link> : <span>{task.name}</span>}
                <Tag>{t(`business.deploy.task.status.${task.status}`)}</Tag>
                {task.finishedAt && <Typography.Text type="secondary">{formatDateTime(task.finishedAt)}</Typography.Text>}
              </Space>
            </List.Item>
          )}
        />
      )}
    </FormSection>
  );
}

interface ServiceInstanceDetailsProps {
  readonly id: number;
  readonly serviceName?: string;
  readonly onClose: () => void;
}

export default function ServiceInstanceDetails({ id, serviceName, onClose }: ServiceInstanceDetailsProps) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canReadCatalog = hasPerm('business:service:list') || hasPerm('business:service:view');
  const canOpenWorkload = hasPerm('business:k8s:workload:list');
  const canOpenHost = hasPerm('business:cmdb:host:detail');
  const [instance, setInstance] = useState<ServiceInstanceDetail>();
  const [fetchedServiceName, setFetchedServiceName] = useState<string>('');
  const [hostInfo, setHostInfo] = useState<HostRow | null>(null);
  const [hostMissing, setHostMissing] = useState(false);
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void getServiceInstance(id, controller.signal)
      .then((row) => { if (!controller.signal.aborted) setInstance(row); })
      .catch((requestError: unknown) => { if (!controller.signal.aborted) setError(requestError); });
    return () => controller.abort();
  }, [attempt, id]);

  useEffect(() => {
    if (serviceName || !instance?.serviceId || !canReadCatalog) {
      queueMicrotask(() => setFetchedServiceName(''));
      return;
    }
    const controller = new AbortController();
    void getService(instance.serviceId, controller.signal)
      .then((row) => { if (!controller.signal.aborted) setFetchedServiceName(row.name || ''); })
      .catch(() => { if (!controller.signal.aborted) setFetchedServiceName(''); });
    return () => controller.abort();
  }, [canReadCatalog, instance?.serviceId, serviceName]);

  useEffect(() => {
    if (!instance || instance.targetType !== 'vm' || !instance.hostId || !canOpenHost) {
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

  const retry = () => {
    setError(undefined);
    setAttempt((value) => value + 1);
  };

  // The instance keeps the stable identifiers for its runtime object. Links are
  // only rendered for a permission that can actually open the target page; a
  // missing target or permission falls back to plain text.
  const renderTarget = (row: ServiceInstanceDetail) => {
    if (row.targetType === 'vm') {
      const label = hostInfo
        ? `${hostInfo.hostname} (${hostInfo.ip})`
        : t('business.service.catalog.hostBinding', { id: row.hostId });
      return !hostMissing && canOpenHost && row.hostId
        ? <Link to={`/business/cmdb/host/${row.hostId}`}>{label}</Link>
        : label;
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
  };

  const resolvedServiceName =
    serviceName || fetchedServiceName || (instance ? `#${instance.serviceId}` : '');

  return (
    <AppDrawer visible title={`${t('business.service.instancesTitle')} #${id}`} width="min(720px, 100vw)" footer={null} onCancel={onClose}>
      {error ? (
        isForbiddenRequestError(error)
          ? <PageForbidden />
          : <PageRequestError error={error} description={t('business.service.instancesLoadFailed')} onRetry={retry} />
      ) : !instance ? <PageLoading /> : (
        <Space direction="vertical" size={16} className="ops-full-width">
          {instance.healthMessage ? (
            <Alert
              type={instance.healthState === 'unhealthy' ? 'error' : instance.healthState === 'healthy' ? 'success' : 'warning'}
              title={t('business.service.instance.healthMessage')}
              content={instance.healthMessage}
            />
          ) : null}
          <Descriptions column={1} data={[
            { label: t('business.service.instance.service'), value: resolvedServiceName },
            { label: t('business.service.instance.environment'), value: instance.environment },
            { label: t('business.service.instance.target'), value: renderTarget(instance) },
            { label: t('business.service.instance.currentVersion'), value: instance.currentVersion || '-' },
            { label: t('business.service.instance.observed'), value: translateObservedState(t, instance.observedState) },
            { label: t('business.service.instance.health'), value: translateHealthState(t, instance.healthState) },
          ]} />
          <InstanceMonitoringSection
            instance={instance}
            hostInfo={hostInfo}
            hostMissing={hostMissing}
            serviceName={resolvedServiceName}
          />
          {hasPerm('business:deploy:task:view') && <InstanceDeployments id={instance.id} canOpenTask={hasPerm('business:deploy:task:detail')} />}
        </Space>
      )}
    </AppDrawer>
  );
}
