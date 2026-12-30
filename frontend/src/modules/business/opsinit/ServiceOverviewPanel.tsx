import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Card, Space, Typography } from '@arco-design/web-react';
import { IconApps } from '@arco-design/web-react/icon';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  PageEmpty,
  PageLoading,
  PageRequestError,
  Status,
  formatDateTime,
  usePermission,
} from '@duanxldragon/pantheon-base-ui';
import {
  getOverviewFiringAlerts,
  getOverviewInstances,
  getOverviewMonitoringTargets,
  getOverviewServices,
} from './api';
import {
  buildServiceOverview,
  type ServiceOverviewRow,
  type ServiceOverviewTarget,
} from './serviceOverviewModel';
import type { ServiceInstanceRow, ServiceRow } from '../applications/api';
import type { AlertEventRow, MonitoringTargetRow } from '../observability/api';

type OverviewTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';
type Translate = ReturnType<typeof useTranslation>['t'];

interface ServiceOverviewPanelProps {
  refreshToken: number;
  onLoadingChange?: (loading: boolean) => void;
}

interface OverviewPermissions {
  canViewDeployTasks: boolean;
  canViewMonitoring: boolean;
  canViewAlertEvents: boolean;
  canViewAlertsPage: boolean;
  canViewLogs: boolean;
  canViewTraces: boolean;
  canViewHost: boolean;
  canViewK8s: boolean;
}

function healthTone(state: ServiceOverviewRow['healthState']): OverviewTone {
  if (state === 'healthy') return 'success';
  if (state === 'degraded') return 'warning';
  if (state === 'unhealthy') return 'error';
  return 'neutral';
}

function monitoringTone(state: ServiceOverviewRow['monitoringState']): OverviewTone {
  if (state === 'healthy') return 'success';
  if (state === 'unhealthy') return 'error';
  return 'neutral';
}

function alertTone(state: ServiceOverviewRow['alertState']): OverviewTone {
  if (state === 'firing') return 'error';
  if (state === 'clear') return 'success';
  return 'neutral';
}

function resourceTargetHref(target: ServiceOverviewTarget): string {
  if (target.kind === 'host' && target.hostId) return `/business/cmdb/host/${target.hostId}`;
  if (target.kind === 'k8s') {
    const params = new URLSearchParams();
    if (target.clusterId) params.set('clusterId', String(target.clusterId));
    if (target.namespace) params.set('namespace', target.namespace);
    if (target.workloadKind) params.set('kind', target.workloadKind.toLowerCase());
    if (target.workloadName) params.set('name', target.workloadName);
    const query = params.toString();
    return query ? `/business/k8s/workload?${query}` : '/business/k8s/workload';
  }
  return '';
}

function resourceTargetLabel(target: ServiceOverviewTarget, t: Translate): string {
  if (target.kind === 'host') {
    return target.hostName || t('business.opsinit.overview.hostFallback', { id: target.hostId ?? 0 });
  }
  const namespace = target.namespace || '-';
  const kind = target.workloadKind || '-';
  const name = target.workloadName || '-';
  return `${namespace}/${kind}/${name}`;
}

function OverviewMetric({
  label,
  tone,
  value,
  sourceLabel,
  observedAt,
  timeUnknownLabel,
  sourceTemplate,
  children,
}: Readonly<{
  label: string;
  tone?: OverviewTone;
  value: string;
  sourceLabel: string;
  observedAt?: string;
  timeUnknownLabel: string;
  sourceTemplate: (source: string, time: string) => string;
  children?: ReactNode;
}>) {
  return (
    <div className="ops-workbench__metric">
      <span className="ops-workbench__metric-label">{label}</span>
      <span className="ops-workbench__metric-value">
        {tone ? <Status status={tone} label={value} size="small" /> : value}
      </span>
      {children}
      <span className="ops-workbench__metric-source">
        {sourceTemplate(sourceLabel, observedAt ? formatDateTime(observedAt) : timeUnknownLabel)}
      </span>
    </div>
  );
}

function healthValue(row: ServiceOverviewRow, t: Translate): string {
  const { healthy, degraded, unhealthy, unknown, total } = row.healthCounts;
  if (row.healthState === 'none') return t('business.opsinit.overview.healthNone');
  if (row.healthState === 'healthy') return t('business.opsinit.overview.healthHealthy', { healthy, total });
  if (row.healthState === 'degraded') {
    return t('business.opsinit.overview.healthDegraded', { healthy, degraded, total });
  }
  if (row.healthState === 'unhealthy') return t('business.opsinit.overview.healthUnhealthy', { unhealthy, total });
  return t('business.opsinit.overview.healthUnknown', { unknown, total });
}

