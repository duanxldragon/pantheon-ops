import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import {
  adminCredentials,
  apiBaseUrl,
  apiRequestHeaders,
  installClientSession,
  loginByApi,
  primeChineseLocale,
  signInAsAdmin,
} from './smoke/helpers/auth';

const outputDir = path.resolve(
  process.env.UI_CAPTURE_OUT ??
    path.join(process.cwd(), '..', '.harness/evidence/2026-12-17-ops-ui-regression/screenshots'),
);
fs.mkdirSync(outputDir, { recursive: true });

type CapturedEndpoint = { pathname: string; status: number; body: unknown };
type MockRoute = { method?: string; match: (url: URL) => boolean; data: () => unknown };
type PageSpec = {
  id: string;
  route: string | (() => string);
  primary?: string;
  afterNavigate?: (page: Page, state: string) => Promise<void>;
  skipStates?: string[];
  mocks?: MockRoute[];
  dataSource?: 'real-backend' | 'stable-route-mock' | 'real-backend-seeded';
  note?: string;
};

const shellEndpoint = (pathname: string) =>
  pathname.startsWith('/api/v1/auth/') ||
  pathname === '/api/v1/system/menu/user' ||
  pathname === '/api/v1/system/setting/public' ||
  pathname === '/api/v1/system/profile';

const isoNow = () => new Date().toISOString();
const envelope = (data: unknown) => ({ code: 200, message: 'success', data });
const mockGet = (pathname: string, data: () => unknown): MockRoute => ({
  method: 'GET',
  match: (url) => url.pathname === pathname,
  data,
});
const mockGetPrefix = (prefix: string, data: () => unknown): MockRoute => ({
  method: 'GET',
  match: (url) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
  data,
});
const mockPost = (pathname: string, data: () => unknown): MockRoute => ({
  method: 'POST',
  match: (url) => url.pathname === pathname,
  data,
});

const records: Array<Record<string, unknown>> = [];
const failures: string[] = [];
const ids: Record<string, number | undefined> = {};

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function adjustLargeItem(item: Record<string, unknown>, index: number): void {
  if ('id' in item) {
    if (typeof item.id === 'number') item.id = index + 1;
    else if (typeof item.id === 'string') item.id = `${item.id}-${index + 1}`;
  }
  if ('uid' in item && typeof item.uid === 'string') item.uid = `${item.uid}-${index + 1}`;
  for (const key of ['name', 'title', 'hostname', 'username', 'roleName', 'clusterName', 'serviceName', 'targetName', 'code', 'path', 'namespace']) {
    if (typeof item[key] === 'string' && item[key]) {
      item[key] = `${item[key]} #${index + 1}`;
    }
  }
}

function transformLarge(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) {
    const mapped = value.map((item) => transformLarge(item, depth + 1));
    if (depth <= 3 && mapped.length > 0 && mapped.every(isPlainObject)) {
      const target = depth <= 2 ? 40 : 12;
      if (mapped.length < target) {
        const expanded: unknown[] = [];
        for (let i = 0; i < target; i += 1) {
          const item = clone(mapped[i % mapped.length]) as Record<string, unknown>;
          adjustLargeItem(item, i);
          expanded.push(item);
        }
        return expanded;
      }
    }
    return mapped;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      const visited = transformLarge(child, depth + (Array.isArray(child) ? 0 : 1));
      if (Array.isArray(visited) && (key === 'items' || key === 'list')) {
        out.total = Math.max(Number(out.total ?? 0), visited.length);
      }
      out[key] = visited;
    }
    if (
      'items' in out &&
      typeof out.total === 'number' &&
      Array.isArray(out.items)
    ) {
      out.total = Math.max(out.total, out.items.length);
    }
    if (
      'nodes' in out &&
      typeof out.total === 'number' &&
      Array.isArray(out.nodes)
    ) {
      out.total = Math.max(out.total, out.nodes.length);
    }
    return out;
  }
  return value;
}

function transformLongText(value: unknown): unknown {
  const longText = (text: string) =>
    `${text} · 生产核心业务集群超长名称与详细说明用于验证窄屏与长字段省略策略-${'LongText'.repeat(6)}`.slice(0, 180);
  const visit = (node: unknown, keyName = ''): unknown => {
    if (typeof node === 'string') {
      if (/^(id|uid|status|type|kind|state|key|action|mode|color|icon|tokenType|createdAt|updatedAt|time|timestamp|lastSeen|firstSeen|lastSyncedAt|startedAt|finishedAt|operationPhase|syncStatus|healthStatus|health|namespace|environment|method|path|query|expr)$/i.test(keyName)) return node;
      if (/(name|title|hostname|description|remark|message|detail|summary|endpoint|owner|label|code|version|url|address|ip|image|command|reason|object|source|appName|cluster|service|content|scopeName|businessScopeName|deptName|roleName|project|repoUrl|sourcePath|sourceRepoUrl|destinationNamespace|destinationServer|errorMessage)$/i.test(keyName) && node.length > 0 && node.length < 160) {
        return longText(node);
      }
      return node;
    }
    if (Array.isArray(node)) return node.map((item) => visit(item, keyName));
    if (isPlainObject(node)) {
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(node)) out[key] = visit(child, key);
      return out;
    }
    return node;
  };
  return visit(value);
}

function transformEmpty(value: unknown): unknown {
  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) return [];
    if (isPlainObject(node)) {
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(node)) {
        if (Array.isArray(child)) out[key] = [];
        else if (isPlainObject(child)) out[key] = visit(child);
        else if (/^(total|count|itemsTotal|applications|services|instances|targets|healthy|datasources)$/i.test(key) && typeof child === 'number') out[key] = 0;
        else out[key] = child;
      }
      return out;
    }
    return node;
  };
  return visit(value);
}

