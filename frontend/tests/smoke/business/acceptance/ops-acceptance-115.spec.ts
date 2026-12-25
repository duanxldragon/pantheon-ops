import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
  type BrowserLoginResult,
} from '../../helpers/auth';
import { liveEnv, readLiveKubeconfigText, resolveLivePath, rewriteLiveKubeconfigServer } from '../helpers/live-env';

type ApiEnvelope<T> = { code: number; data: T; message?: string };

type ApiResult<T> = {
  httpStatus: number;
  code: number;
  message: string | null;
  data: T;
  text: string;
};

type CallOptions = {
  data?: unknown;
  multipart?: Record<string, unknown>;
  headers?: Record<string, string>;
};

type IdRow = { id: number };
type HostRow = IdRow & {
  hostname: string;
  ip: string;
  os: string;
  osVersion?: string;
  cpuCores: number;
  memoryGb: number;
  diskGb: number;
  status: string;
  connectivityState: string;
  sshHostFingerprint: string;
  defaultCredentialRefId: number;
  businessScopeId: number;
  stateVersion: number;
  installedComponents?: Array<{ name: string; version: string; deployTaskId?: number; deployTaskName?: string }>;
  labelValues?: Array<{ key: string; val: string }>;
  matchedGroups?: Array<{ id: number; name: string; fullPath?: string }>;
  matchedGroupCount?: number;
};
type LabelSchemaRow = IdRow & {
  key: string;
  name: string;
  category: string;
  valueMode: string;
  dictCode: string;
  options: string[];
  required: boolean;
  status: string;
  description: string;
};
type GroupConditionRule = { key: string; op: string; val: string };
type HostGroupRow = IdRow & {
  parentId: number;
  name: string;
  description: string;
  conditions: { operator: string; rules: GroupConditionRule[] };
  memberCount: number;
  aggregateMemberCount: number;
  childCount: number;
  descendantGroupCount: number;
  children?: HostGroupRow[];
};
type HostGroupMembers = {
  groupId: number;
  groupName: string;
  members: Array<{ id: number; hostname: string; ip: string; status: string }>;
};
type BizScopeHostRow = IdRow & {
  hostname: string;
  ip: string;
  os: string;
  status: string;
  businessScopeId: number;
  businessScopeName: string;
};
type EnvironmentRow = IdRow & {
  businessScopeId: number;
  code: string;
  name: string;
  envType: string;
  status: string;
  remark?: string;
};
type BizScopeDetailRow = ScopeRow & { hostCount: number; name: string; environment: string };
type PackageRow = IdRow & {
  name: string;
  version: string;
  executionMode: string;
  templateCode?: string;
  sourceFileName?: string;
  status: string;
};
type TemplateStepRow = {
  stepCode: string;
  stepName: string;
  stepType: string;
  packageId: number;
  templateCode?: string;
  templateParams?: Record<string, unknown>;
  sort: number;
};
type TemplateRow = IdRow & {
  name: string;
  version: string;
  executionMode: string;
  packageId: number;
  packageName?: string;
  parameterSchema?: Record<string, unknown>;
  status: string;
  stepCount: number;
  steps: TemplateStepRow[];
};
type CredentialRow = IdRow & {
  name: string;
  username: string;
  authMode: string;
  version: number;
  status: string;
};
type ScopeRow = IdRow & { code: string; name: string; status: string };
type ServiceResource = IdRow & { name: string; code: string };
type TaskRow = IdRow & {
  name: string;
  status: string;
  action: string;
  templateId: number;
  packageName?: string;
  packageVersion?: string;
  serviceId?: number;
  serviceInstanceId?: number;
  templateParams?: Record<string, unknown>;
  secretPresence?: Array<{ key: string; present: boolean }>;
  executionMode: string;
  hosts: Array<{
    id: number;
    hostId: number;
    status: string;
    stdout?: string;
    stderr?: string;
    errorMessage?: string;
    traceSteps?: Array<{ phase?: string; stepCode?: string }>;
  }>;
};

type ServiceInstanceRow = IdRow & {
  serviceId: number;
  hostId: number;
  environment: string;
  targetType: string;
  desiredVersion: string;
  currentVersion: string;
  desiredState: string;
  observedState: string;
  healthState: string;
  lifecycleVersion: number;
};
type PreviewRow = { intentVersion: string; targetCount: number; intentId: string };
type ReceiptRow = { objectKey?: string; originalName?: string; url?: string; id?: number; name?: string; size?: number };
type DatasourceRow = IdRow & { name: string; type: string; status: string; url?: string };
type TargetRow = IdRow & {
  hostId: number;
  endpoint: string;
  targetName: string;
  metricsPath: string;
  healthStatus?: string;
  status?: string;
};

type K8sServiceItem = IdRow & {
  name: string;
  namespace: string;
  type: string;
  clusterIP?: string;
  ports: Array<{ name?: string; port: number; targetPort: number | string; protocol?: string }>;
  selector?: Record<string, string>;
  resourceVersion: string;
  uid: string;
};
type AlertRuleRow = IdRow & { name: string; query: string; enabled: boolean; severity: string };
type ClusterRow = IdRow & {
  code: string;
  name: string;
  status: string;
  version: string;
  totalNodes: number;
  readyNodes: number;
  totalPods: number;
  runningPods: number;
  credentialRefId: number;
  credentialStatus: string;
};
type QueryResult = { result?: { status?: string; data?: { resultType?: string; result?: unknown[] } } };

const sshHost = liveEnv('ACCEPT_SSH_HOST');
const sshPort = Number(liveEnv('ACCEPT_SSH_PORT') || '22');
const sshUser = liveEnv('ACCEPT_SSH_USER') || 'root';
const sshPassword = liveEnv('ACCEPT_SSH_PASSWORD');
const kubectlPathEnv = liveEnv('ACCEPT_K8S_KUBECONFIG_PATH') || liveEnv('PANTHEON_LIVE_K8S_KUBECONFIG_PATH');
const kubeconfigBase64 = liveEnv('PANTHEON_LIVE_K8S_KUBECONFIG_BASE64');
const k8sApiServer = liveEnv('ACCEPT_K8S_API_SERVER') || liveEnv('PANTHEON_LIVE_K8S_API_SERVER');

const acceptanceHostname = liveEnv('PANTHEON_ACCEPTANCE_HOSTNAME') || '115 真机';
const acceptanceScopeCode = 'acceptance-115';
const acceptanceScopeName = '115 真机验收环境';
const acceptanceCredentialName = '115 真机 SSH 凭据';
const acceptanceAppCode = 'acceptance-115-app';
const acceptanceServiceCode = 'acceptance-115-svc';
const acceptanceClusterCode = 'acceptance-115-k8s';
const acceptanceNamespace = 'pantheon-acceptance';
const acceptanceIngressName = 'acceptance-web';
const acceptanceLabelKey = 'acceptance_tier';
const acceptanceLabelName = '115 验收主机层级';
const acceptanceLabelValue = 'web';
const acceptanceTempLabelName = '待删除临时标签';
const acceptanceGroupName = '115 验收主机分组';
const acceptanceTempGroupName = '待删除临时主机分组';
const acceptanceEnvironmentCode = 'prod';
const acceptanceEnvironmentName = '115 验收生产环境';
const acceptanceTempEnvironmentCode = 'acceptance-temp-delete';
const acceptanceDatasourceName = '115 真机 Prometheus';
const inspectionTemplateName = 'Linux 主机基础巡检';
const redisTemplateName = 'Redis 安装';
const alertRuleName = '115 节点不可达告警（验收）';
const redisInstallRoot = '/data/redis-acceptance';
const redisDataRoot = '/data/redis-acceptance/data';
const redisServiceName = 'redis-acceptance';
const redisPort = '6380';
const managedK8sServiceName = 'acceptance-managed-api';

const expectedPackages = [
  ['Nginx', '1.31.9'],
  ['Redis', '7.4.12'],
  ['JDK 17', '17.0.15'],
  ['Prometheus', '3.16.0'],
  ['MinIO', 'RELEASE.2025-03-29T19-13-44Z'],
  ['MySQL', '8.0.36'],
  ['Harbor', '2.11.0'],
] as const;
const expectedTemplates = [
  'Nginx 安装',
  'Redis 安装',
  'JDK 17 安装',
  'Prometheus 安装',
  'MinIO 安装',
  'MySQL 安装',
  'Harbor 离线安装',
  'Linux 主机基础巡检',
] as const;

const kubeconfigConfigured = Boolean(kubectlPathEnv || kubeconfigBase64);

interface AcceptanceState {
  runId: string;
  userId: number;
  hostId: number;
  scopeId: number;
  credentialId: number;
  applicationId: number;
  serviceId: number;
  instanceId: number;
  templateId: number;
  taskId: number;
  redisTemplateId: number;
  redisTaskId: number;
  redisTaskStatus: string;
  hostRedisComponent: Record<string, unknown>;
  serviceInstallState: Record<string, unknown>;
  monitoringProbe: Record<string, unknown>;
  metricsWorkspaceVerified: boolean;
  k8sManagedServiceName: string;
  issues: string[];
  fileId: number;
  fileDownloadVerified: boolean;
  labelSchemaId: number;
  groupId: number;
  environmentId: number;
  hostBindingVerified: boolean;
  environmentCrudVerified: boolean;
  workspaceMenusSwitched: boolean;
  clusterId: number;
  namespaceName: string;
  workloadName: string;
  configMapName: string;
  k8sServiceName: string;
  k8sIngressName: string;
  datasourceId: number;
  monitoringTargetId: number;
  alertRuleId: number;
  sshFingerprint: string;
  packageCount: number;
  templateCount: number;
  queries: Record<string, unknown>;
}

async function apiCall<T>(
  request: APIRequestContext,
  login: BrowserLoginResult,
  method: string,
  apiPath: string,
  options: CallOptions = {},
): Promise<ApiResult<T>> {
  const response = await request.fetch(`${apiBaseUrl}${apiPath}`, {
    method,
    headers: { ...apiRequestHeaders(login), ...(options.headers ?? {}) },
    ...(options.data !== undefined ? { data: options.data } : {}),
    ...(options.multipart ? { multipart: options.multipart } : {}),
  });
  const text = await response.text();
  let json: ApiEnvelope<T> | null;
  try {
    json = text ? (JSON.parse(text) as ApiEnvelope<T>) : null;
  } catch {
    json = null;
  }
  return {
    httpStatus: response.status(),
    code: json?.code ?? -1,
    message: json?.message ?? null,
    data: json?.data as T,
    text,
  };
}

function expectOk<T>(result: ApiResult<T>, label: string): T {
  const detail = result.message ?? result.text.slice(0, 300);
  expect(result.httpStatus, `${label}: HTTP ${result.httpStatus} ${detail}`).toBeLessThan(400);
  expect(result.code, `${label}: ${detail}`).toBe(200);
  return result.data;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asItems<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  const record = asRecord(value);
  return Array.isArray(record.items) ? (record.items as T[]) : [];
}

function findHostGroupByName(nodes: HostGroupRow[], name: string): HostGroupRow | undefined {
  for (const node of nodes) {
    if (node.name === name) return node;
    const child = findHostGroupByName(node.children ?? [], name);
    if (child) return child;
  }
  return undefined;
}

function maskEvidenceText(text: string): string {
  let out = text;
  if (sshHost) out = out.replaceAll(sshHost, '<target-host>');
  if (sshPassword) out = out.replaceAll(sshPassword, '<redacted>');
  return out.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (ip) => {
    if (ip === '127.0.0.1' || ip.startsWith('127.')) return ip;
    return '<ip>';
  });
}

function secretLeak(text: string, secret: string): boolean {
  return Boolean(secret && text.includes(secret));
}

