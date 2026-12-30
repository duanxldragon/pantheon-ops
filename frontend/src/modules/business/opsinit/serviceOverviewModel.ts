import type { ServiceInstanceRow, ServiceRow } from '../applications/api';
import type { AlertEventRow, MonitoringTargetRow } from '../observability/api';

export const SERVICE_OVERVIEW_LIMIT = 8;

export type ServiceHealthState = 'healthy' | 'degraded' | 'unhealthy' | 'unknown' | 'none';
export type ServiceMonitoringState = 'healthy' | 'unhealthy' | 'unknown' | 'none' | 'unavailable';
export type ServiceAlertState = 'firing' | 'clear' | 'unavailable';

export interface ServiceOverviewTarget {
  key: string;
  kind: 'host' | 'k8s';
  hostId?: number;
  hostName?: string;
  clusterId?: number;
  namespace?: string;
  workloadKind?: string;
  workloadName?: string;
}

export interface ServiceOverviewRow {
  service: ServiceRow;
  instancesTotal: number;
  healthState: ServiceHealthState;
  healthCounts: {
    total: number;
    healthy: number;
    degraded: number;
    unhealthy: number;
    unknown: number;
  };
  healthObservedAt?: string;
  versionValue: string;
  versionObservedAt?: string;
  resources: ServiceOverviewTarget[];
  resourcesObservedAt?: string;
  monitoringState: ServiceMonitoringState;
  monitoringCounts: {
    total: number;
    up: number;
    down: number;
    unknown: number;
  };
  monitoringObservedAt?: string;
  alertState: ServiceAlertState;
  alertCount: number;
  alertObservedAt?: string;
}

export interface BuildServiceOverviewInput {
  services: ServiceRow[];
  instances: ServiceInstanceRow[];
  targets: MonitoringTargetRow[];
  alerts: AlertEventRow[];
  instancesAvailable: boolean;
  monitoringAvailable: boolean;
  alertsAvailable: boolean;
  limit?: number;
}

function latestTimestamp(values: Array<string | undefined>): string | undefined {
  let latestValue: string | undefined;
  let latestTime = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) continue;
    if (time > latestTime) {
      latestTime = time;
      latestValue = value;
    }
  }
  return latestValue;
}

function healthBucket(state: string): 'healthy' | 'degraded' | 'unhealthy' | 'unknown' {
  const normalized = state.trim().toLowerCase();
  if (normalized === 'healthy' || normalized === 'ok' || normalized === 'up' || normalized === 'normal') {
    return 'healthy';
  }
  if (normalized === 'degraded' || normalized === 'warning') return 'degraded';
  if (normalized === 'unhealthy' || normalized === 'down' || normalized === 'error' || normalized === 'failed' || normalized === 'critical') {
    return 'unhealthy';
  }
  return 'unknown';
}

function targetHealthBucket(healthStatus: string | undefined, status: string | undefined): 'up' | 'down' | 'unknown' {
  const normalized = `${healthStatus ?? ''} ${status ?? ''}`.trim().toLowerCase();
  if (normalized.includes('unhealthy') || normalized.includes('down')) return 'down';
  if (normalized.includes('healthy') || normalized.includes('up')) return 'up';
  return 'unknown';
}

function instanceTimestamp(instance: ServiceInstanceRow): string | undefined {
  const extended = instance as ServiceInstanceRow & {
    healthObservedAt?: string;
    updatedAt?: string;
    lastTransitionAt?: string;
  };
  return extended.updatedAt || extended.healthObservedAt || extended.lastTransitionAt;
}

function instanceHealthTimestamp(instance: ServiceInstanceRow): string | undefined {
  const extended = instance as ServiceInstanceRow & {
    healthObservedAt?: string;
    updatedAt?: string;
    lastTransitionAt?: string;
  };
  return extended.healthObservedAt || extended.updatedAt || extended.lastTransitionAt;
}

function buildResourceTarget(instance: ServiceInstanceRow): ServiceOverviewTarget | null {
  if (instance.targetType === 'k8s' || instance.k8sClusterId > 0) {
    const clusterId = instance.k8sClusterId || undefined;
    const namespace = instance.namespace.trim();
    const workloadKind = instance.workloadKind.trim();
    const workloadName = instance.workloadName.trim();
    if (!clusterId && !namespace && !workloadName) return null;
    return {
      key: `k8s:${clusterId ?? 0}:${namespace}:${workloadKind}:${workloadName}`,
      kind: 'k8s',
      clusterId,
      namespace,
      workloadKind,
      workloadName,
    };
  }
  if (instance.hostId > 0) {
    const extended = instance as ServiceInstanceRow & { hostName?: string; hostIp?: string };
    return {
      key: `host:${instance.hostId}`,
      kind: 'host',
      hostId: instance.hostId,
      hostName: extended.hostName || extended.hostIp || undefined,
    };
  }
  return null;
}

function alertMatchesService(alert: AlertEventRow, service: ServiceRow): boolean {
  const needles = [service.code, service.name]
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (needles.length === 0) return false;
  const haystack = [
    alert.ruleName,
    ...Object.values(alert.labels ?? {}),
    ...Object.values(alert.annotations ?? {}),
  ]
    .join(' ')
    .toLowerCase();
  return needles.some((needle) => haystack.includes(needle));
}