function stateData(base: unknown, state: string): unknown {
  const data = clone(base);
  if (state === 'empty') return transformEmpty(data);
  if (state === 'large') return transformLarge(data);
  if (state === 'long') return transformLongText(data);
  return data;
}

function installMocks(page: Page, spec: PageSpec, state: string): void {
  const mocks = spec.mocks ?? [];
  if (mocks.length === 0) return;
  mocks.forEach((mock, index) => {
    const method = (mock.method ?? 'GET').toUpperCase();
    void page.route((url) => url.pathname.startsWith('/api/v1/'), async (route) => {
      const request = route.request();
      if (request.method().toUpperCase() !== method) {
        await route.fallback();
        return;
      }
      const url = new URL(request.url());
      if (!mock.match(url)) {
        await route.fallback();
        return;
      }
      try {
        if (state === 'error') {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ code: 500, message: 'request.failed', data: null }),
          });
          return;
        }
        if (state === 'forbidden') {
          await route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({ code: 403, message: 'common.forbidden', data: null }),
          });
          return;
        }
        if (state === 'partial' && index > 0) {
          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ code: 503, message: 'partial.failed', data: null }),
          });
          return;
        }
        if (state === 'loading') {
          await new Promise((resolve) => setTimeout(resolve, 1800));
        }
        const payload = stateData(mock.data(), state);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(envelope(payload)),
        });
      } catch {
        // request may be cancelled when page closes
      }
    });
  });
}

function transformLargeBody(body: unknown): unknown {
  return transformLarge(body);
}

function findLargestArray(node: unknown, candidate: Array<Record<string, unknown>> = []): Array<Record<string, unknown>> {
  if (Array.isArray(node)) {
    if (node.length > 0 && typeof node[0] === 'object' && node[0] !== null) return node as Array<Record<string, unknown>>;
    return candidate;
  }
  if (isPlainObject(node)) {
    for (const child of Object.values(node)) {
      const found = findLargestArray(child, candidate);
      if (found.length > 0) candidate = found;
    }
  }
  return candidate;
}

async function setupContext(browser: Browser): Promise<{ context: BrowserContext; login: Awaited<ReturnType<typeof loginByApi>> }> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const login = await loginByApi(context.request, adminCredentials);
  const origin = process.env.PANTHEON_WEB_BASE_URL ?? 'http://127.0.0.1:5173';
  await context.addCookies([
    { name: 'pantheon_access_token', value: login.accessToken, url: origin, httpOnly: true, secure: false, sameSite: 'Strict' },
    { name: 'pantheon_refresh_token', value: login.refreshToken, url: origin, httpOnly: true, secure: false, sameSite: 'Strict' },
    { name: 'pantheon_csrf_token', value: login.csrfToken, url: origin, httpOnly: true, secure: false, sameSite: 'Strict' },
  ]);
  await context.addInitScript(({ csrf }) => {
    try {
      localStorage.setItem('pantheon_session_hint', '1');
      localStorage.setItem('pantheon_csrf_token', csrf);
      localStorage.setItem('pantheon_lang', 'zh-CN');
      localStorage.setItem('pantheon_lang_explicit', '1');
      localStorage.setItem('pantheon_color_mode', 'light');
      localStorage.setItem('pantheon_theme', 'indigo');
    } catch {
      // ignore opaque origins
    }
  }, { csrf: login.csrfToken });
  return { context, login };
}

async function newPage(context: BrowserContext, mode: 'light' | 'dark'): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript((colorMode) => {
    try {
      localStorage.setItem('pantheon_color_mode', colorMode);
      localStorage.setItem('pantheon_theme', 'indigo');
    } catch {
      // ignore
    }
  }, mode);
  return page;
}

async function recordPageEndpoints(context: BrowserContext, spec: PageSpec): Promise<{ endpoints: Map<string, CapturedEndpoint>; firstId?: number }> {
  const page = await newPage(context, 'light');
  installMocks(page, spec, 'normal');
  const endpoints = new Map<string, CapturedEndpoint>();
  let firstId: number | undefined;
  const listener = async (response: import('@playwright/test').Response) => {
    const request = response.request();
    if (request.method() !== 'GET') return;
    const url = new URL(response.url());
    if (!url.pathname.startsWith('/api/v1/') || shellEndpoint(url.pathname)) return;
    if (response.status() !== 200) return;
    try {
      const body = await response.json();
      if (!endpoints.has(url.pathname)) endpoints.set(url.pathname, { pathname: url.pathname, status: response.status(), body });
      if (firstId === undefined) {
        const arr = findLargestArray(body);
        const item = arr.find((row) => typeof row?.id === 'number' || typeof row?.id === 'string');
        if (item && Number.isFinite(Number(item.id)) && Number(item.id) > 0) firstId = Number(item.id);
      }
    } catch {
      // non-json response
    }
  };
  page.on('response', listener);
  const route = typeof spec.route === 'function' ? spec.route() : spec.route;
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
  if (spec.afterNavigate) await spec.afterNavigate(page, 'normal').catch(() => {});
  await page.waitForTimeout(400);
  page.off('response', listener);
  await page.close();
  return { endpoints, firstId };
}