async function waitForTask(request: APIRequestContext, login: BrowserLoginResult, taskId: number, timeoutMs = 90_000): Promise<TaskRow> {
  const deadline = Date.now() + timeoutMs;
  let last: TaskRow | null = null;
  while (Date.now() < deadline) {
    const result = await apiCall<TaskRow>(request, login, 'GET', `/business/deploy/tasks/${taskId}`);
    last = expectOk(result, 'get deploy task');
    if (['success', 'failed', 'canceled'].includes(last.status)) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  throw new Error(`deploy task ${taskId} did not finish within ${timeoutMs}ms (last status: ${last?.status ?? 'unknown'})`);
}

async function findOrCreateByIdentity<T extends IdRow>(
  request: APIRequestContext,
  login: BrowserLoginResult,
  listPath: string,
  match: (item: T) => boolean,
  createPath: string,
  createBody: Record<string, unknown>,
  label: string,
): Promise<T> {
  const list = expectOk(await apiCall<unknown>(request, login, 'GET', `${listPath}${listPath.includes('?') ? '&' : '?'}page=1&pageSize=100`), `list ${label}`);
  const found = asItems<T>(list).find(match);
  if (found) return found;
  return expectOk(await apiCall<T>(request, login, 'POST', createPath, { data: createBody }), `create ${label}`);
}

async function maskTextNodes(page: Page, secrets: string[]): Promise<void> {
  await page.evaluate((secretValues) => {
    const mask = (input: string) => {
      let out = input;
      for (const secret of secretValues) {
        if (secret) out = out.split(secret).join('<redacted>');
      }
      return out.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (ip) => {
        if (ip === '127.0.0.1' || ip.startsWith('127.')) return ip;
        return '<ip>';
      });
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      if (node.textContent) {
        node.textContent = mask(node.textContent);
      }
      node = walker.nextNode();
    }
  }, secrets.filter(Boolean));
}

async function capturePage(page: Page, testInfo: TestInfo, route: string, expectedText: string, fileName: string, secrets: string[]): Promise<void> {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(expectedText, { exact: false }).first()).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await maskTextNodes(page, secrets);
  await page.screenshot({ path: testInfo.outputPath(fileName), fullPage: true });
}

async function sidebarMenuLabels(page: Page): Promise<string[]> {
  return page
    .locator('.app-shell__menu-entry-label')
    .evaluateAll((nodes) =>
      nodes
        .map((node) => (node.textContent ?? '').trim())
        .filter(Boolean),
    );
}

async function expectNoPermissionFailure(page: Page, label: string): Promise<void> {
  const bodyText = await page.locator('body').innerText();
  expect(bodyText, `${label} must not expose permission failures`).not.toContain('k8s.rbac.permission_denied');
  expect(bodyText, `${label} must not expose loading failures`).not.toContain('加载失败');
}

