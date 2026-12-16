import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Message, Select, Space, Tag } from '@arco-design/web-react';
import { IconSearch } from '@arco-design/web-react/icon';
import type { ColumnProps } from '@arco-design/web-react/es/Table/interface';
import type { EChartsOption } from 'echarts';
import {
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
import { isForbiddenRequestError } from '../../../api/request';
import './log-explorer.css';
import '../shared/ops-shared.css';
import LogResultPanels from './LogResultPanels';
import { readLokiRows, summarizeLogRows, type LogRow } from './logResults';
import { getDatasourceList, queryLogs, type DatasourceRow, type QueryRecipe, type QueryTime, type RunQueryRequest } from './api';
import QueryWorkspaceHistory, { type QueryRestoration } from './QueryWorkspaceHistory';
import { copyQueryRecipe, queryTimeBounds, utcInputTime, useQueryWorkspaceIdentity } from './queryWorkspaceState';
import { parseLogsDeepLink } from './observabilityDeepLink';
import BusinessForbiddenNotice from '../shared/BusinessForbiddenNotice';
import '../../../assets/list-page.css';

interface FollowIntent { datasourceId: number; query: string; limit: number; recipe: QueryRecipe | null }

const LOG_TIME_PRESETS: readonly TimeRangePreset[] = [
  { labelKey: 'business.observability.chart.preset15m', minutes: 15 },
  { labelKey: 'business.observability.chart.preset1h', hours: 1 },
  { labelKey: 'business.observability.chart.preset6h', hours: 6 },
  { labelKey: 'business.observability.chart.preset24h', hours: 24 },
];

function detectRowLogLevel(row: LogRow): 'error' | 'warn' | 'info' | 'debug' {
  const fromLabel = (row.labels.level || row.labels.severity || '').toLowerCase();
  if (fromLabel.includes('err') || fromLabel.includes('fatal') || fromLabel.includes('crit')) return 'error';
  if (fromLabel.includes('warn')) return 'warn';
  if (fromLabel.includes('debug') || fromLabel.includes('trace')) return 'debug';
  if (fromLabel.includes('info')) return 'info';
  const msg = row.message.slice(0, 120).toLowerCase();
  if (msg.includes('error') || msg.includes('fatal') || msg.includes('exception')) return 'error';
  if (msg.includes('warn')) return 'warn';
  if (msg.includes('debug')) return 'debug';
  return 'info';
}

function logLevelTone(level: 'error' | 'warn' | 'info' | 'debug'): 'error' | 'warning' | 'info' | 'neutral' {
  if (level === 'error') return 'error';
  if (level === 'warn') return 'warning';
  if (level === 'debug') return 'neutral';
  return 'info';
}

function appendLabelFilterToLogQL(currentQuery: string, key: string, value: string): string {
  const escaped = value.replaceAll('\\', '\\\\').replaceAll('"', String.raw`\"`);
  const matcher = `${key}="${escaped}"`;
  const trimmed = currentQuery.trim();
  if (!trimmed) {
    return `{${matcher}}`;
  }
  const closeBrace = trimmed.indexOf('}');
  if (trimmed.startsWith('{') && closeBrace > 0) {
    const inner = trimmed.slice(1, closeBrace).trim();
    if (inner.includes(matcher)) return trimmed;
    const prefix = inner ? `{${inner}, ${matcher}}` : `{${matcher}}`;
    return `${prefix}${trimmed.slice(closeBrace + 1)}`;
  }
  return `{${matcher}} |= "${escaped}"`;
}

function formatJsonPreview(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return null;
  }
}