async function captureOne(
  context: BrowserContext,
  spec: PageSpec,
  state: string,
  mode: 'light' | 'dark',
  width: number,
  height: number,
  endpoints: Map<string, CapturedEndpoint>,
): Promise<void> {
  const page = await newPage(context, mode);
  await page.setViewportSize({ width, height });
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/Failed to load resource|status of (500|503|403)|net::ERR|request\.failed|permission|forbidden/i.test(text)) return;
    consoleErrors.push(text);
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const route = typeof spec.route === 'function' ? spec.route() : spec.route;
  const list = [...endpoints.values()];
  const usingMocks = Boolean(spec.mocks && spec.mocks.length > 0);
  if (usingMocks) {
    installMocks(page, spec, state);
  } else {
    const handlerFor = (endpoint: CapturedEndpoint): ((route: Route) => Promise<void>) => async (route) => {
      try {
        if (state === 'error') {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 500, message: 'request.failed', data: null }) });
          return;
        }
        if (state === 'forbidden') {
          await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 403, message: 'common.forbidden', data: null }) });
          return;
        }
        if (state === 'loading') {
          await new Promise((resolve) => setTimeout(resolve, 1800));
        }
        let body = endpoint.body;
        if (state === 'empty') body = transformEmpty(body);
        if (state === 'large') body = transformLargeBody(body);
        if (state === 'long') body = transformLongText(body);
        await route.fulfill({ status: endpoint.status, contentType: 'application/json', body: JSON.stringify(body) });
      } catch {
        // request may be cancelled when page closes
      }
    };
    if (state !== 'normal') {
      list.forEach((endpoint, index) => {
        if (state === 'partial') {
          if (index === 0) {
            void page.route((url) => url.pathname === endpoint.pathname, handlerFor(endpoint));
          } else {
            void page.route((url) => url.pathname === endpoint.pathname, async (route) => {
              await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 503, message: 'partial.failed', data: null }) });
            });
          }
        } else {
          void page.route((url) => url.pathname === endpoint.pathname, handlerFor(endpoint));
        }
      });
    }
  }
  const fileName = `${spec.id}/${state}-${mode}-${width}x${height}.png`;
  try {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    if (state === 'loading') {
      await page.waitForTimeout(450);
    } else {
      await page.waitForTimeout(state === 'normal' ? 1400 : 1100);
      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
      if (spec.afterNavigate) await spec.afterNavigate(page, state).catch(() => {});
      await page.waitForTimeout(350);
    }
    await page.evaluate(async () => { await document.fonts.ready; }).catch(() => {});
    const stateInfo = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-pantheon-theme'),
      mode: document.documentElement.getAttribute('data-color-mode'),
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }));
    const file = path.join(outputDir, fileName);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, fullPage: false, animations: 'disabled' });
    records.push({
      page: spec.id,
      route,
      state,
      mode,
      viewport: `${width}x${height}`,
      file: fileName,
      resolvedTheme: stateInfo.theme,
      resolvedMode: stateInfo.mode,
      overflowX: stateInfo.overflowX,
      consoleErrors,
      pageErrors,
      dataEndpointCount: list.length,
      dataSource: spec.dataSource ?? 'real-backend',
      dataNote: spec.note,
    });
    if (stateInfo.overflowX > 1) failures.push(`${spec.id} ${state} ${mode} ${width}x${height} overflowX=${stateInfo.overflowX}`);
    if (pageErrors.length > 0) failures.push(`${spec.id} ${state} ${mode} ${width}x${height} pageErrors=${pageErrors.join(';')}`);
  } catch (error) {
    failures.push(`${spec.id} ${state} ${mode} ${width}x${height} capture failed: ${(error as Error).message.split('\n')[0]}`);
    records.push({ page: spec.id, route, state, mode, viewport: `${width}x${height}`, file: fileName, error: String(error) });
  } finally {
    await page.close();
  }
}

function k8sClusterFixture() {
  const now = isoNow();
  return {
    id: 1,
    code: 'sh-prod-k3s',
    name: '上海生产 K3s 集群',
    environment: 'prod',
    businessScopeId: 121,
    businessScopeName: '支付生产环境',
    deptId: 0,
    apiServer: 'https://10.20.1.10:6443',
    version: 'v1.31.4+k3s1',
    status: 'healthy',
    totalNodes: 3,
    readyNodes: 3,
    totalPods: 86,
    runningPods: 82,
    cpuCapacity: 48,
    cpuAllocatable: 44,
    memoryCapacity: 196608,
    memoryAllocatable: 172032,
    lastSyncedAt: now,
    remark: '支付与订单核心业务集群',
    createdAt: now,
    updatedAt: now,
    createdBy: 'admin',
    updatedBy: 'admin',
  };
}

