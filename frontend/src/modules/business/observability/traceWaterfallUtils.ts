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

function extractAttrValue(val: unknown): string {
  if (val == null) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.stringValue !== undefined) return String(obj.stringValue);
    if (obj.intValue !== undefined) return String(obj.intValue);
    if (obj.doubleValue !== undefined) return String(obj.doubleValue);
    if (obj.boolValue !== undefined) return String(obj.boolValue);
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

export function extractWaterfallSpans(detail: Record<string, unknown> | null): WaterfallSpan[] {
  if (!detail) return [];
  const rawSpans: Omit<WaterfallSpan, 'depth'>[] = [];

  if (Array.isArray(detail.spans)) {
    detail.spans.forEach((item, index) => {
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
      const statusText = String(rec.statusCode ?? rec.status ?? '');
      rawSpans.push({
        spanId: String(rec.spanId ?? rec.spanID ?? `span-${index}`),
        parentSpanId: rec.parentSpanId || rec.parentSpanID ? String(rec.parentSpanId ?? rec.parentSpanID) : undefined,
        serviceName: String(rec.serviceName ?? rec.service ?? 'unknown'),
        operationName: String(rec.operationName ?? rec.name ?? 'span'),
        startTimeMs: startMs,
        durationMs,
        statusCode: statusText,
        isError: Boolean(rec.isError) || statusText.toUpperCase().includes('ERROR') || statusText === '2',
        attributes: parseAttributes(rec.attributes ?? rec.tags),
        events: Array.isArray(rec.events)
          ? rec.events.map((ev) => ({
              name: String((ev as Record<string, unknown>)?.name ?? 'event'),
              timeMs: toMs((ev as Record<string, unknown>)?.timeUnixNano),
            }))
          : [],
      });
    });
  }

  const batches = (Array.isArray(detail.batches) ? detail.batches : detail.resourceSpans) as unknown[] | undefined;
  if (rawSpans.length === 0 && Array.isArray(batches)) {
    batches.forEach((batch) => {
      if (!batch || typeof batch !== 'object') return;
      const bRec = batch as Record<string, unknown>;
      const resourceAttrs = parseAttributes((bRec.resource as Record<string, unknown> | undefined)?.attributes);
      const serviceName = resourceAttrs['service.name'] || 'unknown';
      const scopeSpans = (bRec.scopeSpans ?? bRec.instrumentationLibrarySpans) as unknown[] | undefined;
      if (!Array.isArray(scopeSpans)) return;
      scopeSpans.forEach((scope) => {
        if (!scope || typeof scope !== 'object') return;
        const spans = (scope as Record<string, unknown>).spans;
        if (!Array.isArray(spans)) return;
        spans.forEach((span, idx) => {
          if (!span || typeof span !== 'object') return;
          const sRec = span as Record<string, unknown>;
          const startMs = toMs(sRec.startTimeUnixNano);
          const endMs = toMs(sRec.endTimeUnixNano);
          const statusObj = sRec.status as Record<string, unknown> | undefined;
          const statusCode = String(statusObj?.code ?? '');
          const attrs = { ...resourceAttrs, ...parseAttributes(sRec.attributes) };
          rawSpans.push({
            spanId: String(sRec.spanId ?? sRec.spanID ?? `otlp-${idx}`),
            parentSpanId: sRec.parentSpanId ? String(sRec.parentSpanId) : undefined,
            serviceName,
            operationName: String(sRec.name ?? 'span'),
            startTimeMs: startMs,
            durationMs: Math.max(0, endMs - startMs),
            statusCode,
            isError:
              statusCode.toUpperCase().includes('ERROR') ||
              statusCode === '2' ||
              attrs['error'] === 'true',
            attributes: attrs,
            events: Array.isArray(sRec.events)
              ? sRec.events.map((ev) => ({
                  name: String((ev as Record<string, unknown>)?.name ?? 'event'),
                  timeMs: toMs((ev as Record<string, unknown>)?.timeUnixNano),
                }))
              : [],
          });
        });
      });
    });
  }

  if (rawSpans.length === 0) return [];

  rawSpans.sort((left, right) => left.startTimeMs - right.startTimeMs);
  const byId = new Map(rawSpans.map((span) => [span.spanId, span]));
  const depthCache = new Map<string, number>();

  const computeDepth = (spanId: string, visited = new Set<string>()): number => {
    if (depthCache.has(spanId)) return depthCache.get(spanId)!;
    const current = byId.get(spanId);
    if (!current || !current.parentSpanId || !byId.has(current.parentSpanId) || visited.has(spanId)) {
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