function formatTimestamp(value: string) {
  const milliseconds = value.length > 13 ? Number(value.slice(0, 13)) : Number(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toLocaleString() : value;
}

function readLogsDeepLink() {
  if (typeof window === 'undefined') {
    return parseLogsDeepLink('');
  }
  return parseLogsDeepLink(window.location.search);
}

interface CompletedLogRun {
  key: string;
  datasourceId: number;
  start: string;
  end: string;
  limit: number;
  warningCount: number;
  omittedRows: number;
  atLimit: boolean;
  follow: boolean;
}

function hasValidLogTarget(
  source: number | undefined,
  intentRecipe: QueryRecipe | null,
  expression: string,
): source is number {
  return Boolean(source && (intentRecipe || expression));
}

function resolveLogQueryBounds(options: {
  follow: boolean;
  intentRecipe: QueryRecipe | null;
  restoredRawTime: QueryTime | null;
  start: string;
  end: string;
}): { start: string; end: string } {
  if (options.follow) return queryTimeBounds({ mode: 'relative', duration: '15m' });
  if (options.intentRecipe) return queryTimeBounds(options.intentRecipe.time);
  if (options.restoredRawTime) return queryTimeBounds(options.restoredRawTime);
  return { start: utcInputTime(options.start), end: utcInputTime(options.end) };
}

function parseValidLogWindow(bounds: { start: string; end: string }): { firstIso: string; lastIso: string } | null {
  const first = new Date(bounds.start);
  const last = new Date(bounds.end);
  if (!Number.isFinite(first.getTime()) || !Number.isFinite(last.getTime())) return null;
  if (last <= first || last.getTime() - first.getTime() > 86_400_000) return null;
  return { firstIso: first.toISOString(), lastIso: last.toISOString() };
}

function applyFollowHistoryMode(
  body: RunQueryRequest,
  follow: boolean,
  historyId?: number,
): RunQueryRequest {
  if (!follow) return body;
  body.historyMode = 'coalesced';
  if (historyId) body.historyId = historyId;
  return body;
}

function buildLogRunRequestBody(options: {
  intentRecipe: QueryRecipe | null;
  expression: string;
  follow: boolean;
  restoredRawTime: QueryTime | null;
  firstIso: string;
  lastIso: string;
  rowLimit: number;
  historyId?: number;
}): RunQueryRequest {
  const { intentRecipe, expression, follow, restoredRawTime, firstIso, lastIso, rowLimit, historyId } = options;
  if (intentRecipe) {
    const recipePayload: QueryRecipe = follow
      ? { ...intentRecipe, time: { mode: 'relative', duration: '15m' }, limit: rowLimit }
      : { ...intentRecipe };
    if (!copyQueryRecipe(recipePayload, 'loki')) {
      throw new Error('invalid-recipe');
    }
    return applyFollowHistoryMode({ recipe: recipePayload }, follow, historyId);
  }
  const rawTime: QueryTime = follow
    ? { mode: 'relative', duration: '15m' }
    : (restoredRawTime ?? { mode: 'absolute', start: firstIso, end: lastIso });
  return applyFollowHistoryMode(
    { rawQuery: expression, time: rawTime, limit: rowLimit, resultMode: 'table' },
    follow,
    historyId,
  );
}

function resolveFollowHistoryId(
  follow: boolean,
  historyUnavailable: boolean,
  historyId: number | undefined,
  previousId: number | undefined,
): number | undefined {
  if (!follow || historyUnavailable) return previousId;
  if (!historyId || !Number.isSafeInteger(historyId) || historyId < 1) {
    throw new Error('invalid-history');
  }
  return historyId;
}

function buildLogCompletionKey(params: {
  source: number | undefined;
  expression: string;
  intentRecipe: QueryRecipe | null;
  follow: boolean;
  start: string;
  end: string;
  rowLimit: number;
}): string {
  const effectiveStart = params.follow ? 'follow' : params.start;
  const effectiveEnd = params.follow ? 'follow' : params.end;
  return JSON.stringify([
    params.source,
    params.expression,
    params.intentRecipe,
    effectiveStart,
    effectiveEnd,
    params.rowLimit,
  ]);
}

function CompletedLogNotices({
  completed,
  currentInputKey,
  datasources,
  loading,
}: Readonly<{
  completed: CompletedLogRun;
  currentInputKey: string;
  datasources: DatasourceRow[];
  loading: boolean;
}>) {
  const { t } = useTranslation();
  const datasourceName =
    datasources.find((source) => source.id === completed.datasourceId)?.name ?? completed.datasourceId;
  return (
    <>
      <div className="observability-log-results__note">
        {t('business.observability.logs.resultContext', {
          datasource: datasourceName,
          start: completed.start,
          end: completed.end,
          limit: completed.limit,
        })}
      </div>
      {completed.follow && (
        <Status
          status="neutral"
          label={t('business.observability.logs.followSnapshot')}
          variant="tag"
          size="small"
          showDot={false}
        />
      )}
      {completed.key !== currentInputKey && (
        <Alert type="warning" content={t('business.observability.logs.inputsChanged')} />
      )}
      {loading && (
        <Status status="running" label={t('business.observability.logs.previousWhileRunning')} size="small" />
      )}
      {completed.warningCount > 0 && (
        <Alert
          type="warning"
          content={t('business.observability.logs.providerWarnings', { count: completed.warningCount })}
        />
      )}
      {completed.omittedRows > 0 && (
        <Alert
          type="warning"
          content={t('business.observability.logs.rowsOmitted', { count: completed.omittedRows })}
        />
      )}
      {completed.atLimit && completed.omittedRows === 0 && (
        <Status
          status="warning"
          label={t('business.observability.logs.rowLimitReached')}
          variant="tag"
          size="small"
          showDot={false}
        />
      )}
    </>
  );
}

interface LogResultsCardProps {
  completed: CompletedLogRun | null;
  currentInputKey: string;
  datasources: DatasourceRow[];
  items: LogRow[];
  columns: ColumnProps<LogRow>[];
  loading: boolean;
  stopped: boolean;
  forbidden: boolean;
  error: unknown;
  hasQueried: boolean;
  onRetry: () => void;
}

function renderLogTableBody(
  props: Pick<
    LogResultsCardProps,
    'loading' | 'error' | 'forbidden' | 'datasources' | 'hasQueried' | 'stopped' | 'items' | 'columns' | 'onRetry'
  >,
  t: ReturnType<typeof useTranslation>['t'],
) {
  const { loading, error, forbidden, datasources, hasQueried, stopped, items, columns, onRetry } = props;
  if (error) {
    return !forbidden && items.length === 0 ? <PageError onRetry={onRetry} /> : null;
  }
  if (items.length > 0) {
    return (
      <LogResultPanels
        rows={items}
        logs={
          <AppTable
            rowKey="id"
            columns={columns}
            data={items}
            pagination={buildStandardPagination(t, { pageSize: 50, total: items.length })}
            scroll={{ x: 'max-content' }}
          />
        }
      />
    );
  }
  if (loading) return <PageLoading />;
  if (datasources.length === 0) {
    return <PageEmpty description={t('business.observability.logs.noDatasource')} />;
  }
  if (hasQueried && !stopped) {
    return <PageEmpty description={t('business.observability.logs.empty')} />;
  }
  return null;
}

function LogResultsCard({
  completed,
  currentInputKey,
  datasources,
  items,
  columns,
  loading,
  stopped,
  forbidden,
  error,
  hasQueried,
  onRetry,
}: Readonly<LogResultsCardProps>) {
  const { t } = useTranslation();
  return (
    <Card className="page-panel system-list__table-card">
      {loading ? (
        <Status status="running" label={t('business.observability.logs.running')} size="small" />
      ) : null}
      {completed ? (
        <CompletedLogNotices
          completed={completed}
          currentInputKey={currentInputKey}
          datasources={datasources}
          loading={loading}
        />
      ) : null}
      {stopped ? (
        <Status status="neutral" label={t('business.observability.logs.stopped')} size="small" />
      ) : null}
      {forbidden ? <BusinessForbiddenNotice description={t('business.observability.logs.forbidden')} /> : null}
      {renderLogTableBody(
        { loading, error, forbidden, datasources, hasQueried, stopped, items, columns, onRetry },
        t,
      )}
    </Card>
  );
}

export default function LogExplorer() {
  const { t } = useTranslation();
  const [initialDeepLink] = useState(() => readLogsDeepLink());
  const [datasources, setDatasources] = useState<DatasourceRow[]>([]);
  const [datasourceId, setDatasourceId] = useState<number>();
  const [query, setQuery] = useState(() => initialDeepLink.query);
  const [recipe, setRecipe] = useState<QueryRecipe | null>(null);
  const [restoredRawTime, setRestoredRawTime] = useState<QueryTime | null>(null);
  const [restored, setRestored] = useState(false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [items, setItems] = useState<LogRow[]>([]);
  const [completed, setCompleted] = useState<CompletedLogRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [hasQueried, setHasQueried] = useState(false);
  const [start, setStart] = useState(() => initialDeepLink.start);
  const [end, setEnd] = useState(() => initialDeepLink.end);
  const [limit, setLimit] = useState(500);
  const [stopped, setStopped] = useState(false);
  const [followIntent, setFollowIntent] = useState<FollowIntent | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const request = useRef<AbortController | null>(null);
  const followHistory = useRef<number | undefined>(undefined);
  const clearWorkspace = useCallback(() => {
    request.current?.abort(); request.current = null; followHistory.current = undefined;
    setFollowIntent(null); setItems([]); setCompleted(null); setLoading(false); setError(null);
    setHasQueried(false); setStopped(false); setRestored(false); setHistoryUnavailable(false);
  }, []);
  const { epoch, snapshot, isCurrent } = useQueryWorkspaceIdentity(useCallback(() => {
    clearWorkspace(); setDatasources([]); setDatasourceId(undefined); setQuery(''); setRecipe(null); setRestoredRawTime(null); setForbidden(false);
  }, [clearWorkspace]));
  const denyWorkspace = useCallback(() => { clearWorkspace(); setForbidden(true); }, [clearWorkspace]);
  useEffect(() => () => { request.current?.abort(); }, []);
  const stopQuery = useCallback(() => {
    followHistory.current = undefined;
    setFollowIntent(null);
    request.current?.abort(); request.current = null;
    setLoading(false); setStopped(true);
  }, []);
  const stopFollowing = useCallback(() => {
    if (followIntent) stopQuery();
  }, [followIntent, stopQuery]);
  const chooseDatasource = (id: number) => {
    followHistory.current = undefined; setRecipe(null); setRestoredRawTime(null); setRestored(false); setHistoryUnavailable(false);
    setFollowIntent(null);
    request.current?.abort(); request.current = null;
    setDatasourceId(id); setLoading(false); setItems([]); setCompleted(null); setError(null);
    setStopped(false); setForbidden(false); setHasQueried(false);
  };

  useEffect(() => {
    const controller = new AbortController();
    const captured = snapshot();
    void (async () => {
      try {
        const response = await getDatasourceList(controller.signal);
        if (controller.signal.aborted || !isCurrent(captured)) return;
        const lokiSources = response.items.filter((item) => item.type === 'loki');
        setDatasources(lokiSources);
        setDatasourceId(lokiSources.find((item) => item.isDefault)?.id ?? lokiSources[0]?.id);
      } catch (requestError) {
        if (!controller.signal.aborted && isCurrent(captured)) { setError(requestError); setForbidden(isForbiddenRequestError(requestError)); }
      }
    })();
    return () => controller.abort();
  }, [epoch, snapshot, isCurrent]);

  const executeQuery = useCallback(async (follow?: FollowIntent) => {
    const isFollow = Boolean(follow);
    const source = follow?.datasourceId ?? datasourceId;
    const expression = follow?.query ?? query.trim();
    const intentRecipe = follow ? follow.recipe : recipe;
    const rowLimit = follow?.limit ?? intentRecipe?.limit ?? limit;
    if (!hasValidLogTarget(source, intentRecipe, expression)) {
      Message.warning(t('business.observability.logs.queryRequired'));
      return false;
    }
    const windowBounds = parseValidLogWindow(
      resolveLogQueryBounds({ follow: isFollow, intentRecipe, restoredRawTime, start, end }),
    );
    if (!windowBounds) {
      Message.warning(t('business.observability.logs.invalidRange'));
      return false;
    }
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    const captured = snapshot();
    const isStale = () => request.current !== controller || controller.signal.aborted || !isCurrent(captured);
    setLoading(true); setStopped(false); setForbidden(false);
    setError(null); setHasQueried(true); setRestored(false); setHistoryUnavailable(false);
    try {
      const body = buildLogRunRequestBody({
        intentRecipe,
        expression,
        follow: isFollow,
        restoredRawTime,
        firstIso: windowBounds.firstIso,
        lastIso: windowBounds.lastIso,
        rowLimit,
        historyId: followHistory.current,
      });
      const response = await queryLogs(source, body, controller.signal);
      if (isStale()) return false;
      const result = readLokiRows(response.result, rowLimit);
      setHistoryUnavailable(response.historyUnavailable);
      followHistory.current = resolveFollowHistoryId(
        isFollow,
        response.historyUnavailable,
        response.historyId,
        followHistory.current,
      );
      setItems(result.rows);
      setCompleted({
        key: buildLogCompletionKey({ source, expression, intentRecipe, follow: isFollow, start, end, rowLimit }),
        datasourceId: source,
        start: windowBounds.firstIso,
        end: windowBounds.lastIso,
        limit: rowLimit,
        warningCount: result.warningCount,
        omittedRows: result.omittedRows,
        atLimit: result.atLimit,
        follow: isFollow,
      });
      return true;
    } catch (requestError) {
      if (isStale()) return false;
      setError(requestError);
      setItems([]); setCompleted(null);
      if (isForbiddenRequestError(requestError)) denyWorkspace();
      return false;
    } finally {
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }, [datasourceId, query, start, end, limit, recipe, restoredRawTime, t, snapshot, isCurrent, denyWorkspace]);

  const applyRestoration = useCallback((value: QueryRestoration) => {
    setDatasourceId(value.datasourceId); setRecipe(value.recipe); setQuery(''); setLimit(value.limit); setRestoredRawTime(value.recipe ? null : value.time);
    if (value.time.mode === 'absolute') { setStart(value.time.start.slice(0, -1)); setEnd(value.time.end.slice(0, -1)); }
    else { const last = new Date(); const minutes = { '5m': 5, '15m': 15, '1h': 60, '6h': 360, '24h': 1440 }[value.time.duration]; setStart(new Date(last.getTime() - minutes * 60000).toISOString().slice(0, 16)); setEnd(last.toISOString().slice(0, 16)); }
    setRestored(true); setForbidden(false);
  }, []);

  const executeRef = useRef(executeQuery);
  useEffect(() => { executeRef.current = executeQuery; }, [executeQuery]);

  useEffect(() => {
    if (!followIntent) return;
    let active = true;
    let timer: number | undefined;
    let ownedRequest: AbortController | null = null;
    const clearTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };
    const poll = async () => {
      if (!active || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }
      const pending = executeRef.current(followIntent);
      ownedRequest = request.current;
      const success = await pending;
      if (!active) return;
      if (!success) {
        setFollowIntent(null);
        return;
      }
      if (typeof document === 'undefined' || !document.hidden) {
        timer = window.setTimeout(() => {
          void poll();
        }, 5000);
      }
    };
    const handleVisibility = () => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.hidden) {
        clearTimer();
      } else {
        clearTimer();
        void poll();
      }
    };
    void poll();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    return () => {
      active = false;
      clearTimer();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (ownedRequest && request.current === ownedRequest) ownedRequest.abort();
    };
  }, [followIntent]);

  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(() => new Set());
  const toggleRowExpand = useCallback((id: string) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleLabelClick = useCallback((key: string, value: string) => {
    stopFollowing();
    setRecipe(null);
    setQuery((prev) => appendLabelFilterToLogQL(prev, key, value));
    setRestored(false);
  }, [stopFollowing]);

  const histogramOption = useMemo<EChartsOption>(() => {
    const summary = summarizeLogRows(items);
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 16, top: 16, bottom: 28 },
      xAxis: { type: 'category', data: summary.trend.map((b) => b.time.slice(11, 19) || b.time) },
      yAxis: { type: 'value', minInterval: 1 },
      series: [
        {
          name: t('business.observability.logs.returnedCount'),
          type: 'bar',
          data: summary.trend.map((b) => b.count),
        },
      ],
    };
  }, [items, t]);

  const columns = useMemo<ColumnProps<LogRow>[]>(
    () => [
      { title: t('business.observability.logs.field.time'), dataIndex: 'timestamp', width: 190, render: (value: string) => formatTimestamp(value) },
      {
        title: t('business.observability.logs.field.level'),
        dataIndex: 'level',
        width: 90,
        render: (_: unknown, row) => {
          const level = detectRowLogLevel(row);
          return <Status status={logLevelTone(level)} label={level.toUpperCase()} size="small" />;
        },
      },
      {
        title: t('business.observability.logs.field.labels'),
        dataIndex: 'labels',
        width: 300,
        render: (_: unknown, row) => {
          const labels = Object.entries(row.labels);
          const previews = labels.slice(0, 6).map(([key, value]) => ({ key, value, text: `${key.slice(0, 80)}=${value.slice(0, 80)}` }));
          return <div className="observability-log-labels">
            <Space size={4} wrap>
              {previews.map(({ key, value, text }) => (
                <Tag
                  key={key}
                  className="ops-clickable"
                  onClick={() => handleLabelClick(key, value)}
                >
                  <span className="observability-log-labels__value">{text.length > 80 ? `${text.slice(0, 80)}…` : text}</span>
                </Tag>
              ))}
            </Space>
            {labels.length > 6 && <div className="observability-log-labels__note">{t('business.observability.logs.labelsOmitted', { count: labels.length - 6 })}</div>}
            {previews.some(({ text }) => text.length > 80) && <div className="observability-log-labels__note">{t('business.observability.logs.labelsShortened')}</div>}
          </div>;
        },
      },
      {
        title: t('business.observability.logs.field.message'),
        dataIndex: 'message',
        render: (_: unknown, row) => {
          const level = detectRowLogLevel(row);
          const isExpanded = expandedRowIds.has(row.id);
          const formattedJson = isExpanded ? formatJsonPreview(row.message) : null;
          return (
            <div className={`ops-log-row ops-log-row--${level}`}>
              <div className="ops-flex-between">
                <span className="ops-break-word">{row.message}</span>
                <Button type="text" size="mini" onClick={() => toggleRowExpand(row.id)}>
                  {isExpanded ? t('business.observability.logs.collapseJson') : t('business.observability.logs.expandJson')}
                </Button>
              </div>
              {isExpanded ? (
                <pre className="ops-log-row-detail">
                  {formattedJson ?? JSON.stringify({ timestamp: row.timestamp, labels: row.labels, message: row.message }, null, 2)}
                </pre>
              ) : null}
            </div>
          );
        },
      },
    ],
    [expandedRowIds, handleLabelClick, t, toggleRowExpand],
  );

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.observability.logs.menu')}
          description={t('business.observability.logs.hero.title')}
          metrics={[
            { key: 'sources', label: t('business.observability.logs.hero.sources'), value: datasources.length },
            { key: 'results', label: t('business.observability.logs.hero.results'), value: items.length },
          ]}
        />
        <SearchToolbar
          keyword={recipe ? undefined : query}
          keywordPlaceholder={t('business.observability.logs.queryPlaceholder')}
          onKeywordChange={recipe ? undefined : (value) => { stopFollowing(); setQuery(value); setRestored(false); }}
          inlineFilters={
            <Select
              aria-label={t('business.observability.common.datasource')}
              value={datasourceId}
              placeholder={t('business.observability.common.datasource')}
              className="ops-select-md"
              onChange={chooseDatasource}
            >
              {datasources.map((item) => <Select.Option key={item.id} value={item.id}>{item.name}</Select.Option>)}
            </Select>
          }
          hasActiveFilters={Boolean(query)}
          onClearAll={() => { stopFollowing(); setQuery(''); }}
          extra={<Space wrap>
            <Button type="primary" icon={<IconSearch />} disabled={loading} onClick={() => { stopQuery(); void executeQuery(); }}>{t('common.search')}</Button>
            <Button disabled={loading || Boolean(followIntent) || !datasourceId || (!recipe && !query.trim())} onClick={() => { if (datasourceId && (recipe || query.trim())) { followHistory.current = undefined; setFollowIntent({ datasourceId, query: query.trim(), limit, recipe }); } }}>{t('business.observability.logs.follow')}</Button>
            <Button disabled={!loading && !followIntent} onClick={stopQuery}>{t('business.observability.logs.stop')}</Button>
          </Space>}
        />
        <QueryWorkspaceHistory selectionKey={JSON.stringify([query, start, end, limit])} sourceId={datasourceId} kind="loki" sources={datasources} recipe={recipe} onRecipeChange={(value) => { clearWorkspace(); setRecipe(value); setQuery(''); setRestoredRawTime(null); if (value) setLimit(value.limit); }} onBeforeRestore={clearWorkspace} onRestore={applyRestoration} onDenied={denyWorkspace} epoch={epoch} forbidden={forbidden} />
        {restored && <Alert type="info" content={t('business.observability.workspace.restoredRun')} />}
        {historyUnavailable && <Alert type="warning" content={t('business.observability.workspace.historyUnavailable')} />}
        <div className="observability-log-range">
          {!recipe && (
            <TimeRangeFilter
              value={{ startedAt: start.replace('T', ' '), endedAt: end.replace('T', ' ') }}
              presets={LOG_TIME_PRESETS}
              onChange={({ startedAt, endedAt }) => {
                stopFollowing();
                setStart(new Date(startedAt).toISOString().slice(0, 16));
                setEnd(new Date(endedAt).toISOString().slice(0, 16));
                setRestoredRawTime(null);
              }}
            />
          )}
          <label>{t('business.observability.logs.limit')}<Select aria-label={t('business.observability.logs.limit')} value={limit} onChange={(value) => { stopFollowing(); setLimit(value); if (recipe) { clearWorkspace(); setRecipe({ ...recipe, limit: value }); } }}
            options={[...new Set([100, 500, 1000, limit])].sort((a, b) => a - b).map((value) => ({ value, label: String(value) }))} /></label>
          <span>{t('business.observability.logs.budget')}</span>
        </div>
        {!error && items.length > 0 ? (
          <Card className="page-panel" title={t('business.observability.logs.histogramTitle')}>
            <ChartBox
              option={histogramOption}
              height={160}
              empty={items.length === 0}
              ariaLabel={t('business.observability.logs.histogramTitle')}
            />
          </Card>
        ) : null}
        {followIntent && <Alert type="info" content={t('business.observability.logs.following')} />}
        <LogResultsCard
          completed={completed}
          currentInputKey={buildLogCompletionKey({
            source: datasourceId,
            expression: query.trim(),
            intentRecipe: recipe,
            follow: Boolean(followIntent),
            start,
            end,
            rowLimit: limit,
          })}
          datasources={datasources}
          items={items}
          columns={columns}
          loading={loading}
          stopped={stopped}
          forbidden={forbidden}
          error={error}
          hasQueried={hasQueried}
          onRetry={() => void executeQuery()}
        />
      </Space>
    </PageContainer>
  );
}
