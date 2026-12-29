import { apiRequest } from '@duanxldragon/pantheon-base-ui';

export interface DatasourceRow {
  id: number;
  name: string;
  type: string;
  url: string;
  status: string;
  isDefault: boolean;
  lastChecked?: string;
  createdAt: string;
}

export interface DatasourcePayload {
  name: string;
  type: 'prometheus' | 'victoriametrics' | 'loki' | 'tempo';
  url: string;
  accessMode?: 'proxy' | 'direct';
  username?: string;
  password?: string;
  bearerToken?: string;
  timeout?: number;
  isDefault?: boolean;
}

export interface MonitoringTargetRow {
  id: number;
  businessScopeId: number;
  hostId?: number;
  hostName?: string;
  hostIp?: string;
  deptId: number;
  targetType: string;
  targetName: string;
  endpoint: string;
  metricsPath: string;
  enabled: boolean;
  status: string;
  healthStatus?: string;
  lastProbeAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AlertRuleRow {
  id: number;
  name: string;
  datasourceId: number;
  datasourceName?: string;
  enabled: boolean;
  query: string;
  interval: number;
  forDuration: number;
  severity: string;
  resourceType?: string;
  resourceId?: number;
  resourceName?: string;
  groupKey?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  notificationChannels?: number[];
  firedCount: number;
  lastFired?: string;
  createdAt: string;
}

export interface AlertEventRow {
  id: number;
  ruleId: number;
  ruleName: string;
  severity: string;
  status: string;
  resourceType?: string;
  resourceId?: number;
  resourceName?: string;
  groupKey?: string;
  value: number;
  query?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  firedAt: string;
  resolvedAt?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  silencedUntil?: string;
  dispositionNote?: string;
  closedAt?: string;
  closedBy?: string;
  createdAt?: string;
}

export interface NotificationChannelRow {
  id: number;
  name: string;
  type: string;
  enabled: boolean;
  status: string;
  config?: Record<string, unknown>;
  createdAt: string;
}

export interface AlertRulePayload {
  name: string;
  datasourceId: number;
  enabled: boolean;
  query: string;
  interval: number;
  forDuration: number;
  severity: 'critical' | 'warning' | 'info';
  resourceType?: string;
  resourceId?: number;
  resourceName?: string;
  groupKey?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  notificationChannels?: number[];
}

export interface NotificationChannelPayload {
  name: string;
  type: 'email' | 'webhook' | 'slack' | 'dingtalk' | 'feishu';
  enabled: boolean;
  config: Record<string, unknown>;
}

export const getDatasourceList = (signal?: AbortSignal) => {
  return apiRequest<{ items: DatasourceRow[]; total: number }>({
    url: '/business/observability/datasources',
    method: 'GET',
    skipErrorMessage: true,
    signal,
  });
};

export const createDatasource = (data: DatasourcePayload) => {
  return apiRequest<DatasourceRow>({
    url: '/business/observability/datasources',
    method: 'POST',
    data,
  });
};

export const getMonitoringTargetList = (signal?: AbortSignal, skipErrorMessage?: boolean, hostId?: number) => {
  return apiRequest<{ items: MonitoringTargetRow[]; total: number; page: number; pageSize: number }>({
    url: '/business/observability/targets',
    method: 'GET',
    params: { page: 1, pageSize: 100, ...(hostId && hostId > 0 ? { hostId } : {}) },
    skipErrorMessage,
    signal,
  });
};

export const createMonitoringTarget = (data: {
  businessScopeId?: number;
  hostId?: number;
  targetType?: 'host' | 'k8s_cluster' | 'other';
  targetName?: string;
  endpoint?: string;
  metricsPath?: string;
  remark?: string;
}) => {
  return apiRequest<MonitoringTargetRow>({
    url: '/business/observability/targets',
    method: 'POST',
    data,
  });
};

export const deleteMonitoringTarget = (id: number) => {
  return apiRequest<{ deleted: boolean }>({
    url: `/business/observability/targets/${id}`,
    method: 'DELETE',
  });
};

export interface LokiStreamResult {
  stream: Record<string, string>;
  values: [string, string][];
}

export const queryLogs = (datasourceId: number, data: RunQueryRequest, signal?: AbortSignal) => {
  return apiRequest<QueryRunResponse<LokiQueryResult>>({
    url: `/business/observability/datasources/${datasourceId}/logs`,
    method: 'POST',
    skipErrorMessage: true,
    data,
    timeout: 30000,
    signal,
  });
};

export interface TempoTraceSummary {
  traceID: string;
  rootServiceName?: string;
  rootTraceName?: string;
  startTimeUnixNano?: string;
  durationMs?: number;
  durationNano?: string;
}

export const searchTraces = (datasourceId: number, data: RecipeQueryRequest, signal?: AbortSignal) => {
  return apiRequest<QueryRunResponse<{ traces?: TempoTraceSummary[] }>>({
    url: `/business/observability/datasources/${datasourceId}/traces`,
    method: 'POST',
    skipErrorMessage: true,
    data,
    timeout: 30000,
    signal,
  });
};

export const getTrace = (datasourceId: number, traceId: string, signal?: AbortSignal) => {
  return apiRequest<Record<string, unknown>>({
    url: `/business/observability/datasources/${datasourceId}/traces/${encodeURIComponent(traceId)}`,
    method: 'GET',
    skipErrorMessage: true,
    signal,
  });
};

export const getAlertRuleList = (params: {
  keyword?: string;
  status?: string;
  datasourceId?: number;
  severity?: string;
  enabled?: boolean;
  page?: number;
  pageSize?: number;
}) => {
  return apiRequest<{ items: AlertRuleRow[]; total: number; page: number; pageSize: number }>({
    url: '/business/observability/alert-rules',
    method: 'GET',
    params,
  });
};

export const createAlertRule = (data: AlertRulePayload) => {
  return apiRequest<AlertRuleRow>({ url: '/business/observability/alert-rules', method: 'POST', data });
};

export const updateAlertRule = (id: number, data: AlertRulePayload) => {
  return apiRequest<{ message: string }>({ url: `/business/observability/alert-rules/${id}`, method: 'PUT', data });
};

export const getAlertEventList = (params: {
  ruleId?: number;
  severity?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}) => {
  return apiRequest<{ items: AlertEventRow[]; total: number; page: number; pageSize: number }>({
    url: '/business/observability/alert-events',
    method: 'GET',
    params,
  });
};

export const getAlertEventDetail = (id: number) => {
  return apiRequest<AlertEventRow>({
    url: `/business/observability/alert-events/${id}`,
    method: 'GET',
    skipErrorMessage: true,
  });
};

export const getNotificationChannelList = () => {
  return apiRequest<{ items: NotificationChannelRow[]; total: number }>({
    url: '/business/observability/notification-channels',
    method: 'GET',
  });
};

export const createNotificationChannel = (data: NotificationChannelPayload) => {
  return apiRequest<NotificationChannelRow>({ url: '/business/observability/notification-channels', method: 'POST', data });
};

export const updateNotificationChannel = (id: number, data: NotificationChannelPayload) => {
  return apiRequest<{ message: string }>({ url: `/business/observability/notification-channels/${id}`, method: 'PUT', data });
};

export const testNotificationChannel = (id: number) => {
  return apiRequest<{ sent: boolean }>({ url: `/business/observability/notification-channels/${id}/test`, method: 'POST' });
};

export const testDatasourceConnection = (id: number) => {
  return apiRequest({
    url: `/business/observability/datasources/${id}/test`,
    method: 'POST',
  });
};

export const deleteDatasource = (id: number) => {
  return apiRequest({
    url: `/business/observability/datasources/${id}`,
    method: 'DELETE',
  });
};

export const toggleAlertRule = (id: number, enabled: boolean) => {
  return apiRequest({
    url: `/business/observability/alert-rules/${id}/toggle`,
    method: 'PATCH',
    data: { enabled },
  });
};

export const deleteAlertRule = (id: number) => {
  return apiRequest({
    url: `/business/observability/alert-rules/${id}`,
    method: 'DELETE',
  });
};

export const deleteNotificationChannel = (id: number) => {
  return apiRequest({
    url: `/business/observability/notification-channels/${id}`,
    method: 'DELETE',
  });
};

export type QuerySourceKind = 'prometheus' | 'victoriametrics' | 'loki' | 'tempo';
export type QueryDuration = '5m' | '15m' | '1h' | '6h' | '24h';
export type QueryTime = { mode: 'relative'; duration: QueryDuration } | { mode: 'absolute'; start: string; end: string };
export interface QueryRecipe {
  version: 1;
  sourceKind: QuerySourceKind;
  rules: { field: string; op: string; value?: string }[];
  time: QueryTime;
  limit: number;
  resultMode: 'table';
}
export interface QueryCatalog {
  version: number;
  sourceKind: QuerySourceKind;
  fields: { field: string; ops: string[]; values?: string[] }[];
  durations: string[];
  maxLimit: number;
  resultModes: string[];
}
interface QueryHistoryMode { historyMode?: 'record' | 'coalesced'; historyId?: number }
export type RecipeQueryRequest = QueryHistoryMode & { recipe: QueryRecipe };
export type RunQueryRequest = RecipeQueryRequest | (QueryHistoryMode & { rawQuery: string; time: QueryTime; limit: number; resultMode: 'table' });
export interface QueryRunResponse<R> { result: R; historyUnavailable: boolean; historyId?: number }
export interface LokiQueryResult { status: string; warnings?: string[]; data: { resultType: string; result: LokiStreamResult[] } }
export interface QueryHistoryRow {
  id: number;
  datasourceId: number;
  sourceKind: QuerySourceKind;
  time: QueryTime;
  limit: number;
  resultMode: 'table';
  outcome: string;
  durationMs: number;
  createdAt: string;
  recipe?: QueryRecipe;
  expressionUnavailable: boolean;
}
export interface SavedViewRow { id: number; datasourceId: number; revision: number; recipe: QueryRecipe; updatedAt: string }
export interface QueryWorkspacePage<T> { items: T[]; total: number; catalogVersion: number }

const workspacePrefix = '/business/observability';
export const getQueryCatalog = (id: number, signal?: AbortSignal) => apiRequest<QueryCatalog>({ url: `${workspacePrefix}/datasources/${id}/query-fields`, method: 'GET', signal, skipErrorMessage: true });
export const queryMetrics = (id: number, data: RunQueryRequest, signal?: AbortSignal) => apiRequest<QueryRunResponse<{ status: string; warnings?: string[]; data: { resultType: string; result: { metric: Record<string, string>; value?: [number, string] }[] } }>>({ url: `${workspacePrefix}/datasources/${id}/query`, method: 'POST', data, signal, timeout: 30000, skipErrorMessage: true });
export const getQueryHistory = (page: number, signal?: AbortSignal) => apiRequest<QueryWorkspacePage<QueryHistoryRow>>({ url: `${workspacePrefix}/query-history`, method: 'GET', params: { page, pageSize: 20 }, signal, skipErrorMessage: true });
export const getSavedViews = (page: number, signal?: AbortSignal) => apiRequest<QueryWorkspacePage<SavedViewRow>>({ url: `${workspacePrefix}/saved-views`, method: 'GET', params: { page, pageSize: 20 }, signal, skipErrorMessage: true });
export const restoreQueryHistory = (id: number, signal?: AbortSignal) => apiRequest<QueryWorkspacePage<QueryHistoryRow>>({ url: `${workspacePrefix}/query-history/${id}/restore`, method: 'POST', data: {}, signal, skipErrorMessage: true });
export const restoreSavedView = (id: number, signal?: AbortSignal) => apiRequest<QueryWorkspacePage<SavedViewRow>>({ url: `${workspacePrefix}/saved-views/${id}/restore`, method: 'POST', data: {}, signal, skipErrorMessage: true });
export const deleteQueryHistory = (id?: number, signal?: AbortSignal) => {
  const idSuffix = id ? `/${id}` : '';
  return apiRequest<{ deleted: boolean }>({ url: `${workspacePrefix}/query-history${idSuffix}`, method: 'DELETE', signal, skipErrorMessage: true });
};
export const deleteSavedView = (id: number, signal?: AbortSignal) => apiRequest<{ deleted: boolean }>({ url: `${workspacePrefix}/saved-views/${id}`, method: 'DELETE', signal, skipErrorMessage: true });
export const saveQueryView = (datasourceId: number, recipe: QueryRecipe, signal?: AbortSignal, existing?: Pick<SavedViewRow, 'id' | 'revision'>) => {
  const viewSuffix = existing ? `/${existing.id}` : '';
  return apiRequest<SavedViewRow>({ url: `${workspacePrefix}/saved-views${viewSuffix}`, method: existing ? 'PUT' : 'POST', data: { datasourceId, recipe, ...(existing ? { expectedRevision: existing.revision } : {}) }, signal, skipErrorMessage: true });
};

export interface MetricsRangePoint {
  timestamp: number;
  value: number;
}

export interface MetricsRangeSeries {
  metric: Record<string, string>;
  points: MetricsRangePoint[];
}

export interface MetricsRangeResp {
  status?: string;
  series?: MetricsRangeSeries[];
  data?: {
    resultType?: string;
    result?: Array<{
      metric: Record<string, string>;
      values?: [number, string][];
    }>;
  };
}

export const queryMetricsRange = (
  datasourceId: number,
  data: { query: string; start: string | number; end: string | number; step?: string },
  signal?: AbortSignal,
) =>
  apiRequest<MetricsRangeResp>({
    url: `${workspacePrefix}/datasources/${datasourceId}/query-range`,
    method: 'POST',
    data,
    signal,
    timeout: 30000,
    skipErrorMessage: true,
  });

export const listMetricLabels = (datasourceId: number, signal?: AbortSignal) =>
  apiRequest<{ labels?: string[]; data?: string[] }>({
    url: `${workspacePrefix}/datasources/${datasourceId}/labels`,
    method: 'GET',
    signal,
    skipErrorMessage: true,
  });

export const listMetricLabelValues = (datasourceId: number, label: string, signal?: AbortSignal) =>
  apiRequest<{ values?: string[]; data?: string[] }>({
    url: `${workspacePrefix}/datasources/${datasourceId}/label-values`,
    method: 'GET',
    params: { label },
    signal,
    skipErrorMessage: true,
  });

export const listTempoServices = (datasourceId: number, signal?: AbortSignal) =>
  apiRequest<{ services?: string[] }>({
    url: `${workspacePrefix}/datasources/${datasourceId}/tempo/services`,
    method: 'GET',
    signal,
    skipErrorMessage: true,
  });

export interface ProbeMonitoringTargetResp {
  id: number;
  healthStatus: string;
  status: string;
  latencyMs?: number;
  lastProbeAt?: string;
  lastError?: string;
}

export const probeMonitoringTarget = (id: number) =>
  apiRequest<ProbeMonitoringTargetResp>({
    url: `${workspacePrefix}/targets/${id}/probe`,
    method: 'POST',
  });

export const ackAlertEvent = (id: number, note?: string) =>
  apiRequest<AlertEventRow>({
    url: `${workspacePrefix}/alert-events/${id}/ack`,
    method: 'POST',
    data: { note: note || '' },
  });

export const silenceAlertEvent = (id: number, durationMinutes: number, reason?: string) =>
  apiRequest<AlertEventRow>({
    url: `${workspacePrefix}/alert-events/${id}/silence`,
    method: 'POST',
    data: { durationMinutes, reason: reason || '' },
  });

export const resolveAlertEvent = (id: number, note?: string) =>
  apiRequest<AlertEventRow>({
    url: `${workspacePrefix}/alert-events/${id}/resolve`,
    method: 'POST',
    data: { note: note || '' },
  });

export const closeAlertEvent = (id: number, note?: string) =>
  apiRequest<AlertEventRow>({
    url: `${workspacePrefix}/alert-events/${id}/close`,
    method: 'POST',
    data: { note: note || '' },
  });
