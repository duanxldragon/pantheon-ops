import {
  apiRequest,
  registerCommandPaletteProvider,
  type CommandPaletteContext,
  type CommandPaletteItem,
} from '@duanxldragon/pantheon-base-ui';

interface CachedOpsEntities {
  fetchedAt: number;
  hosts: Array<{ id: number; hostname: string; ip: string }>;
  clusters: Array<{ id: number; name: string; code: string }>;
  services: Array<{ id: number; name: string; code: string }>;
  argocdApps: Array<{ id: number; name: string; destinationNamespace?: string }>;
  alertRules: Array<{ id: number; name: string; severity?: string }>;
}

const CACHE_TTL_MS = 60_000;
const ENTITY_LIMIT = 20;

let entityCache: CachedOpsEntities = {
  fetchedAt: 0,
  hosts: [],
  clusters: [],
  services: [],
  argocdApps: [],
  alertRules: [],
};
let inflightRefresh: Promise<void> | null = null;

async function safeList<T>(url: string, params?: Record<string, unknown>): Promise<T[]> {
  try {
    const resp = await apiRequest<{ items?: T[] }>({
      url,
      method: 'GET',
      params,
      timeout: 4000,
      skipErrorMessage: true,
    });
    return Array.isArray(resp?.items) ? resp.items.slice(0, ENTITY_LIMIT) : [];
  } catch {
    return [];
  }
}

export function refreshOpsCommandPaletteEntities(): Promise<void> {
  if (inflightRefresh) {
    return inflightRefresh;
  }
  inflightRefresh = Promise.all([
    safeList<{ id: number; hostname: string; ip: string }>('/business/cmdb/hosts', {
      page: 1,
      pageSize: ENTITY_LIMIT,
    }),
    safeList<{ id: number; name: string; code: string }>('/business/k8s/clusters', {
      page: 1,
      pageSize: ENTITY_LIMIT,
    }),
    safeList<{ id: number; name: string; code: string }>('/business/service/services', {
      page: 1,
      pageSize: ENTITY_LIMIT,
    }),
    safeList<{ id: number; name: string; destinationNamespace?: string }>(
      '/business/cicd/argocd/applications',
    ),
    safeList<{ id: number; name: string; severity?: string }>(
      '/business/observability/alert-rules',
      { page: 1, pageSize: ENTITY_LIMIT },
    ),
  ])
    .then(([hosts, clusters, services, argocdApps, alertRules]) => {
      entityCache = {
        fetchedAt: Date.now(),
        hosts,
        clusters,
        services,
        argocdApps,
        alertRules,
      };
    })
    .finally(() => {
      inflightRefresh = null;
    });
  return inflightRefresh;
}

const QUICK_ROUTES: ReadonlyArray<{
  key: string;
  titleKey: string;
  subtitleKey: string;
  path: string;
  keywords: string;
}> = [
  {
    key: 'ops.nav.hosts',
    titleKey: 'operations.cmdb.host.menu',
    subtitleKey: 'business.commandPalette.subtitle.hosts',
    path: '/business/cmdb/host',
    keywords: 'cmdb host vm server ip 主机',
  },
  {
    key: 'ops.nav.clusters',
    titleKey: 'operations.k8s.cluster.menu',
    subtitleKey: 'business.commandPalette.subtitle.clusters',
    path: '/business/k8s/cluster',
    keywords: 'k8s cluster rbac sync oidc kubeconfig 集群',
  },
  {
    key: 'ops.nav.workloads',
    titleKey: 'operations.k8s.workload.menu',
    subtitleKey: 'business.commandPalette.subtitle.workloads',
    path: '/business/k8s/workload',
    keywords: 'k8s workload deployment statefulset pod log yaml 工作负载',
  },
  {
    key: 'ops.nav.monitoring',
    titleKey: 'operations.observability.monitoring.menu',
    subtitleKey: 'business.commandPalette.subtitle.monitoring',
    path: '/business/observability/monitoring',
    keywords: 'prometheus victoriametrics promql metric chart 监控 指标',
  },
  {
    key: 'ops.nav.logs',
    titleKey: 'operations.observability.logs.menu',
    subtitleKey: 'business.commandPalette.subtitle.logs',
    path: '/business/observability/logs',
    keywords: 'loki logql logs 日志',
  },
  {
    key: 'ops.nav.traces',
    titleKey: 'operations.observability.traces.menu',
    subtitleKey: 'business.commandPalette.subtitle.traces',
    path: '/business/observability/traces',
    keywords: 'tempo trace span waterfall 链路',
  },
  {
    key: 'ops.nav.alerts',
    titleKey: 'operations.observability.alertCenter.menu',
    subtitleKey: 'business.commandPalette.subtitle.alerts',
    path: '/business/observability/alerts',
    keywords: 'alert firing ack silence 告警',
  },
  {
    key: 'ops.nav.argocd',
    titleKey: 'operations.cicd.argocd.menu',
    subtitleKey: 'business.commandPalette.subtitle.argocd',
    path: '/business/cicd/argocd',
    keywords: 'argocd gitops sync diff resource tree 应用发布',
  },
  {
    key: 'ops.nav.deploy',
    titleKey: 'operations.deploy.task.menu',
    subtitleKey: 'business.commandPalette.subtitle.deploy',
    path: '/business/deploy/task',
    keywords: 'deploy task ssh playbook 部署任务',
  },
  {
    key: 'ops.nav.filedist',
    titleKey: 'operations.filedist.menu',
    subtitleKey: 'business.commandPalette.subtitle.filedist',
    path: '/business/filedist/files',
    keywords: 'filedist s3 minio sftp 文件分发',
  },
];