function k8sMocks(): MockRoute[] {
  return [
    mockGet('/api/v1/business/k8s/clusters', () => ({ items: [k8sClusterFixture()], total: 1, page: 1, pageSize: 100 })),
    mockGet('/api/v1/business/k8s/clusters/1', () => k8sClusterFixture()),
    mockGet('/api/v1/business/k8s/clusters/1/nodes', () => ({
      items: [
        { name: 'sh-prod-node-01', status: 'ready', internalIp: '10.20.1.21', os: 'Ubuntu 24.04 LTS', kubeletVersion: 'v1.31.4+k3s1', cpuCapacity: '16', memoryCapacity: '64Gi', podCapacity: 110, allocatablePods: 96 },
        { name: 'sh-prod-node-02', status: 'ready', internalIp: '10.20.1.22', os: 'Ubuntu 24.04 LTS', kubeletVersion: 'v1.31.4+k3s1', cpuCapacity: '16', memoryCapacity: '64Gi', podCapacity: 110, allocatablePods: 96 },
        { name: 'sh-prod-node-03', status: 'ready', internalIp: '10.20.1.23', os: 'Ubuntu 24.04 LTS', kubeletVersion: 'v1.31.4+k3s1', cpuCapacity: '16', memoryCapacity: '64Gi', podCapacity: 110, allocatablePods: 96 },
      ],
      total: 3,
    })),
    mockGet('/api/v1/business/k8s/clusters/1/namespaces', () => ({
      items: [
        { name: 'default', status: 'Active', labels: { 'kubernetes.io/metadata.name': 'default' }, creationTimestamp: isoNow() },
        { name: 'payments', status: 'Active', labels: { 'kubernetes.io/metadata.name': 'payments', team: 'payments' }, creationTimestamp: isoNow() },
        { name: 'orders', status: 'Active', labels: { 'kubernetes.io/metadata.name': 'orders', team: 'orders' }, creationTimestamp: isoNow() },
        { name: 'observability', status: 'Active', labels: { 'kubernetes.io/metadata.name': 'observability', team: 'sre' }, creationTimestamp: isoNow() },
      ],
      total: 4,
    })),
    mockGet('/api/v1/business/k8s/clusters/1/configmaps', () => ({
      items: [
        { name: 'payment-api-config', namespace: 'payments', keyCount: 8 },
        { name: 'order-service-config', namespace: 'orders', keyCount: 6 },
        { name: 'alloy-config', namespace: 'observability', keyCount: 4 },
      ],
      total: 3,
      continueToken: '',
    })),
    mockGet('/api/v1/business/k8s/clusters/1/secrets', () => ({
      items: [
        { name: 'payment-api-db', namespace: 'payments', type: 'Opaque', keyCount: 2 },
        { name: 'order-service-tls', namespace: 'orders', type: 'kubernetes.io/tls', keyCount: 2 },
      ],
      total: 2,
      continueToken: '',
    })),
  ];
}

function k8sWorkloadMocks(): MockRoute[] {
  const workloads = [
    { kind: 'Deployment', name: 'payment-api', namespace: 'payments', replicas: 3, readyReplicas: 3, images: ['registry.example.com/payments/payment-api:2.4.1'], status: 'ready', age: '12d' },
    { kind: 'Deployment', name: 'order-service', namespace: 'orders', replicas: 3, readyReplicas: 2, images: ['registry.example.com/orders/order-service:1.18.0'], status: 'progressing', age: '6d' },
    { kind: 'StatefulSet', name: 'redis-session', namespace: 'payments', replicas: 3, readyReplicas: 3, images: ['redis:7.4-alpine'], status: 'ready', age: '47d' },
    { kind: 'DaemonSet', name: 'node-exporter', namespace: 'observability', replicas: 3, readyReplicas: 3, images: ['prom/node-exporter:v1.8.2'], status: 'ready', age: '47d' },
    { kind: 'Deployment', name: 'log-collector', namespace: 'observability', replicas: 2, readyReplicas: 0, images: ['grafana/alloy:v1.4.2'], status: 'degraded', age: '2d' },
  ];
  return [
    mockGet('/api/v1/business/k8s/clusters', () => ({ items: [k8sClusterFixture()], total: 1, page: 1, pageSize: 100 })),
    mockGet('/api/v1/business/k8s/clusters/1', () => k8sClusterFixture()),
    mockGet('/api/v1/business/k8s/clusters/1/namespaces', () => ({
      items: [
        { name: 'payments', status: 'Active', labels: { team: 'payments' }, creationTimestamp: isoNow() },
        { name: 'orders', status: 'Active', labels: { team: 'orders' }, creationTimestamp: isoNow() },
        { name: 'observability', status: 'Active', labels: { team: 'sre' }, creationTimestamp: isoNow() },
      ],
      total: 3,
    })),
    mockGet('/api/v1/business/k8s/workloads', () => ({ items: workloads, total: workloads.length, continueToken: '' })),
  ];
}