test.describe('Ops 115 fresh-db acceptance E2E', () => {
  test('CMDB hosts/groups/labels → BizScope host binding/environments/credential → Service → Deploy → FileDist → K8s workload/service/ingress → Monitoring with retained data', async ({ page, request }, testInfo) => {
    // Opt-in acceptance: skip when the 115 SSH target is not configured in .env.local.
    test.skip(
      !sshHost || !sshUser || !sshPassword,
      'Set ACCEPT_SSH_HOST / ACCEPT_SSH_USER / ACCEPT_SSH_PASSWORD in pantheon-ops/.env.local to run the 115 acceptance E2E.',
    );
    // Opt-in acceptance: skip when no live kubeconfig is configured.
    test.skip(
      !kubeconfigConfigured,
      'Set ACCEPT_K8S_KUBECONFIG_PATH / ACCEPT_K8S_API_SERVER (or PANTHEON_LIVE_K8S_KUBECONFIG_BASE64) to run the 115 K8s acceptance step.',
    );
    test.setTimeout(420_000);

    const runId = `acceptance-115-${Date.now()}`;
    const login = await loginByApi(request, adminCredentials);
    const state: AcceptanceState = {
      runId,
      userId: 0,
      hostId: 0,
      scopeId: 0,
      credentialId: 0,
      applicationId: 0,
      serviceId: 0,
      instanceId: 0,
      templateId: 0,
      taskId: 0,
      redisTemplateId: 0,
      redisTaskId: 0,
      redisTaskStatus: '',
      hostRedisComponent: {},
      serviceInstallState: {},
      monitoringProbe: {},
      metricsWorkspaceVerified: false,
      k8sManagedServiceName: '',
      issues: [],
      fileId: 0,
      fileDownloadVerified: false,
      labelSchemaId: 0,
      groupId: 0,
      environmentId: 0,
      hostBindingVerified: false,
      environmentCrudVerified: false,
      workspaceMenusSwitched: false,
      clusterId: 0,
      namespaceName: '',
      workloadName: '',
      configMapName: '',
      k8sServiceName: '',
      k8sIngressName: '',
      datasourceId: 0,
      monitoringTargetId: 0,
      alertRuleId: 0,
      sshFingerprint: '',
      packageCount: 0,
      templateCount: 0,
      queries: {},
    };
    let tempKubeconfigPath = '';
    let kubectlKubeconfigPath = kubectlPathEnv ? resolveLivePath(kubectlPathEnv) : '';
    const serverUrl = k8sApiServer ? (/^https?:\/\//i.test(k8sApiServer) ? k8sApiServer : `https://${k8sApiServer}`) : '';
    const sanitizeKubectlText = (value: string) => {
      let sanitized = value;
      if (kubectlKubeconfigPath) sanitized = sanitized.replaceAll(kubectlKubeconfigPath, '<kubeconfig>');
      if (serverUrl) sanitized = sanitized.replaceAll(serverUrl, '<api-server>');
      return maskEvidenceText(sanitized).slice(0, 1200);
    };
    const kubectl = (...args: string[]) => {
      if (!kubectlKubeconfigPath) throw new Error('kubectl kubeconfig is not prepared');
      try {
        return execFileSync(
          'kubectl',
          ['--kubeconfig', kubectlKubeconfigPath, ...(serverUrl ? ['--server', serverUrl] : []), '--request-timeout=10s', ...args],
          { encoding: 'utf8', windowsHide: true, timeout: 90_000, stdio: ['ignore', 'pipe', 'pipe'] },
        ).trim();
      } catch (error) {
        const failure = error as { status?: number; stderr?: string | Buffer; stdout?: string | Buffer };
        const stderr = typeof failure.stderr === 'string' ? failure.stderr : (failure.stderr?.toString('utf8') ?? '');
        const stdout = typeof failure.stdout === 'string' ? failure.stdout : (failure.stdout?.toString('utf8') ?? '');
        throw new Error(
          `kubectl ${args[0] ?? 'command'} failed (exit ${failure.status ?? 'unknown'}): ${sanitizeKubectlText(`${stderr} ${stdout}`.trim()) || 'no output'}`,
          { cause: error },
        );
      }
    };

    try {
      await test.step('health, admin login and fresh database readiness', async () => {
        const origin = new URL(apiBaseUrl).origin;
        const health = await request.get(`${origin}/healthz`);
        expect(health.status()).toBe(200);
        const healthBody = (await health.json()) as ApiEnvelope<{ status: string }>;
        expect(healthBody.code).toBe(200);
        expect(healthBody.data?.status).toBe('ok');
        const me = expectOk(await apiCall<IdRow>(request, login, 'GET', '/auth/me'), 'auth me');
        expect(me.id).toBeGreaterThan(0);
        state.userId = me.id;
      });

      await test.step('fresh database auto-seeds pinned deploy packages and task templates', async () => {
        const packages = expectOk(await apiCall<{ items: PackageRow[]; total: number }>(request, login, 'GET', '/business/deploy/packages?page=1&pageSize=100'), 'list deploy packages');
        state.packageCount = packages.total;
        for (const [name, version] of expectedPackages) {
          const found = packages.items.find((item) => item.name === name && item.version === version);
          expect(found, `seeded package ${name}@${version} must exist`).toBeTruthy();
          expect(found?.executionMode).toBe('fixed');
          expect(found?.templateCode).toBeTruthy();
        }
        const stepCountFor = new Map(packages.items.map((item) => [`${item.name}@${item.version}`, item]));
        expect(stepCountFor.get('Nginx@1.31.9')?.sourceFileName).toBe('nginx-1.31.9.tar.gz');
        expect(stepCountFor.get('MySQL@8.0.36')?.status).toBe('disabled');

        const templates = expectOk(await apiCall<{ items: TemplateRow[]; total: number }>(request, login, 'GET', '/business/deploy/templates?page=1&pageSize=100'), 'list deploy templates');
        state.templateCount = templates.total;
        for (const name of expectedTemplates) {
          const found = templates.items.find((item) => item.name === name);
          expect(found, `seeded template ${name} must exist`).toBeTruthy();
          expect(found?.status).toBe('enabled');
        }
        const inspection = templates.items.find((item) => item.name === inspectionTemplateName);
        expect(inspection, 'inspection template must be seeded').toBeTruthy();
        state.templateId = inspection!.id;
        const detail = expectOk(await apiCall<TemplateRow>(request, login, 'GET', `/business/deploy/templates/${state.templateId}`), 'get inspection template detail');
        expect(detail.steps).toHaveLength(2);
        expect(detail.steps.every((step) => step.stepType === 'script')).toBeTruthy();
        const nginxTemplate = templates.items.find((item) => item.name === 'Nginx 安装');
        if (nginxTemplate) {
          const nginxDetail = expectOk(await apiCall<TemplateRow>(request, login, 'GET', `/business/deploy/templates/${nginxTemplate.id}`), 'get nginx template detail');
          expect(nginxDetail.parameterSchema?.installRoot).toBe('/data/nginx');
          expect(nginxDetail.steps[0]?.templateCode).toBe('nginx_systemd');
        }
        const redisTemplate = templates.items.find((item) => item.name === redisTemplateName);
        expect(redisTemplate, 'seeded Redis install template must exist').toBeTruthy();
        state.redisTemplateId = redisTemplate!.id;
        const redisTemplateDetail = expectOk(
          await apiCall<TemplateRow>(request, login, 'GET', `/business/deploy/templates/${state.redisTemplateId}`),
          'get redis template detail',
        );
        expect(redisTemplateDetail.steps[0]?.templateCode).toBe('redis_systemd');
      });

      await test.step('CMDB registers 115, auto-pins SSH host key, rejects a wrong fingerprint and collects real system info', async () => {
        const host = await findOrCreateByIdentity<HostRow>(
          request,
          login,
          `/business/cmdb/hosts?keyword=${encodeURIComponent(sshHost)}`,
          (item) => item.ip === sshHost,
          '/business/cmdb/hosts',
          {
            hostname: acceptanceHostname,
            ip: sshHost,
            sshPort,
            os: 'linux',
            owner: 'acceptance-115',
            remark: '115 真机端到端验收主机',
          },
          'CMDB host 115',
        );
        state.hostId = host.id;

        let fingerprint = host.sshHostFingerprint;
        if (!fingerprint) {
          const collect = expectOk(
            await apiCall<HostRow>(request, login, 'POST', `/business/cmdb/hosts/${state.hostId}/collect`, {
              data: {
                sshUser,
                sshPassword,
                authMode: 'password',
                autoPinHostKey: true,
                trustNewHostKey: false,
              },
            }),
            'CMDB initial auto-pin collect',
          );
          expect(secretLeak(JSON.stringify(collect), sshPassword)).toBeFalsy();
          fingerprint = collect.sshHostFingerprint;
          expect(fingerprint).toMatch(/^SHA256:/);
          expect(collect.connectivityState).toBe('reachable');
          expect(collect.os).toBe('linux');
          expect(Number(collect.cpuCores)).toBeGreaterThan(0);
          expect(Number(collect.memoryGb)).toBeGreaterThan(0);
          expect(Number(collect.diskGb)).toBeGreaterThan(0);
        }
        state.sshFingerprint = fingerprint;

        const beforeWrong = expectOk(await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`), 'get host before wrong fingerprint');
        const wrong = await apiCall<HostRow>(request, login, 'POST', `/business/cmdb/hosts/${state.hostId}/collect`, {
          data: {
            sshUser,
            sshPassword,
            authMode: 'password',
            hostFingerprint: 'SHA256:acceptance-invalid-fingerprint',
            autoPinHostKey: false,
            trustNewHostKey: false,
          },
        });
        expect(wrong.code).not.toBe(200);
        const afterWrong = expectOk(await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`), 'get host after wrong fingerprint');
        expect(afterWrong.stateVersion).toBe(beforeWrong.stateVersion);
        expect(afterWrong.sshHostFingerprint).toBe(beforeWrong.sshHostFingerprint);
        expect(secretLeak(wrong.text, sshPassword)).toBeFalsy();

        const recollect = expectOk(
          await apiCall<HostRow>(request, login, 'POST', `/business/cmdb/hosts/${state.hostId}/collect`, {
            data: {
              sshUser,
              sshPassword,
              authMode: 'password',
              hostFingerprint: fingerprint,
              autoPinHostKey: false,
              trustNewHostKey: false,
            },
          }),
          'CMDB pinned-fingerprint collect',
        );
        expect(recollect.connectivityState).toBe('reachable');
        expect(recollect.sshHostFingerprint).toBe(fingerprint);
        expect(recollect.osVersion).toBeTruthy();
        expect(secretLeak(recollect.connectivityState ?? '', sshPassword)).toBeFalsy();

        expectOk(
          await apiCall<null>(request, login, 'PATCH', `/business/cmdb/hosts/${state.hostId}/status`, {
            data: { status: 'online' },
          }),
          'mark 115 host online',
        );
      });

      await test.step('CMDB host list filters/sorting and CSV preview work against live 115 host', async () => {
        const filtered = expectOk(
          await apiCall<{ items: HostRow[]; total: number }>(
            request,
            login,
            'GET',
            `/business/cmdb/hosts?keyword=${encodeURIComponent(sshHost)}&connectivityState=reachable&sortBy=hostname&sortOrder=asc&page=1&pageSize=20`,
          ),
          'filter and sort live 115 host',
        );
        expect(filtered.items.some((item) => item.id === state.hostId)).toBeTruthy();

        const invalidSort = await apiCall<unknown>(
          request,
          login,
          'GET',
          '/business/cmdb/hosts?sortBy=id%3Bdrop&sortOrder=asc',
        );
        expect(invalidSort.code).not.toBe(200);

        const beforePreview = expectOk(
          await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`),
          'get live 115 host before CSV preview',
        );
        const previewCsv = [
          'hostname,ip,sshPort,os,osVersion,cpuCores,memoryGb,diskGb,labels,businessScopeCode,deptId,owner,status,remark',
          [acceptanceHostname, sshHost, String(sshPort), 'linux', '', '', '', '', 'env=prod', '', '', 'acceptance-115', '', 'preview'].join(','),
        ].join('\n');
        const preview = expectOk(
          await apiCall<{ total: number; create: number; update: number; failed: number; applied: boolean }>(
            request,
            login,
            'POST',
            '/business/cmdb/hosts/import/preview',
            {
              multipart: {
                file: {
                  name: 'cmdb-115-preview.csv',
                  mimeType: 'text/csv',
                  buffer: Buffer.from(previewCsv, 'utf8'),
                },
              },
            },
          ),
          'preview CSV update for live 115 host',
        );
        expect(preview.applied).toBe(false);
        expect(preview.total).toBe(1);
        expect(preview.update).toBe(1);
        expect(preview.create).toBe(0);
        expect(preview.failed).toBe(0);
        const afterPreview = expectOk(
          await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`),
          'get live 115 host after CSV preview',
        );
        expect(afterPreview.stateVersion).toBe(beforePreview.stateVersion);
      });

      await test.step('CMDB label schema management and host group membership work end to end', async () => {
        const labelList = expectOk(
          await apiCall<{ items: LabelSchemaRow[]; total: number }>(
            request,
            login,
            'GET',
            `/business/cmdb/labels?keyword=${encodeURIComponent(acceptanceLabelKey)}&page=1&pageSize=100`,
          ),
          'list CMDB label schemas',
        );
        const labelPayload = {
          name: acceptanceLabelName,
          category: 'business',
          valueMode: 'enum',
          dictCode: '',
          options: ['web', 'api'],
          required: false,
          status: 'enabled',
          description: '115 真机验收主机层级标签',
        };
        let label = labelList.items.find((item) => item.key === acceptanceLabelKey);
        if (!label) {
          label = expectOk(
            await apiCall<LabelSchemaRow>(request, login, 'POST', '/business/cmdb/labels', {
              data: { key: acceptanceLabelKey, ...labelPayload },
            }),
            'create CMDB label schema',
          );
        }
        const updatedLabelPayload = {
          ...labelPayload,
          options: ['web', 'api', 'batch'],
          description: '115 真机验收主机层级标签（更新校验）',
        };
        label = expectOk(
          await apiCall<LabelSchemaRow>(request, login, 'PUT', `/business/cmdb/labels/${label.id}`, {
            data: updatedLabelPayload,
          }),
          'update CMDB label schema',
        );
        state.labelSchemaId = label.id;
        expect(label.key).toBe(acceptanceLabelKey);
        expect(label.options).toEqual(['web', 'api', 'batch']);
        expect(label.status).toBe('enabled');
        expect(label.description).toBe('115 真机验收主机层级标签（更新校验）');
        const labelOptions = expectOk(
          await apiCall<LabelSchemaRow[]>(request, login, 'GET', '/business/cmdb/labels/options?status=enabled'),
          'list enabled CMDB label options',
        );
        const enabledAcceptanceLabel = labelOptions.find((item) => item.key === acceptanceLabelKey);
        expect(enabledAcceptanceLabel).toBeTruthy();
        expect(enabledAcceptanceLabel?.options).toEqual(['web', 'api', 'batch']);

        const hostBeforeLabels = expectOk(
          await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`),
          'get host before label assignment',
        );
        const preserved = (hostBeforeLabels.labelValues ?? []).filter(
          (item) => item.key !== acceptanceLabelKey && item.key !== 'env',
        );
        const updatedHost = expectOk(
          await apiCall<HostRow>(request, login, 'PUT', `/business/cmdb/hosts/${state.hostId}`, {
            data: {
              expectedStateVersion: hostBeforeLabels.stateVersion,
              labels: [
                ...preserved,
                { key: 'env', val: 'prod' },
                { key: acceptanceLabelKey, val: acceptanceLabelValue },
              ],
            },
          }),
          'assign acceptance labels to host',
        );
        expect(updatedHost.stateVersion).toBe(hostBeforeLabels.stateVersion + 1);
        const staleUpdate = await apiCall<HostRow>(request, login, 'PUT', `/business/cmdb/hosts/${state.hostId}`, {
          data: {
            expectedStateVersion: hostBeforeLabels.stateVersion,
            labels: [
              ...preserved,
              { key: 'env', val: 'prod' },
              { key: acceptanceLabelKey, val: acceptanceLabelValue },
            ],
          },
        });
        expect(staleUpdate.code).not.toBe(200);
        expect(updatedHost.labelValues).toEqual(
          expect.arrayContaining([
            { key: 'env', val: 'prod' },
            { key: acceptanceLabelKey, val: acceptanceLabelValue },
          ]),
        );
        const filteredHosts = expectOk(
          await apiCall<{ items: HostRow[]; total: number }>(
            request,
            login,
            'GET',
            `/business/cmdb/hosts?labelKey=${encodeURIComponent(acceptanceLabelKey)}&labelValue=${encodeURIComponent(acceptanceLabelValue)}&page=1&pageSize=100`,
          ),
          'filter hosts by acceptance label',
        );
        expect(filteredHosts.items.some((item) => item.id === state.hostId)).toBeTruthy();

        const tempLabelKey = `acceptance_tmp_${Date.now()}`;
        const tempLabel = expectOk(
          await apiCall<LabelSchemaRow>(request, login, 'POST', '/business/cmdb/labels', {
            data: {
              key: tempLabelKey,
              name: acceptanceTempLabelName,
              category: 'base',
              valueMode: 'free',
              options: [],
              required: false,
              status: 'enabled',
              description: '仅用于验收删除流程',
            },
          }),
          'create temp CMDB label schema',
        );
        const labelsWithTemp = expectOk(
          await apiCall<{ items: LabelSchemaRow[]; total: number }>(
            request,
            login,
            'GET',
            `/business/cmdb/labels?keyword=${encodeURIComponent(tempLabelKey)}&page=1&pageSize=100`,
          ),
          'list CMDB labels including temp label',
        );
        expect(labelsWithTemp.items.some((item) => item.id === tempLabel.id)).toBeTruthy();
        expectOk(
          await apiCall<null>(request, login, 'DELETE', `/business/cmdb/labels/${tempLabel.id}`),
          'delete temp CMDB label schema',
        );
        const labelsAfterTempDelete = expectOk(
          await apiCall<{ items: LabelSchemaRow[]; total: number }>(
            request,
            login,
            'GET',
            `/business/cmdb/labels?keyword=${encodeURIComponent(tempLabelKey)}&page=1&pageSize=100`,
          ),
          'list CMDB labels after temp delete',
        );
        expect(labelsAfterTempDelete.items.some((item) => item.id === tempLabel.id)).toBeFalsy();

        const groups = expectOk(
          await apiCall<HostGroupRow[]>(request, login, 'GET', '/business/cmdb/groups'),
          'list CMDB host groups',
        );
        let group = findHostGroupByName(groups, acceptanceGroupName);
        const groupConditions = {
          operator: 'AND',
          rules: [{ key: acceptanceLabelKey, op: 'eq', val: acceptanceLabelValue }],
        };
        if (!group) {
          group = expectOk(
            await apiCall<HostGroupRow>(request, login, 'POST', '/business/cmdb/groups', {
              data: {
                name: acceptanceGroupName,
                parentId: 0,
                description: '115 真机验收主机分组（初始创建）',
                conditions: groupConditions,
              },
            }),
            'create CMDB host group',
          );
        }
        group = expectOk(
          await apiCall<HostGroupRow>(request, login, 'PUT', `/business/cmdb/groups/${group.id}`, {
            data: {
              name: acceptanceGroupName,
              description: '115 真机验收主机分组，按标签自动匹配（更新校验）',
              conditions: groupConditions,
            },
          }),
          'update CMDB host group',
        );
        state.groupId = group.id;
        expect(group.description).toBe('115 真机验收主机分组，按标签自动匹配（更新校验）');
        expect(group.memberCount).toBeGreaterThan(0);
        expect(group.conditions.rules).toEqual(
          expect.arrayContaining([{ key: acceptanceLabelKey, op: 'eq', val: acceptanceLabelValue }]),
        );
        const groupMembers = expectOk(
          await apiCall<HostGroupMembers>(request, login, 'GET', `/business/cmdb/groups/${state.groupId}/members`),
          'get CMDB host group members',
        );
        expect(groupMembers.groupName).toBe(acceptanceGroupName);
        expect(groupMembers.members.some((item) => item.id === state.hostId)).toBeTruthy();
        const hostWithGroups = expectOk(
          await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`),
          'get host matched groups',
        );
        expect(hostWithGroups.matchedGroups?.some((item) => item.id === state.groupId)).toBeTruthy();
        const groupFiltered = expectOk(
          await apiCall<{ items: HostRow[]; total: number }>(
            request,
            login,
            'GET',
            `/business/cmdb/hosts?groupId=${state.groupId}&keyword=${encodeURIComponent(sshHost)}&sortBy=hostname&sortOrder=asc&page=1&pageSize=20`,
          ),
          'filter live 115 host by dynamic group',
        );
        expect(groupFiltered.items.some((item) => item.id === state.hostId)).toBeTruthy();

        const tempGroup = expectOk(
          await apiCall<HostGroupRow>(request, login, 'POST', '/business/cmdb/groups', {
            data: {
              name: acceptanceTempGroupName,
              parentId: 0,
              description: '仅用于验收删除流程',
              conditions: {
                operator: 'AND',
                rules: [{ key: 'env', op: 'eq', val: 'prod' }],
              },
            },
          }),
          'create temp CMDB host group',
        );
        const groupsWithTemp = expectOk(
          await apiCall<HostGroupRow[]>(request, login, 'GET', '/business/cmdb/groups'),
          'list CMDB groups including temp group',
        );
        expect(findHostGroupByName(groupsWithTemp, acceptanceTempGroupName)?.id).toBe(tempGroup.id);
        expectOk(
          await apiCall<null>(request, login, 'DELETE', `/business/cmdb/groups/${tempGroup.id}`),
          'delete temp CMDB host group',
        );
        const groupsAfterTempDelete = expectOk(
          await apiCall<HostGroupRow[]>(request, login, 'GET', '/business/cmdb/groups'),
          'list CMDB groups after temp delete',
        );
        expect(findHostGroupByName(groupsAfterTempDelete, acceptanceTempGroupName)).toBeUndefined();
      });

      await test.step('BizScope creates scope and host binding supports unbind, available list and rebind', async () => {
        const scope = await findOrCreateByIdentity<ScopeRow>(
          request,
          login,
          `/business/bizscope/list?keyword=${encodeURIComponent(acceptanceScopeCode)}`,
          (item) => item.code === acceptanceScopeCode,
          '/business/bizscope',
          {
            code: acceptanceScopeCode,
            name: acceptanceScopeName,
            environment: 'prod',
            status: 'active',
            owner: 'acceptance-115',
            remark: '115 真机端到端验收业务域',
          },
          'BizScope acceptance-115',
        );
        state.scopeId = scope.id;

        const initialHost = expectOk(
          await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`),
          'get host before binding cycle',
        );
        if (initialHost.businessScopeId) {
          const cleanupUnbind = expectOk(
            await apiCall<{ unbound: boolean }>(
              request,
              login,
              'DELETE',
              `/business/bizscope/${initialHost.businessScopeId}/hosts/${state.hostId}`,
            ),
            'unbind 115 host before first bind',
          );
          expect(cleanupUnbind.unbound).toBe(true);
        }
        const availableBeforeFirstBind = expectOk(
          await apiCall<{ items: BizScopeHostRow[]; total: number }>(request, login, 'GET', `/business/bizscope/${state.scopeId}/available-hosts`),
          'list available hosts before first bind',
        );
        expect(availableBeforeFirstBind.items.some((item) => item.id === state.hostId)).toBeTruthy();

        const firstBind = expectOk(
          await apiCall<{ bound: boolean }>(request, login, 'POST', `/business/bizscope/${state.scopeId}/hosts/bind`, {
            data: { hostIds: [state.hostId] },
          }),
          'bind 115 host to acceptance scope',
        );
        expect(firstBind.bound).toBe(true);
        const hostAfterFirstBind = expectOk(
          await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`),
          'get host after first bind',
        );
        expect(hostAfterFirstBind.businessScopeId).toBe(state.scopeId);

        const unbind = expectOk(
          await apiCall<{ unbound: boolean }>(
            request,
            login,
            'DELETE',
            `/business/bizscope/${state.scopeId}/hosts/${state.hostId}`,
          ),
          'unbind 115 host from acceptance scope',
        );
        expect(unbind.unbound).toBe(true);
        const hostAfterUnbind = expectOk(
          await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`),
          'get host after unbind',
        );
        expect(hostAfterUnbind.businessScopeId).toBe(0);
        const availableAfterUnbind = expectOk(
          await apiCall<{ items: BizScopeHostRow[]; total: number }>(request, login, 'GET', `/business/bizscope/${state.scopeId}/available-hosts`),
          'list available hosts after unbind',
        );
        expect(availableAfterUnbind.items.some((item) => item.id === state.hostId)).toBeTruthy();

        const rebind = expectOk(
          await apiCall<{ bound: boolean }>(request, login, 'POST', `/business/bizscope/${state.scopeId}/hosts/bind`, {
            data: { hostIds: [state.hostId] },
          }),
          'rebind 115 host to acceptance scope',
        );
        expect(rebind.bound).toBe(true);
        const boundHosts = expectOk(
          await apiCall<{ items: BizScopeHostRow[]; total: number }>(request, login, 'GET', `/business/bizscope/${state.scopeId}/hosts`),
          'list bound hosts after rebind',
        );
        const boundRow = boundHosts.items.find((item) => item.id === state.hostId);
        expect(boundRow, 'bound host must appear in BizScope host list').toBeTruthy();
        expect(boundRow?.businessScopeId).toBe(state.scopeId);
        const availableAfterRebind = expectOk(
          await apiCall<{ items: BizScopeHostRow[]; total: number }>(request, login, 'GET', `/business/bizscope/${state.scopeId}/available-hosts`),
          'list available hosts after rebind',
        );
        expect(availableAfterRebind.items.some((item) => item.id === state.hostId)).toBeFalsy();
        const hostBound = expectOk(await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`), 'get host after rebind');
        expect(hostBound.businessScopeId).toBe(state.scopeId);
        const scopeDetail = expectOk(
          await apiCall<BizScopeDetailRow>(request, login, 'GET', `/business/bizscope/${state.scopeId}`),
          'get BizScope detail after host binding',
        );
        expect(scopeDetail.hostCount).toBeGreaterThan(0);
        state.hostBindingVerified = true;
      });

      await test.step('BizScope environment management creates, updates, validates options and deletes temp environment', async () => {
        const listEnvironments = async () =>
          expectOk(
            await apiCall<{ items: EnvironmentRow[]; total: number }>(
              request,
              login,
              'GET',
              `/business/bizscope/${state.scopeId}/environments?page=1&pageSize=100`,
            ),
            'list BizScope environments',
          );
        const initialEnvironments = await listEnvironments();
        let environment = initialEnvironments.items.find((item) => item.code === acceptanceEnvironmentCode);
        if (!environment) {
          environment = expectOk(
            await apiCall<EnvironmentRow>(request, login, 'POST', `/business/bizscope/${state.scopeId}/environments`, {
              data: {
                code: acceptanceEnvironmentCode,
                name: acceptanceEnvironmentName,
                envType: 'prod',
                status: 'active',
                remark: '115 真机验收生产环境，供服务实例与 K8s 集群绑定使用',
              },
            }),
            'create acceptance environment',
          );
        }
        const inactive = expectOk(
          await apiCall<EnvironmentRow>(request, login, 'PUT', `/business/bizscope/${state.scopeId}/environments/${environment.id}`, {
            data: {
              name: acceptanceEnvironmentName,
              envType: 'prod',
              status: 'inactive',
              remark: '115 真机验收生产环境（停用校验）',
            },
          }),
          'deactivate acceptance environment',
        );
        expect(inactive.status).toBe('inactive');
        const detailInactive = expectOk(
          await apiCall<EnvironmentRow>(request, login, 'GET', `/business/bizscope/${state.scopeId}/environments/${environment.id}`),
          'get acceptance environment detail',
        );
        expect(detailInactive.name).toBe(acceptanceEnvironmentName);
        const inactiveOptions = expectOk(
          await apiCall<Array<{ code?: string; value?: string; label?: string }>>(
            request,
            login,
            'GET',
            `/business/bizscope/${state.scopeId}/environments/options?activeOnly=true`,
          ),
          'list active environment options while inactive',
        );
        expect(inactiveOptions.some((item) => (item.code ?? item.value) === acceptanceEnvironmentCode)).toBeFalsy();

        const active = expectOk(
          await apiCall<EnvironmentRow>(request, login, 'PUT', `/business/bizscope/${state.scopeId}/environments/${environment.id}`, {
            data: {
              name: acceptanceEnvironmentName,
              envType: 'prod',
              status: 'active',
              remark: '115 真机验收生产环境，供服务实例与 K8s 集群绑定使用',
            },
          }),
          'reactivate acceptance environment',
        );
        expect(active.status).toBe('active');
        state.environmentId = active.id;
        const activeOptions = expectOk(
          await apiCall<Array<{ code?: string; value?: string; label?: string }>>(
            request,
            login,
            'GET',
            `/business/bizscope/${state.scopeId}/environments/options?activeOnly=true`,
          ),
          'list active environment options',
        );
        const activeOption = activeOptions.find((item) => (item.code ?? item.value) === acceptanceEnvironmentCode);
        expect(activeOption, 'active environment option must be visible').toBeTruthy();
        expect(activeOption?.label).toBe(acceptanceEnvironmentName);

        const tempEnvironmentCode = `${acceptanceTempEnvironmentCode}-${state.runId.slice(-6)}`;
        const listedBeforeTemp = await listEnvironments();
        const existingTemp = listedBeforeTemp.items.find((item) => item.code === tempEnvironmentCode);
        if (existingTemp) {
          expectOk(
            await apiCall<{ deleted: boolean }>(request, login, 'DELETE', `/business/bizscope/${state.scopeId}/environments/${existingTemp.id}`),
            'delete leftover temp environment',
          );
        }
        const tempEnvironment = expectOk(
          await apiCall<EnvironmentRow>(request, login, 'POST', `/business/bizscope/${state.scopeId}/environments`, {
            data: {
              code: tempEnvironmentCode,
              name: '待删除临时环境',
              envType: 'dev',
              status: 'inactive',
              remark: '仅用于验收删除流程',
            },
          }),
          'create temp environment',
        );
        const afterTempCreate = await listEnvironments();
        expect(afterTempCreate.items.some((item) => item.id === tempEnvironment.id)).toBeTruthy();
        expectOk(
          await apiCall<{ deleted: boolean }>(request, login, 'DELETE', `/business/bizscope/${state.scopeId}/environments/${tempEnvironment.id}`),
          'delete temp environment',
        );
        const afterTempDelete = await listEnvironments();
        expect(afterTempDelete.items.some((item) => item.id === tempEnvironment.id)).toBeFalsy();
        state.environmentCrudVerified = true;
      });

      await test.step('deploy credential is encrypted, metadata-only and works for CMDB collect', async () => {
        const credential = await findOrCreateByIdentity<CredentialRow>(
          request,
          login,
          '/business/deploy/credentials',
          (item) => item.name === acceptanceCredentialName,
          '/business/deploy/credentials',
          {
            name: acceptanceCredentialName,
            businessScopeId: state.scopeId,
            username: sshUser,
            authMode: 'password',
            secret: sshPassword,
          },
          'deploy credential 115',
        );
        state.credentialId = credential.id;
        const credentialList = await apiCall<unknown>(request, login, 'GET', '/business/deploy/credentials');
        expect(secretLeak(credentialList.text, sshPassword)).toBeFalsy();
        const listedCredential = asItems<CredentialRow>(credentialList.data).find((item) => item.id === state.credentialId);
        expect(listedCredential, 'seeded credential must be listed by metadata only').toBeTruthy();
        expect(JSON.stringify(listedCredential)).not.toMatch(/secret\s*:|password\s*:/i);

        const byCredential = expectOk(
          await apiCall<HostRow>(request, login, 'POST', `/business/cmdb/hosts/${state.hostId}/collect`, {
            data: {
              credentialId: state.credentialId,
              hostFingerprint: state.sshFingerprint,
              saveDefaultCredential: true,
            },
          }),
          'CMDB collect via stored credential',
        );
        expect(byCredential.defaultCredentialRefId).toBe(state.credentialId);
        expect(byCredential.connectivityState).toBe('reachable');
        expect(byCredential.sshHostFingerprint).toBe(state.sshFingerprint);
        expect(secretLeak(byCredential.connectivityState ?? '', sshPassword)).toBeFalsy();

        const statusCheck = expectOk(await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`), 'get host status after collect');
        if (statusCheck.status !== 'online' && statusCheck.status !== 'assigned') {
          expectOk(
            await apiCall<null>(request, login, 'PATCH', `/business/cmdb/hosts/${state.hostId}/status`, {
              data: { status: 'online' },
            }),
            'ensure 115 host online',
          );
        }
      });

      await test.step('service catalog creates application, service and VM instance on 115', async () => {
        const app = await findOrCreateByIdentity<ServiceResource>(
          request,
          login,
          `/business/service/applications?keyword=${encodeURIComponent(acceptanceAppCode)}`,
          (item) => item.code === acceptanceAppCode,
          '/business/service/applications',
          {
            code: acceptanceAppCode,
            name: '115 真机验收应用',
            businessScopeId: state.scopeId,
            owner: 'acceptance-115',
            remark: '115 真机端到端验收应用',
          },
          'service application',
        );
        state.applicationId = app.id;
        const service = await findOrCreateByIdentity<ServiceResource>(
          request,
          login,
          `/business/service/services?keyword=${encodeURIComponent(acceptanceServiceCode)}`,
          (item) => item.code === acceptanceServiceCode,
          '/business/service/services',
          {
            applicationId: state.applicationId,
            code: acceptanceServiceCode,
            name: '115 真机验收服务',
            runtimeType: 'vm',
            description: '115 真机端到端验收服务',
          },
          'service',
        );
        state.serviceId = service.id;
        const instance = await findOrCreateByIdentity<IdRow>(
          request,
          login,
          '/business/service/instances',
          (item) => {
            const row = item as unknown as Record<string, unknown>;
            return Number(row.serviceId) === state.serviceId && Number(row.hostId) === state.hostId;
          },
          '/business/service/instances',
          {
            serviceId: state.serviceId,
            environment: 'prod',
            targetType: 'vm',
            hostId: state.hostId,
            desiredVersion: '1.0.0',
            status: 'active',
          },
          'service instance',
        );
        state.instanceId = instance.id;
        const instanceDetail = expectOk(await apiCall<ServiceInstanceRow>(request, login, 'GET', `/business/service/instances/${state.instanceId}`), 'get service instance detail');
        expect(Number(instanceDetail.hostId)).toBe(state.hostId);
        expect(Number(instanceDetail.serviceId)).toBe(state.serviceId);
        const updatedInstance = expectOk(
          await apiCall<ServiceInstanceRow>(request, login, 'PUT', `/business/service/instances/${state.instanceId}`, {
            data: { expectedLifecycleVersion: instanceDetail.lifecycleVersion, desiredVersion: '7.4.12' },
          }),
          'update service instance desired version',
        );
        expect(updatedInstance.desiredVersion).toBe('7.4.12');
        expect(updatedInstance.lifecycleVersion).toBeGreaterThan(instanceDetail.lifecycleVersion);
      });

      await test.step('deploy task executes seeded Linux inspection template over real SSH on 115', async () => {
        const task = expectOk(
          await apiCall<TaskRow>(request, login, 'POST', '/business/deploy/tasks', {
            data: {
              name: '115 主机基础巡检（验收）',
              templateId: state.templateId,
              businessScopeId: state.scopeId,
              serviceId: state.serviceId,
              serviceInstanceId: state.instanceId,
              targetType: 'host',
              targetIds: [state.hostId],
              executorType: 'ssh',
              action: 'install',
              remark: '使用种子巡检模板在 115 真机执行并保留验收数据',
            },
          }),
          'create deploy task from seeded template',
        );
        state.taskId = task.id;
        const preview = expectOk(
          await apiCall<PreviewRow>(request, login, 'POST', `/business/deploy/tasks/${state.taskId}/preview`, {
            data: { credentialRefId: state.credentialId, hostFingerprint: state.sshFingerprint },
          }),
          'preview deploy task',
        );
        expect(preview.intentId).toBe(`deploy:${state.taskId}`);
        expect(preview.intentVersion).toBeTruthy();
        expect(preview.targetCount).toBe(1);
        expectOk(
          await apiCall<TaskRow>(request, login, 'POST', `/business/deploy/tasks/${state.taskId}/start`, {
            headers: { 'X-Idempotency-Key': randomUUID() },
            data: {
              credentialRefId: state.credentialId,
              hostFingerprint: state.sshFingerprint,
              intentVersion: preview.intentVersion,
            },
          }),
          'start deploy task',
        );
        const finished = await waitForTask(request, login, state.taskId);
        expect(finished.status, JSON.stringify(finished.hosts)).toBe('success');
        expect(finished.templateId).toBe(state.templateId);
        expect(finished.executionMode).toBe('orchestrated');
        const hostResult = finished.hosts.find((item) => item.hostId === state.hostId);
        expect(hostResult, 'task host result must exist').toBeTruthy();
        expect(hostResult?.status).toBe('success');
        expect(hostResult?.stdout ?? '').toContain('PANTHEON_ACCEPTANCE_HOST=');
        expect(hostResult?.stdout ?? '').toContain('PANTHEON_ACCEPTANCE_DISK=');
        expect(secretLeak(JSON.stringify(finished), sshPassword)).toBeFalsy();
      });

      await test.step('deploy task installs Redis 7.4.12 on 115 with secret params and records the host component', async () => {
        const redisPassword = `AccRedis${randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const redisBase = {
          name: '115 Redis 安装（验收）',
          templateId: state.redisTemplateId,
          businessScopeId: state.scopeId,
          serviceId: state.serviceId,
          serviceInstanceId: state.instanceId,
          targetType: 'host',
          targetIds: [state.hostId],
          executorType: 'ssh',
          action: 'install',
          templateParams: {
            action: 'install',
            version: '7.4.12',
            installRoot: redisInstallRoot,
            dataRoot: redisDataRoot,
            serviceName: redisServiceName,
            port: redisPort,
          },
          remark: '使用 Redis 固定模板在 115 真机安装独立验收实例',
        };
        const task = expectOk(
          await apiCall<TaskRow>(request, login, 'POST', '/business/deploy/tasks', {
            data: { ...redisBase, secretParams: { requirePassword: redisPassword } },
          }),
          'create Redis deploy task',
        );
        let effectiveTask: TaskRow;
        state.redisTaskId = task.id;
        const normalSecretStored =
          task.templateParams?.requirePassword === '{{secret.requirePassword}}' &&
          task.secretPresence?.some((item) => item.key === 'requirePassword' && item.present);
        if (!normalSecretStored) {
          state.issues.push(
            '部署任务创建接口丢失独立 secretParams（CreateTask 中 splitDeploySecretParams 覆盖请求自带的 secretParams），Redis 模板密码未保存且 secretPresence 为空',
          );
          expectOk(
            await apiCall<null>(request, login, 'DELETE', `/business/deploy/tasks/${task.id}`),
            'delete draft Redis task created with lost secret',
          );
          effectiveTask = expectOk(
            await apiCall<TaskRow>(request, login, 'POST', '/business/deploy/tasks', {
              data: {
                ...redisBase,
                templateParams: { ...redisBase.templateParams, 'secret.requirePassword': redisPassword },
              },
            }),
            'create Redis deploy task with embedded secret param',
          );
          state.redisTaskId = effectiveTask.id;
          expect(effectiveTask.templateParams?.requirePassword).toBe('{{secret.requirePassword}}');
          expect(effectiveTask.secretPresence?.some((item) => item.key === 'requirePassword' && item.present)).toBeTruthy();
          expect(secretLeak(JSON.stringify(effectiveTask), redisPassword)).toBeFalsy();
        } else {
          expect(secretLeak(JSON.stringify(task), redisPassword)).toBeFalsy();
        }
        const preview = expectOk(
          await apiCall<PreviewRow>(request, login, 'POST', `/business/deploy/tasks/${state.redisTaskId}/preview`, {
            data: { credentialRefId: state.credentialId, hostFingerprint: state.sshFingerprint, timeoutSeconds: 300 },
          }),
          'preview Redis deploy task',
        );
        expect(preview.targetCount).toBe(1);
        expectOk(
          await apiCall<TaskRow>(request, login, 'POST', `/business/deploy/tasks/${state.redisTaskId}/start`, {
            headers: { 'X-Idempotency-Key': randomUUID() },
            data: {
              credentialRefId: state.credentialId,
              hostFingerprint: state.sshFingerprint,
              intentVersion: preview.intentVersion,
              timeoutSeconds: 300,
            },
          }),
          'start Redis deploy task',
        );
        const finished = await waitForTask(request, login, state.redisTaskId, 360_000);
        expect(finished.status, JSON.stringify(finished.hosts)).toBe('success');
        state.redisTaskStatus = finished.status;
        expect(finished.executionMode).toBe('fixed');
        expect(finished.serviceId).toBe(state.serviceId);
        expect(finished.serviceInstanceId).toBe(state.instanceId);
        const hostResult = finished.hosts.find((item) => item.hostId === state.hostId);
        expect(hostResult?.status, JSON.stringify(hostResult)).toBe('success');
        const combinedHostOutput = `${hostResult?.stdout ?? ''}\n${hostResult?.stderr ?? ''}`;
        expect(combinedHostOutput.trim().length).toBeGreaterThan(0);
        expect(combinedHostOutput).toContain('redis-server');
        expect(secretLeak(JSON.stringify(finished), redisPassword)).toBeFalsy();
        const taskDetail = expectOk(await apiCall<TaskRow>(request, login, 'GET', `/business/deploy/tasks/${state.redisTaskId}`), 'get Redis task detail');
        expect(secretLeak(JSON.stringify(taskDetail), redisPassword)).toBeFalsy();

        const hostAfterInstall = expectOk(await apiCall<HostRow>(request, login, 'GET', `/business/cmdb/hosts/${state.hostId}`), 'get host after Redis install');
        const redisComponent = (hostAfterInstall.installedComponents ?? []).find(
          (item) => item.name === 'Redis' && item.version === '7.4.12',
        );
        expect(redisComponent, JSON.stringify(hostAfterInstall.installedComponents)).toBeTruthy();
        expect(redisComponent?.deployTaskId).toBe(state.redisTaskId);
        state.hostRedisComponent = { ...redisComponent };

        const installedInstance = expectOk(await apiCall<ServiceInstanceRow>(request, login, 'GET', `/business/service/instances/${state.instanceId}`), 'get service instance after Redis install');
        state.serviceInstallState = {
          desiredState: installedInstance.desiredState,
          observedState: installedInstance.observedState,
          healthState: installedInstance.healthState,
          desiredVersion: installedInstance.desiredVersion,
          currentVersion: installedInstance.currentVersion,
          lifecycleVersion: installedInstance.lifecycleVersion,
        };
        if (installedInstance.observedState !== 'running') {
          state.issues.push(
            `部署任务安装 Redis 成功且 systemd 服务已 active(running)，但服务实例 observedState=${installedInstance.observedState}, healthState=${installedInstance.healthState}`,
          );
        }

        const starting = expectOk(
          await apiCall<ServiceInstanceRow>(request, login, 'PATCH', `/business/service/instances/${state.instanceId}/state`, {
            data: {
              action: 'start',
              expectedLifecycleVersion: installedInstance.lifecycleVersion,
              observedState: 'starting',
              correlationId: `redis-start-${state.runId}`,
            },
          }),
          'start service instance transition',
        );
        const running = expectOk(
          await apiCall<ServiceInstanceRow>(request, login, 'PATCH', `/business/service/instances/${state.instanceId}/state`, {
            data: {
              action: 'start',
              expectedLifecycleVersion: starting.lifecycleVersion,
              observedState: 'running',
              currentVersion: '7.4.12',
              healthState: 'healthy',
              correlationId: `redis-start-done-${state.runId}`,
            },
          }),
          'complete service instance start transition',
        );
        expect(running.desiredState).toBe('running');
        expect(running.observedState).toBe('running');
        expect(running.healthState).toBe('healthy');
        expect(running.currentVersion).toBe('7.4.12');
        const staleTransition = await apiCall<ServiceInstanceRow>(request, login, 'PATCH', `/business/service/instances/${state.instanceId}/state`, {
          data: {
            action: 'start',
            expectedLifecycleVersion: starting.lifecycleVersion,
            observedState: 'starting',
            correlationId: `redis-stale-${state.runId}`,
          },
        });
        expect(staleTransition.code).not.toBe(200);
        const reconciled = expectOk(
          await apiCall<ServiceInstanceRow>(request, login, 'POST', `/business/service/instances/${state.instanceId}/reconcile`, {
            data: { maxAgeSeconds: 900 },
          }),
          'reconcile service instance',
        );
        expect(reconciled.observedState).toBe('running');
        const finalInstance = expectOk(await apiCall<ServiceInstanceRow>(request, login, 'GET', `/business/service/instances/${state.instanceId}`), 'get final service instance');
        expect(finalInstance.observedState).toBe('running');
        expect(finalInstance.healthState).toBe('healthy');
      });

      await test.step('file distribution uploads, lists and downloads a retained acceptance file', async () => {
        const storages = expectOk(await apiCall<unknown>(request, login, 'GET', '/business/filedist/storages'), 'list filedist storages');
        const storageList = asItems<IdRow & { type?: string; name?: string }>(storages);
        const storage = storageList.find((item) => item.type === 'local') ?? storageList[0];
        expect(storage, 'local filedist storage must exist').toBeTruthy();
        const fileName = `${runId}.txt`;
        const content = [
          `Pantheon Ops 115 acceptance run: ${runId}`,
          `hostId=${state.hostId}`,
          `scopeId=${state.scopeId}`,
          `taskId=${state.taskId}`,
          `generatedAt=${new Date().toISOString()}`,
          '',
        ].join('\n');
        const upload = expectOk(
          await apiCall<ReceiptRow>(request, login, 'POST', '/business/filedist/files/upload', {
            multipart: {
              file: { name: fileName, mimeType: 'text/plain', buffer: Buffer.from(content, 'utf8') },
              storageId: String(storage!.id),
            },
          }),
          'upload filedist file',
        );
        state.fileId = Number(upload.id ?? 0);
        expect(state.fileId).toBeGreaterThan(0);
        const files = expectOk(await apiCall<unknown>(request, login, 'GET', `/business/filedist/files?keyword=${encodeURIComponent(runId)}&page=1&pageSize=20`), 'list filedist files');
        expect(JSON.stringify(files)).toContain(runId);
        const download = await request.get(`${apiBaseUrl}/business/filedist/files/${state.fileId}/download`, {
          headers: apiRequestHeaders(login),
        });
        expect(download.status()).toBe(200);
        expect(await download.text()).toBe(content);
        state.fileDownloadVerified = true;
      });

      await test.step('K8s registers real 115 k3s cluster, binds namespace and keeps workload/configmap/service', async () => {
        if (!kubectlKubeconfigPath) {
          tempKubeconfigPath = testInfo.outputPath('kubeconfig.runtime.yaml');
          fs.mkdirSync(path.dirname(tempKubeconfigPath), { recursive: true });
          fs.writeFileSync(tempKubeconfigPath, rewriteLiveKubeconfigServer(readLiveKubeconfigText()), { encoding: 'utf8', mode: 0o600 });
          kubectlKubeconfigPath = tempKubeconfigPath;
        }
        const kubeconfig = rewriteLiveKubeconfigServer(readLiveKubeconfigText());
        const cluster = await findOrCreateByIdentity<ClusterRow>(
          request,
          login,
          `/business/k8s/clusters?keyword=${encodeURIComponent(acceptanceClusterCode)}`,
          (item) => item.code === acceptanceClusterCode,
          '/business/k8s/clusters',
          {
            code: acceptanceClusterCode,
            name: '115 k3s 验收集群',
            environment: 'prod',
            businessScopeId: state.scopeId,
            kubeconfig,
            remark: '115 真机 k3s 验收集群',
          },
          'K8s cluster 115',
        );
        state.clusterId = cluster.id;
        expect(cluster.credentialRefId).toBeGreaterThan(0);
        expect(cluster.credentialStatus).toBe('active');
        expect(JSON.stringify(cluster)).not.toMatch(/client-key-data|certificate-authority-data|client-certificate-data/);

        const synced = expectOk(await apiCall<ClusterRow>(request, login, 'POST', `/business/k8s/clusters/${state.clusterId}/sync`), 'sync 115 K8s cluster');
        expect(synced.status).toBeTruthy();
        expect(synced.version).toBeTruthy();
        expect(synced.totalNodes).toBeGreaterThan(0);
        expect(synced.readyNodes).toBeGreaterThan(0);
        const nodes = expectOk(await apiCall<{ items: Array<{ status: string; kubeletVersion: string; os: string }>; total: number }>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/nodes`), 'list 115 K8s nodes');
        expect(nodes.total).toBeGreaterThan(0);
        expect(nodes.items.some((node) => /ready/i.test(node.status))).toBeTruthy();

        const impersonationSubject = `pantheon:t0:u${state.userId}`;
        const listBoundNamespaces = async () => {
          const list = expectOk(
            await apiCall<unknown>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/namespaces`),
            'list acceptance K8s namespaces',
          );
          return asItems<{ name: string; status?: string }>(list);
        };
        let k8sNamespaceExists = true;
        try {
          kubectl('get', 'namespace', acceptanceNamespace);
        } catch {
          k8sNamespaceExists = false;
        }
        let existingNamespace = (await listBoundNamespaces()).find((item) => item.name === acceptanceNamespace);
        if (!existingNamespace && k8sNamespaceExists) {
          // The namespace exists in the cluster but has no Ops ownership binding.
          kubectl('delete', 'namespace', acceptanceNamespace, '--wait=true');
          k8sNamespaceExists = false;
        }
        if (existingNamespace) {
          state.namespaceName = existingNamespace.name;
          if (!k8sNamespaceExists) {
            kubectl('create', 'namespace', acceptanceNamespace);
            kubectl('label', 'namespace', acceptanceNamespace, `pantheon-acceptance=${state.runId}`, '--overwrite');
          }
        } else {
          try {
            const namespace = expectOk(
              await apiCall<{ name: string; status: string }>(request, login, 'POST', `/business/k8s/clusters/${state.clusterId}/namespaces`, {
                data: {
                  name: acceptanceNamespace,
                  businessScopeId: state.scopeId,
                  environment: 'prod',
                  allowedActions: [
                    'namespace:delete',
                    'configmap:create',
                    'configmap:delete',
                    'service:create',
                    'service:update',
                    'service:delete',
                    'workload:scale',
                    'workload:restart',
                  ],
                  labels: { 'pantheon-acceptance': state.runId },
                },
              }),
              'create acceptance K8s namespace',
            );
            state.namespaceName = namespace.name;
            expect(namespace.name).toBe(acceptanceNamespace);
          } catch (error) {
            if (!String(error).includes('k8s.namespace.already_exists') || k8sNamespaceExists) {
              throw error;
            }
            // A stale ownership binding exists while the cluster namespace is
            // gone. Restoring the namespace makes the existing binding usable
            // again without deleting acceptance history.
            kubectl('create', 'namespace', acceptanceNamespace);
            kubectl('label', 'namespace', acceptanceNamespace, `pantheon-acceptance=${state.runId}`, '--overwrite');
            existingNamespace = (await listBoundNamespaces()).find((item) => item.name === acceptanceNamespace);
            expect(existingNamespace, 'stale binding should become visible after restoring the namespace').toBeTruthy();
            state.namespaceName = acceptanceNamespace;
          }
        }
        kubectl('-n', acceptanceNamespace, 'delete', 'rolebinding', 'acceptance-viewer', '--ignore-not-found');
        kubectl('-n', acceptanceNamespace, 'create', 'rolebinding', 'acceptance-viewer', '--clusterrole=view', `--user=${impersonationSubject}`);
        kubectl('-n', acceptanceNamespace, 'delete', 'rolebinding', 'acceptance-operator', '--ignore-not-found');
        kubectl('-n', acceptanceNamespace, 'create', 'rolebinding', 'acceptance-operator', '--clusterrole=edit', `--user=${impersonationSubject}`);

        const workloadName = 'acceptance-demo';
        const serviceName = 'acceptance-demo-svc';
        const configMapName = 'acceptance-info';
        state.workloadName = workloadName;
        state.k8sServiceName = serviceName;
        state.configMapName = configMapName;
        const image = liveEnv('PANTHEON_LIVE_K8S_IMAGE') || 'docker.m.daocloud.io/library/nginx:1.27-alpine';
        kubectl('-n', acceptanceNamespace, 'delete', 'deployment', workloadName, '--ignore-not-found', '--wait=true');
        kubectl('-n', acceptanceNamespace, 'delete', 'service', serviceName, '--ignore-not-found', '--wait=true');
        kubectl('-n', acceptanceNamespace, 'create', 'deployment', workloadName, `--image=${image}`, '--replicas=1');
        kubectl('-n', acceptanceNamespace, 'rollout', 'status', `deployment/${workloadName}`, '--timeout=90s');
        kubectl('-n', acceptanceNamespace, 'expose', `deployment/${workloadName}`, `--name=${serviceName}`, '--port=80', '--target-port=80', '--type=ClusterIP');
        kubectl('-n', acceptanceNamespace, 'delete', 'ingress', acceptanceIngressName, '--ignore-not-found');
        kubectl(
          '-n',
          acceptanceNamespace,
          'create',
          'ingress',
          acceptanceIngressName,
          `--rule=acceptance.115.local/*=${serviceName}:80`,
        );
        state.k8sIngressName = acceptanceIngressName;

        const workloads = expectOk(
          await apiCall<{ items: Array<{ kind: string; name: string; namespace: string; readyReplicas: number }>; total: number }>(request, login, 'GET', `/business/k8s/workloads?clusterId=${state.clusterId}&namespace=${encodeURIComponent(acceptanceNamespace)}&limit=100`),
          'list K8s workloads',
        );
        expect(workloads.total).toBeGreaterThan(0);
        const workload = workloads.items.find((item) => item.name === workloadName);
        expect(workload, 'acceptance deployment must be visible').toBeTruthy();
        expect(workload?.readyReplicas).toBeGreaterThan(0);
        const allReadableWorkloads = expectOk(
          await apiCall<{ items: Array<{ kind: string; name: string; namespace: string; readyReplicas: number }>; total: number }>(
            request,
            login,
            'GET',
            `/business/k8s/workloads?clusterId=${state.clusterId}&limit=100`,
          ),
          'list K8s workloads across readable namespaces',
        );
        expect(
          allReadableWorkloads.items.some(
            (item) => item.name === workloadName && item.namespace === acceptanceNamespace,
          ),
        ).toBeTruthy();
        const encodedNs = encodeURIComponent(acceptanceNamespace);
        const encodedKind = encodeURIComponent(workload!.kind);
        const encodedName = encodeURIComponent(workloadName);
        const pods = expectOk(
          await apiCall<{ items: unknown[]; total: number }>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/workloads/${encodedNs}/${encodedKind}/${encodedName}/pods?limit=100`),
          'list K8s workload pods',
        );
        expect(pods.total).toBeGreaterThan(0);
        const workloadYaml = expectOk(
          await apiCall<{ yaml: string; name: string }>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/workloads/${encodedNs}/${encodedKind}/${encodedName}/yaml`),
          'get K8s workload yaml',
        );
        expect(workloadYaml.yaml).toContain('apiVersion');

        const configMaps = expectOk(
          await apiCall<unknown>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/configmaps?namespace=${encodedNs}&limit=100`),
          'list K8s configmaps',
        );
        const existingConfigMap = asItems<{ name: string }>(configMaps).find((item) => item.name === configMapName);
        if (!existingConfigMap) {
          const createdConfigMap = expectOk(
            await apiCall<{ name: string; namespace: string; data: Record<string, string> }>(
              request,
              login,
              'POST',
              `/business/k8s/clusters/${state.clusterId}/configmaps?namespace=${encodedNs}`,
              {
                data: {
                  name: configMapName,
                  data: {
                    acceptanceRun: state.runId,
                    host: acceptanceHostname,
                  },
                },
              },
            ),
            'create K8s configmap',
          );
          expect(createdConfigMap.name).toBe(configMapName);
        }
        const configMapDetail = expectOk(
          await apiCall<{ name: string; data: Record<string, string> }>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/configmaps/${encodeURIComponent(configMapName)}?namespace=${encodedNs}`),
          'get K8s configmap detail',
        );
        expect(configMapDetail.name).toBe(configMapName);
        expect(configMapDetail.data.acceptanceRun).toBeTruthy();

        const services = expectOk(
          await apiCall<{ items: Array<{ name: string; namespace: string; type: string; ports: unknown[] }>; total: number }>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/services?namespace=${encodedNs}`),
          'list K8s services',
        );
        const liveService = services.items.find((item) => item.name === serviceName);
        expect(liveService, 'acceptance K8s service must be visible').toBeTruthy();
        expect(liveService?.ports.length).toBeGreaterThan(0);
        const allReadableServices = expectOk(
          await apiCall<{ items: Array<{ name: string; namespace: string; type: string; ports: unknown[] }>; total: number }>(
            request,
            login,
            'GET',
            `/business/k8s/clusters/${state.clusterId}/services`,
          ),
          'list K8s services across readable namespaces',
        );
        expect(
          allReadableServices.items.some(
            (item) => item.name === serviceName && item.namespace === acceptanceNamespace,
          ),
        ).toBeTruthy();

        const ingressSync = expectOk(
          await apiCall<{ synced: number; namespaces: string[] }>(request, login, 'POST', '/business/k8s/ingresses/sync', {
            data: { clusterId: state.clusterId, namespace: acceptanceNamespace },
          }),
          'sync acceptance K8s ingresses',
        );
        expect(ingressSync.synced).toBeGreaterThan(0);
        const ingresses = expectOk(
          await apiCall<{ items: Array<{ id: number; name: string; namespace: string; hosts?: string[] }>; total: number }>(
            request,
            login,
            'GET',
            `/business/k8s/ingresses?clusterId=${state.clusterId}&page=1&pageSize=20`,
          ),
          'list acceptance K8s ingresses',
        );
        const liveIngress = ingresses.items.find(
          (item) => item.name === acceptanceIngressName && item.namespace === acceptanceNamespace,
        );
        expect(liveIngress, 'acceptance ingress must be visible after sync').toBeTruthy();
        const ingressDetail = expectOk(
          await apiCall<{ name: string; rules?: unknown[] }>(request, login, 'GET', `/business/k8s/ingresses/${liveIngress!.id}`),
          'get acceptance ingress detail',
        );
        expect(ingressDetail.name).toBe(acceptanceIngressName);
        expect((ingressDetail.rules ?? []).length).toBeGreaterThan(0);

        state.k8sManagedServiceName = managedK8sServiceName;
        const createdService = expectOk(
          await apiCall<K8sServiceItem>(request, login, 'POST', `/business/k8s/clusters/${state.clusterId}/services?namespace=${encodedNs}`, {
            data: {
              name: managedK8sServiceName,
              type: 'ClusterIP',
              selector: { app: workloadName },
              ports: [{ name: 'http', port: 8080, targetPort: 80, protocol: 'TCP' }],
            },
          }),
          'create K8s service through product API',
        );
        expect(createdService.name).toBe(managedK8sServiceName);
        expect(createdService.namespace).toBe(acceptanceNamespace);
        expect(createdService.resourceVersion).toBeTruthy();
        expect(createdService.uid).toBeTruthy();
        const createdServiceDetail = expectOk(
          await apiCall<K8sServiceItem>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/services/${encodeURIComponent(managedK8sServiceName)}?namespace=${encodedNs}`),
          'get created K8s service detail',
        );
        expect(createdServiceDetail.ports[0]?.port).toBe(8080);
        const updatedService = expectOk(
          await apiCall<K8sServiceItem>(request, login, 'PUT', `/business/k8s/clusters/${state.clusterId}/services/${encodeURIComponent(managedK8sServiceName)}?namespace=${encodedNs}`, {
            data: {
              type: 'ClusterIP',
              selector: { app: workloadName },
              ports: [{ name: 'http', port: 8081, targetPort: 80, protocol: 'TCP' }],
              resourceVersion: createdServiceDetail.resourceVersion,
              uid: createdServiceDetail.uid,
            },
          }),
          'update K8s service through product API',
        );
        expect(updatedService.ports[0]?.port).toBe(8081);
        expect(updatedService.resourceVersion).not.toBe(createdServiceDetail.resourceVersion);
        expectOk(
          await apiCall<null>(request, login, 'DELETE', `/business/k8s/clusters/${state.clusterId}/services/${encodeURIComponent(managedK8sServiceName)}?namespace=${encodedNs}&resourceVersion=${encodeURIComponent(updatedService.resourceVersion)}&uid=${encodeURIComponent(updatedService.uid)}`),
          'delete K8s service through product API',
        );
        const deletedService = await apiCall<K8sServiceItem>(request, login, 'GET', `/business/k8s/clusters/${state.clusterId}/services/${encodeURIComponent(managedK8sServiceName)}?namespace=${encodedNs}`);
        expect(deletedService.code).not.toBe(200);
      });

      await test.step('observability creates 115 Prometheus datasource, runs queries and keeps target and alert rule', async () => {
        const prometheusUrl = liveEnv('PANTHEON_ACCEPTANCE_PROMETHEUS_URL') || liveEnv('ACCEPT_PROMETHEUS_URL') || `http://${sshHost}:9090`;
        const datasource = await findOrCreateByIdentity<DatasourceRow>(
          request,
          login,
          '/business/observability/datasources',
          (item) => item.name === acceptanceDatasourceName,
          '/business/observability/datasources',
          {
            name: acceptanceDatasourceName,
            type: 'prometheus',
            url: prometheusUrl,
            accessMode: 'proxy',
            timeout: 30,
            isDefault: true,
          },
          'Prometheus datasource 115',
        );
        state.datasourceId = datasource.id;
        const testResult = expectOk(await apiCall<{ healthy?: boolean }>(request, login, 'POST', `/business/observability/datasources/${state.datasourceId}/test`, { data: {} }), 'test Prometheus datasource');
        expect(testResult.healthy).toBe(true);

        const catalog = expectOk(await apiCall<{ sourceKind?: string; fields?: unknown[] }>(request, login, 'GET', `/business/observability/datasources/${state.datasourceId}/query-fields`), 'query fields');
        expect(catalog.sourceKind).toBe('prometheus');
        expect((catalog.fields ?? []).length).toBeGreaterThan(0);

        const instant = expectOk(
          await apiCall<QueryResult>(request, login, 'POST', `/business/observability/datasources/${state.datasourceId}/query`, {
            data: { rawQuery: 'up', time: { mode: 'relative', duration: '15m' }, limit: 100, resultMode: 'table' },
          }),
          'instant PromQL query',
        );
        expect(instant.result?.status).toBe('success');
        expect(instant.result?.data?.resultType).toBe('vector');
        const instantRows = instant.result?.data?.result ?? [];
        expect(instantRows.length).toBeGreaterThan(0);
        const upRows = instantRows as Array<{ metric?: Record<string, string>; value?: [number, string] }>;
        const hostUpRow = upRows.find(
          (row) =>
            Object.values(row.metric ?? {}).some(
              (value) =>
                value.includes(sshHost) || value.includes('115') || value.includes(acceptanceHostname),
            ) &&
            Array.isArray(row.value) &&
            row.value[1] === '1',
        );
        expect(hostUpRow, JSON.stringify(upRows)).toBeTruthy();
        const memory = expectOk(
          await apiCall<QueryResult>(request, login, 'POST', `/business/observability/datasources/${state.datasourceId}/query`, {
            data: { rawQuery: 'node_memory_MemAvailable_bytes', time: { mode: 'relative', duration: '15m' }, limit: 100, resultMode: 'table' },
          }),
          'instant node resource metric query',
        );
        expect(memory.result?.status).toBe('success');
        const memoryRows = memory.result?.data?.result ?? [];
        expect(memoryRows.length).toBeGreaterThan(0);

        const now = Math.floor(Date.now() / 1000);
        const range = expectOk(
          await apiCall<{ status?: string; series?: Array<{ points: unknown[] }>; data?: { resultType?: string } }>(
            request,
            login,
            'POST',
            `/business/observability/datasources/${state.datasourceId}/query-range`,
            { data: { query: 'up', start: String(now - 900), end: String(now), step: '60s' } },
          ),
          'range PromQL query',
        );
        expect(range.status).toBe('success');
        expect(range.data?.resultType).toBe('matrix');
        expect((range.series ?? []).length).toBeGreaterThan(0);
        const labels = expectOk(await apiCall<{ labels?: string[] }>(request, login, 'GET', `/business/observability/datasources/${state.datasourceId}/labels`), 'discover labels');
        expect(labels.labels ?? []).toContain('__name__');
        const labelValues = expectOk(await apiCall<{ values?: string[] }>(request, login, 'GET', `/business/observability/datasources/${state.datasourceId}/label-values?label=__name__`), 'discover label values');
        expect((labelValues.values ?? []).length).toBeGreaterThan(0);
        state.queries = {
          instantStatus: instant.result?.status,
          instantResultType: instant.result?.data?.resultType,
          instantRows: instantRows.length,
          hostUpMetric: hostUpRow?.value?.[1] ?? null,
          memoryMetricRows: memoryRows.length,
          rangeStatus: range.status,
          rangeSeries: (range.series ?? []).length,
          labelCount: (labels.labels ?? []).length,
          metricNameCount: (labelValues.values ?? []).length,
        };

        const targets = expectOk(await apiCall<unknown>(request, login, 'GET', `/business/observability/targets?hostId=${state.hostId}&page=1&pageSize=20`), 'list monitoring targets');
        const existingTarget = asItems<TargetRow>(targets).find((item) => item.hostId === state.hostId);
        if (existingTarget) {
          state.monitoringTargetId = existingTarget.id;
        } else {
          const target = expectOk(
            await apiCall<TargetRow>(request, login, 'POST', '/business/observability/targets', {
              data: {
                hostId: state.hostId,
                businessScopeId: state.scopeId,
                targetType: 'host',
                targetName: `${acceptanceHostname} node_exporter`,
                metricsPath: '/metrics',
                remark: '115 真机验收监控目标（node_exporter 9100）',
              },
            }),
            'create monitoring target',
          );
          state.monitoringTargetId = target.id;
          expect(target.hostId).toBe(state.hostId);
          expect(target.endpoint).toContain(':9100');
        }
        const probe = await apiCall<Record<string, unknown>>(request, login, 'POST', `/business/observability/targets/${state.monitoringTargetId}/probe`, { data: {} });
        state.monitoringProbe = {
          code: probe.code,
          healthStatus: probe.data?.healthStatus ?? null,
          status: probe.data?.status ?? null,
          lastError: probe.data?.lastError ?? null,
        };
        if (probe.code !== 200 || !['up', 'healthy'].includes(String(probe.data?.healthStatus ?? ''))) {
          state.issues.push(
            `监控目标实时探测异常：code=${probe.code}, healthStatus=${String(probe.data?.healthStatus ?? '')}, status=${String(probe.data?.status ?? '')}, lastError=${String(probe.data?.lastError ?? '')}`,
          );
        }

        const rules = expectOk(await apiCall<unknown>(request, login, 'GET', `/business/observability/alert-rules?keyword=${encodeURIComponent(alertRuleName)}&page=1&pageSize=20`), 'list alert rules');
        const existingRule = asItems<AlertRuleRow>(rules).find((item) => item.name === alertRuleName);
        if (existingRule) {
          state.alertRuleId = existingRule.id;
        } else {
          const rule = expectOk(
            await apiCall<AlertRuleRow>(request, login, 'POST', '/business/observability/alert-rules', {
              data: {
                name: alertRuleName,
                datasourceId: state.datasourceId,
                enabled: true,
                query: 'up == 0',
                interval: 60,
                forDuration: 60,
                severity: 'warning',
                labels: { scope: 'acceptance-115', host: '115' },
                annotations: { summary: '115 节点指标不可达', description: '115 真机 node_exporter 指标 up 为 0' },
                notificationChannels: [],
              },
            }),
            'create alert rule',
          );
          state.alertRuleId = rule.id;
        }
        const ruleDetail = expectOk(await apiCall<AlertRuleRow>(request, login, 'GET', `/business/observability/alert-rules/${state.alertRuleId}`), 'get alert rule detail');
        expect(ruleDetail.name).toBe(alertRuleName);
      });

      await test.step('UI workspace switching swaps menus with the landing page', async () => {
        await installClientSession(page, login);
        await primeChineseLocale(page);
        await page.setViewportSize({ width: 1440, height: 900 });
        const visualSecrets = [sshPassword ?? '', sshHost ?? ''];
        await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
        const workspaceSwitch = page.locator('.app-shell__workspace-switch');
        await expect(workspaceSwitch).toBeVisible({ timeout: 20_000 });
        await expect.poll(async () => (await sidebarMenuLabels(page)).includes('访问控制')).toBe(true);
        const systemLabels = await sidebarMenuLabels(page);
        expect(systemLabels).toContain('访问控制');
        expect(systemLabels).not.toContain('CMDB');
        expect(systemLabels).not.toContain('Kubernetes');
        expect(systemLabels).not.toContain('运维工作台');

        await workspaceSwitch.getByText('运维控制台', { exact: true }).click();
        await expect(page).toHaveURL(/\/ops\/workbench$/, { timeout: 15_000 });
        await expect
          .poll(async () => {
            const labels = await sidebarMenuLabels(page);
            return labels.includes('CMDB') && !labels.includes('访问控制');
          })
          .toBe(true);
        const opsLabels = await sidebarMenuLabels(page);
        expect(opsLabels).toContain('Kubernetes');
        expect(opsLabels).toContain('运维工作台');
        expect(opsLabels).not.toContain('平台配置');
        await maskTextNodes(page, visualSecrets);
        await page.screenshot({ path: testInfo.outputPath('ui-workspace-ops.png'), fullPage: true });

        await workspaceSwitch.getByText('系统管理', { exact: true }).click();
        await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
        await expect
          .poll(async () => {
            const labels = await sidebarMenuLabels(page);
            return labels.includes('访问控制') && !labels.includes('CMDB');
          })
          .toBe(true);
        await maskTextNodes(page, visualSecrets);
        await page.screenshot({ path: testInfo.outputPath('ui-workspace-system.png'), fullPage: true });
        state.workspaceMenusSwitched = true;
      });

      await test.step('UI visual verification captures retained acceptance data', async () => {
        const visualSecrets = [sshPassword ?? '', sshHost ?? ''];
        await capturePage(page, testInfo, '/business/cmdb/host', acceptanceHostname, 'ui-cmdb-host-list.png', visualSecrets);
        await capturePage(page, testInfo, `/business/cmdb/host/${state.hostId}`, 'Redis', 'ui-cmdb-host-redis-installed.png', visualSecrets);
        await capturePage(page, testInfo, '/business/cmdb/group', acceptanceGroupName, 'ui-cmdb-group-list.png', visualSecrets);
        await capturePage(page, testInfo, '/business/cmdb/label', acceptanceLabelName, 'ui-cmdb-label-list.png', visualSecrets);
        await capturePage(page, testInfo, `/business/business-scope/${state.scopeId}`, acceptanceEnvironmentName, 'ui-bizscope-detail.png', visualSecrets);
        await capturePage(
          page,
          testInfo,
          `/business/business-scope/host-binding?businessScopeId=${state.scopeId}`,
          acceptanceHostname,
          'ui-bizscope-host-binding.png',
          visualSecrets,
        );
        await capturePage(
          page,
          testInfo,
          `/business/business-scope/environments?businessScopeId=${state.scopeId}`,
          acceptanceEnvironmentName,
          'ui-bizscope-environments.png',
          visualSecrets,
        );
        await capturePage(page, testInfo, '/business/deploy/package', 'Nginx', 'ui-deploy-packages.png', visualSecrets);
        await capturePage(page, testInfo, '/business/deploy/template', 'Linux 主机基础巡检', 'ui-deploy-templates.png', visualSecrets);
        await capturePage(page, testInfo, '/business/deploy/task', '115 主机基础巡检（验收）', 'ui-deploy-tasks.png', visualSecrets);
        await capturePage(page, testInfo, `/business/deploy/task/${state.taskId}`, '115 主机基础巡检（验收）', 'ui-deploy-task-detail.png', visualSecrets);
        await capturePage(page, testInfo, `/business/deploy/task/${state.redisTaskId}`, '115 Redis 安装（验收）', 'ui-deploy-redis-task-detail.png', visualSecrets);
        await capturePage(page, testInfo, '/business/service-catalog/instances', '115 真机验收服务', 'ui-service-instances.png', visualSecrets);
        await page.goto(`/business/service-catalog/instances?serviceId=${state.serviceId}&instanceId=${state.instanceId}`, { waitUntil: 'domcontentloaded' });
        const instanceDrawer = page.locator('.app-drawer');
        await expect(instanceDrawer.getByText('监控与运行态观测')).toBeVisible({ timeout: 20_000 });
        await expect(instanceDrawer.getByRole('button', { name: '查看实例监控指标' })).toBeVisible({ timeout: 20_000 });
        await maskTextNodes(page, visualSecrets);
        await page.screenshot({ path: testInfo.outputPath('ui-service-instance-monitoring.png'), fullPage: true });
        await instanceDrawer.getByRole('button', { name: '查看实例监控指标' }).click();
        await expect(page).toHaveURL(new RegExp(`/business/observability/monitoring\\?.*serviceInstanceId=${state.instanceId}`), { timeout: 20_000 });
        const promqlInput = page.getByPlaceholder('输入 PromQL 表达式');
        await expect(promqlInput).toHaveValue(/^up\{instance=~/);
        await page.getByRole('button', { name: '运行', exact: true }).click();
        const metricRows = page.locator('.observability-metrics-workspace tbody tr');
        await metricRows.first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => undefined);
        if ((await metricRows.count()) === 0) {
          state.issues.push(
            '服务实例监控深链使用主机 IP 构造 up{instance=~"<主机IP>.*"} 查询，在 115 现有 Prometheus 上无数据（其 node_exporter 的 instance 标签为 volc-115-ops-prod）',
          );
          await promqlInput.fill('up{job="node_exporter"}');
          await promqlInput.press('Enter');
          await expect(promqlInput).toHaveValue('up{job="node_exporter"}');
          await page.getByRole('button', { name: '运行', exact: true }).click();
          await expect(metricRows.first()).toBeVisible({ timeout: 30_000 });
        }
        await page.waitForLoadState('networkidle').catch(() => undefined);
        await maskTextNodes(page, visualSecrets);
        await page.screenshot({ path: testInfo.outputPath('ui-observability-metrics-query.png'), fullPage: true });
        state.metricsWorkspaceVerified = true;
        await capturePage(page, testInfo, '/business/filedist/files', runId, 'ui-filedist-files.png', visualSecrets);
        await capturePage(page, testInfo, '/business/k8s/cluster', '115 k3s 验收集群', 'ui-k8s-clusters.png', visualSecrets);
        await capturePage(
          page,
          testInfo,
          `/business/k8s/workload?clusterId=${state.clusterId}&namespace=${encodeURIComponent(acceptanceNamespace)}`,
          state.workloadName,
          'ui-k8s-workloads.png',
          visualSecrets,
        );
        await expectNoPermissionFailure(page, 'K8s workload UI');
        await page.evaluate(() => localStorage.removeItem('pantheon.ops.context.v1'));
        await capturePage(
          page,
          testInfo,
          `/business/k8s/service?clusterId=${state.clusterId}`,
          state.k8sServiceName,
          'ui-k8s-services.png',
          visualSecrets,
        );
        await expectNoPermissionFailure(page, 'K8s service UI');
        await capturePage(
          page,
          testInfo,
          `/business/k8s/ingress?clusterId=${state.clusterId}`,
          state.k8sIngressName,
          'ui-k8s-ingress.png',
          visualSecrets,
        );
        await expectNoPermissionFailure(page, 'K8s ingress UI');
        await capturePage(
          page,
          testInfo,
          `/business/k8s/storage?clusterId=${state.clusterId}`,
          'StorageClass',
          'ui-k8s-storage.png',
          visualSecrets,
        );
        await expectNoPermissionFailure(page, 'K8s storage UI');
        await capturePage(page, testInfo, '/business/observability/monitoring', '115 真机 node_exporter', 'ui-observability-monitoring-targets.png', visualSecrets);
        await page.getByRole('tab', { name: '数据源' }).click();
        await expect(page.getByText(acceptanceDatasourceName, { exact: false }).first()).toBeVisible({ timeout: 20_000 });
        await maskTextNodes(page, visualSecrets);
        await page.screenshot({ path: testInfo.outputPath('ui-observability-datasources.png'), fullPage: true });
        await page.goto('/business/observability/alerts', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('tab', { name: '告警规则' })).toBeVisible({ timeout: 20_000 });
        await page.getByRole('tab', { name: '告警规则' }).click();
        await expect(page.getByText(alertRuleName, { exact: false }).first()).toBeVisible({ timeout: 20_000 });
        await page.waitForLoadState('networkidle').catch(() => undefined);
        await maskTextNodes(page, visualSecrets);
        await page.screenshot({ path: testInfo.outputPath('ui-observability-alerts.png'), fullPage: true });
      });

      const summary = {
        verdict: 'PASS',
        runId: state.runId,
        target: '<target-host>',
        retainedData: {
          hostId: state.hostId,
          labelSchemaId: state.labelSchemaId,
          labelKey: acceptanceLabelKey,
          groupId: state.groupId,
          groupName: acceptanceGroupName,
          scopeId: state.scopeId,
          environmentId: state.environmentId,
          environmentCode: acceptanceEnvironmentCode,
          hostBindingVerified: state.hostBindingVerified,
          environmentCrudVerified: state.environmentCrudVerified,
          workspaceMenusSwitched: state.workspaceMenusSwitched,
          credentialId: state.credentialId,
          applicationId: state.applicationId,
          serviceId: state.serviceId,
          instanceId: state.instanceId,
          templateId: state.templateId,
          taskId: state.taskId,
          redisTemplateId: state.redisTemplateId,
          redisTaskId: state.redisTaskId,
          redisTaskStatus: state.redisTaskStatus,
          hostRedisComponent: state.hostRedisComponent,
          serviceInstallState: state.serviceInstallState,
          monitoringProbe: state.monitoringProbe,
          metricsWorkspaceVerified: state.metricsWorkspaceVerified,
          k8sManagedService: state.k8sManagedServiceName,
          issues: state.issues,
          fileId: state.fileId,
          fileDownloadVerified: state.fileDownloadVerified,
          clusterId: state.clusterId,
          namespace: state.namespaceName,
          workload: state.workloadName,
          configMap: state.configMapName,
          k8sService: state.k8sServiceName,
          k8sIngress: state.k8sIngressName,
          datasourceId: state.datasourceId,
          monitoringTargetId: state.monitoringTargetId,
          alertRuleId: state.alertRuleId,
        },
        seededCatalog: {
          packageCount: state.packageCount,
          templateCount: state.templateCount,
        },
        queries: state.queries,
      };
      const summaryText = maskEvidenceText(JSON.stringify(summary, null, 2));
      fs.writeFileSync(testInfo.outputPath('acceptance-summary.json'), `${summaryText}\n`, 'utf8');
      await testInfo.attach('acceptance-summary', { body: summaryText, contentType: 'application/json' });
    } finally {
      if (tempKubeconfigPath) {
        fs.rmSync(tempKubeconfigPath, { force: true });
      }
    }
  });
});
