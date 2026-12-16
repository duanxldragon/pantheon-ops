import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Form, Input, InputNumber, Message, Popconfirm, Select, Space, Switch, Tabs, Tag, Typography } from '@arco-design/web-react';
import { IconCopy, IconDelete, IconPlus, IconRefresh, IconThunderbolt } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import type { EChartsOption } from 'echarts';
import {
  AppModal,
  AppTable,
  buildStandardPagination,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
  Status,
} from '../../../components';
import ChartBox from '../../../components/data-display/ChartBox';
import TimeRangeFilter, { type TimeRangePreset } from '../../../components/patterns/filters/TimeRangeFilter';
import { formatDateTime } from '../../../core/format/dateTime';
import { usePermission, isForbiddenRequestError } from '@duanxldragon/pantheon-base-ui';
import { getBizScopeOptions, type BizScopeOptionItem } from '../bizscope/api';
import { getHostList, type HostRow } from '../cmdb/host/api';
import {
  createDatasource,
  createMonitoringTarget,
  deleteDatasource,
  deleteMonitoringTarget,
  getDatasourceList,
  getMonitoringTargetList,
  listMetricLabels,
  probeMonitoringTarget,
  queryMetrics,
  queryMetricsRange,
  testDatasourceConnection,
  type DatasourcePayload,
  type DatasourceRow,
  type MetricsRangeSeries,
  type MonitoringTargetRow,
  type QueryDuration,
  type QueryRecipe,
  type QuerySourceKind,
  type QueryTime,
  type RunQueryRequest,
} from './api';
import QueryWorkspaceHistory, { type QueryRestoration } from './QueryWorkspaceHistory';
import BusinessForbiddenNotice from '../shared/BusinessForbiddenNotice';
import { copyQueryRecipe, initialQueryRecipe, queryTimeBounds, useQueryWorkspaceIdentity } from './queryWorkspaceState';
import { parseMetricsDeepLink } from './observabilityDeepLink';
import PasswordInput from '../../../components/patterns/forms/PasswordInput';
import './log-explorer.css';
import '../shared/ops-shared.css';
import '../../../assets/list-page.css';

const { TabPane } = Tabs;
const FormItem = Form.Item;

interface TargetFormValues {
  businessScopeId?: number;
  hostId?: number;
  targetType: 'host' | 'k8s_cluster' | 'other';
  targetName: string;
  endpoint?: string;
  metricsPath?: string;
  remark?: string;
}

function targetHealthStatus(health: string): 'success' | 'error' | 'warning' {
  if (health === 'up' || health === 'healthy') return 'success';
  if (health === 'down' || health === 'unhealthy') return 'error';
  return 'warning';
}

function datasourceStatus(health: string): 'success' | 'error' | 'neutral' {
  if (health === 'healthy') return 'success';
  if (health === 'unhealthy') return 'error';
  return 'neutral';
}

interface MetricResultRow { id: number; series: string; timestamp: string; value: string }

const METRICS_TIME_PRESETS: readonly TimeRangePreset[] = [
  { labelKey: 'business.observability.chart.preset15m', minutes: 15 },
  { labelKey: 'business.observability.chart.preset1h', hours: 1 },
  { labelKey: 'business.observability.chart.preset6h', hours: 6 },
  { labelKey: 'business.observability.chart.preset24h', hours: 24 },
  { labelKey: 'business.observability.chart.preset7d', hours: 168 },
];

function extractRangeSeries(resp: { series?: MetricsRangeSeries[]; data?: { result?: Array<{ metric: Record<string, string>; values?: [number, string][] }> } } | null | undefined): MetricsRangeSeries[] {
  if (!resp) return [];
  if (Array.isArray(resp.series) && resp.series.length > 0) {
    return resp.series;
  }
  const matrix = resp.data?.result;
  if (!Array.isArray(matrix)) return [];
  return matrix.map((item) => ({
    metric: item.metric ?? {},
    points: (item.values ?? [])
      .map(([ts, val]) => ({ timestamp: Number(ts) * 1000, value: Number(val) }))
      .filter((p) => Number.isFinite(p.timestamp) && Number.isFinite(p.value)),
  }));
}

function buildMetricsChartOption(seriesList: MetricsRangeSeries[]): EChartsOption {
  const series = seriesList.slice(0, 12).map((item, idx) => {
    const label = Object.entries(item.metric)
      .slice(0, 3)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    return {
      name: label || `series-${idx + 1}`,
      type: 'line' as const,
      showSymbol: false,
      smooth: true,
      data: item.points.map((pt) => [pt.timestamp > 1e12 ? pt.timestamp : pt.timestamp * 1000, pt.value]),
    };
  });
  return {
    tooltip: { trigger: 'axis' },
    legend: { type: 'scroll', bottom: 0 },
    grid: { left: 48, right: 20, top: 20, bottom: 40 },
    xAxis: { type: 'time' },
    yAxis: { type: 'value', scale: true },
    series,
  };
}

function readMetricsDeepLink() {
  if (typeof window === 'undefined') {
    return parseMetricsDeepLink('');
  }
  return parseMetricsDeepLink(window.location.search);
}

type MonitoringLoadError = 'denied' | 'unavailable' | null;

function buildPromqlFromRecipe(recipe: QueryRecipe | null, rawQuery: string): string {
  if (rawQuery.trim()) return rawQuery.trim();
  if (!recipe?.rules.length) return 'up';
  const metricRule = recipe.rules.find((r) => r.field === '__name__' || r.field === 'metric');
  const metricName = metricRule?.value?.trim() || 'up';
  const filters = recipe.rules
    .filter((r) => r !== metricRule && r.field && r.value)
    .map((r) => `${r.field}${r.op === '!=' ? '!=' : '='}"${r.value}"`)
    .join(',');
  return filters ? `${metricName}{${filters}}` : metricName;
}

