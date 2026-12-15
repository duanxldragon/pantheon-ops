import type React from 'react';
import type { LazyExoticComponent, ComponentType } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import type { RegisteredComponentKey } from './componentRegistry';
import type { MenuIconKey } from '../menu/icon';
import type { PlanFeatureKey } from '../entitlements/plans';
import type { TFunction } from 'i18next';

/** 消费方业务组件覆盖注册表：字符串 key 映射到懒加载组件。 */
export type ComponentRegistryMap = Record<string, LazyExoticComponent<ComponentType>>;

export type ModuleScope = 'platform' | 'system' | 'business' | 'lowcode';

export type DashboardWidgetSourceDomain =
  | 'platform'
  | 'system/auth'
  | 'system/iam'
  | 'system/org'
  | 'system/config'
  | 'system/lowcode'
  | 'system/audit'
  | `business/${string}`;

export type DashboardWidgetCleanupPolicy =
  'platform_owned' | 'hide_when_forbidden' | 'remove_with_source_module';

export type DashboardWidgetSlot =
  | 'quick-action'
  | 'domain-overview'
  | 'status-summary'
  | 'attention-queue'
  | 'trend-snapshot'
  | 'recent-activity';
export type DashboardWidgetNavigationSource = 'menu' | 'direct';
export type DashboardWidgetFreshnessPolicy = 'static' | 'snapshot' | 'near_realtime';

export interface DashboardWidgetQueryBudget {
  maxRequestsPerMinute: number;
  maxItems: number;
  maxRenderItems?: number;
}

export interface DashboardWidgetFreshness {
  policy: DashboardWidgetFreshnessPolicy;
  maxAgeMs?: number;
  refreshIntervalMs?: number;
  timeRangeKey?: string;
}

export interface DashboardWidgetOperationalMetadata {
  owner: string;
  cleanupPolicy: DashboardWidgetCleanupPolicy;
  freshness: DashboardWidgetFreshness;
  queryBudget: DashboardWidgetQueryBudget;
  emptyStateKey: string;
  errorStateKey: string;
  errorIsolation: 'widget';
}

export interface DashboardSummarySnapshot {
  totalUsers?: number;
  totalRoles?: number;
  totalDepts?: number;
  totalPosts?: number;
  totalDictTypes?: number;
  totalSettings?: number;
  totalI18nEntries?: number;
  activeModuleCount?: number;
  pendingSecurityEventCount?: number;
  totalSecurityEventCount?: number;
  todayOperationCount?: number;
  loginFailureCount?: number;
}

/** Safe, bounded provider DTO; credentials and raw query/config data stay in the provider. */
export interface DashboardOperationalItem {
  id: string;
  label: string;
  value?: string | number;
  detail?: string;
  query?: Record<string, string>;
}
export interface DashboardOperationalSnapshot {
  updatedAt: string;
  timeRangeLabel?: string;
  partial?: boolean;
  items: DashboardOperationalItem[];
}
export interface DashboardOperationalDataSource {
  timeoutMs: number;
  load: (request: { signal: AbortSignal; maxItems: number }) => Promise<DashboardOperationalSnapshot>;
}

interface DashboardWidgetBase {
  key: string;
  slot: DashboardWidgetSlot;
  sourceDomain: DashboardWidgetSourceDomain;
  titleKey: string;
  descriptionKey: string;
  path: string;
  permission?: string;
  /** Minimum tenant plan that exposes this widget. Omit for every plan. */
  feature?: PlanFeatureKey;
  cleanupPolicy: DashboardWidgetCleanupPolicy;
  navigationSource?: DashboardWidgetNavigationSource;
  registrationOwner?: string;
  metadata?: DashboardWidgetOperationalMetadata;
}

export interface DashboardQuickActionWidget extends DashboardWidgetBase {
  slot: 'quick-action';
  icon: string;
}

export interface DashboardDomainOverviewWidget extends DashboardWidgetBase {
  slot: 'domain-overview';
  summary: (summary: DashboardSummarySnapshot | null, t: TFunction) => string;
}

