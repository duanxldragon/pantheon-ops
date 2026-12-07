import type { QueryDuration, QueryTime } from './api';

function escapePromQLRegexLiteral(value: string): string {
  const singleLine = value.replaceAll(/[\r\n]+/g, ' ').trim();
  return singleLine.replaceAll(/[.*+?^${}()|[\]\\"]/g, (ch) => {
    if (ch === '\\') return '\\\\\\\\';
    if (ch === '"') return '\\"';
    return `\\\\${ch}`;
  });
}

function escapeLogQLQuoted(value: string): string {
  return value.replaceAll(/[\r\n]+/g, ' ').trim().replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

export function parseMetricsDeepLink(search: string) {
  const params = new URLSearchParams(search);
  const rawTab = params.get('tab');
  const rawQuery = (params.get('query') ?? '').trim().slice(0, 512);
  const rawHint = (params.get('ip') ?? params.get('instance') ?? params.get('host') ?? '')
    .trim()
    .slice(0, 128);
  const query = rawQuery || (rawHint ? `up{instance=~"${escapePromQLRegexLiteral(rawHint)}.*"}` : '');
  const tab =
    rawTab === 'queries' || rawTab === 'datasources' || rawTab === 'targets'
      ? rawTab
      : query
        ? 'queries'
        : 'targets';
  const start = params.get('start') ?? '';
  const end = params.get('end') ?? '';
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  const time: QueryTime =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? { mode: 'absolute', start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() }
      : { mode: 'relative', duration: '15m' as QueryDuration };
  return { tab, query, time };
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
  const query =
    rawQuery ||
    (service ? `{service="${service}"}` : keyword ? `{app=~".+"} |= "${keyword}"` : '{app=~".+"}');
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
