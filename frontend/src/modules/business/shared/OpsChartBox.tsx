import React, { useEffect, useId, useRef, useState } from 'react';
import type { EChartsCoreOption, EChartsType } from 'echarts/core';
import { useTranslation } from 'react-i18next';
import { PageEmpty, PageLoading } from '../../../components';
import '../../../components/data-display/ChartBox.css';

export interface OpsChartBoxProps {
  readonly option?: EChartsCoreOption | null;
  readonly loading?: boolean;
  readonly empty?: boolean;
  readonly emptyDescription?: React.ReactNode;
  readonly height?: number | string;
  readonly ariaLabel?: string;
  readonly summary?: string;
  readonly className?: string;
  readonly notMerge?: boolean;
  readonly onNodeClick?: (params: unknown) => void;
  readonly onChartReady?: (chart: EChartsType) => void;
}

type EChartsRuntime = typeof import('echarts/core');

let opsEchartsPromise: Promise<EChartsRuntime> | null = null;

async function loadOpsEChartsRuntime(): Promise<EChartsRuntime> {
  opsEchartsPromise ??= Promise.all([
    import('echarts/core'),
    import('echarts/charts'),
    import('echarts/components'),
    import('echarts/renderers'),
  ]).then(([echartsCore, charts, components, renderers]) => {
    echartsCore.use([
      charts.GraphChart,
      charts.TreeChart,
      charts.LineChart,
      charts.BarChart,
      charts.PieChart,
      charts.GaugeChart,
      components.GridComponent,
      components.TooltipComponent,
      components.LegendComponent,
      components.DataZoomComponent,
      renderers.CanvasRenderer,
    ]);
    return echartsCore;
  });
  return opsEchartsPromise;
}

function readToken(style: CSSStyleDeclaration | null, name: string, fallback: string): string {
  const value = style?.getPropertyValue(name).trim();
  return value || fallback;
}

function readThemePalette() {
  if (globalThis.document === undefined || globalThis.getComputedStyle === undefined) {
    return {
      textPrimary: '#1d2129',
      textSecondary: '#4e5969',
      border: '#e5e6eb',
      panelBg: '#ffffff',
      palette: ['#4f46e5', '#059669', '#d97706', '#dc2626', '#0284c7'],
    };
  }
  const root = document.documentElement;
  const isDark = root.dataset.colorMode === 'dark';
  const style = globalThis.getComputedStyle(root);
  return {
    textPrimary: readToken(style, '--text-primary', isDark ? '#f2f3f5' : '#1d2129'),
    textSecondary: readToken(style, '--text-secondary', isDark ? '#c9cdd4' : '#4e5969'),
    border: readToken(style, '--panel-border', isDark ? '#2e3340' : '#e5e6eb'),
    panelBg: readToken(style, '--panel-bg-solid', isDark ? '#1c202a' : '#ffffff'),
    palette: [
      readToken(style, '--brand-primary', '#4f46e5'),
      readToken(style, '--color-success', '#059669'),
      readToken(style, '--color-warning', '#d97706'),
      readToken(style, '--color-error', '#dc2626'),
      readToken(style, '--color-info', '#0284c7'),
    ],
  };
}

function isJsdomEnvironment(): boolean {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
}

const OpsChartBox: React.FC<OpsChartBoxProps> = ({
  option,
  loading = false,
  empty = false,
  emptyDescription,
  height = 320,
  ariaLabel,
  summary,
  className,
  notMerge = true,
  onNodeClick,
  onChartReady,
}) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<EChartsType | null>(null);
  const clickRef = useRef(onNodeClick);
  const readyRef = useRef(onChartReady);
  const summaryId = useId();
  const [themeRevision, setThemeRevision] = useState(0);

  useEffect(() => {
    clickRef.current = onNodeClick;
  }, [onNodeClick]);

  useEffect(() => {
    readyRef.current = onChartReady;
  }, [onChartReady]);

  useEffect(() => {
    if (globalThis.document === undefined || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    const observer = new MutationObserver(() => {
      setThemeRevision((value) => value + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-color-mode', 'data-pantheon-theme'],
    });
    return () => observer.disconnect();
  }, []);

  const hasChartData = !loading && !empty && Boolean(option);

  useEffect(() => {
    if (!hasChartData || !option || isJsdomEnvironment()) {
      return undefined;
    }
    const element = containerRef.current;
    if (!element) {
      return undefined;
    }

    let disposed = false;
    let resizeObserver: ResizeObserver | undefined;

    const mount = async () => {
      try {
        const echarts = await loadOpsEChartsRuntime();
        if (disposed || !containerRef.current) return;
        let instance = chartRef.current;
        if (!instance || instance.isDisposed()) {
          instance = echarts.init(containerRef.current, undefined, { renderer: 'canvas' });
          instance.on('click', (params: unknown) => {
            clickRef.current?.(params);
          });
          chartRef.current = instance;
          readyRef.current?.(instance);
        }
        const tokens = readThemePalette();
        const themed: EChartsCoreOption = {
          backgroundColor: 'transparent',
          color: tokens.palette,
          textStyle: { color: tokens.textSecondary },
          ...option,
          ...(option.tooltip && typeof option.tooltip === 'object' && !Array.isArray(option.tooltip)
            ? {
                tooltip: {
                  backgroundColor: tokens.panelBg,
                  borderColor: tokens.border,
                  textStyle: { color: tokens.textPrimary },
                  ...option.tooltip,
                },
              }
            : {}),
        };
        instance.setOption(themed, notMerge);
        instance.resize();

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (!disposed && chartRef.current && !chartRef.current.isDisposed()) {
              chartRef.current.resize();
            }
          });
          resizeObserver.observe(containerRef.current);
        }
      } catch {
        // Canvas rendering may be unavailable in constrained headless environments.
      }
    };

    void mount();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
    };
  }, [hasChartData, notMerge, option, themeRevision]);

  useEffect(() => {
    if (hasChartData) return;
    if (chartRef.current && !chartRef.current.isDisposed()) {
      chartRef.current.dispose();
    }
    chartRef.current = null;
  }, [hasChartData]);

  useEffect(() => {
    return () => {
      if (chartRef.current && !chartRef.current.isDisposed()) {
        chartRef.current.dispose();
      }
      chartRef.current = null;
    };
  }, []);

  const resolvedHeight = typeof height === 'number' ? `${height}px` : height;
  const resolvedAriaLabel = ariaLabel || t('common.chart.ariaLabel');
  const resolvedSummary = summary || resolvedAriaLabel;

  return (
    <div
      className={['chart-box', className].filter(Boolean).join(' ')}
      style={{ minHeight: resolvedHeight }}
    >
      {loading ? (
        <div className="chart-box__overlay" style={{ height: resolvedHeight }}>
          <PageLoading />
        </div>
      ) : null}
      {!loading && (empty || !option) ? (
        <div className="chart-box__overlay" style={{ height: resolvedHeight }}>
          <PageEmpty description={emptyDescription ?? t('common.chart.empty')} />
        </div>
      ) : null}
      {hasChartData ? (
        <figure
          className="chart-box__figure"
          aria-label={resolvedAriaLabel}
          aria-describedby={summaryId}
        >
          <div
            ref={containerRef}
            className="chart-box__canvas"
            style={{ height: resolvedHeight }}
          />
          <figcaption id={summaryId} className="chart-box__sr-only">
            {resolvedSummary}
          </figcaption>
        </figure>
      ) : null}
    </div>
  );
};

export default OpsChartBox;
