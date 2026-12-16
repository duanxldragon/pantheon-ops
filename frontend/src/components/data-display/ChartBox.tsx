import React, { useEffect, useId, useRef, useState } from 'react';
import type { EChartsCoreOption, EChartsType } from 'echarts/core';
import { useTranslation } from 'react-i18next';
import PageEmpty from '../feedback/PageEmpty';
import PageError from '../feedback/PageError';
import PageLoading from '../feedback/PageLoading';
import './ChartBox.css';

export interface ChartBoxProps {
  option?: EChartsCoreOption | null;
  loading?: boolean;
  empty?: boolean;
  emptyDescription?: React.ReactNode;
  /** Error state (P5-05): shows a recovery state with onRetry. */
  error?: boolean | React.ReactNode;
  onRetry?: () => void;
  height?: number | string;
  ariaLabel?: string;
  summary?: string;
  className?: string;
  notMerge?: boolean;
  onChartReady?: (chart: EChartsType) => void;
  onNodeClick?: (params: unknown) => void;
}

interface ChartThemeTokens {
  isDark: boolean;
  textPrimary: string;
  textSecondary: string;
  border: string;
  panelBg: string;
  palette: string[];
}

type EChartsRuntime = typeof import('echarts/core');

let echartsRuntimePromise: Promise<EChartsRuntime> | null = null;

async function loadEChartsRuntime(): Promise<EChartsRuntime> {
  echartsRuntimePromise ??= import('./echartsRuntime').then((mod) => mod.getEChartsRuntime());
  try {
    return await echartsRuntimePromise;
  } catch (error) {
    // Do not cache a rejected promise; a retry must be able to reload the runtime.
    echartsRuntimePromise = null;
    throw error;
  }
}

function readCssToken(style: CSSStyleDeclaration | null, name: string, fallback: string) {
  const value = style?.getPropertyValue(name).trim();
  return value || fallback;
}

function readChartThemeTokens(): ChartThemeTokens {
  if (globalThis.document === undefined || globalThis.getComputedStyle === undefined) {
    return {
      isDark: false,
      textPrimary: '#1d2129',
      textSecondary: '#4e5969',
      border: '#e5e6eb',
      panelBg: '#ffffff',
      palette: ['#4f46e5', '#059669', '#d97706', '#dc2626', '#0284c7', '#7c3aed'],
    };
  }
  const root = document.documentElement;
  const isDark = root.dataset.colorMode === 'dark';
  const style = globalThis.getComputedStyle(root);
  return {
    isDark,
    textPrimary: readCssToken(style, '--ds-text-primary', isDark ? '#f2f3f5' : '#1d2129'),
    textSecondary: readCssToken(style, '--ds-text-secondary', isDark ? '#c9cdd4' : '#4e5969'),
    border: readCssToken(style, '--ds-border-default', isDark ? '#2e3340' : '#e5e6eb'),
    panelBg: readCssToken(style, '--ds-surface-base', isDark ? '#1c202a' : '#ffffff'),
    palette: [
      readCssToken(style, '--ds-action-primary', '#4f46e5'),
      readCssToken(style, '--ds-status-success', '#059669'),
      readCssToken(style, '--ds-status-warning', '#d97706'),
      readCssToken(style, '--ds-status-error', '#dc2626'),
      readCssToken(style, '--ds-status-info', '#0284c7'),
      '#7c3aed',
    ],
  };
}

function isJsdomEnvironment() {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
}

function buildThemedOption(option: EChartsCoreOption, tokens: ChartThemeTokens): EChartsCoreOption {
  const baseTooltip =
    option.tooltip && typeof option.tooltip === 'object' && !Array.isArray(option.tooltip)
      ? option.tooltip
      : undefined;
  const baseLegend =
    option.legend && typeof option.legend === 'object' && !Array.isArray(option.legend)
      ? option.legend
      : undefined;
  const baseTextStyle =
    option.textStyle && typeof option.textStyle === 'object'
      ? (option.textStyle as Record<string, unknown>)
      : {};

  return {
    backgroundColor: 'transparent',
    color: tokens.palette,
    ...option,
    textStyle: {
      color: tokens.textSecondary,
      ...baseTextStyle,
    },
    ...(baseTooltip
      ? {
          tooltip: {
            backgroundColor: tokens.panelBg,
            borderColor: tokens.border,
            textStyle: { color: tokens.textPrimary },
            ...baseTooltip,
          },
        }
      : {}),
    ...(baseLegend
      ? {
          legend: {
            textStyle: { color: tokens.textSecondary },
            ...baseLegend,
          },
        }
      : {}),
  };
}

const ChartBox: React.FC<ChartBoxProps> = ({
  option,
  loading = false,
  empty = false,
  emptyDescription,
  error = false,
  onRetry,
  height = 280,
  ariaLabel,
  summary,
  className,
  notMerge = true,
  onChartReady,
  onNodeClick,
}) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<EChartsType | null>(null);
  const readyCallbackRef = useRef(onChartReady);
  const nodeClickRef = useRef(onNodeClick);
  const summaryId = useId();
  const [themeRevision, setThemeRevision] = useState(0);
  const [failedOption, setFailedOption] = useState<{
    option: EChartsCoreOption | null | undefined;
  } | null>(null);
  const runtimeError = failedOption !== null && failedOption.option === option;

  useEffect(() => {
    readyCallbackRef.current = onChartReady;
  }, [onChartReady]);

  useEffect(() => {
    nodeClickRef.current = onNodeClick;
  }, [onNodeClick]);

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

  const showError = Boolean(error) || runtimeError;
  const hasChartData = !loading && !empty && !showError && Boolean(option);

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

    const mountChart = async () => {
      try {
        const echarts = await loadEChartsRuntime();
        if (disposed || !containerRef.current) {
          return;
        }
        let instance = chartRef.current;
        if (!instance || instance.isDisposed()) {
          instance = echarts.init(containerRef.current, undefined, { renderer: 'canvas' });
          chartRef.current = instance;
          instance.on('click', (params: unknown) => {
            nodeClickRef.current?.(params);
          });
          readyCallbackRef.current?.(instance);
        }
        const tokens = readChartThemeTokens();
        instance.setOption(buildThemedOption(option, tokens), notMerge);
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
        // Surface a recoverable error instead of silently showing an empty box.
        if (!disposed) setFailedOption({ option });
      }
    };

    void mountChart();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
    };
  }, [hasChartData, notMerge, option, themeRevision]);

  useEffect(() => {
    if (hasChartData) {
      return;
    }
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
      {!loading && showError ? (
        <div className="chart-box__overlay" style={{ height: resolvedHeight }}>
          <PageError
            description={typeof error === 'boolean' ? undefined : error}
            onRetry={
              runtimeError || onRetry
                ? () => {
                    setFailedOption(null);
                    onRetry?.();
                  }
                : undefined
            }
          />
        </div>
      ) : null}
      {!loading && !showError && (empty || !option) ? (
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

export default ChartBox;
