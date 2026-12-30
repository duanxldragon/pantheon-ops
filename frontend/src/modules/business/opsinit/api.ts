import { apiRequest } from '@duanxldragon/pantheon-base-ui';
import type { ServiceInstanceListResponse, ServiceListResponse } from '../applications/api';
import type { AlertEventRow, MonitoringTargetRow } from '../observability/api';

export interface OpsWorkbenchTaskRow {
  id: number;
  name: string;
  status: string;
  serviceName?: string;
  businessScopeName?: string;
  createdAt?: string;
}

export interface OpsWorkbenchTaskList {
  items: OpsWorkbenchTaskRow[];
  total: number;
}

export interface OpsWorkbenchPagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

const FAILED_TASK_LIMIT = 5;
export const OVERVIEW_SERVICE_FETCH_LIMIT = 50;
export const OVERVIEW_INSTANCE_FETCH_LIMIT = 100;
export const OVERVIEW_TARGET_FETCH_LIMIT = 100;
export const OVERVIEW_ALERT_FETCH_LIMIT = 100;

/** Failed deployment tasks that need operator attention on the workbench. */
export function getFailedDeployTasks() {
  return apiRequest<OpsWorkbenchTaskList>({
    url: '/business/deploy/tasks',
    method: 'get',
    params: { page: 1, pageSize: FAILED_TASK_LIMIT, status: 'failed' },
    skipErrorMessage: true,
  });
}

/** Read-only service list sample for the workbench overview aggregation. */
export function getOverviewServices(signal?: AbortSignal) {
  return apiRequest<ServiceListResponse>({
    url: '/business/service/services',
    method: 'get',
    params: { page: 1, pageSize: OVERVIEW_SERVICE_FETCH_LIMIT },
    skipErrorMessage: true,
    signal,
  });
}

/** Read-only service instance sample for health/version/resource aggregation. */
export function getOverviewInstances(signal?: AbortSignal) {
  return apiRequest<ServiceInstanceListResponse>({
    url: '/business/service/instances',
    method: 'get',
    params: { page: 1, pageSize: OVERVIEW_INSTANCE_FETCH_LIMIT },
    skipErrorMessage: true,
    signal,
  });
}

/** Read-only monitoring target sample, matched to service hosts by hostId. */
export function getOverviewMonitoringTargets(signal?: AbortSignal) {
  return apiRequest<OpsWorkbenchPagedResult<MonitoringTargetRow>>({
    url: '/business/observability/targets',
    method: 'get',
    params: { page: 1, pageSize: OVERVIEW_TARGET_FETCH_LIMIT },
    skipErrorMessage: true,
    signal,
  });
}

/** Read-only firing alert sample, matched by rule name/labels/annotations text. */
export function getOverviewFiringAlerts(signal?: AbortSignal) {
  return apiRequest<OpsWorkbenchPagedResult<AlertEventRow>>({
    url: '/business/observability/alert-events',
    method: 'get',
    params: { status: 'firing', page: 1, pageSize: OVERVIEW_ALERT_FETCH_LIMIT },
    skipErrorMessage: true,
    signal,
  });
}