export interface DashboardOperationalWidgetRenderContext {
  snapshot: DashboardOperationalSnapshot;
  loading: boolean;
  stale: boolean;
  navigate: NavigateFunction;
}

export type DashboardOperationalWidgetRenderer = (
  ctx: DashboardOperationalWidgetRenderContext,
) => React.ReactNode;

export interface DashboardStatusSummaryWidget extends DashboardWidgetBase {
  dataSource?: DashboardOperationalDataSource;
  render?: DashboardOperationalWidgetRenderer;
  slot: 'status-summary';
}

export interface DashboardAttentionQueueWidget extends DashboardWidgetBase {
  dataSource?: DashboardOperationalDataSource;
  render?: DashboardOperationalWidgetRenderer;
  slot: 'attention-queue';
}

export interface DashboardTrendSnapshotWidget extends DashboardWidgetBase {
  dataSource?: DashboardOperationalDataSource;
  render?: DashboardOperationalWidgetRenderer;
  slot: 'trend-snapshot';
}

export interface DashboardRecentActivityWidget extends DashboardWidgetBase {
  dataSource?: DashboardOperationalDataSource;
  render?: DashboardOperationalWidgetRenderer;
  slot: 'recent-activity';
}

export type DashboardOperationalWidget =
  | DashboardStatusSummaryWidget
  | DashboardAttentionQueueWidget
  | DashboardTrendSnapshotWidget
  | DashboardRecentActivityWidget;

export type DashboardWidgetDefinition =
  DashboardQuickActionWidget | DashboardDomainOverviewWidget | DashboardOperationalWidget;

export interface RouteDataWarmer {
  path: string;
  key: string;
  load: () => Promise<unknown>;
  ttlMs?: number;
}

interface ModuleRouteConfigBase {
  path: string;
  routeName?: string;
  titleKey: string;
  resolveTitleKey?: (path: string) => string | undefined;
  icon?: MenuIconKey;
  isCache?: boolean;
  activeMenu?: string;
  pagePermission?: string;
  /** Minimum tenant plan that exposes this page. Omit for every plan. */
  feature?: PlanFeatureKey;
}

export type ModuleRouteConfig = ModuleRouteConfigBase &
  (
    | {
        component: LazyExoticComponent<ComponentType>;
        componentKey?: RegisteredComponentKey;
      }
    | {
        component?: undefined;
        componentKey: RegisteredComponentKey;
      }
  );

export interface ModuleMenuMeta {
  titleKey: string;
  path: string;
  icon?: MenuIconKey;
  routeName?: string;
  module?: string;
  isCache?: boolean;
  isExternal?: boolean;
  activeMenu?: string;
}

export interface ModuleDashboardConfig {
  /** Keep visible business operational widgets primary and allow folding the platform governance baseline. */
  businessFirst?: boolean;
}

export interface ModuleWorkspaceConfig {
  /** Stable workspace identity used by the shell switcher. */
  key: string;
  /** Locale key for the switcher label. */
  titleKey: string;
  /** Landing page of the workspace. */
  homePath: string;
  /** Path prefixes owned by the workspace; the longest match wins. */
  matchPaths: string[];
  /** Page permission that grants entry when the home is not in the menu. */
  permission?: string;
}

export interface ModuleConfig {
  name: string;
  scope: ModuleScope;
  routes: ModuleRouteConfig[];
  menus?: ModuleMenuMeta[];
  /** Consumer workspace exposed to the shell switcher. */
  workspace?: ModuleWorkspaceConfig;
  routeDataWarmers?: RouteDataWarmer[];
  dashboardWidgets?: DashboardWidgetDefinition[];
  dashboardConfig?: ModuleDashboardConfig;
  permissions?: string[];
  i18nNamespaces?: string[];
  featureFlags?: string[];
}

export function defineModule(config: ModuleConfig): ModuleConfig {
  return config;
}