function argoMocks(): MockRoute[] {
  const apps = [
    {
      id: 101, serverId: 1, name: 'payments-api-prod', project: 'platform',
      sourceRepoUrl: 'https://git.example.com/ops/platform-deploy.git', sourcePath: 'apps/payments/prod', sourceTargetRev: 'main',
      destinationServer: 'https://kubernetes.default.svc', destinationNamespace: 'payments',
      status: 'Synced', healthStatus: 'Healthy', syncStatus: 'Synced', lastSyncedAt: isoNow(), createdAt: isoNow(), createdBy: 'admin',
    },
    {
      id: 102, serverId: 1, name: 'order-service-prod', project: 'platform',
      sourceRepoUrl: 'https://git.example.com/ops/platform-deploy.git', sourcePath: 'apps/orders/prod', sourceTargetRev: 'main',
      destinationServer: 'https://kubernetes.default.svc', destinationNamespace: 'orders',
      status: 'OutOfSync', healthStatus: 'Degraded', syncStatus: 'OutOfSync', lastSyncedAt: isoNow(), createdAt: isoNow(), createdBy: 'admin',
    },
    {
      id: 103, serverId: 1, name: 'observability-stack', project: 'sre',
      sourceRepoUrl: 'https://git.example.com/ops/platform-deploy.git', sourcePath: 'apps/observability/prod', sourceTargetRev: 'main',
      destinationServer: 'https://kubernetes.default.svc', destinationNamespace: 'observability',
      status: 'Synced', healthStatus: 'Healthy', syncStatus: 'Synced', lastSyncedAt: isoNow(), createdAt: isoNow(), createdBy: 'admin',
    },
  ];
  const treeNodes = [
    { group: 'apps', version: 'v1', kind: 'Deployment', namespace: 'payments', name: 'payments-api', uid: 'uid-deploy-1', health: { status: 'Healthy' }, syncStatus: 'Synced' },
    { kind: 'ReplicaSet', namespace: 'payments', name: 'payments-api-7f9c8d', uid: 'uid-rs-1', parentRefs: [{ kind: 'Deployment', name: 'payments-api', uid: 'uid-deploy-1' }], health: { status: 'Healthy' }, syncStatus: 'Synced' },
    { kind: 'Pod', namespace: 'payments', name: 'payments-api-7f9c8d-x2k9p', uid: 'uid-pod-1', parentRefs: [{ kind: 'ReplicaSet', name: 'payments-api-7f9c8d', uid: 'uid-rs-1' }], health: { status: 'Healthy' }, syncStatus: 'Synced' },
    { kind: 'Pod', namespace: 'payments', name: 'payments-api-7f9c8d-m4v2q', uid: 'uid-pod-2', parentRefs: [{ kind: 'ReplicaSet', name: 'payments-api-7f9c8d', uid: 'uid-rs-1' }], health: { status: 'Progressing' }, syncStatus: 'OutOfSync' },
    { kind: 'Service', namespace: 'payments', name: 'payments-api', uid: 'uid-svc-1', health: { status: 'Healthy' }, syncStatus: 'Synced' },
    { kind: 'ConfigMap', namespace: 'payments', name: 'payments-api-config', uid: 'uid-cm-1', parentRefs: [{ kind: 'Deployment', name: 'payments-api', uid: 'uid-deploy-1' }], health: { status: 'Healthy' }, syncStatus: 'Synced' },
    { kind: 'Ingress', namespace: 'payments', name: 'payments-api-ingress', uid: 'uid-ing-1', health: { status: 'Healthy' }, syncStatus: 'Synced' },
  ];
  return [
    mockGet('/api/v1/business/cicd/argocd/servers', () => ({
      items: [{ id: 1, name: '生产 ArgoCD', clusterId: 1, endpoint: 'https://argocd.prod.internal', status: 'healthy', version: 'v2.12.3', installed: true, hasCaCert: false, lastChecked: isoNow(), createdAt: isoNow(), createdBy: 'admin' }],
      total: 1,
    })),
    mockGet('/api/v1/business/cicd/argocd/repositories', () => ({
      items: [{ id: 1, serverId: 1, repoUrl: 'https://git.example.com/ops/platform-deploy.git', name: 'platform-deploy', branch: 'main', type: 'git', username: 'gitops', status: 'connected', createdAt: isoNow(), createdBy: 'admin' }],
      total: 1,
    })),
    mockGet('/api/v1/business/cicd/argocd/applications', () => ({ items: apps, total: apps.length })),
    mockGet('/api/v1/business/cicd/argocd/applications/101/resource-tree', () => ({ nodes: treeNodes })),
    mockGet('/api/v1/business/cicd/argocd/applications/101/diff', () => ({
      applicationName: 'payments-api-prod',
      revision: 'abc1234',
      items: [
        { group: 'apps', kind: 'Deployment', namespace: 'payments', name: 'payments-api', liveState: '{"spec":{"replicas":3}}', targetState: '{"spec":{"replicas":4}}', modified: true },
        { kind: 'ConfigMap', namespace: 'payments', name: 'payments-api-config', liveState: '{"data":{"LOG_LEVEL":"info"}}', targetState: '{"data":{"LOG_LEVEL":"warn"}}', modified: true },
      ],
    })),
    mockGet('/api/v1/business/cicd/argocd/applications/101/sync-status', () => ({
      applicationId: 101, applicationName: 'payments-api-prod', syncStatus: 'OutOfSync', healthStatus: 'Degraded', revision: 'abc1234', operationPhase: 'Running', operationMessage: 'Syncing resources', startedAt: isoNow(),
    })),
    mockGet('/api/v1/business/cicd/argocd/applications/101/history', () => [
      { id: 1, revision: 'abc1234', status: 'Succeeded', message: 'Synced payments-api-prod', startedAt: isoNow(), finishedAt: isoNow() },
      { id: 2, revision: 'def5678', status: 'Failed', message: 'Sync failed: ImagePullBackOff', startedAt: isoNow(), finishedAt: isoNow() },
    ]),
  ];
}

