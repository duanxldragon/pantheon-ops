export interface WaterfallSpan {
  spanId: string;
  parentSpanId?: string;
  serviceName: string;
  operationName: string;
  startTimeMs: number;
  durationMs: number;
  statusCode?: string;
  isError: boolean;
  depth: number;
  attributes: Record<string, string>;
  events: Array<{ name: string; timeMs?: number }>;
}

function stringifyUnknown(val: unknown, fallback = ''): string {
  if (val == null) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') {
    return String(val);
  }
  if (typeof val === 'object') {
    return JSON.stringify(val);
  }
  return fallback;
}

function extractAttrValue(val: unknown): string {
  if (val == null) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    for (const key of ['stringValue', 'intValue', 'doubleValue', 'boolValue']) {
      if (obj[key] !== undefined) {
        return stringifyUnknown(obj[key]);
      }
    }
    return JSON.stringify(obj);
  }
  return '';
}

function parseAttributes(attrs: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (Array.isArray(attrs)) {
    attrs.forEach((entry) => {
      if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        if (typeof rec.key === 'string') {
          result[rec.key] = extractAttrValue(rec.value);
        }
      }
    });
  } else if (attrs && typeof attrs === 'object') {
    Object.entries(attrs as Record<string, unknown>).forEach(([k, v]) => {
      result[k] = extractAttrValue(v);
    });
  }
  return result;
}

function toMs(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (num > 1e15) return num / 1e6;
  if (num > 1e12) return num / 1e3;
  return num;
}

function parseSpanEvents(rawEvents: unknown): Array<{ name: string; timeMs?: number }> {
  if (!Array.isArray(rawEvents)) return [];
  return rawEvents.map((ev) => {
    const rec = ev && typeof ev === 'object' ? (ev as Record<string, unknown>) : undefined;
    return {
      name: stringifyUnknown(rec?.name, 'event'),
      timeMs: toMs(rec?.timeUnixNano),
    };
  });
}

type RawWaterfallSpan = Omit<WaterfallSpan, 'depth'>;

function collectDirectSpans(spans: unknown[]): RawWaterfallSpan[] {
  const rawSpans: RawWaterfallSpan[] = [];
  spans.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const startMs =
      typeof rec.startTimeMs === 'number'
        ? rec.startTimeMs
        : toMs(rec.startTimeUnixNano ?? rec.startTime);
    const durationMs =
      typeof rec.durationMs === 'number'
        ? rec.durationMs
        : Math.max(0, toMs(rec.endTimeUnixNano ?? rec.endTime) - startMs);
    const statusText = stringifyUnknown(rec.statusCode ?? rec.status);
    const rawParentId = rec.parentSpanId ?? rec.parentSpanID;
    rawSpans.push({
      spanId: stringifyUnknown(rec.spanId ?? rec.spanID, `span-${index}`),
      parentSpanId: rawParentId ? stringifyUnknown(rawParentId) : undefined,
      serviceName: stringifyUnknown(rec.serviceName ?? rec.service, 'unknown'),
      operationName: stringifyUnknown(rec.operationName ?? rec.name, 'span'),
      startTimeMs: startMs,
      durationMs,
      statusCode: statusText,
      isError: Boolean(rec.isError) || statusText.toUpperCase().includes('ERROR') || statusText === '2',
      attributes: parseAttributes(rec.attributes ?? rec.tags),
      events: parseSpanEvents(rec.events),
    });
  });
  return rawSpans;
}

function parseOtlpSpan(
  span: unknown,
  idx: number,
  serviceName: string,
  resourceAttrs: Record<string, string>,
): RawWaterfallSpan | null {
  if (!span || typeof span !== 'object') return null;
  const sRec = span as Record<string, unknown>;
  const startMs = toMs(sRec.startTimeUnixNano);
  const endMs = toMs(sRec.endTimeUnixNano);
  const statusObj = sRec.status as Record<string, unknown> | undefined;
  const statusCode = stringifyUnknown(statusObj?.code);
  const attrs = { ...resourceAttrs, ...parseAttributes(sRec.attributes) };
  return {
    spanId: stringifyUnknown(sRec.spanId ?? sRec.spanID, `otlp-${idx}`),
    parentSpanId: sRec.parentSpanId ? stringifyUnknown(sRec.parentSpanId) : undefined,
    serviceName,
    operationName: stringifyUnknown(sRec.name, 'span'),
    startTimeMs: startMs,
    durationMs: Math.max(0, endMs - startMs),
    statusCode,
    isError:
      statusCode.toUpperCase().includes('ERROR') ||
      statusCode === '2' ||
      attrs['error'] === 'true',
    attributes: attrs,
    events: parseSpanEvents(sRec.events),
  };
}

function collectOtlpBatchSpans(batches: unknown[]): RawWaterfallSpan[] {
  const rawSpans: RawWaterfallSpan[] = [];
  for (const batch of batches) {
    if (!batch || typeof batch !== 'object') continue;
    const bRec = batch as Record<string, unknown>;
    const resourceAttrs = parseAttributes((bRec.resource as Record<string, unknown> | undefined)?.attributes);
    const serviceName = resourceAttrs['service.name'] || 'unknown';
    const scopeSpans = (bRec.scopeSpans ?? bRec.instrumentationLibrarySpans) as unknown[] | undefined;
    if (!Array.isArray(scopeSpans)) continue;
    for (const scope of scopeSpans) {
      const spans = scope && typeof scope === 'object' ? (scope as Record<string, unknown>).spans : undefined;
      if (!Array.isArray(spans)) continue;
      spans.forEach((span, idx) => {
        const parsed = parseOtlpSpan(span, idx, serviceName, resourceAttrs);
        if (parsed) rawSpans.push(parsed);
      });
    }
  }
  return rawSpans;
}

export function extractWaterfallSpans(detail: Record<string, unknown> | null): WaterfallSpan[] {
  if (!detail) return [];
  let rawSpans = Array.isArray(detail.spans) ? collectDirectSpans(detail.spans) : [];

  const batches = (Array.isArray(detail.batches) ? detail.batches : detail.resourceSpans) as unknown[] | undefined;
  if (rawSpans.length === 0 && Array.isArray(batches)) {
    rawSpans = collectOtlpBatchSpans(batches);
  }

  if (rawSpans.length === 0) return [];

  rawSpans.sort((left, right) => left.startTimeMs - right.startTimeMs);
  const byId = new Map(rawSpans.map((span) => [span.spanId, span]));
  const depthCache = new Map<string, number>();

  const computeDepth = (spanId: string, visited = new Set<string>()): number => {
    if (depthCache.has(spanId)) return depthCache.get(spanId)!;
    const current = byId.get(spanId);
    if (!current?.parentSpanId || !byId.has(current.parentSpanId) || visited.has(spanId)) {
      depthCache.set(spanId, 0);
      return 0;
    }
    visited.add(spanId);
    const depth = Math.min(8, computeDepth(current.parentSpanId, visited) + 1);
    depthCache.set(spanId, depth);
    return depth;
  };

  return rawSpans.map((span) => ({
    ...span,
    depth: computeDepth(span.spanId),
  }));
}