interface RawPrometheusVectorSample {
  metric: Record<string, string>;
  value?: [number, string];
}

interface RawPrometheusQueryPayload {
  status: string;
  warnings?: string[];
  data: {
    resultType: string;
    result: RawPrometheusVectorSample[];
  };
}

function parseMetricVectorSample(item: RawPrometheusVectorSample, id: number): MetricResultRow {
  if (
    !item?.metric ||
    typeof item.metric !== 'object' ||
    Array.isArray(item.metric) ||
    !Array.isArray(item.value) ||
    item.value.length !== 2 ||
    !Number.isFinite(item.value[0]) ||
    typeof item.value[1] !== 'string'
  ) {
    throw new TypeError('invalid-result');
  }
  const labels = Object.entries(item.metric).slice(0, 16);
  if (labels.some(([, value]) => typeof value !== 'string')) {
    throw new TypeError('invalid-result');
  }
  const date = new Date(item.value[0] * 1000);
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError('invalid-result');
  }
  return {
    id,
    series: labels.map(([field, value]) => `${field.slice(0, 80)}=${value.slice(0, 160)}`).join(', '),
    timestamp: date.toISOString(),
    value: item.value[1].slice(0, 80),
  };
}

function parseMetricQueryResult(
  payload: RawPrometheusQueryPayload | undefined,
  rowLimit: number,
): { values: MetricResultRow[]; warningCount: number } {
  if (payload?.status !== 'success' || payload.data?.resultType !== 'vector' || !Array.isArray(payload.data.result)) {
    throw new TypeError('invalid-result');
  }
  const warnings = payload.warnings;
  if (
    warnings !== undefined &&
    (!Array.isArray(warnings) || warnings.length > 1000 || warnings.some((value) => typeof value !== 'string'))
  ) {
    throw new TypeError('invalid-result');
  }
  const values = payload.data.result.slice(0, rowLimit).map((item, id) => parseMetricVectorSample(item, id));
  return { values, warningCount: warnings?.length ?? 0 };
}

function buildMetricsRunPayload(options: {
  recipe: QueryRecipe | null;
  kind: QuerySourceKind;
  rawQuery: string;
  time: QueryTime;
  limit: number;
}) {
  const safeRecipe = options.recipe ? copyQueryRecipe(options.recipe, options.kind) : null;
  if (options.recipe && !safeRecipe) throw new Error('invalid-recipe');
  const bounds = queryTimeBounds(safeRecipe?.time ?? options.time);
  const rowLimit = safeRecipe?.limit ?? options.limit;
  const body: RunQueryRequest = safeRecipe
    ? { recipe: safeRecipe }
    : { rawQuery: options.rawQuery.trim(), time: options.time, limit: options.limit, resultMode: 'table' };
  return { safeRecipe, bounds, rowLimit, body };
}

function metricsEmptyStateKey(hasSource: boolean, hasCompleted: boolean): string {
  if (!hasSource) return 'metricsNoSource';
  if (hasCompleted) return 'metricsEmpty';
  return 'metricsReady';
}

interface CompletedMetricsRun {
  start: string;
  end: string;
  limit: number;
  warningCount: number;
}

function MetricsResultsCard({
  completed,
  loading,
  forbidden,
  error,
  hasSource,
  rows,
  columns,
  onRetry,
}: Readonly<{
  completed: CompletedMetricsRun | null;
  loading: boolean;
  forbidden: boolean;
  error: boolean;
  hasSource: boolean;
  rows: MetricResultRow[];
  columns: ColumnProps<MetricResultRow>[];
  onRetry: () => void;
}>) {
  const { t } = useTranslation();
  const key = (suffix: string) => `business.observability.workspace.${suffix}`;
  const isIdle = !loading && !error && !forbidden;
  return (
    <Card className="page-panel system-list__table-card">
      {completed && (
        <p className="observability-workspace-note">{t(key('metricsContext'), { ...completed })}</p>
      )}
      {loading && <PageLoading />}
      {forbidden && <BusinessForbiddenNotice description={t(key('forbidden'))} />}
      {error && !forbidden && <PageError onRetry={onRetry} />}
      {isIdle && rows.length === 0 && (
        <PageEmpty description={t(key(metricsEmptyStateKey(hasSource, Boolean(completed))))} />
      )}
      {isIdle && rows.length > 0 && (
        <AppTable
          rowKey="id"
          columns={columns}
          data={rows}
          pagination={buildStandardPagination(t, { pageSize: 20, total: rows.length })}
          scroll={{ x: 'max-content' }}
        />
      )}
    </Card>
  );
}

