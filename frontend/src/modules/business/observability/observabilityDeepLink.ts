import type { QueryDuration, QueryTime } from './api';

function escapePromQLRegexLiteral(value: string): string {
  const singleLine = value.replaceAll(/[\r\n]+/g, ' ').trim();
  return singleLine.replaceAll(/[.*+?^${}()|[\]\\"]/g, (ch) => {
    if (ch === '\\') return '\\\\\\\\';
    if (ch === '"') return String.raw`\"`;
    return `\\\\${ch}`;
  });
}

function escapeLogQLQuoted(value: string): string {
  return value.replaceAll(/[\r\n]+/g, ' ').trim().replaceAll('\\', '\\\\').replaceAll('"', String.raw`\"`);
}

function parsePositiveIntParam(params: URLSearchParams, name: string): number | undefined {
  const parsed = Number(params.get(name) ?? '');
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function buildWorkloadPromQL(rawNamespace: string, rawWorkload: string): string {
  if (!rawNamespace) return '';
  const escapedNamespace = escapeLogQLQuoted(rawNamespace);
  if (rawWorkload) {
    return `up{namespace="${escapedNamespace}",pod=~"${escapePromQLRegexLiteral(rawWorkload)}.*"}`;
  }
  return `up{namespace="${escapedNamespace}"}`;
}

function resolveMetricsTab(rawTab: string | null, query: string): 'queries' | 'datasources' | 'targets' {
  if (rawTab === 'queries' || rawTab === 'datasources' || rawTab === 'targets') {
    return rawTab;
  }
  return query ? 'queries' : 'targets';
}

function parseQueryTimeParams(params: URLSearchParams): QueryTime {
  const startMs = Date.parse(params.get('start') ?? '');
  const endMs = Date.parse(params.get('end') ?? '');
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    return {
      mode: 'absolute',
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
    };
  }
  return { mode: 'relative', duration: '15m' as QueryDuration };
}

export function parseMetricsDeepLink(search: string) {
  const params = new URLSearchParams(search);
  const rawTab = params.get('tab');
  const rawQuery = (params.get('query') ?? '').trim().slice(0, 512);
  const rawHint = (params.get('ip') ?? params.get('instance') ?? params.get('host') ?? '')
    .trim()
    .slice(0, 128);
  const rawNamespace = (params.get('namespace') ?? '').trim().slice(0, 128);
  const rawWorkload = (params.get('workload') ?? '').trim().slice(0, 128);
  const hostId = parsePositiveIntParam(params, 'hostId');
  const serviceInstanceId = parsePositiveIntParam(params, 'serviceInstanceId');
  const serviceId = parsePositiveIntParam(params, 'serviceId');
  const serviceName = (params.get('serviceName') ?? '').trim().slice(0, 128);
  const targetKeyword = (params.get('keyword') ?? '').trim().slice(0, 128);

  const hintQuery = rawHint ? `up{instance=~"${escapePromQLRegexLiteral(rawHint)}.*"}` : '';
  const workloadQuery = buildWorkloadPromQL(rawNamespace, rawWorkload);
  const hostIdQuery =
    !rawHint && !workloadQuery && hostId && rawTab === 'queries' ? `up{host_id="${hostId}"}` : '';
  const query = rawQuery || hintQuery || workloadQuery || hostIdQuery;
  const tab = resolveMetricsTab(rawTab, query);
  const time = parseQueryTimeParams(params);
  return {
    tab,
    query,
    time,
    hostId,
    targetKeyword,
    serviceId,
    serviceInstanceId,
    serviceName,
  };
}

function buildLogsDeepLinkQuery(rawQuery: string, service: string, keyword: string): string {
  if (rawQuery) return rawQuery;
  if (service) return `{service="${service}"}`;
  if (keyword) return `{app=~".+"} |= "${keyword}"`;
  return '{app=~".+"}';
}

export function parseLogsDeepLink(search: string, nowMs = Date.now()) {
  const defaultStart = new Date(nowMs - 15 * 60_000).toISOString().slice(0, 16);
  const defaultEnd = new Date(nowMs).toISOString().slice(0, 16);
  const params = new URLSearchParams(search);
  const rawQuery = (params.get('query') ?? '').trim().slice(0, 512);
  const service = escapeLogQLQuoted((params.get('service') ?? '').trim().slice(0, 128));
  const keyword = escapeLogQLQuoted(
    (params.get('keyword') ?? params.get('host') ?? '').trim().slice(0, 128),
  );
  const query = buildLogsDeepLinkQuery(rawQuery, service, keyword);
  const startParam = params.get('start') ?? '';
  const endParam = params.get('end') ?? '';
  const startMs = Date.parse(startParam);
  const endMs = Date.parse(endParam);
  const validRange = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;
  return {
    query,
    start: validRange ? new Date(startMs).toISOString().slice(0, 16) : defaultStart,
    end: validRange ? new Date(endMs).toISOString().slice(0, 16) : defaultEnd,
  };
}

export function parseAlertKeywordDeepLink(search: string): string {
  const params = new URLSearchParams(search);
  return (params.get('keyword') ?? params.get('host') ?? '').trim().slice(0, 128);
}