function observabilityMocks(): MockRoute[] {
  const nowMs = Date.now();
  const points = (offset: number) =>
    Array.from({ length: 24 }, (_, index) => ({
      timestamp: nowMs - (23 - index) * 60_000,
      value: Number((0.42 + offset * 0.08 + Math.sin(index / 3) * 0.04).toFixed(3)),
    }));
  const logsStreams = () => {
    const base = Date.now();
    const entries = [
      { stream: { app: 'payment-api', environment: 'prod', namespace: 'payments', level: 'info' }, index: 0, message: 'INFO order payment captured trace_id=7f9c8d2a method=POST path=/api/v1/payments status=200 latency_ms=42' },
      { stream: { app: 'payment-api', environment: 'prod', namespace: 'payments', level: 'warn' }, index: 1, message: 'WARN retrying upstream callback trace_id=7f9c8d2a attempt=2 backoff_ms=250' },
      { stream: { app: 'payment-api', environment: 'prod', namespace: 'payments', level: 'error' }, index: 2, message: 'ERROR upstream payment gateway timeout trace_id=7f9c8d2a host=10.20.4.18 port=8443' },
      { stream: { app: 'order-service', environment: 'prod', namespace: 'orders', level: 'info' }, index: 3, message: 'INFO order state transition order_id=SO-20261217-0042 from=PAID to=FULFILLING' },
      { stream: { app: 'order-service', environment: 'prod', namespace: 'orders', level: 'info' }, index: 4, message: '{"event":"inventory_reserved","orderId":"SO-20261217-0042","sku":"SKU-2841","qty":2,"traceId":"5d3f9a1c"}' },
    ];
    return entries.map((entry) => ({
      stream: entry.stream,
      values: [0, 1, 2, 3].map((repeat) => [
        `${base - (entry.index * 4 + repeat) * 15_000 - 5000}000000`,
        `${entry.message} seq=${repeat + 1}`,
      ]),
    }));
  };
  const datasources = () => [
    { id: 1, name: '生产 Prometheus', type: 'prometheus', url: 'http://10.20.1.30:9090', status: 'healthy', isDefault: true, lastChecked: isoNow(), createdAt: isoNow() },
    { id: 2, name: '生产 Loki', type: 'loki', url: 'http://10.20.1.31:3100', status: 'healthy', isDefault: true, lastChecked: isoNow(), createdAt: isoNow() },
  ];
  return [
    mockGet('/api/v1/business/observability/datasources', () => ({ items: datasources(), total: 2 })),
    mockGet('/api/v1/business/observability/targets', () => ({
      items: [
        { id: 1, businessScopeId: 121, hostId: 1, hostName: 'payment-node-01', hostIp: '10.20.1.21', deptId: 0, targetType: 'host', targetName: 'payment-node-01', endpoint: '10.20.1.21:9100', metricsPath: '/metrics', enabled: true, status: 'up', healthStatus: 'up', lastProbeAt: isoNow(), createdAt: isoNow(), updatedAt: isoNow() },
        { id: 2, businessScopeId: 121, hostId: 2, hostName: 'payment-node-02', hostIp: '10.20.1.22', deptId: 0, targetType: 'host', targetName: 'payment-node-02', endpoint: '10.20.1.22:9100', metricsPath: '/metrics', enabled: true, status: 'up', healthStatus: 'up', lastProbeAt: isoNow(), createdAt: isoNow(), updatedAt: isoNow() },
        { id: 3, businessScopeId: 121, hostId: 3, hostName: 'payment-node-03', hostIp: '10.20.1.23', deptId: 0, targetType: 'host', targetName: 'payment-node-03', endpoint: '10.20.1.23:9100', metricsPath: '/metrics', enabled: true, status: 'down', healthStatus: 'down', lastProbeAt: isoNow(), createdAt: isoNow(), updatedAt: isoNow() },
        { id: 4, businessScopeId: 121, hostId: 0, hostName: '上海生产 K3s', hostIp: '10.20.1.10', deptId: 0, targetType: 'k8s_cluster', targetName: 'sh-prod-k3s', endpoint: '10.20.1.10:6443', metricsPath: '/metrics', enabled: true, status: 'up', healthStatus: 'up', lastProbeAt: isoNow(), createdAt: isoNow(), updatedAt: isoNow() },
      ],
      total: 4,
      page: 1,
      pageSize: 100,
    })),
    mockGet('/api/v1/business/observability/datasources/1/labels', () => ({ labels: ['__name__', 'instance', 'job', 'namespace', 'pod', 'service'] })),
    mockGet('/api/v1/business/observability/datasources/1/query-fields', () => ({
      version: 1,
      sourceKind: 'prometheus',
      fields: [{ field: 'availability', ops: ['instant'] }],
      durations: ['5m', '15m', '1h', '6h', '24h'],
      maxLimit: 1000,
      resultModes: ['table'],
    })),
    mockGet('/api/v1/business/observability/datasources/2/query-fields', () => ({
      version: 1,
      sourceKind: 'loki',
      fields: [
        { field: 'stream', ops: ['exists'] },
        { field: 'severity', ops: ['equals'], values: ['info', 'warning', 'error'] },
      ],
      durations: ['5m', '15m', '1h', '6h', '24h'],
      maxLimit: 5000,
      resultModes: ['table'],
    })),
    mockGet('/api/v1/business/observability/query-history', () => ({ items: [], total: 0, catalogVersion: 1 })),
    mockGet('/api/v1/business/observability/saved-views', () => ({ items: [], total: 0, catalogVersion: 1 })),
    mockPost('/api/v1/business/observability/datasources/1/query', () => ({
      result: {
        status: 'success',
        data: {
          resultType: 'vector',
          result: [
            { metric: { __name__: 'up', instance: '10.20.1.21:9100', job: 'node-exporter', namespace: 'monitoring' }, value: [Math.floor(Date.now() / 1000), '1'] },
            { metric: { __name__: 'up', instance: '10.20.1.22:9100', job: 'node-exporter', namespace: 'monitoring' }, value: [Math.floor(Date.now() / 1000), '1'] },
            { metric: { __name__: 'up', instance: '10.20.1.23:9100', job: 'node-exporter', namespace: 'monitoring' }, value: [Math.floor(Date.now() / 1000), '0'] },
            { metric: { __name__: 'up', instance: '10.20.1.10:6443', job: 'kube-apiserver', namespace: 'kube-system' }, value: [Math.floor(Date.now() / 1000), '1'] },
          ],
        },
      },
      historyUnavailable: false,
    })),
    mockPost('/api/v1/business/observability/datasources/1/query-range', () => ({
      status: 'success',
      series: [
        { metric: { instance: '10.20.1.21:9100', job: 'node-exporter' }, points: points(0) },
        { metric: { instance: '10.20.1.22:9100', job: 'node-exporter' }, points: points(1) },
        { metric: { instance: '10.20.1.23:9100', job: 'node-exporter' }, points: points(2) },
      ],
    })),
    mockPost('/api/v1/business/observability/datasources/2/logs', () => ({
      result: {
        status: 'success',
        data: { resultType: 'streams', result: logsStreams() },
      },
      historyUnavailable: false,
    })),
  ];
}

