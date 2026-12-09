import { Button, Tag } from '@arco-design/web-react';
import { IconArrowRight } from '@arco-design/web-react/icon';
import i18n from 'i18next';
import { apiRequest } from '@duanxldragon/pantheon-base-ui';
import type {
  DashboardOperationalItem,
  DashboardOperationalSnapshot,
  DashboardOperationalWidget,
  DashboardOperationalWidgetRenderContext,
  DashboardOperationalWidgetRenderer,
} from '../../../core/router/types';
import { formatDateTime, isValidDateValue } from '../../../core/format/dateTime';
import './ops-shared.css';

const MAX_ITEMS = 8;

export type OpsWidgetTone = 'danger' | 'warning' | 'info';

function resolveItemTagColor(value: string | number | undefined, tone: OpsWidgetTone): string {
  const text = String(value ?? '').toLowerCase();
  if (
    text.includes('fail') ||
    text.includes('error') ||
    text.includes('firing') ||
    text.includes('unreachable') ||
    text.includes('degraded') ||
    text.includes('unhealthy') ||
    text.includes('失败') ||
    text.includes('错误') ||
    text.includes('触发') ||
    text.includes('不可达') ||
    text.includes('异常')
  ) {
    return 'red';
  }
  if (
    text.includes('outofsync') ||
    text.includes('progressing') ||
    text.includes('pending') ||
    text.includes('paused') ||
    text.includes('降级') ||
    text.includes('进行') ||
    text.includes('待')
  ) {
    return 'orange';
  }
  if (
    text.includes('ready') ||
    text.includes('healthy') ||
    text.includes('synced') ||
    text.includes('success') ||
    text.includes('active') ||
    text.includes('健康') ||
    text.includes('就绪') ||
    text.includes('成功')
  ) {
    return 'green';
  }
  if (tone === 'danger') return 'red';
  if (tone === 'warning') return 'orange';
  return 'arcoblue';
}

function buildDrilldownPath(basePath: string, item: DashboardOperationalItem): string {
  if (!item.query || Object.keys(item.query).length === 0) {
    return basePath;
  }
  return `${basePath}?${new URLSearchParams(item.query).toString()}`;
}