function monitoringValue(
  row: ServiceOverviewRow,
  t: Translate,
  canViewMonitoring: boolean,
  monitoringError: unknown,
): string {
  if (!canViewMonitoring) return t('business.opsinit.overview.noPermission');
  if (monitoringError) return t('business.opsinit.overview.sourceUnavailable');
  const { up, down, unknown, total } = row.monitoringCounts;
  if (row.monitoringState === 'none') return t('business.opsinit.overview.monitoringNone');
  if (row.monitoringState === 'healthy') return t('business.opsinit.overview.monitoringHealthy', { up, total });
  if (row.monitoringState === 'unhealthy') return t('business.opsinit.overview.monitoringUnhealthy', { down, total });
  return t('business.opsinit.overview.monitoringUnknown', { unknown, total });
}

function alertValue(
  row: ServiceOverviewRow,
  t: Translate,
  canViewAlertEvents: boolean,
  alertsError: unknown,
): string {
  if (!canViewAlertEvents) return t('business.opsinit.overview.noPermission');
  if (alertsError) return t('business.opsinit.overview.sourceUnavailable');
  if (row.alertState === 'firing') return t('business.opsinit.overview.alertFiring', { count: row.alertCount });
  return t('business.opsinit.overview.alertClear');
}

function ServiceOverviewItem({
  row,
  permissions,
  instancesError,
  monitoringError,
  alertsError,
}: Readonly<{
  row: ServiceOverviewRow;
  permissions: OverviewPermissions;
  instancesError: unknown;
  monitoringError: unknown;
  alertsError: unknown;
}>) {
  const { t } = useTranslation();
  const { service } = row;
  const timeUnknownLabel = t('business.opsinit.overview.timeUnknown');
  const sourceTemplate = (source: string, time: string) =>
    t('business.opsinit.overview.sourceUpdated', { source, time });
  const serviceLinks: Array<{ key: string; label: string; to: string }> = [
    {
      key: 'instances',
      label: t('business.opsinit.overview.linkInstances'),
      to: `/business/service-catalog/instances?serviceId=${service.id}`,
    },
  ];
  const serviceIdentifier = service.code || service.name;
  if (permissions.canViewDeployTasks) {
    serviceLinks.push({
      key: 'deploy',
      label: t('business.opsinit.overview.linkDeploy'),
      to: `/business/deploy/task?linkedServiceId=${service.id}`,
    });
  }
  if (permissions.canViewMonitoring) {
    const params = new URLSearchParams({
      tab: 'queries',
      serviceId: String(service.id),
      serviceName: service.name,
    });
    serviceLinks.push({
      key: 'monitoring',
      label: t('business.opsinit.overview.linkMonitoring'),
      to: `/business/observability/monitoring?${params.toString()}`,
    });
  }
  if (permissions.canViewLogs) {
    serviceLinks.push({
      key: 'logs',
      label: t('business.opsinit.overview.linkLogs'),
      to: `/business/observability/logs?service=${encodeURIComponent(serviceIdentifier)}`,
    });
  }
  if (permissions.canViewTraces) {
    serviceLinks.push({
      key: 'traces',
      label: t('business.opsinit.overview.linkTraces'),
      to: `/business/observability/traces?service=${encodeURIComponent(serviceIdentifier)}`,
    });
  }
  if (permissions.canViewAlertsPage) {
    serviceLinks.push({
      key: 'alerts',
      label: t('business.opsinit.overview.linkAlerts'),
      to: `/business/observability/alerts?keyword=${encodeURIComponent(serviceIdentifier)}`,
    });
  }

  const resourceLinks = row.resources.slice(0, 2);
  const hiddenResources = row.resources.length - resourceLinks.length;

  return (
    <li className="ops-workbench__service">
      <div className="ops-workbench__service-head">
        <div className="ops-workbench__service-identity">
          <Link
            className="ops-workbench__service-name"
            to={`/business/service-catalog/instances?serviceId=${service.id}`}
          >
            {service.name}
          </Link>
          <span className="ops-workbench__service-meta">
            {service.code}
            {service.applicationName ? ` · ${service.applicationName}` : ''}
          </span>
        </div>
        <div className="ops-workbench__service-links">
          {serviceLinks.map((link) => (
            <Link key={link.key} className="ops-workbench__link" to={link.to}>
              {link.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="ops-workbench__metrics">
        <OverviewMetric
          label={t('business.opsinit.overview.fieldHealth')}
          tone={healthTone(row.healthState)}
          value={instancesError ? t('business.opsinit.overview.sourceUnavailable') : healthValue(row, t)}
          sourceLabel={t('business.opsinit.overview.sourceHealth')}
          observedAt={row.healthObservedAt}
          timeUnknownLabel={timeUnknownLabel}
          sourceTemplate={sourceTemplate}
        />
        <OverviewMetric
          label={t('business.opsinit.overview.fieldVersion')}
          value={
            instancesError
              ? t('business.opsinit.overview.sourceUnavailable')
              : row.versionValue || t('business.opsinit.overview.versionNone')
          }
          sourceLabel={t('business.opsinit.overview.sourceVersion')}
          observedAt={row.versionObservedAt}
          timeUnknownLabel={timeUnknownLabel}
          sourceTemplate={sourceTemplate}
        />
        <OverviewMetric
          label={t('business.opsinit.overview.fieldResources')}
          value={
            instancesError
              ? t('business.opsinit.overview.sourceUnavailable')
              : row.resources.length > 0
                ? t('business.opsinit.overview.resourceCount', { count: row.resources.length })
                : t('business.opsinit.overview.resourceNone')
          }
          sourceLabel={t('business.opsinit.overview.sourceResources')}
          observedAt={row.resourcesObservedAt}
          timeUnknownLabel={timeUnknownLabel}
          sourceTemplate={sourceTemplate}
        >
          {!instancesError && resourceLinks.length > 0 ? (
            <span className="ops-workbench__resource-list">
              {resourceLinks.map((target) => {
                const href = resourceTargetHref(target);
                const label = resourceTargetLabel(target, t);
                const canLink =
                  target.kind === 'host' ? permissions.canViewHost : permissions.canViewK8s;
                return canLink && href ? (
                  <Link key={target.key} className="ops-workbench__resource-link" to={href}>
                    {label}
                  </Link>
                ) : (
                  <span key={target.key} className="ops-workbench__resource-text">
                    {label}
                  </span>
                );
              })}
              {hiddenResources > 0 ? (
                <span className="ops-workbench__resource-more" title={t('business.opsinit.overview.resourceMoreHint', { count: hiddenResources })}>
                  +{hiddenResources}
                </span>
              ) : null}
            </span>
          ) : null}
        </OverviewMetric>
        <OverviewMetric
          label={t('business.opsinit.overview.fieldMonitoring')}
          tone={monitoringTone(row.monitoringState)}
          value={monitoringValue(row, t, permissions.canViewMonitoring, monitoringError)}
          sourceLabel={t('business.opsinit.overview.sourceMonitoring')}
          observedAt={row.monitoringObservedAt}
          timeUnknownLabel={timeUnknownLabel}
          sourceTemplate={sourceTemplate}
        />
        <OverviewMetric
          label={t('business.opsinit.overview.fieldAlerts')}
          tone={alertTone(row.alertState)}
          value={alertValue(row, t, permissions.canViewAlertEvents, alertsError)}
          sourceLabel={t('business.opsinit.overview.sourceAlerts')}
          observedAt={row.alertObservedAt}
          timeUnknownLabel={timeUnknownLabel}
          sourceTemplate={sourceTemplate}
        />
      </div>
    </li>
  );
}

export default function ServiceOverviewPanel({
  refreshToken,
  onLoadingChange,
}: Readonly<ServiceOverviewPanelProps>) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canViewServices = hasPerm('business:service:list') || hasPerm('business:service:view');
  const permissions: OverviewPermissions = {
    canViewDeployTasks: hasPerm('business:deploy:task:view'),
    canViewMonitoring: hasPerm('business:observability:metric_source:view'),
    canViewAlertEvents: hasPerm('business:observability:alert_record:view'),
    canViewAlertsPage: hasPerm('business:observability:alert_rule:view'),
    canViewLogs: hasPerm('business:observability:logs:view'),
    canViewTraces: hasPerm('business:observability:traces:view'),
    canViewHost: hasPerm('business:cmdb:host:view'),
    canViewK8s: hasPerm('business:k8s:workload:list'),
  };
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [servicesTotal, setServicesTotal] = useState(0);
  const [instances, setInstances] = useState<ServiceInstanceRow[]>([]);
  const [targets, setTargets] = useState<MonitoringTargetRow[]>([]);
  const [alerts, setAlerts] = useState<AlertEventRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [servicesError, setServicesError] = useState<unknown>(null);
  const [instancesError, setInstancesError] = useState<unknown>(null);
  const [monitoringError, setMonitoringError] = useState<unknown>(null);
  const [alertsError, setAlertsError] = useState<unknown>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (!canViewServices) return;
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      setLoading(true);
      onLoadingChange?.(true);
      setServicesError(null);
      setInstancesError(null);
      setMonitoringError(null);
      setAlertsError(null);
      const servicesPromise = getOverviewServices(controller.signal);
      const instancesPromise = getOverviewInstances(controller.signal);
      const targetsPromise = permissions.canViewMonitoring
        ? getOverviewMonitoringTargets(controller.signal)
        : Promise.resolve(null);
      const alertsPromise = permissions.canViewAlertEvents
        ? getOverviewFiringAlerts(controller.signal)
        : Promise.resolve(null);
      const results = await Promise.allSettled([
        servicesPromise,
        instancesPromise,
        targetsPromise,
        alertsPromise,
      ]);
      if (!active || controller.signal.aborted) return;
      const [servicesResult, instancesResult, targetsResult, alertsResult] = results;
      if (servicesResult.status === 'fulfilled') {
        setServices(servicesResult.value.items ?? []);
        setServicesTotal(servicesResult.value.total ?? 0);
      } else {
        setServices([]);
        setServicesTotal(0);
        setServicesError(servicesResult.reason);
      }
      if (instancesResult.status === 'fulfilled') {
        setInstances(instancesResult.value.items ?? []);
      } else {
        setInstances([]);
        setInstancesError(instancesResult.reason);
      }
      if (targetsResult.status === 'fulfilled') {
        setTargets(targetsResult.value?.items ?? []);
      } else {
        setTargets([]);
        setMonitoringError(targetsResult.reason);
      }
      if (alertsResult.status === 'fulfilled') {
        setAlerts(alertsResult.value?.items ?? []);
      } else {
        setAlerts([]);
        setAlertsError(alertsResult.reason);
      }
      setLoading(false);
      onLoadingChange?.(false);
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
    // Permission booleans are derived from hasPerm; react only to their changes.
  }, [
    canViewServices,
    permissions.canViewMonitoring,
    permissions.canViewAlertEvents,
    refreshToken,
    retryToken,
    onLoadingChange,
  ]);

  const rows = useMemo(
    () =>
      buildServiceOverview({
        services,
        instances,
        targets,
        alerts,
        instancesAvailable: canViewServices && !instancesError,
        monitoringAvailable: canViewServices && permissions.canViewMonitoring && !monitoringError,
        alertsAvailable: canViewServices && permissions.canViewAlertEvents && !alertsError,
      }),
    [
      services,
      instances,
      targets,
      alerts,
      canViewServices,
      permissions.canViewMonitoring,
      permissions.canViewAlertEvents,
      instancesError,
      monitoringError,
      alertsError,
    ],
  );

  if (!canViewServices) return null;

  const hasPartialError = Boolean(
    instancesError ||
      (permissions.canViewMonitoring && monitoringError) ||
      (permissions.canViewAlertEvents && alertsError),
  );

  return (
    <Card
      className="ops-workbench__panel ops-workbench__overview"
      title={
        <Space size={8}>
          <IconApps aria-hidden="true" />
          <span>{t('business.opsinit.overview.title')}</span>
        </Space>
      }
      extra={<Typography.Text type="secondary">{t('business.opsinit.overview.desc')}</Typography.Text>}
    >
      {loading && rows.length === 0 ? (
        <PageLoading />
      ) : servicesError ? (
        <PageRequestError
          error={servicesError}
          description={t('business.opsinit.overview.loadError')}
          onRetry={() => setRetryToken((value) => value + 1)}
        />
      ) : rows.length === 0 ? (
        <div className="ops-workbench__overview-empty">
          <PageEmpty description={t('business.opsinit.overview.empty')} />
          <Link className="ops-workbench__link" to="/business/service-catalog">
            {t('business.opsinit.overview.openCatalog')}
          </Link>
        </div>
      ) : (
        <>
          <div className="ops-workbench__overview-toolbar">
            <Typography.Text type="secondary">
              {t('business.opsinit.overview.summary', {
                shown: rows.length,
                total: servicesTotal || services.length,
              })}
            </Typography.Text>
            <Link className="ops-workbench__link" to="/business/service-catalog">
              {t('business.opsinit.overview.openCatalog')}
            </Link>
          </div>
          {hasPartialError ? (
            <Typography.Text type="warning" className="ops-workbench__overview-warning">
              {t('business.opsinit.overview.partialError')}
            </Typography.Text>
          ) : null}
          <ul className="ops-workbench__service-list">
            {rows.map((row) => (
              <ServiceOverviewItem
                key={row.service.id}
                row={row}
                permissions={permissions}
                instancesError={instancesError}
                monitoringError={monitoringError}
                alertsError={alertsError}
              />
            ))}
          </ul>
          <Typography.Text type="secondary" className="ops-workbench__overview-footnote">
            {t('business.opsinit.overview.footnote')}
          </Typography.Text>
        </>
      )}
    </Card>
  );
}
