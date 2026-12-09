import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Input, Message, Select, Space, Tag } from '@arco-design/web-react';
import { IconEye, IconSearch } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import {
  AppDrawer,
  AppTable,
  buildStandardPagination,
  GovernanceSummaryBar,
  PageContainer,
  PageEmpty,
  PageError,
  PageLoading,
  SearchToolbar,
} from '../../../components';
import TimeRangeFilter, { type TimeRangePreset } from '../../../components/patterns/filters/TimeRangeFilter';
import { getDatasourceList, getTrace, listTempoServices, searchTraces, type DatasourceRow, type TempoTraceSummary, type QueryRecipe } from './api';
import QueryWorkspaceHistory, { type QueryRestoration } from './QueryWorkspaceHistory';
import { copyQueryRecipe, initialQueryRecipe, queryTimeBounds, utcInputTime, useQueryWorkspaceIdentity } from './queryWorkspaceState';
import { isForbiddenRequestError } from '../../../api/request';
import TraceWaterfall from './TraceWaterfall';
import BusinessForbiddenNotice from '../shared/BusinessForbiddenNotice';
import './log-explorer.css';
import '../../../assets/list-page.css';

const TRACE_TIME_PRESETS: readonly TimeRangePreset[] = [
  { labelKey: 'business.observability.chart.preset15m', minutes: 15 },
  { labelKey: 'business.observability.chart.preset1h', hours: 1 },
  { labelKey: 'business.observability.chart.preset6h', hours: 6 },
  { labelKey: 'business.observability.chart.preset24h', hours: 24 },
];

function readTraceDeepLink() {
  const defaultStart = new Date(Date.now() - 15 * 60_000).toISOString().slice(0, 16);
  const defaultEnd = new Date().toISOString().slice(0, 16);
  if (typeof window === 'undefined') {
    return { service: '', traceId: '', start: defaultStart, end: defaultEnd };
  }
  const params = new URLSearchParams(window.location.search);
  const service = (params.get('service') ?? '').trim().slice(0, 128);
  const traceId = (params.get('traceId') ?? '').trim().slice(0, 128);
  const startMs = Date.parse(params.get('start') ?? '');
  const endMs = Date.parse(params.get('end') ?? '');
  const validRange = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;
  return {
    service,
    traceId,
    start: validRange ? new Date(startMs).toISOString().slice(0, 16) : defaultStart,
    end: validRange ? new Date(endMs).toISOString().slice(0, 16) : defaultEnd,
  };
}