async function openArgoFlow(page: Page, state: string): Promise<void> {
  if (!['normal', 'large', 'long'].includes(state)) return;
  const detailButton = page.locator('.system-list__table tbody tr button').filter({ hasText: /详情|Detail/i }).first();
  await detailButton.waitFor({ state: 'visible', timeout: 5000 });
  await detailButton.click({ timeout: 5000 });
  const treeTab = page.getByRole('tab', { name: /资源树|Resource/i }).first();
  await treeTab.waitFor({ state: 'visible', timeout: 5000 });
  await treeTab.click({ timeout: 5000 });
  await page.waitForSelector('.ops-flow-canvas', { timeout: 8000 });
  await page.waitForTimeout(900);
}

async function runMonitoringQuery(page: Page, state: string): Promise<void> {
  if (state === 'error' || state === 'forbidden') return;
  const runButton = page.locator('.observability-metrics-workspace .search-toolbar .arco-btn-primary').first();
  await runButton.waitFor({ state: 'visible', timeout: 5000 });
  if (!(await runButton.isEnabled().catch(() => false))) return;
  await runButton.click({ timeout: 5000 });
  await page.waitForTimeout(900);
}

async function runLogSearch(page: Page, state: string): Promise<void> {
  if (state === 'error' || state === 'forbidden') return;
  const searchButton = page.locator('.search-toolbar .arco-btn-primary').first();
  await searchButton.waitFor({ state: 'visible', timeout: 5000 });
  if (!(await searchButton.isEnabled().catch(() => false))) return;
  await searchButton.click({ timeout: 5000 });
  await page.waitForTimeout(900);
}

const pageSpecs: PageSpec[] = [
  { id: 'base-dashboard', route: '/dashboard', dataSource: 'real-backend' },
  { id: 'base-user-list', route: '/system/user', primary: '.system-list__table-card', dataSource: 'real-backend' },
  { id: 'base-user-detail', route: () => `/system/user/${ids.user ?? 1}`, primary: '.app-shell__content', dataSource: 'real-backend' },
  { id: 'base-role-list', route: '/system/role', primary: '.system-list__table-card', dataSource: 'real-backend' },
  { id: 'base-menu-list', route: '/system/menu', dataSource: 'real-backend' },
  { id: 'base-dept-list', route: '/system/dept', dataSource: 'real-backend' },
  { id: 'base-generic-list', route: '/system/operation-log', primary: '.system-list__table-card', dataSource: 'real-backend' },
  { id: 'ops-cmdb-host-list', route: '/business/cmdb/host', primary: '.system-list__table-card', dataSource: 'real-backend' },
  { id: 'ops-cmdb-host-detail', route: () => `/business/cmdb/host/${ids.cmdbHost ?? 1}`, dataSource: 'real-backend' },
  { id: 'ops-service-catalog', route: '/business/service-catalog', dataSource: 'real-backend-seeded', note: 'Real backend seeded via service APIs in capture setup and cleaned up after run' },
  { id: 'ops-k8s-workload', route: '/business/k8s/workload?clusterId=1', mocks: k8sWorkloadMocks(), dataSource: 'stable-route-mock', note: 'Local DB has no K8s cluster; stable route mocks use the real K8s DTO shape' },
  { id: 'ops-k8s-cluster-detail', route: '/business/k8s/cluster/1', mocks: k8sMocks(), dataSource: 'stable-route-mock', note: 'Local DB has no K8s cluster; stable route mocks use the real K8s DTO shape' },
  { id: 'ops-deploy-template', route: '/business/deploy/template', dataSource: 'real-backend' },
  { id: 'ops-deploy-task-detail', route: () => `/business/deploy/task/${ids.deployTask ?? 86}`, dataSource: 'real-backend' },
  { id: 'ops-argocd-flow', route: '/business/cicd/argocd', mocks: argoMocks(), afterNavigate: openArgoFlow, dataSource: 'stable-route-mock', note: 'Local DB has no ArgoCD server; stable route mocks use the real ArgoCD DTO shape and resource-tree flow' },
  { id: 'ops-observability-dashboard', route: '/business/observability/monitoring?tab=queries&query=up', mocks: observabilityMocks(), afterNavigate: runMonitoringQuery, dataSource: 'stable-route-mock', note: 'Stable route mocks supply Prometheus query and range series with the real DTO shape; local backend has a real datasource row' },
  { id: 'ops-log-query', route: '/business/observability/logs', mocks: observabilityMocks(), afterNavigate: runLogSearch, dataSource: 'stable-route-mock', note: 'Stable route mocks supply Loki streams with the real DTO shape and exercise the real LogExplorer query workspace' },
];

const states = ['loading', 'empty', 'normal', 'large', 'long', 'error', 'forbidden', 'partial'];
const viewports = [
  [1920, 1080],
  [1440, 900],
  [1024, 768],
  [390, 844],
] as const;