function MetricsQueryWorkspace({ sources }: Readonly<{ sources: DatasourceRow[] }>) {
  const { t } = useTranslation();
  const key = (suffix: string) => `business.observability.workspace.${suffix}`;
  const metricSources = sources.filter((source) => source.type === 'prometheus' || source.type === 'victoriametrics');
  const [initialDeepLink] = useState(() => readMetricsDeepLink());
  const [sourceId, setSourceId] = useState<number>();
  const source = metricSources.find((item) => item.id === sourceId);
  const kind = source?.type === 'victoriametrics' ? 'victoriametrics' : 'prometheus';
  const [recipe, setRecipe] = useState<QueryRecipe | null>(() => (initialDeepLink.query ? null : initialQueryRecipe('prometheus')));
  const [rawQuery, setRawQuery] = useState(() => initialDeepLink.query);
  const [time, setTime] = useState<QueryTime>(() => initialDeepLink.time);
  const [limit, setLimit] = useState(100);
  const [rows, setRows] = useState<MetricResultRow[]>([]);
  const [rangeSeries, setRangeSeries] = useState<MetricsRangeSeries[]>([]);
  const [availableLabels, setAvailableLabels] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [restored, setRestored] = useState(false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [completed, setCompleted] = useState<CompletedMetricsRun | null>(null);
  const request = useRef<AbortController | null>(null);
  const preserveDeepLink = useRef(Boolean(initialDeepLink.query));
  const clear = useCallback(() => {
    request.current?.abort(); request.current = null;
    setRows([]); setRangeSeries([]); setLoading(false); setError(false); setCompleted(null); setRestored(false); setHistoryUnavailable(false);
  }, []);
  const { epoch, snapshot, isCurrent } = useQueryWorkspaceIdentity(useCallback(() => {
    clear(); setSourceId(undefined); setRecipe(null); setRawQuery(''); setForbidden(false);
  }, [clear, setRecipe, setRawQuery]));
  const deny = useCallback(() => { clear(); setRawQuery(''); setRecipe(null); setForbidden(true); }, [clear, setRecipe, setRawQuery]);
  useEffect(() => {
    if (sources.some((item) => item.id === sourceId)) return;
    let active = true;
    request.current?.abort(); request.current = null;
    queueMicrotask(() => {
      if (!active) return;
      clear();
      const next = sources.find((item) => (item.type === 'prometheus' || item.type === 'victoriametrics') && item.isDefault) ?? sources.find((item) => item.type === 'prometheus' || item.type === 'victoriametrics');
      setSourceId(next?.id);
      if (preserveDeepLink.current) {
        preserveDeepLink.current = false;
      } else {
        setRecipe(initialQueryRecipe(next?.type === 'victoriametrics' ? 'victoriametrics' : 'prometheus'));
      }
    });
    return () => { active = false; };
  }, [sources, sourceId, clear]);
  useEffect(() => {
    if (!source || typeof listMetricLabels !== 'function') {
      queueMicrotask(() => setAvailableLabels([]));
      return;
    }
    const controller = new AbortController();
    void listMetricLabels(source.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setAvailableLabels((res?.labels ?? res?.data ?? []).slice(0, 20));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailableLabels([]);
      });
    return () => controller.abort();
  }, [source]);
  useEffect(() => () => { request.current?.abort(); }, []);
  const restore = useCallback((value: QueryRestoration) => {
    setSourceId(value.datasourceId); setRecipe(value.recipe); setRawQuery(''); setTime(value.time); setLimit(value.limit); setRestored(true); setForbidden(false);
  }, [setRecipe, setRawQuery, setTime, setLimit]);
  const canExecute = Boolean(source && !forbidden && (recipe || rawQuery.trim()));
  const fetchRangeSeries = (
    datasourceId: number,
    safeRecipe: QueryRecipe | null,
    bounds: { start: string; end: string },
    signal: AbortSignal,
    captured: number,
  ) => {
    if (typeof queryMetricsRange !== 'function') return;
    const promql = buildPromqlFromRecipe(safeRecipe, rawQuery);
    void queryMetricsRange(
      datasourceId,
      { query: promql, start: bounds.start, end: bounds.end, step: '60s' },
      signal,
    )
      .then((rangeResp) => {
        if (!signal.aborted && isCurrent(captured)) {
          setRangeSeries(extractRangeSeries(rangeResp));
        }
      })
      .catch(() => {
        // range chart is progressive enhancement; instant table remains authoritative
      });
  };
  const run = async () => {
    if (!source || !canExecute) return;
    clear();
    const controller = new AbortController(); request.current = controller;
    const captured = snapshot();
    const isActive = () => !controller.signal.aborted && request.current === controller && isCurrent(captured);
    setLoading(true);
    try {
      const { safeRecipe, bounds, rowLimit, body } = buildMetricsRunPayload({
        recipe,
        kind,
        rawQuery,
        time,
        limit,
      });
      const response = await queryMetrics(source.id, body, controller.signal);
      if (!isActive()) return;
      const parsed = parseMetricQueryResult(response.result, rowLimit);
      setRows(parsed.values);
      setCompleted({ ...bounds, limit: rowLimit, warningCount: parsed.warningCount });
      setHistoryUnavailable(response.historyUnavailable);
      fetchRangeSeries(source.id, safeRecipe, bounds, controller.signal, captured);
    } catch (error_) {
      if (!isActive()) return;
      if (isForbiddenRequestError(error_)) {
        deny();
        return;
      }
      setError(true);
    } finally {
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  };
  const chartOption = useMemo(() => buildMetricsChartOption(rangeSeries), [rangeSeries]);
  const columns: ColumnProps<MetricResultRow>[] = [
    { title: t(key('series')), dataIndex: 'series', ellipsis: true },
    { title: t(key('sampleTime')), dataIndex: 'timestamp', width: 240 },
    { title: t(key('sampleValue')), dataIndex: 'value', width: 160 },
  ];
  return <Space direction="vertical" size={12} className="observability-metrics-workspace">
    <SearchToolbar keyword={recipe ? undefined : rawQuery} keywordPlaceholder={t(key('metricsPlaceholder'))} onKeywordChange={recipe ? undefined : (value) => { clear(); setRawQuery(value); }} onClearAll={() => { clear(); setRawQuery(''); }} hasActiveFilters={Boolean(rawQuery)}
      inlineFilters={<Select aria-label={t('business.observability.common.datasource')} value={sourceId} placeholder={t('business.observability.common.datasource')} className="ops-select-240" onChange={(id) => { clear(); setSourceId(id); setRawQuery(''); setForbidden(false); setRecipe(initialQueryRecipe(metricSources.find((item) => item.id === id)?.type === 'victoriametrics' ? 'victoriametrics' : 'prometheus')); }}>{metricSources.map((item) => <Select.Option key={item.id} value={item.id}>{item.name}</Select.Option>)}</Select>}
      extra={<Space wrap><Button type="primary" disabled={loading || !canExecute} onClick={() => void run()}>{t(key('run'))}</Button><Button disabled={!loading} onClick={clear}>{t('business.observability.logs.stop')}</Button></Space>} />
    <QueryWorkspaceHistory selectionKey={JSON.stringify([rawQuery, time, limit])} sourceId={sourceId} kind={kind} sources={metricSources} recipe={recipe} onRecipeChange={(value) => { clear(); setRecipe(value); setRawQuery(''); if (value) setLimit(value.limit); }} onBeforeRestore={clear} onRestore={restore} onDenied={deny} epoch={epoch} forbidden={forbidden} />
    {!recipe && (
      <div className="observability-workspace-controls">
        <Select aria-label={t(key('duration'))} value={time.mode === 'relative' ? time.duration : 'absolute'} className="ops-select-180" onChange={(duration) => { clear(); setTime({ mode: 'relative', duration: duration as QueryDuration }); }}>
          {time.mode === 'absolute' && <Select.Option value="absolute" disabled>{t(key('absoluteRestored'))}</Select.Option>}
          {['5m', '15m', '1h', '6h', '24h'].map((duration) => <Select.Option key={duration} value={duration}>{t(key(`duration.${duration}`))}</Select.Option>)}
        </Select>
        <TimeRangeFilter
          value={time.mode === 'absolute' ? { startedAt: time.start, endedAt: time.end } : {}}
          presets={METRICS_TIME_PRESETS}
          onChange={({ startedAt, endedAt }) => {
            clear();
            setTime({ mode: 'absolute', start: new Date(startedAt).toISOString(), end: new Date(endedAt).toISOString() });
          }}
        />
      </div>
    )}
    {!recipe && availableLabels.length > 0 ? (
      <Space wrap size={6}>
        <span>{t('business.observability.chart.quickLabels')}</span>
        {availableLabels.slice(0, 10).map((label) => (
          <Tag
            key={label}
            size="small"
            className="ops-clickable"
            onClick={() => {
              setRawQuery((prev) => (prev ? `${prev} ${label}=""` : `{${label}=""}`));
            }}
          >
            {label}
          </Tag>
        ))}
      </Space>
    ) : null}
    <div className="observability-workspace-controls"><label>{t('business.observability.metrics.limit')} <InputNumber aria-label={t('business.observability.metrics.limit')} min={1} max={1000} value={limit} onChange={(value) => { if (Number.isInteger(value) && value >= 1 && value <= 1000) { clear(); setLimit(value); if (recipe) setRecipe({ ...recipe, limit: value }); } }} /></label><span className="observability-workspace-note">{t(key('metricsBudget'))}</span></div>
    {restored && <Alert type="info" content={t(key('restoredRun'))} />}
    {historyUnavailable && <Alert type="warning" content={t(key('historyUnavailable'))} />}
    {completed && completed.warningCount > 0 && <Alert type="warning" content={t(key('metricsPartial'), { count: completed.warningCount })} />}
    {rangeSeries.length > 0 ? (
      <Card className="page-panel" title={t('business.observability.chart.trendTitle')}>
        <ChartBox
          option={chartOption}
          height={260}
          loading={loading}
          empty={rangeSeries.length === 0}
          ariaLabel={t('business.observability.chart.trendTitle')}
        />
      </Card>
    ) : null}
    <MetricsResultsCard
      completed={completed}
      loading={loading}
      forbidden={forbidden}
      error={error}
      hasSource={Boolean(source)}
      rows={rows}
      columns={columns}
      onRetry={() => void run()}
    />
  </Space>;
}

function MonitoringLoadGuard({
  loading,
  error,
  forbiddenText,
  onRetry,
  children,
}: Readonly<{
  loading: boolean;
  error: MonitoringLoadError;
  forbiddenText: string;
  onRetry: () => void;
  children: ReactNode;
}>) {
  if (loading) return <PageLoading />;
  if (error === 'denied') {
    return <BusinessForbiddenNotice description={forbiddenText} />;
  }
  if (error) {
    return <PageError onRetry={onRetry} />;
  }
  return <>{children}</>;
}

function MonitoringGuardedTable<T extends { id: number }>({
  loading,
  error,
  forbiddenText,
  emptyText,
  rows,
  columns,
  onRetry,
}: Readonly<{
  loading: boolean;
  error: MonitoringLoadError;
  forbiddenText: string;
  emptyText: string;
  rows: T[];
  columns: ColumnProps<T>[];
  onRetry: () => void;
}>) {
  return (
    <MonitoringLoadGuard
      loading={loading}
      error={error}
      forbiddenText={forbiddenText}
      onRetry={onRetry}
    >
      {rows.length === 0 ? (
        <PageEmpty description={emptyText} />
      ) : (
        <AppTable
          className="system-list__table"
          rowKey="id"
          columns={columns}
          data={rows}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      )}
    </MonitoringLoadGuard>
  );
}

interface LinkedInstanceContext {
  id: number;
  serviceId?: number;
  name: string;
}

function LinkedInstanceBanner({
  context,
  inRouter,
  canViewServiceCatalog,
  hasTargetFilter,
  onClearFilter,
}: Readonly<{
  context: LinkedInstanceContext;
  inRouter: boolean;
  canViewServiceCatalog: boolean;
  hasTargetFilter: boolean;
  onClearFilter: () => void;
}>) {
  const { t } = useTranslation();
  const search = new URLSearchParams({
    ...(context.serviceId ? { serviceId: String(context.serviceId) } : {}),
    instanceId: String(context.id),
  }).toString();
  return (
    <Alert
      type="info"
      content={
        <Space wrap align="center">
          <span>
            {t('business.observability.monitoring.linkedInstanceBanner', {
              id: context.id,
              name: context.name,
            })}
          </span>
          {inRouter && canViewServiceCatalog ? (
            <Link to={`/business/service-catalog/instances?${search}`}>
              <Button size="mini">
                {t('business.observability.monitoring.backToInstance')}
              </Button>
            </Link>
          ) : null}
          {hasTargetFilter ? (
            <Button size="mini" onClick={onClearFilter}>
              {t('business.observability.monitoring.clearInstanceFilter')}
            </Button>
          ) : null}
        </Space>
      }
    />
  );
}

function CreateMonitoringTargetModal({
  visible,
  submitting,
  scopesLoading,
  scopesError,
  hostsLoading,
  hosts,
  bizScopes,
  form,
  onRetryScopes,
  onSubmit,
  onCancel,
}: Readonly<{
  visible: boolean;
  submitting: boolean;
  scopesLoading: boolean;
  scopesError: MonitoringLoadError;
  hostsLoading: boolean;
  hosts: HostRow[];
  bizScopes: BizScopeOptionItem[];
  form: FormInstance<TargetFormValues>;
  onRetryScopes: () => void;
  onSubmit: () => void;
  onCancel: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <AppModal
      visible={visible}
      title={t('business.observability.monitoring.addTarget')}
      confirmLoading={submitting}
      okButtonProps={{ disabled: scopesLoading || Boolean(scopesError) }}
      onOk={onSubmit}
      onCancel={onCancel}
    >
      {scopesLoading && <PageLoading />}
      {scopesError === 'denied' && (
        <BusinessForbiddenNotice description={t('business.observability.workspace.forbidden')} />
      )}
      {scopesError === 'unavailable' && <PageError onRetry={onRetryScopes} />}
      <Form form={form} layout="vertical" initialValues={{ targetType: 'host', metricsPath: '/metrics' }}>
        <FormItem
          field="hostId"
          label={t('business.observability.monitoring.field.cmdbHost')}
          extra={t('business.observability.monitoring.field.cmdbHostHint')}
        >
          <Select
            allowClear
            showSearch
            loading={hostsLoading}
            placeholder={t('business.observability.monitoring.field.cmdbHostPlaceholder')}
            onChange={(hostId?: number) => {
              const host = hosts.find((item) => item.id === hostId);
              if (!host) return;
              form.setFieldsValue({
                businessScopeId: host.businessScopeId || undefined,
                targetType: 'host',
                targetName: host.hostname,
                endpoint: `http://${host.ip}:9100`,
              });
            }}
          >
            {hosts.map((item) => (
              <Select.Option key={item.id} value={item.id}>{`${item.hostname} (${item.ip})`}</Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem field="businessScopeId" label={t('business.observability.monitoring.field.scope')}>
          <Select allowClear disabled={scopesLoading || Boolean(scopesError)}>
            {bizScopes.map((item) => (
              <Select.Option key={item.id} value={item.id}>{item.name}</Select.Option>
            ))}
          </Select>
        </FormItem>
        <FormItem field="targetType" label={t('business.observability.monitoring.field.type')} rules={[{ required: true }]}>
          <Select>
            <Select.Option value="host">{t('business.observability.monitoring.targetType.host')}</Select.Option>
            <Select.Option value="k8s_cluster">{t('business.observability.monitoring.targetType.k8s_cluster')}</Select.Option>
            <Select.Option value="other">{t('business.observability.monitoring.targetType.other')}</Select.Option>
          </Select>
        </FormItem>
        <FormItem field="targetName" label={t('business.observability.monitoring.field.name')} rules={[{ required: true }]}>
          <Input />
        </FormItem>
        <FormItem field="endpoint" label={t('business.observability.monitoring.field.endpoint')}>
          <Input placeholder={t('business.observability.monitoring.field.endpointPlaceholder')} />
        </FormItem>
        <FormItem field="metricsPath" label={t('business.observability.metricSource.metricsPath')}>
          <Input />
        </FormItem>
        <FormItem field="remark" label={t('common.remark')}>
          <Input.TextArea />
        </FormItem>
      </Form>
    </AppModal>
  );
}

function CreateDatasourceModal({
  visible,
  submitting,
  form,
  onSubmit,
  onCancel,
}: Readonly<{
  visible: boolean;
  submitting: boolean;
  form: FormInstance<DatasourcePayload>;
  onSubmit: () => void;
  onCancel: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <AppModal
      visible={visible}
      title={t('business.observability.monitoring.addDatasource')}
      confirmLoading={submitting}
      onOk={onSubmit}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" initialValues={{ type: 'prometheus', timeout: 30, isDefault: false }}>
        <FormItem field="name" label={t('business.observability.monitoring.field.name')} rules={[{ required: true }]}><Input /></FormItem>
        <FormItem field="type" label={t('business.observability.monitoring.field.type')} rules={[{ required: true }]}>
          <Select>
            <Select.Option value="prometheus">Prometheus</Select.Option>
            <Select.Option value="victoriametrics">VictoriaMetrics</Select.Option>
            <Select.Option value="loki">Loki</Select.Option>
            <Select.Option value="tempo">Tempo</Select.Option>
          </Select>
        </FormItem>
        <FormItem field="url" label={t('business.observability.monitoring.field.url')} rules={[{ required: true, type: 'url' }]}>
          <Input placeholder={t('business.observability.monitoring.field.urlPlaceholder')} />
        </FormItem>
        <FormItem field="username" label={t('business.observability.monitoring.field.username')}><Input /></FormItem>
        <FormItem field="password" label={t('business.observability.monitoring.field.password')}><PasswordInput /></FormItem>
        <FormItem field="bearerToken" label={t('business.observability.monitoring.field.token')}><PasswordInput /></FormItem>
        <FormItem field="timeout" label={t('business.observability.monitoring.field.timeout')}><InputNumber min={1} max={120} /></FormItem>
        <FormItem field="isDefault" label={t('business.observability.monitoring.field.default')} triggerPropName="checked"><Switch /></FormItem>
      </Form>
    </AppModal>
  );
}

export default function MonitoringCenter() {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [targets, setTargets] = useState<MonitoringTargetRow[]>([]);
  const [datasources, setDatasources] = useState<DatasourceRow[]>([]);
  const [bizScopes, setBizScopes] = useState<BizScopeOptionItem[]>([]);
  const [hosts, setHosts] = useState<HostRow[]>([]);
  const [hostsLoading, setHostsLoading] = useState(false);
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [datasourcesLoading, setDatasourcesLoading] = useState(false);
  const [scopesLoading, setScopesLoading] = useState(false);
  const [targetsError, setTargetsError] = useState<MonitoringLoadError>(null);
  const [datasourcesError, setDatasourcesError] = useState<MonitoringLoadError>(null);
  const [scopesError, setScopesError] = useState<MonitoringLoadError>(null);
  const [targetVisible, setTargetVisible] = useState(false);
  const [datasourceVisible, setDatasourceVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [targetForm] = Form.useForm<TargetFormValues>();
  const [datasourceForm] = Form.useForm<DatasourcePayload>();
  const targetsRequest = useRef<AbortController | null>(null);
  const datasourcesRequest = useRef<AbortController | null>(null);
  const scopesRequest = useRef<AbortController | null>(null);
  const cancelLists = useCallback(() => {
    targetsRequest.current?.abort(); targetsRequest.current = null;
    datasourcesRequest.current?.abort(); datasourcesRequest.current = null;
    scopesRequest.current?.abort(); scopesRequest.current = null;
  }, []);
  const { epoch, snapshot, isCurrent } = useQueryWorkspaceIdentity(useCallback(() => {
    cancelLists(); setTargets([]); setDatasources([]); setBizScopes([]);
    setTargetsLoading(false); setDatasourcesLoading(false); setScopesLoading(false);
    setTargetsError(null); setDatasourcesError(null); setScopesError(null);
    setTargetVisible(false); setDatasourceVisible(false); setSubmitting(false); targetForm.resetFields(); datasourceForm.resetFields();
  }, [cancelLists, targetForm, datasourceForm]));

  const inRouter = useInRouterContext();
  const [initialDeepLink] = useState(() => readMetricsDeepLink());
  const [targetKeyword, setTargetKeyword] = useState(() => initialDeepLink.targetKeyword);
  const [targetHostIdFilter, setTargetHostIdFilter] = useState<number | undefined>(() => initialDeepLink.hostId);
  const [linkedInstanceContext, setLinkedInstanceContext] = useState(() =>
    initialDeepLink.serviceInstanceId
      ? {
          id: initialDeepLink.serviceInstanceId,
          serviceId: initialDeepLink.serviceId,
          name: initialDeepLink.serviceName || `#${initialDeepLink.serviceInstanceId}`,
        }
      : null,
  );
  const [datasourceKeyword, setDatasourceKeyword] = useState('');
  const canCreate = hasPerm('business:observability:metric_source:create');
  const canDelete = hasPerm('business:observability:metric_source:delete');
  const canTest = hasPerm('business:observability:metric_source:update');
  const canViewServiceCatalog =
    hasPerm('business:service:list') || hasPerm('business:service:view');

  const loadTargets = useCallback(async () => {
    targetsRequest.current?.abort();
    const controller = new AbortController(); targetsRequest.current = controller;
    const captured = snapshot();
    setTargetsLoading(true); setTargetsError(null); setTargets([]);
    try {
      const response = await getMonitoringTargetList(controller.signal, undefined, targetHostIdFilter);
      if (controller.signal.aborted || targetsRequest.current !== controller || !isCurrent(captured)) return;
      setTargets(response.items);
    } catch (requestError) {
      if (controller.signal.aborted || targetsRequest.current !== controller || !isCurrent(captured)) return;
      setTargetsError(isForbiddenRequestError(requestError) ? 'denied' : 'unavailable');
    } finally {
      if (targetsRequest.current === controller) { targetsRequest.current = null; setTargetsLoading(false); }
    }
  }, [snapshot, isCurrent, targetHostIdFilter]);
  const loadDatasources = useCallback(async () => {
    datasourcesRequest.current?.abort();
    const controller = new AbortController(); datasourcesRequest.current = controller;
    const captured = snapshot();
    setDatasourcesLoading(true); setDatasourcesError(null); setDatasources([]);
    try {
      const response = await getDatasourceList(controller.signal);
      if (controller.signal.aborted || datasourcesRequest.current !== controller || !isCurrent(captured)) return;
      setDatasources(response.items);
    } catch (requestError) {
      if (controller.signal.aborted || datasourcesRequest.current !== controller || !isCurrent(captured)) return;
      setDatasourcesError(isForbiddenRequestError(requestError) ? 'denied' : 'unavailable');
    } finally {
      if (datasourcesRequest.current === controller) { datasourcesRequest.current = null; setDatasourcesLoading(false); }
    }
  }, [snapshot, isCurrent]);
  const load = useCallback(async () => { await Promise.all([loadTargets(), loadDatasources()]); }, [loadTargets, loadDatasources]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; cancelLists(); };
  }, [load, epoch, cancelLists]);
  const loadHosts = useCallback(async () => {
    setHostsLoading(true);
    try {
      const response = await getHostList({ page: 1, pageSize: 100 });
      setHosts(response.items);
    } catch {
      // The picker is optional; manual endpoint entry still works without it.
      setHosts([]);
    } finally {
      setHostsLoading(false);
    }
  }, []);
  const loadScopes = useCallback(async () => {
    scopesRequest.current?.abort();
    const controller = new AbortController(); scopesRequest.current = controller;
    const captured = snapshot();
    setScopesLoading(true); setScopesError(null); setBizScopes([]);
    try {
      const response = await getBizScopeOptions(controller.signal);
      if (controller.signal.aborted || scopesRequest.current !== controller || !isCurrent(captured)) return;
      setBizScopes(response);
    } catch (requestError) {
      if (controller.signal.aborted || scopesRequest.current !== controller || !isCurrent(captured)) return;
      setScopesError(isForbiddenRequestError(requestError) ? 'denied' : 'unavailable');
    } finally {
      if (scopesRequest.current === controller) { scopesRequest.current = null; setScopesLoading(false); }
    }
  }, [snapshot, isCurrent]);
  const closeTarget = () => { scopesRequest.current?.abort(); scopesRequest.current = null; setTargetVisible(false); targetForm.resetFields(); setBizScopes([]); };

  const submitTarget = useCallback(async () => {
    if (scopesLoading || scopesError) return;
    const values = await targetForm.validate();
    if (!values.hostId && !values.businessScopeId) {
      Message.error(t('business.observability.monitoring.field.scopeOrHostRequired'));
      return;
    }
    setSubmitting(true);
    try {
      // A linked CMDB host supplies name, endpoint and scope on the server.
      await createMonitoringTarget({ ...values, metricsPath: values.metricsPath || '/metrics' });
      Message.success(t('business.observability.monitoring.targetCreateSuccess'));
      setTargetVisible(false);
      targetForm.resetFields();
      await load();
    } catch {
      Message.error(t('business.observability.monitoring.targetCreateFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [load, t, targetForm, scopesLoading, scopesError]);

  const submitDatasource = useCallback(async () => {
    const values = await datasourceForm.validate();
    setSubmitting(true);
    try {
      await createDatasource({ ...values, accessMode: 'proxy', timeout: values.timeout || 30 });
      Message.success(t('business.observability.monitoring.datasourceCreateSuccess'));
      setDatasourceVisible(false);
      datasourceForm.resetFields();
      await load();
    } catch {
      Message.error(t('business.observability.monitoring.datasourceCreateFailed'));
    } finally {
      setSubmitting(false);
    }
  }, [datasourceForm, load, t]);

  const [probingTargetId, setProbingTargetId] = useState<number | null>(null);
  const httpSdUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/api/v1/business/observability/targets/http-sd`
    : '/api/v1/business/observability/targets/http-sd';

  const handleProbeTarget = useCallback(async (id: number) => {
    setProbingTargetId(id);
    try {
      const res = await probeMonitoringTarget(id);
      Message.success(
        t('business.observability.monitoring.probeSuccess', {
          status: res.healthStatus || res.status || 'ok',
        }),
      );
      await load();
    } catch {
      Message.error(t('business.observability.monitoring.probeFailed'));
    } finally {
      setProbingTargetId(null);
    }
  }, [load, t]);

  const targetColumns = useMemo<ColumnProps<MonitoringTargetRow>[]>(
    () => [
      { title: t('observability.metric_source.name'), dataIndex: 'targetName', width: 180 },
      {
        title: t('business.observability.monitoring.field.cmdbHost'),
        dataIndex: 'hostName',
        width: 180,
        render: (_: unknown, row) => {
          if (!row.hostName) return '-';
          const label = `${row.hostName} (${row.hostIp ?? '-'})`;
          return row.hostId ? <Link to={`/business/cmdb/host/${row.hostId}`}>{label}</Link> : label;
        },
      },
      { title: t('observability.metric_source.type'), dataIndex: 'targetType', width: 120 },
      { title: t('observability.metric_source.endpoint'), dataIndex: 'endpoint', width: 240, ellipsis: true },
      { title: t('business.observability.metricSource.metricsPath'), dataIndex: 'metricsPath', width: 130 },
      {
        title: t('observability.metric_source.status'),
        dataIndex: 'healthStatus',
        width: 120,
        render: (_: unknown, row) => {
          const health = row.healthStatus || row.status;
          return <Status status={targetHealthStatus(health)} label={health} size="small" />;
        },
      },
      {
        title: t('business.observability.monitoring.lastProbeAt'),
        dataIndex: 'lastProbeAt',
        width: 170,
        render: (val?: string) => (val ? formatDateTime(val) : '-'),
      },
      {
        title: t('common.action'),
        width: 180,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space>
            {canTest ? (
              <Button
                type="text"
                icon={<IconThunderbolt />}
                loading={probingTargetId === row.id}
                onClick={() => void handleProbeTarget(row.id)}
              >
                {t('business.observability.monitoring.probeNow')}
              </Button>
            ) : null}
            {canDelete ? (
              <Popconfirm title={t('observability.metric_source.delete_confirm')} onOk={async () => { await deleteMonitoringTarget(row.id); await load(); }}>
                <Button type="text" status="danger" icon={<IconDelete />}>{t('common.delete')}</Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, canTest, handleProbeTarget, load, probingTargetId, t],
  );

  const datasourceColumns = useMemo<ColumnProps<DatasourceRow>[]>(
    () => [
      { title: t('business.observability.monitoring.field.name'), dataIndex: 'name', width: 180 },
      { title: t('business.observability.monitoring.field.type'), dataIndex: 'type', width: 140, render: (value: string) => <Status status={value === 'loki' ? 'info' : 'neutral'} label={value} variant="tag" size="small" showDot={false} /> },
      { title: t('business.observability.monitoring.field.url'), dataIndex: 'url', width: 300, ellipsis: true },
      { title: t('business.observability.monitoring.field.status'), dataIndex: 'status', width: 120, render: (value: string) => <Status status={datasourceStatus(value)} label={value} size="small" /> },
      { title: t('business.observability.monitoring.field.default'), dataIndex: 'isDefault', width: 100, render: (value: boolean) => value ? <Status status="info" label={t('common.yes')} variant="tag" size="small" showDot={false} /> : '-' },
      {
        title: t('common.action'),
        width: 180,
        fixed: 'right',
        render: (_: unknown, row) => (
          <Space>
            {canTest ? <Button type="text" icon={<IconRefresh />} onClick={async () => { await testDatasourceConnection(row.id); await load(); }}>{t('business.observability.monitoring.test')}</Button> : null}
            {canDelete ? (
              <Popconfirm title={t('business.observability.monitoring.datasourceDeleteConfirm')} onOk={async () => { await deleteDatasource(row.id); await load(); }}>
                <Button type="text" status="danger" icon={<IconDelete />}>{t('common.delete')}</Button>
              </Popconfirm>
            ) : null}
          </Space>
        ),
      },
    ],
    [canDelete, canTest, load, t],
  );

  const filteredTargets = useMemo(() => {
    const byHost = targetHostIdFilter
      ? targets.filter((row) => row.hostId === targetHostIdFilter)
      : targets;
    const q = targetKeyword.trim().toLowerCase();
    if (!q) return byHost;
    return byHost.filter((row) =>
      [row.targetName, row.hostName, row.hostIp, row.endpoint, row.targetType]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [targetHostIdFilter, targetKeyword, targets]);

  const filteredDatasources = useMemo(() => {
    const q = datasourceKeyword.trim().toLowerCase();
    if (!q) return datasources;
    return datasources.filter((row) =>
      [row.name, row.type, row.url, row.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [datasourceKeyword, datasources]);

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.observability.monitoring.menu')}
          description={t('business.observability.monitoring.hero.title')}
          metrics={[
            { key: 'targets', label: t('business.observability.monitoring.hero.targets'), value: targets.length },
            { key: 'healthy', label: t('business.observability.monitoring.hero.healthy'), value: targets.filter((item) => item.status === 'up').length },
            { key: 'datasources', label: t('business.observability.monitoring.hero.datasources'), value: datasources.length },
          ]}
        />
        {linkedInstanceContext ? (
          <LinkedInstanceBanner
            context={linkedInstanceContext}
            inRouter={inRouter}
            canViewServiceCatalog={canViewServiceCatalog}
            hasTargetFilter={Boolean(targetHostIdFilter || targetKeyword)}
            onClearFilter={() => {
              setTargetHostIdFilter(undefined);
              setTargetKeyword('');
              setLinkedInstanceContext(null);
            }}
          />
        ) : null}
          <Tabs defaultActiveTab={initialDeepLink.tab}>
            <TabPane key="queries" title={t('business.observability.workspace.metricsTab')}>
              <MonitoringLoadGuard
                loading={datasourcesLoading}
                error={datasourcesError}
                forbiddenText={t('business.observability.workspace.forbidden')}
                onRetry={() => void loadDatasources()}
              >
                <MetricsQueryWorkspace sources={datasources} />
              </MonitoringLoadGuard>
            </TabPane>
            <TabPane key="targets" title={t('business.observability.monitoring.targetsTab')}>
              <Alert
                type="info"
                className="ops-mb-sm"
                content={
                  <Space wrap>
                    <span>{t('business.observability.monitoring.httpSdLabel')}</span>
                    <Typography.Text code>{httpSdUrl}</Typography.Text>
                    <Button
                      type="text"
                      size="mini"
                      icon={<IconCopy />}
                      onClick={() => {
                        void navigator.clipboard?.writeText(httpSdUrl);
                        Message.success(t('common.copied'));
                      }}
                    >
                      {t('common.copy')}
                    </Button>
                  </Space>
                }
              />
              <SearchToolbar
                keyword={targetKeyword}
                keywordPlaceholder={t('common.keyword')}
                onKeywordChange={setTargetKeyword}
                hasActiveFilters={Boolean(targetKeyword) || Boolean(targetHostIdFilter)}
                onClearAll={() => {
                  setTargetKeyword('');
                  setTargetHostIdFilter(undefined);
                }}
                extra={canCreate ? <Button type="primary" icon={<IconPlus />} onClick={() => { setTargetVisible(true); void loadScopes(); void loadHosts(); }}>{t('business.observability.monitoring.addTarget')}</Button> : undefined}
              />
              <Card className="page-panel system-list__table-card">
                <MonitoringGuardedTable
                  loading={targetsLoading}
                  error={targetsError}
                  forbiddenText={t('business.observability.workspace.forbidden')}
                  emptyText={t(
                    targetHostIdFilter
                      ? 'business.observability.monitoring.instanceTargetEmpty'
                      : 'business.observability.metricSource.empty',
                  )}
                  rows={filteredTargets}
                  columns={targetColumns}
                  onRetry={() => void loadTargets()}
                />
              </Card>
            </TabPane>
            <TabPane key="datasources" title={t('business.observability.monitoring.datasourcesTab')}>
              <SearchToolbar
                keyword={datasourceKeyword}
                keywordPlaceholder={t('common.keyword')}
                onKeywordChange={setDatasourceKeyword}
                hasActiveFilters={Boolean(datasourceKeyword)}
                onClearAll={() => setDatasourceKeyword('')}
                extra={canCreate ? <Button type="primary" icon={<IconPlus />} onClick={() => setDatasourceVisible(true)}>{t('business.observability.monitoring.addDatasource')}</Button> : undefined}
              />
              <Card className="page-panel system-list__table-card">
                <MonitoringGuardedTable
                  loading={datasourcesLoading}
                  error={datasourcesError}
                  forbiddenText={t('business.observability.workspace.forbidden')}
                  emptyText={t('business.observability.monitoring.datasourceEmpty')}
                  rows={filteredDatasources}
                  columns={datasourceColumns}
                  onRetry={() => void loadDatasources()}
                />
              </Card>
            </TabPane>
          </Tabs>
      </Space>

      <CreateMonitoringTargetModal
        visible={targetVisible}
        submitting={submitting}
        scopesLoading={scopesLoading}
        scopesError={scopesError}
        hostsLoading={hostsLoading}
        hosts={hosts}
        bizScopes={bizScopes}
        form={targetForm}
        onRetryScopes={() => void loadScopes()}
        onSubmit={() => void submitTarget()}
        onCancel={closeTarget}
      />

      <CreateDatasourceModal
        visible={datasourceVisible}
        submitting={submitting}
        form={datasourceForm}
        onSubmit={() => void submitDatasource()}
        onCancel={() => setDatasourceVisible(false)}
      />
    </PageContainer>
  );
}