function attentionScore(row: ServiceOverviewRow): number {
  let score = 0;
  if (row.healthState === 'unhealthy') score += 40;
  if (row.healthState === 'degraded') score += 30;
  if (row.healthState === 'unknown' || row.healthState === 'none') score += 10;
  if (row.monitoringState === 'unhealthy') score += 30;
  if (row.monitoringState === 'unknown') score += 5;
  if (row.alertState === 'firing') score += 40;
  return score;
}

export function buildServiceOverview(input: BuildServiceOverviewInput): ServiceOverviewRow[] {
  const instancesByService = new Map<number, ServiceInstanceRow[]>();
  for (const instance of input.instances) {
    const list = instancesByService.get(instance.serviceId);
    if (list) list.push(instance);
    else instancesByService.set(instance.serviceId, [instance]);
  }

  const rows = input.services.map((service): ServiceOverviewRow => {
    const instances = input.instancesAvailable ? (instancesByService.get(service.id) ?? []) : [];
    const healthCounts = { total: 0, healthy: 0, degraded: 0, unhealthy: 0, unknown: 0 };
    for (const instance of instances) {
      const bucket = healthBucket(instance.healthState);
      healthCounts[bucket] += 1;
      healthCounts.total += 1;
    }
    let healthState: ServiceHealthState = 'none';
    if (!input.instancesAvailable) healthState = 'unknown';
    else if (healthCounts.total > 0) {
      if (healthCounts.unhealthy > 0) healthState = 'unhealthy';
      else if (healthCounts.degraded > 0) healthState = 'degraded';
      else if (healthCounts.healthy === healthCounts.total) healthState = 'healthy';
      else healthState = 'unknown';
    }

    const versions = Array.from(
      new Set(
        instances
          .map((instance) => (instance.currentVersion || instance.desiredVersion || '').trim())
          .filter(Boolean),
      ),
    );
    const versionValue = versions.length === 0
      ? ''
      : versions.length === 1
        ? versions[0]
        : `${versions[0]} +${versions.length - 1}`;

    const resourceMap = new Map<string, ServiceOverviewTarget>();
    for (const instance of instances) {
      const target = buildResourceTarget(instance);
      if (target && !resourceMap.has(target.key)) resourceMap.set(target.key, target);
    }

    const hostIds = new Set<number>();
    for (const instance of instances) {
      if (instance.hostId > 0) hostIds.add(instance.hostId);
    }
    const matchedTargets = input.monitoringAvailable && hostIds.size > 0
      ? input.targets.filter((target) => target.hostId !== undefined && hostIds.has(target.hostId))
      : [];
    const monitoringCounts = { total: 0, up: 0, down: 0, unknown: 0 };
    for (const target of matchedTargets) {
      const bucket = targetHealthBucket(target.healthStatus, target.status);
      monitoringCounts[bucket] += 1;
      monitoringCounts.total += 1;
    }
    let monitoringState: ServiceMonitoringState = 'none';
    if (!input.monitoringAvailable) monitoringState = 'unavailable';
    else if (monitoringCounts.total > 0) {
      if (monitoringCounts.down > 0) monitoringState = 'unhealthy';
      else if (monitoringCounts.up === monitoringCounts.total) monitoringState = 'healthy';
      else monitoringState = 'unknown';
    }

    const matchedAlerts = input.alertsAvailable
      ? input.alerts.filter((alert) => alert.status === 'firing' && alertMatchesService(alert, service))
      : [];
    const alertState: ServiceAlertState = !input.alertsAvailable
      ? 'unavailable'
      : matchedAlerts.length > 0
        ? 'firing'
        : 'clear';

    return {
      service,
      instancesTotal: healthCounts.total,
      healthState,
      healthCounts,
      healthObservedAt: input.instancesAvailable ? latestTimestamp(instances.map(instanceHealthTimestamp)) : undefined,
      versionValue,
      versionObservedAt: input.instancesAvailable ? latestTimestamp(instances.map(instanceTimestamp)) : undefined,
      resources: Array.from(resourceMap.values()),
      resourcesObservedAt: input.instancesAvailable ? latestTimestamp(instances.map(instanceTimestamp)) : undefined,
      monitoringState,
      monitoringCounts,
      monitoringObservedAt: input.monitoringAvailable
        ? latestTimestamp(matchedTargets.map((target) => target.lastProbeAt || target.updatedAt))
        : undefined,
      alertState,
      alertCount: matchedAlerts.length,
      alertObservedAt: input.alertsAvailable
        ? latestTimestamp((matchedAlerts.length > 0 ? matchedAlerts : input.alerts).map((alert) => alert.firedAt || alert.createdAt))
        : undefined,
    };
  });

  const limit = input.limit ?? SERVICE_OVERVIEW_LIMIT;
  return rows
    .sort((left, right) => attentionScore(right) - attentionScore(left) || left.service.id - right.service.id)
    .slice(0, limit);
}