const pageFilter = (process.env.UI_CAPTURE_PAGES ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const selectedPageSpecs = pageFilter.length > 0 ? pageSpecs.filter((spec) => pageFilter.includes(spec.id)) : pageSpecs;

async function seedServiceCatalog(request: import('@playwright/test').APIRequestContext, login: Awaited<ReturnType<typeof loginByApi>>) {
  const headers = apiRequestHeaders(login);
  type ApiEnvelope<T> = { code: number; data: T; message?: string };
  const optionsResp = await request.get(`${apiBaseUrl}/business/bizscope/options`, { headers });
  const optionsPayload = (await optionsResp.json()) as ApiEnvelope<Array<{ id?: number; value?: number }>>;
  const scopeId = Number(optionsPayload.data?.[0]?.id ?? optionsPayload.data?.[0]?.value ?? 0);
  if (!scopeId) throw new Error('No business scope available to seed service catalog');
  const token = `ui-reg-${Date.now()}`;
  const json = async <T>(resp: import('@playwright/test').APIResponse, label: string): Promise<T> => {
    const payload = (await resp.json()) as ApiEnvelope<T>;
    if (!resp.ok() || payload.code !== 200) throw new Error(`${label} failed: ${resp.status()} ${payload.message ?? ''}`);
    return payload.data;
  };
  let applicationId = 0;
  let serviceId = 0;
  const cleanup = async () => {
    if (serviceId) await request.delete(`${apiBaseUrl}/business/service/services/${serviceId}`, { headers }).catch(() => undefined);
    if (applicationId) await request.delete(`${apiBaseUrl}/business/service/applications/${applicationId}`, { headers }).catch(() => undefined);
  };
  try {
    const application = await json<{ id: number }>(await request.post(`${apiBaseUrl}/business/service/applications`, {
      headers,
      data: { code: `${token}-payments`, name: '支付网关应用', businessScopeId: scopeId, status: 'active', owner: '平台运维组', remark: '支付核心链路应用' },
    }), 'seed application');
    applicationId = application.id;
    const service = await json<{ id: number }>(await request.post(`${apiBaseUrl}/business/service/services`, {
      headers,
      data: { applicationId, code: `${token}-payment-api`, name: 'payment-api', runtimeType: 'vm', description: '支付网关 API 服务', status: 'active' },
    }), 'seed service');
    serviceId = service.id;
    return { headers, applicationId, serviceId, instanceId: 0 };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

test('capture real-data UI matrix', async ({ browser, request }) => {
  test.setTimeout(2_400_000);
  const { context, login } = await setupContext(browser);
  const fixtures = new Map<string, Map<string, CapturedEndpoint>>();
  let seeded: Awaited<ReturnType<typeof seedServiceCatalog>> | undefined;
  const needsServiceSeed = selectedPageSpecs.some((spec) => spec.id === 'ops-service-catalog');
  try {
    if (needsServiceSeed) seeded = await seedServiceCatalog(request, login);
    const idsFromApi = await Promise.all([
      request.get(`${apiBaseUrl}/system/user/list?page=1&pageSize=5`, { headers: seeded?.headers ?? apiRequestHeaders(login) }),
      request.get(`${apiBaseUrl}/business/cmdb/hosts?page=1&pageSize=5`, { headers: seeded?.headers ?? apiRequestHeaders(login) }),
      request.get(`${apiBaseUrl}/business/deploy/tasks?page=1&pageSize=30`, { headers: seeded?.headers ?? apiRequestHeaders(login) }),
    ]);
    const [userPayload, hostPayload, taskPayload] = await Promise.all(idsFromApi.map(async (resp) => (await resp.json()) as { data?: Record<string, unknown> }));
    const userIds = ((userPayload.data?.items as Array<{ id?: number }>) ?? []).map((row) => row.id).filter((id): id is number => Number.isFinite(id));
    const hostIds = ((hostPayload.data?.items as Array<{ id?: number }>) ?? []).map((row) => row.id).filter((id): id is number => Number.isFinite(id));
    const taskIds = ((taskPayload.data?.items as Array<{ id?: number; hosts?: unknown[] }>) ?? [])
      .filter((row) => Array.isArray(row.hosts) && row.hosts.length > 0)
      .map((row) => row.id)
      .filter((id): id is number => Number.isFinite(id));
    ids.user = userIds[0] ?? 1;
    ids.cmdbHost = hostIds[0] ?? 1;
    ids.deployTask = taskIds[0] ?? 86;

    for (const spec of selectedPageSpecs) {
      const recorded = await recordPageEndpoints(context, spec);
      fixtures.set(spec.id, recorded.endpoints);
      for (const state of states) {
        if (state === 'partial' && recorded.endpoints.size < 2 && !(spec.mocks && spec.mocks.length >= 2)) continue;
        await captureOne(context, spec, state, 'light', 1440, 900, recorded.endpoints);
      }
      for (const mode of ['light', 'dark'] as const) {
        for (const [width, height] of viewports) {
          if (stateIsNormalCovered(mode, width)) continue;
          await captureOne(context, spec, 'normal', mode, width, height, recorded.endpoints);
        }
      }
    }
  } finally {
    if (seeded) {
      await request.delete(`${apiBaseUrl}/business/service/instances/${seeded.instanceId}`, { headers: seeded.headers }).catch(() => undefined);
      await request.delete(`${apiBaseUrl}/business/service/services/${seeded.serviceId}`, { headers: seeded.headers }).catch(() => undefined);
      await request.delete(`${apiBaseUrl}/business/service/applications/${seeded.applicationId}`, { headers: seeded.headers }).catch(() => undefined);
    }
    await context.close();
  }
  fs.writeFileSync(path.join(outputDir, 'manifest.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    backend: process.env.PANTHEON_API_BASE_URL ?? 'http://127.0.0.1:8080/api/v1',
    web: process.env.PANTHEON_WEB_BASE_URL ?? 'http://127.0.0.1:5173',
    matrix: {
      pages: selectedPageSpecs.map((spec) => ({ id: spec.id, dataSource: spec.dataSource ?? 'real-backend', note: spec.note })),
      states,
      viewports: viewports.map(([w, h]) => `${w}x${h}`),
      modes: ['light', 'dark'],
    },
    records,
    failures,
  }, null, 2));
  expect(failures, failures.join('\n')).toEqual([]);
});

function stateIsNormalCovered(mode: string, width: number) {
  return mode === 'light' && width === 1440;
}