export function createOpsWidgetRenderer(options: {
  basePath: string;
  tone?: OpsWidgetTone;
  countLabelKey: string;
  viewAllLabelKey?: string;
}): DashboardOperationalWidgetRenderer {
  const tone = options.tone ?? 'info';
  return function OpsWidgetBody({ snapshot, navigate }: Readonly<DashboardOperationalWidgetRenderContext>) {
    if (snapshot.items.length === 0) {
      return null;
    }
    const items = snapshot.items.slice(0, MAX_ITEMS);
    return (
      <div className="ops-home-widget">
        <div className="ops-home-widget__summary">
          <div className="ops-home-widget__kpi">
            <span className="ops-home-widget__kpi-value">{items.length}</span>
            <span className="ops-home-widget__kpi-label">{i18n.t(options.countLabelKey)}</span>
          </div>
          <Button
            type="text"
            size="mini"
            icon={<IconArrowRight />}
            onClick={() => navigate(options.basePath)}
          >
            {i18n.t(options.viewAllLabelKey ?? 'business.dashboard.ops.viewAll')}
          </Button>
        </div>
        <ul className="ops-home-widget__list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="ops-home-widget__row"
                onClick={() => navigate(buildDrilldownPath(options.basePath, item))}
              >
                <span className="ops-home-widget__row-main">
                  <span className="ops-home-widget__row-label">{item.label}</span>
                  {item.detail ? (
                    <span className="ops-home-widget__row-detail">{item.detail}</span>
                  ) : null}
                </span>
                {item.value !== undefined ? (
                  <Tag size="small" color={resolveItemTagColor(item.value, tone)}>
                    {String(item.value)}
                  </Tag>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  };
}

function buildOpsWidget(options: {
  key: string;
  domain: 'filedist' | 'cicd' | 'cmdb' | 'observability';
  slot: DashboardOperationalWidget['slot'];
  path: string;
  permission: string;
  tone: OpsWidgetTone;
  load: (request: { signal: AbortSignal; maxItems: number }) => Promise<DashboardOperationalSnapshot>;
}): DashboardOperationalWidget {
  const owner = `business/${options.domain}` as const;
  return {
    key: `business.${options.key}`,
    slot: options.slot,
    sourceDomain: owner,
    titleKey: `business.dashboard.${options.key}.title`,
    descriptionKey: `business.dashboard.${options.key}.description`,
    path: options.path,
    permission: options.permission,
    cleanupPolicy: 'remove_with_source_module',
    navigationSource: 'menu',
    registrationOwner: owner,
    metadata: {
      owner,
      cleanupPolicy: 'remove_with_source_module',
      freshness: { policy: 'snapshot', maxAgeMs: 180000, refreshIntervalMs: 60000 },
      queryBudget: { maxRequestsPerMinute: 1, maxItems: MAX_ITEMS, maxRenderItems: MAX_ITEMS },
      emptyStateKey: 'business.dashboard.empty',
      errorStateKey: 'business.dashboard.error',
      errorIsolation: 'widget',
    },
    dataSource: { timeoutMs: 5000, load: options.load },
    render: createOpsWidgetRenderer({
      basePath: options.path,
      tone: options.tone,
      countLabelKey: `business.dashboard.${options.key}.countLabel`,
    }),
  };
}

export const filedistDashboardWidgets: DashboardOperationalWidget[] = [
  buildOpsWidget({
    key: 'filedistFailed',
    domain: 'filedist',
    slot: 'attention-queue',
    path: '/business/filedist/tasks',
    permission: 'business:filedist:list',
    tone: 'danger',
    load: async ({ signal, maxItems }) => {
      signal.throwIfAborted();
      const limit = Number.isInteger(maxItems) && maxItems > 0 ? Math.min(MAX_ITEMS, maxItems) : MAX_ITEMS;
      const result = await apiRequest<{
        items?: Array<{
          id: number;
          name?: string;
          status?: string;
          failedCount?: number;
          totalTargets?: number;
          updatedAt?: string;
          createdAt?: string;
        }>;
      }>({
        url: '/business/filedist/tasks',
        method: 'GET',
        params: { status: 'failed', page: 1, pageSize: limit },
        signal,
        timeout: 5000,
        skipErrorMessage: true,
      });
      signal.throwIfAborted();
      const rows = Array.isArray(result?.items) ? result.items.slice(0, limit) : [];
      const items: DashboardOperationalItem[] = rows.map((row) => {
        const ts = row.updatedAt || row.createdAt;
        const detail = ts && isValidDateValue(ts)
          ? i18n.t('business.dashboard.observedAt', { time: formatDateTime(ts) })
          : i18n.t('business.dashboard.ops.failedTargets', {
              failed: row.failedCount ?? 0,
              total: row.totalTargets ?? 0,
            });
        return {
          id: String(row.id),
          label: (row.name || '').trim().slice(0, 160) || i18n.t('business.dashboard.record', { id: row.id }),
          value: i18n.t('business.dashboard.status.failed'),
          detail,
          query: { status: 'failed', keyword: (row.name || '').slice(0, 128) },
        };
      });
      return {
        updatedAt: new Date().toISOString(),
        timeRangeLabel: i18n.t('business.dashboard.recentSample', { count: limit }),
        items,
      };
    },
  }),
];

export const cicdDashboardWidgets: DashboardOperationalWidget[] = [
  buildOpsWidget({
    key: 'argocdAbnormal',
    domain: 'cicd',
    slot: 'attention-queue',
    path: '/business/cicd/argocd',
    permission: 'business:cicd:argocd:list',
    tone: 'warning',
    load: async ({ signal, maxItems }) => {
      signal.throwIfAborted();
      const limit = Number.isInteger(maxItems) && maxItems > 0 ? Math.min(MAX_ITEMS, maxItems) : MAX_ITEMS;
      const result = await apiRequest<{
        items?: Array<{
          id: number;
          name?: string;
          syncStatus?: string;
          healthStatus?: string;
          status?: string;
          destinationNamespace?: string;
          lastSyncedAt?: string;
        }>;
      }>({
        url: '/business/cicd/argocd/applications',
        method: 'GET',
        signal,
        timeout: 5000,
        skipErrorMessage: true,
      });
      signal.throwIfAborted();
      const all = Array.isArray(result?.items) ? result.items : [];
      const abnormal = all
        .filter((row) => {
          const sync = (row.syncStatus || row.status || '').toLowerCase();
          const health = (row.healthStatus || '').toLowerCase();
          return (
            sync === 'outofsync' ||
            sync === 'error' ||
            health === 'degraded' ||
            health === 'missing'
          );
        })
        .slice(0, limit);
      const items: DashboardOperationalItem[] = abnormal.map((row) => ({
        id: String(row.id),
        label: (row.name || '').trim().slice(0, 160) || i18n.t('business.dashboard.record', { id: row.id }),
        value: `${row.syncStatus || row.status || 'Unknown'} / ${row.healthStatus || 'Unknown'}`,
        detail: row.destinationNamespace
          ? i18n.t('business.dashboard.ops.argocdNamespace', { namespace: row.destinationNamespace })
          : i18n.t('business.dashboard.observationUnavailable'),
        query: { keyword: (row.name || '').slice(0, 128) },
      }));
      return {
        updatedAt: new Date().toISOString(),
        timeRangeLabel: i18n.t('business.dashboard.recentSample', { count: limit }),
        items,
      };
    },
  }),
];

export const cmdbDashboardWidgets: DashboardOperationalWidget[] = [
  buildOpsWidget({
    key: 'cmdbHosts',
    domain: 'cmdb',
    slot: 'status-summary',
    path: '/business/cmdb/host',
    permission: 'business:cmdb:host:view',
    tone: 'info',
    load: async ({ signal, maxItems }) => {
      signal.throwIfAborted();
      const limit = Number.isInteger(maxItems) && maxItems > 0 ? Math.min(MAX_ITEMS, maxItems) : MAX_ITEMS;
      const result = await apiRequest<{
        items?: Array<{
          id: number;
          hostname?: string;
          ip?: string;
          status?: string;
          updatedAt?: string;
        }>;
      }>({
        url: '/business/cmdb/hosts',
        method: 'GET',
        params: { page: 1, pageSize: limit },
        signal,
        timeout: 5000,
        skipErrorMessage: true,
      });
      signal.throwIfAborted();
      const rows = Array.isArray(result?.items) ? result.items.slice(0, limit) : [];
      const items: DashboardOperationalItem[] = rows.map((row) => ({
        id: String(row.id),
        label: (row.hostname || '').trim().slice(0, 160) || i18n.t('business.dashboard.record', { id: row.id }),
        value: row.status || i18n.t('business.dashboard.status.unknown'),
        detail: row.ip ? row.ip.slice(0, 64) : i18n.t('business.dashboard.observationUnavailable'),
        query: { keyword: (row.hostname || row.ip || '').slice(0, 128) },
      }));
      return {
        updatedAt: new Date().toISOString(),
        timeRangeLabel: i18n.t('business.dashboard.recentSample', { count: limit }),
        items,
      };
    },
  }),
];

export const firingAlertsDashboardWidget: DashboardOperationalWidget = buildOpsWidget({
  key: 'firingAlerts',
  domain: 'observability',
  slot: 'attention-queue',
  path: '/business/observability/alerts',
  permission: 'business:observability:alert_rule:view',
  tone: 'danger',
  load: async ({ signal, maxItems }) => {
    signal.throwIfAborted();
    const limit = Number.isInteger(maxItems) && maxItems > 0 ? Math.min(MAX_ITEMS, maxItems) : MAX_ITEMS;
    const result = await apiRequest<{
      items?: Array<{
        id: number;
        ruleName?: string;
        severity?: string;
        status?: string;
        firedAt?: string;
      }>;
    }>({
      url: '/business/observability/alert-events',
      method: 'GET',
      params: { status: 'firing', page: 1, pageSize: limit },
      signal,
      timeout: 5000,
      skipErrorMessage: true,
    });
    signal.throwIfAborted();
    const rows = Array.isArray(result?.items) ? result.items.slice(0, limit) : [];
    const items: DashboardOperationalItem[] = rows.map((row) => ({
      id: String(row.id),
      label: (row.ruleName || '').trim().slice(0, 160) || i18n.t('business.dashboard.record', { id: row.id }),
      value: i18n.t('business.dashboard.status.firing'),
      detail: row.firedAt && isValidDateValue(row.firedAt)
        ? i18n.t('business.dashboard.observedAt', { time: formatDateTime(row.firedAt) })
        : i18n.t('business.dashboard.observationUnavailable'),
      query: { tab: 'events', status: 'firing' },
    }));
    return {
      updatedAt: new Date().toISOString(),
      timeRangeLabel: i18n.t('business.dashboard.recentSample', { count: limit }),
      items,
    };
  },
});
