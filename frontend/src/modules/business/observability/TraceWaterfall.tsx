import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, Descriptions, Space, Tag, Timeline, Typography } from '@arco-design/web-react';
import { Status } from '../../../components';
import { extractWaterfallSpans, type WaterfallSpan } from './traceWaterfallUtils';
import '../shared/ops-shared.css';

const SERVICE_BAR_TONES = [
  'var(--ds-action-primary)',
  'var(--ds-status-info)',
  'var(--ds-status-success)',
  'var(--ds-status-warning)',
];

function computeSpanBounds(spans: WaterfallSpan[]): { minStart: number; totalMs: number } {
  if (spans.length === 0) return { minStart: 0, totalMs: 1 };
  const minStart = Math.min(...spans.map((s) => s.startTimeMs));
  const maxEnd = Math.max(...spans.map((s) => s.startTimeMs + s.durationMs));
  return { minStart, totalMs: Math.max(0.01, maxEnd - minStart) };
}

function buildServiceColorMap(spans: WaterfallSpan[]): Map<string, string> {
  const map = new Map<string, string>();
  let idx = 0;
  for (const span of spans) {
    if (!map.has(span.serviceName)) {
      map.set(span.serviceName, SERVICE_BAR_TONES[idx % SERVICE_BAR_TONES.length]);
      idx += 1;
    }
  }
  return map;
}

function SelectedSpanCard({
  span,
  minStart,
}: Readonly<{
  span: WaterfallSpan;
  minStart: number;
}>) {
  const { t } = useTranslation();
  const attrEntries = Object.entries(span.attributes);
  return (
    <Card
      size="small"
      title={`${span.serviceName} · ${span.operationName}`}
      extra={
        span.isError ? (
          <Status status="error" label="ERROR" size="small" />
        ) : (
          <Status status="success" label="OK" size="small" />
        )
      }
    >
      <Descriptions
        column={2}
        size="small"
        data={[
          { label: t('business.observability.traces.waterfall.spanId'), value: span.spanId },
          {
            label: t('business.observability.traces.waterfall.parentSpanId'),
            value: span.parentSpanId || '-',
          },
          { label: t('business.observability.traces.field.service'), value: span.serviceName },
          {
            label: t('business.observability.traces.field.duration'),
            value: `${span.durationMs.toFixed(2)} ms`,
          },
        ]}
      />
      {attrEntries.length > 0 ? (
        <Space wrap size={6} className="ops-mt-md">
          {attrEntries.slice(0, 24).map(([k, v]) => (
            <Tag key={k} size="small" color="gray">{`${k}=${v}`}</Tag>
          ))}
        </Space>
      ) : null}
      {span.events.length > 0 ? (
        <div className="ops-mt-md">
          <Typography.Text className="ops-text-strong">
            {t('business.observability.alertCenter.eventDetail.timelineTitle')}
          </Typography.Text>
          <Timeline className="ops-mt-md">
            {span.events.map((ev, idx) => (
              <Timeline.Item
                key={`${ev.name}-${idx}`}
                label={
                  ev.timeMs && ev.timeMs >= minStart
                    ? `+${(ev.timeMs - minStart).toFixed(2)} ms`
                    : '-'
                }
              >
                <Typography.Text>{ev.name}</Typography.Text>
              </Timeline.Item>
            ))}
          </Timeline>
        </div>
      ) : null}
    </Card>
  );
}

export interface TraceWaterfallProps {
  readonly detail: Record<string, unknown>;
}

export default function TraceWaterfall({ detail }: Readonly<TraceWaterfallProps>) {
  const { t } = useTranslation();
  const spans = useMemo(() => extractWaterfallSpans(detail), [detail]);
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const bounds = useMemo(() => computeSpanBounds(spans), [spans]);

  const rulerTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((ratio) => `${(bounds.totalMs * ratio).toFixed(1)} ms`),
    [bounds.totalMs],
  );

  const serviceColorMap = useMemo(() => buildServiceColorMap(spans), [spans]);

  const selectedSpan = useMemo(
    () => spans.find((span) => span.spanId === selectedSpanId) ?? spans[0] ?? null,
    [selectedSpanId, spans],
  );

  useEffect(() => {
    const listElement = listRef.current;
    if (!listElement) return undefined;
    const handleDirectItemClick = (event: MouseEvent) => {
      if (event.target instanceof HTMLLIElement && event.target.dataset.spanId) {
        setSelectedSpanId(event.target.dataset.spanId);
      }
    };
    listElement.addEventListener('click', handleDirectItemClick);
    return () => listElement.removeEventListener('click', handleDirectItemClick);
  }, [spans.length]);

  if (spans.length === 0) {
    return null;
  }

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space wrap size={8}>
        <Tag color="arcoblue">
          {t('business.observability.traces.waterfall.spanCount', { count: spans.length })}
        </Tag>
        <Tag>
          {t('business.observability.traces.waterfall.totalDuration', {
            ms: bounds.totalMs.toFixed(2),
          })}
        </Tag>
        {[...serviceColorMap.keys()].map((svc) => (
          <Tag key={svc} size="small">
            {svc}
          </Tag>
        ))}
      </Space>

      <div className="ops-trace-waterfall">
        <div className="ops-trace-waterfall__ruler" aria-hidden="true">
          <span className="ops-text-caption">
            {t('business.observability.traces.field.service')}
          </span>
          <span className="ops-trace-waterfall__ticks">
            {rulerTicks.map((tick, idx) => (
              <span key={`${tick}-${idx}`}>{tick}</span>
            ))}
          </span>
          <span className="ops-trace-waterfall__duration">
            {t('business.observability.traces.field.duration')}
          </span>
        </div>

        <ul
          ref={listRef}
          className="ops-home-widget__list"
          aria-label={t('business.observability.traces.waterfall.title')}
        >
          {spans.map((span) => {
            const offsetPct = Math.max(
              0,
              Math.min(98, ((span.startTimeMs - bounds.minStart) / bounds.totalMs) * 100),
            );
            const widthPct = Math.max(
              1.5,
              Math.min(100 - offsetPct, (span.durationMs / bounds.totalMs) * 100),
            );
            const isSelected = selectedSpan?.spanId === span.spanId;
            const barTone = span.isError
              ? 'var(--ds-status-error)'
              : serviceColorMap.get(span.serviceName);
            return (
              <li key={span.spanId} data-span-id={span.spanId}>
                <button
                  type="button"
                  className={`ops-trace-waterfall__row${isSelected ? ' ops-trace-waterfall__row--selected' : ''}`}
                  onClick={() => setSelectedSpanId(span.spanId)}
                >
                  <span
                    className="ops-trace-waterfall__label"
                    style={{ paddingLeft: `${span.depth * 12}px` }}
                    title={`${span.serviceName} · ${span.operationName}`}
                  >
                    <Status
                      status={span.isError ? 'error' : 'info'}
                      label={span.serviceName}
                      variant="tag"
                      size="small"
                      showDot={false}
                    />{' '}
                    {span.operationName}
                  </span>
                  <span className="ops-trace-waterfall__track">
                    <span
                      className={`ops-trace-waterfall__bar${span.isError ? ' ops-trace-waterfall__bar--error' : ''}`}
                      style={{
                        left: `${offsetPct}%`,
                        width: `${widthPct}%`,
                        background: barTone,
                      }}
                    />
                  </span>
                  <span className="ops-trace-waterfall__duration">
                    {`${span.durationMs.toFixed(2)} ms`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {selectedSpan ? <SelectedSpanCard span={selectedSpan} minStart={bounds.minStart} /> : null}
    </Space>
  );
}