function formatEntitySubtitle(entityLabel: string, detail?: string): string {
  return detail ? `${entityLabel} · ${detail}` : entityLabel;
}

export function buildOpsCommandPaletteItems(ctx: CommandPaletteContext): CommandPaletteItem[] {
  const { query, navigate, t } = ctx;
  const trimmed = query.trim();
  if (trimmed.length >= 2 && Date.now() - entityCache.fetchedAt > CACHE_TTL_MS) {
    void refreshOpsCommandPaletteEntities();
  }

  const navSection = t('business.commandPalette.section.opsNav');
  const entitySection = t('business.commandPalette.section.opsEntities');
  const items: CommandPaletteItem[] = [];

  for (const entry of QUICK_ROUTES) {
    const title = t(entry.titleKey);
    const subtitle = t(entry.subtitleKey);
    items.push({
      key: entry.key,
      title,
      subtitle,
      section: navSection,
      searchText: `${title} ${subtitle} ${entry.keywords} ${entry.path}`.toLowerCase(),
      run: () => navigate(entry.path),
    });
  }

  for (const host of entityCache.hosts) {
    items.push({
      key: `ops.entity.host.${host.id}`,
      title: host.hostname,
      subtitle: `${t('business.commandPalette.entity.host')} · ${host.ip}`,
      section: entitySection,
      searchText: `host ${host.hostname} ${host.ip}`.toLowerCase(),
      run: () => navigate(`/business/cmdb/host/${host.id}`),
    });
  }

  for (const cluster of entityCache.clusters) {
    items.push({
      key: `ops.entity.cluster.${cluster.id}`,
      title: cluster.name,
      subtitle: `${t('business.commandPalette.entity.cluster')} · ${cluster.code}`,
      section: entitySection,
      searchText: `cluster k8s ${cluster.name} ${cluster.code}`.toLowerCase(),
      run: () => navigate(`/business/k8s/cluster/${cluster.id}`),
    });
  }

  for (const svc of entityCache.services) {
    items.push({
      key: `ops.entity.service.${svc.id}`,
      title: svc.name,
      subtitle: `${t('business.commandPalette.entity.service')} · ${svc.code}`,
      section: entitySection,
      searchText: `service ${svc.name} ${svc.code}`.toLowerCase(),
      run: () => navigate(`/business/service-catalog/services?keyword=${encodeURIComponent(svc.name)}`),
    });
  }

  for (const app of entityCache.argocdApps) {
    items.push({
      key: `ops.entity.argocd.${app.id}`,
      title: app.name,
      subtitle: formatEntitySubtitle(t('business.commandPalette.entity.argocdApp'), app.destinationNamespace),
      section: entitySection,
      searchText: `argocd app ${app.name} ${app.destinationNamespace ?? ''}`.toLowerCase(),
      run: () => navigate(`/business/cicd/argocd?keyword=${encodeURIComponent(app.name)}`),
    });
  }

  for (const rule of entityCache.alertRules) {
    items.push({
      key: `ops.entity.alert.${rule.id}`,
      title: rule.name,
      subtitle: formatEntitySubtitle(t('business.commandPalette.entity.alertRule'), rule.severity),
      section: entitySection,
      searchText: `alert rule ${rule.name} ${rule.severity ?? ''}`.toLowerCase(),
      run: () => navigate(`/business/observability/alerts?tab=rules&keyword=${encodeURIComponent(rule.name)}`),
    });
  }

  return items;
}

let registeredDisposer: (() => void) | null = null;

export function registerOpsCommandPalette(): () => void {
  if (registeredDisposer) {
    return registeredDisposer;
  }
  registeredDisposer = registerCommandPaletteProvider(
    'business.ops.entities',
    buildOpsCommandPaletteItems,
  );
  return registeredDisposer;
}