function traceStartTime(value?: string) {
  if (!value) return '-';
  const milliseconds = value.length > 13 ? Number(value.slice(0, 13)) : Number(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toLocaleString() : value;
}

function traceDuration(row: TempoTraceSummary) {
  if (typeof row.durationMs === 'number') return `${row.durationMs.toFixed(2)} ms`;
  if (row.durationNano) return `${(Number(row.durationNano) / 1_000_000).toFixed(2)} ms`;
  return '-';
}

interface CompletedTraceRun {
  key: string;
  datasourceId: number;
  start: string;
  end: string;
}

interface TraceResultsCardProps {
  completedRun: CompletedTraceRun | null;
  activeInputKey: string;
  tempoSources: DatasourceRow[];
  traces: TempoTraceSummary[];
  traceColumns: ColumnProps<TempoTraceSummary>[];
  isRunning: boolean;
  isStopped: boolean;
  isForbidden: boolean;
  queryError: unknown;
  didQuery: boolean;
  onRetrySearch: () => void;
}

function renderTraceTableBody(
  props: TraceResultsCardProps,
  t: ReturnType<typeof useTranslation>['t'],
) {
  if (props.queryError) {
    return !props.isForbidden && props.traces.length === 0 ? <PageError onRetry={props.onRetrySearch} /> : null;
  }
  if (props.traces.length > 0) {
    return (
      <AppTable
        rowKey="traceID"
        columns={props.traceColumns}
        data={props.traces}
        pagination={buildStandardPagination(t, { pageSize: 20, total: props.traces.length })}
        scroll={{ x: 'max-content' }}
      />
    );
  }
  if (props.isRunning) return <PageLoading />;
  if (props.tempoSources.length === 0) {
    return <PageEmpty description={t('business.observability.traces.noDatasource')} />;
  }
  if (props.didQuery && !props.isStopped) {
    return <PageEmpty description={t('business.observability.traces.empty')} />;
  }
  return null;
}

function TraceResultsCard(props: Readonly<TraceResultsCardProps>) {
  const { t } = useTranslation();
  const { completedRun, activeInputKey, tempoSources, isRunning, isStopped, isForbidden } = props;
  const datasourceLabel = completedRun
    ? (tempoSources.find((source) => source.id === completedRun.datasourceId)?.name ?? completedRun.datasourceId)
    : '';
  return (
    <Card className="page-panel system-list__table-card">
      {completedRun && (
        <div className="observability-log-results__note">
          {t('business.observability.traces.resultContext', {
            datasource: datasourceLabel,
            start: completedRun.start,
            end: completedRun.end,
          })}
        </div>
      )}
      {completedRun && completedRun.key !== activeInputKey && (
        <Alert type="warning" content={t('business.observability.traces.inputsChanged')} />
      )}
      {isRunning && <Tag>{t('business.observability.traces.running')}</Tag>}
      {isStopped && <Tag>{t('business.observability.traces.stopped')}</Tag>}
      {isForbidden && <BusinessForbiddenNotice description={t('business.observability.traces.forbidden')} />}
      {renderTraceTableBody(props, t)}
    </Card>
  );
}

interface TraceDetailDrawerProps {
  detailTraceId: string;
  detailLoading: boolean;
  detailError: boolean;
  detail: Record<string, unknown> | null;
  inRouter: boolean;
  onClose: () => void;
  onRetry: (traceId: string) => void;
}

function TraceDetailDrawer({
  detailTraceId,
  detailLoading,
  detailError,
  detail,
  inRouter,
  onClose,
  onRetry,
}: Readonly<TraceDetailDrawerProps>) {
  const { t } = useTranslation();
  const logsHref = `/business/observability/logs?keyword=${encodeURIComponent(detailTraceId)}`;
  return (
    <AppDrawer
      visible={Boolean(detailTraceId)}
      title={t('business.observability.traces.detailTitle', { traceId: detailTraceId })}
      size="xl"
      footer={null}
      onCancel={onClose}
    >
      {detailLoading ? <PageLoading /> : null}
      {detailError && <PageError onRetry={() => onRetry(detailTraceId)} />}
      {!detailLoading && detail ? (
        <Space direction="vertical" size={16} className="ops-full-width">
          <Space wrap>
            {inRouter ? (
              <Link to={logsHref}>
                <Button size="small" type="outline">
                  {t('business.observability.alertCenter.eventDetail.openLogs')}
                </Button>
              </Link>
            ) : (
              <a href={logsHref}>
                <Button size="small" type="outline">
                  {t('business.observability.alertCenter.eventDetail.openLogs')}
                </Button>
              </a>
            )}
          </Space>
          <TraceWaterfall detail={detail} />
          <details open>
            <summary className="ops-text-strong">{t('business.observability.traces.rawJsonTab')}</summary>
            <section aria-label={t('business.observability.traces.detailTitle', { traceId: detailTraceId })}>
              <pre className="ops-log-row-detail">{JSON.stringify(detail, null, 2)}</pre>
            </section>
          </details>
        </Space>
      ) : null}
      {!detailLoading && !detail && !detailError ? (
        <PageEmpty description={t('business.observability.traces.detailEmpty')} />
      ) : null}
    </AppDrawer>
  );
}

export default function TraceExplorer() {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const [initialDeepLink] = useState(() => readTraceDeepLink());
  const [datasources, setDatasources] = useState<DatasourceRow[]>([]);
  const [datasourceId, setDatasourceId] = useState<number>();
  const [services, setServices] = useState<string[]>([]);
  const [selectedService, setSelectedService] = useState<string>(() => initialDeepLink.service);
  const [traceIdLookup, setTraceIdLookup] = useState<string>(() => initialDeepLink.traceId);
  const [recipe, setRecipe] = useState<QueryRecipe>(() => {
    const base = initialQueryRecipe('tempo');
    if (initialDeepLink.service) {
      return {
        ...base,
        rules: [{ field: 'service', op: '=', value: initialDeepLink.service }],
      };
    }
    return base;
  });
  const [restored, setRestored] = useState(false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [items, setItems] = useState<TempoTraceSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [hasQueried, setHasQueried] = useState(false);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [detailTraceId, setDetailTraceId] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);

  const [start, setStart] = useState(() => initialDeepLink.start);
  const [end, setEnd] = useState(() => initialDeepLink.end);
  const [stopped, setStopped] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [completed, setCompleted] = useState<CompletedTraceRun | null>(null);
  const request = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);

  const closeDetail = useCallback(() => {
    detailRequest.current?.abort(); detailRequest.current = null;
    setDetailTraceId(''); setDetail(null); setDetailLoading(false); setDetailError(false);
  }, []);
  const clearResults = useCallback(() => {
    request.current?.abort(); request.current = null;
    setItems([]); setCompleted(null); setLoading(false); closeDetail();
  }, [closeDetail]);
  const clearWorkspace = useCallback(() => {
    clearResults(); setError(null); setHasQueried(false); setStopped(false); setRestored(false); setHistoryUnavailable(false);
  }, [clearResults]);
  const { epoch, snapshot, isCurrent } = useQueryWorkspaceIdentity(useCallback(() => {
    clearWorkspace(); setDatasources([]); setDatasourceId(undefined); setRecipe(initialQueryRecipe('tempo')); setForbidden(false);
  }, [clearWorkspace]));
  const denyWorkspace = useCallback(() => { clearWorkspace(); setForbidden(true); }, [clearWorkspace]);
  const chooseDatasource = (id: number) => {
    clearWorkspace(); setRecipe(initialQueryRecipe('tempo')); setDatasourceId(id); setForbidden(false);
  };
  const stopQuery = () => {
    request.current?.abort(); request.current = null; setLoading(false); setStopped(true);
  };
  useEffect(() => () => { request.current?.abort(); detailRequest.current?.abort(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const captured = snapshot();
    void (async () => {
      try {
        const response = await getDatasourceList(controller.signal);
        if (controller.signal.aborted || !isCurrent(captured)) return;
        const tempoSources = response.items.filter((item) => item.type === 'tempo');
        setDatasources(tempoSources);
        setDatasourceId(tempoSources.find((item) => item.isDefault)?.id ?? tempoSources[0]?.id);
      } catch (requestError) {
        if (!controller.signal.aborted && isCurrent(captured)) { setError(requestError); setForbidden(isForbiddenRequestError(requestError)); }
      }
    })();
    return () => controller.abort();
  }, [epoch, snapshot, isCurrent]);

  useEffect(() => {
    if (!datasourceId || typeof listTempoServices !== 'function') {
      queueMicrotask(() => setServices([]));
      return;
    }
    const controller = new AbortController();
    void listTempoServices(datasourceId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setServices(Array.isArray(res?.services) ? res.services : []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setServices([]);
      });
    return () => controller.abort();
  }, [datasourceId]);

  const executeQuery = useCallback(async () => {
    if (!datasourceId) {
      Message.warning(t('business.observability.traces.queryRequired')); return;
    }
    const bounds = queryTimeBounds(recipe.time);
    const last = new Date(bounds.end), first = new Date(bounds.start);
    if (!Number.isFinite(first.getTime()) || !Number.isFinite(last.getTime()) || last <= first || last.getTime() - first.getTime() > 86_400_000) {
      Message.warning(t('business.observability.logs.invalidRange')); return;
    }
    request.current?.abort(); closeDetail();
    const controller = new AbortController(); request.current = controller;
    const captured = snapshot();
    setLoading(true); setStopped(false); setError(null); setForbidden(false); setHasQueried(true);
    setRestored(false); setHistoryUnavailable(false);
    try {
      const safe = copyQueryRecipe(recipe, 'tempo');
      if (!safe) throw new Error('invalid-recipe');
      const response = await searchTraces(datasourceId, { recipe: safe }, controller.signal);
      if (request.current !== controller || controller.signal.aborted || !isCurrent(captured)) return;
      setItems((response.result.traces ?? []).slice(0, 100)); setHistoryUnavailable(response.historyUnavailable);
      setCompleted({ key: JSON.stringify([datasourceId, recipe, start, end]), datasourceId, start: first.toISOString(), end: last.toISOString() });
    } catch (requestError) {
      if (request.current !== controller || controller.signal.aborted || !isCurrent(captured)) return;
      setError(requestError); clearResults(); if (isForbiddenRequestError(requestError)) denyWorkspace();
    } finally {
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }, [datasourceId, recipe, start, end, t, closeDetail, clearResults, snapshot, isCurrent, denyWorkspace]);

  const applyRestoration = useCallback((value: QueryRestoration) => {
    if (!value.recipe) return;
    setDatasourceId(value.datasourceId); setRecipe(value.recipe); setRestored(true); setForbidden(false);
    if (value.time.mode === 'absolute') { setStart(value.time.start.slice(0, -1)); setEnd(value.time.end.slice(0, -1)); }
  }, []);

  const openDetail = useCallback(async (traceId: string) => {
    if (!datasourceId || forbidden || loading) return;
    detailRequest.current?.abort();
    const controller = new AbortController(); detailRequest.current = controller;
    const captured = snapshot();
    setDetailTraceId(traceId); setDetail(null); setDetailLoading(true); setDetailError(false);
    try {
      const response = await getTrace(datasourceId, traceId, controller.signal);
      if (detailRequest.current !== controller || controller.signal.aborted || !isCurrent(captured)) return;
      setDetail(response);
    } catch (requestError) {
      if (detailRequest.current !== controller || controller.signal.aborted || !isCurrent(captured)) return;
      if (isForbiddenRequestError(requestError)) {
        denyWorkspace(); setError(requestError);
      } else { setDetailError(true); }
    } finally {
      if (detailRequest.current === controller) { detailRequest.current = null; setDetailLoading(false); }
    }
  }, [datasourceId, forbidden, loading, denyWorkspace, snapshot, isCurrent]);

  const columns = useMemo<ColumnProps<TempoTraceSummary>[]>(
    () => [
      { title: t('business.observability.traces.field.traceId'), dataIndex: 'traceID', width: 260, ellipsis: true },
      { title: t('business.observability.traces.field.service'), dataIndex: 'rootServiceName', width: 180 },
      { title: t('business.observability.traces.field.operation'), dataIndex: 'rootTraceName', width: 220 },
      { title: t('business.observability.traces.field.start'), dataIndex: 'startTimeUnixNano', width: 190, render: (value?: string) => traceStartTime(value) },
      { title: t('business.observability.traces.field.duration'), width: 120, render: (_: unknown, row) => traceDuration(row) },
      {
        title: t('common.action'),
        width: 90,
        fixed: 'right',
        render: (_: unknown, row) => <Button type="text" icon={<IconEye />} disabled={loading || forbidden} onClick={() => void openDetail(row.traceID)}>{t('common.detail')}</Button>,
      },
    ],
    [openDetail, t, loading, forbidden],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.observability.traces.menu')}
          description={t('business.observability.traces.hero.title')}
          metrics={[
            { key: 'sources', label: t('business.observability.traces.hero.sources'), value: datasources.length },
            { key: 'results', label: t('business.observability.traces.hero.results'), value: items.length },
          ]}
        />
        <SearchToolbar
          keyword={traceIdLookup}
          keywordPlaceholder={t('business.observability.traces.traceIdPlaceholder')}
          onKeywordChange={(value) => setTraceIdLookup(value)}
          inlineFilters={
            <>
              <Select aria-label={t('business.observability.common.datasource')} value={datasourceId} placeholder={t('business.observability.common.datasource')} style={{ width: 220 }} onChange={chooseDatasource}>
                {datasources.map((item) => <Select.Option key={item.id} value={item.id}>{item.name}</Select.Option>)}
              </Select>
              <Select
                allowClear
                showSearch
                aria-label={t('business.observability.traces.field.service')}
                value={selectedService || undefined}
                placeholder={t('business.observability.traces.servicePlaceholder')}
                style={{ width: 200 }}
                onChange={(val) => {
                  const svc = String(val ?? '').trim();
                  setSelectedService(svc);
                  setRecipe((prev) => ({
                    ...prev,
                    rules: svc ? [{ field: 'service', op: '=', value: svc }] : [],
                  }));
                }}
              >
                {services.map((svc) => (
                  <Select.Option key={svc} value={svc}>{svc}</Select.Option>
                ))}
              </Select>
            </>
          }
          hasActiveFilters={Boolean(traceIdLookup || selectedService)}
          onClearAll={() => {
            setTraceIdLookup('');
            setSelectedService('');
            setRecipe((prev) => ({ ...prev, rules: [] }));
          }}
          extra={<Space wrap>
            <Button
              type="primary"
              icon={<IconSearch />}
              disabled={loading}
              onClick={() => {
                if (traceIdLookup.trim()) {
                  void openDetail(traceIdLookup.trim());
                } else {
                  void executeQuery();
                }
              }}
            >
              {t('common.search')}
            </Button>
            <Button disabled={!loading} onClick={stopQuery}>{t('business.observability.logs.stop')}</Button>
          </Space>}
        />
        <QueryWorkspaceHistory selectionKey={JSON.stringify([start, end])} sourceId={datasourceId} kind="tempo" sources={datasources} recipe={recipe} recipeOnly onRecipeChange={(value) => { clearWorkspace(); setRecipe(value ?? initialQueryRecipe('tempo')); }} onBeforeRestore={clearWorkspace} onRestore={applyRestoration} onDenied={denyWorkspace} epoch={epoch} forbidden={forbidden} />
        {restored && <Alert type="info" content={t('business.observability.workspace.restoredRun')} />}
        {historyUnavailable && <Alert type="warning" content={t('business.observability.workspace.historyUnavailable')} />}
        <div className="observability-log-range">
          <TimeRangeFilter
            value={{ startedAt: start.replace('T', ' '), endedAt: end.replace('T', ' ') }}
            presets={TRACE_TIME_PRESETS}
            onChange={({ startedAt, endedAt }) => {
              const sIso = new Date(startedAt).toISOString();
              const eIso = new Date(endedAt).toISOString();
              setStart(sIso.slice(0, 16));
              setEnd(eIso.slice(0, 16));
              setRecipe((prev) => ({ ...prev, time: { mode: 'absolute', start: sIso, end: eIso } }));
            }}
          />
          <details>
            <summary className="ops-text-caption">{t('business.observability.logs.startUTC')}</summary>
            <Space wrap size={8}>
              <label>{t('business.observability.logs.startUTC')}<Input type="datetime-local" step="0.001" value={start} onChange={(value) => { setStart(value); setRecipe({ ...recipe, time: { mode: 'absolute', start: utcInputTime(value), end: utcInputTime(end) } }); }} /></label>
              <label>{t('business.observability.logs.endUTC')}<Input type="datetime-local" step="0.001" value={end} onChange={(value) => { setEnd(value); setRecipe({ ...recipe, time: { mode: 'absolute', start: utcInputTime(start), end: utcInputTime(value) } }); }} /></label>
            </Space>
          </details>
          <span>{t('business.observability.traces.budget')}</span>
        </div>
        <TraceResultsCard
          completedRun={completed}
          activeInputKey={JSON.stringify([datasourceId, recipe, start, end])}
          tempoSources={datasources}
          traces={items}
          traceColumns={columns}
          isRunning={loading}
          isStopped={stopped}
          isForbidden={forbidden}
          queryError={error}
          didQuery={hasQueried}
          onRetrySearch={() => void executeQuery()}
        />
      </Space>
      <TraceDetailDrawer
        detailTraceId={detailTraceId}
        detailLoading={detailLoading}
        detailError={detailError}
        detail={detail}
        inRouter={inRouter}
        onClose={closeDetail}
        onRetry={(traceId) => void openDetail(traceId)}
      />
    </PageContainer>
  );
}
