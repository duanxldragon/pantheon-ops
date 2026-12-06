import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, Descriptions, Space, Tag, Timeline, Typography } from '@arco-design/web-react';
import { extractWaterfallSpans } from './traceWaterfallUtils';
import '../shared/ops-shared.css';

const SERVICE_BAR_TONES = [
  'var(--brand-primary)',
  'var(--color-info)',
  'var(--color-success)',
  'var(--color-warning)',
];

export interface TraceWaterfallProps {
  readonly detail: Record<string, unknown>;
}

export default function TraceWaterfall({ detail }: TraceWaterfallProps) {
  const { t } = useTranslation();
  const spans = useMemo(() => extractWaterfallSpans(detail), [detail]);
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);

  const bounds = useMemo(() => {
    if (spans.length === 0) return { minStart: 0, totalMs: 1 };
    const minStart = Math.min(...spans.map((s) => s.startTimeMs));
    const maxEnd = Math.max(...spans.map((s) => s.startTimeMs + s.durationMs));
    return { minStart, totalMs: Math.max(0.01, maxEnd - minStart) };
  }, [spans]);

  const rulerTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((ratio) => `${(bounds.totalMs * ratio).toFixed(1)} ms`),
    [bounds.totalMs],
  );

  const serviceColorMap = useMemo(() => {
    const map = new Map<string, string>();
    let idx = 0;
    spans.forEach((span) => {
      if (!map.has(span.serviceName)) {
        map.set(span.serviceName, SERVICE_BAR_TONES[idx % SERVICE_BAR_TONES.length]);
        idx += 1;
      }
    });
    return map;
  }, [spans]);

  const selectedSpan = useMemo(
    () => spans.find((span) => span.spanId === selectedSpanId) ?? spans[0] ?? null,
    [selectedSpanId, spans],
  );

  if (spans.length === 0) {
    return null;
  }

  return (
    <Space direction="vertical" size={12} className="ops-full-width">
      <Space wrap size={8}>
        <Tag color="arcoblue">{t('business.observability.traces.waterfall.spanCount', { count: spans.length })}</Tag>
        <Tag>{t('business.observability.traces.waterfall.totalDuration', { ms: bounds.totalMs.toFixed(2) })}</Tag>
        {[...serviceColorMap.keys()].map((svc) => (
          <Tag key={svc} size="small">{svc}</Tag>
        ))}
      </Space>

      <div className="ops-trace-waterfall" role="list" aria-label={t('business.observability.traces.waterfall.title')}>
        <div className="ops-trace-waterfall__ruler" aria-hidden="true">
          <span className="ops-text-caption">{t('business.observability.traces.field.service')}</span>
          <span className="ops-trace-waterfall__ticks">
            {rulerTicks.map((tick, idx) => (
              <span key={`${tick}-${idx}`}>{tick}</span>
            ))}
          </span>
          <span className="ops-trace-waterfall__duration">{t('business.observability.traces.field.duration')}</span>
        </div>

        {spans.map((span) => {
          const offsetPct = Math.max(0, Math.min(98, ((span.startTimeMs - bounds.minStart) / bounds.totalMs) * 100));
          const widthPct = Math.max(1.5, Math.min(100 - offsetPct, (span.durationMs / bounds.totalMs) * 100));
          const isSelected = selectedSpan?.spanId === span.spanId;
          const barTone = span.isError ? 'var(--color-error)' : serviceColorMap.get(span.serviceName);
          return (
            <button
              key={span.spanId}
              type="button"
              role="listitem"
              className={`ops-trace-waterfall__row${isSelected ? ' ops-trace-waterfall__row--selected' : ''}`}
              onClick={() => setSelectedSpanId(span.spanId)}
            >
              <span
                className="ops-trace-waterfall__label"
                style={{ paddingLeft: `${span.depth * 12}px` }}
                title={`${span.serviceName} · ${span.operationName}`}
              >
                <Tag size="small" color={span.isError ? 'red' : 'arcoblue'}>
                  {span.serviceName}
                </Tag>{' '}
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
          );
        })}
      </div>

      {selectedSpan ? (
        <Card
          size="small"
          title={`${selectedSpan.serviceName} · ${selectedSpan.operationName}`}
          extra={selectedSpan.isError ? <Tag color="red">ERROR</Tag> : <Tag color="green">OK</Tag>}
        >
          <Descriptions
            column={2}
            size="small"
            data={[
              { label: t('business.observability.traces.waterfall.spanId'), value: selectedSpan.spanId },
              { label: t('business.observability.traces.waterfall.parentSpanId'), value: selectedSpan.parentSpanId || '-' },
              { label: t('business.observability.traces.field.service'), value: selectedSpan.serviceName },
              { label: t('business.observability.traces.field.duration'), value: `${selectedSpan.durationMs.toFixed(2)} ms` },
            ]}
          />
          {Object.keys(selectedSpan.attributes).length > 0 ? (
            <Space wrap size={6} className="ops-mt-md">
              {Object.entries(selectedSpan.attributes).slice(0, 24).map(([k, v]) => (
                <Tag key={k} size="small" color="gray">{`${k}=${v}`}</Tag>
              ))}
            </Space>
          ) : null}
          {selectedSpan.events.length > 0 ? (
            <div className="ops-mt-md">
              <Typography.Text className="ops-text-strong">
                {t('business.observability.alertCenter.eventDetail.timelineTitle')}
              </Typography.Text>
              <Timeline className="ops-mt-md">
                {selectedSpan.events.map((ev, idx) => (
                  <Timeline.Item
                    key={`${ev.name}-${idx}`}
                    label={
                      ev.timeMs && ev.timeMs >= bounds.minStart
                        ? `+${(ev.timeMs - bounds.minStart).toFixed(2)} ms`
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
      ) : null}
    </Space>
  );
}
