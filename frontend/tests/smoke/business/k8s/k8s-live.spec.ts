import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, test, type APIResponse, type TestInfo } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  loginByApi,
} from '../../helpers/auth';
import { liveEnv, readLiveKubeconfigText, resolveLivePath, rewriteLiveKubeconfigServer } from '../helpers/live-env';

type ApiEnvelope<T> = { code: number; data: T; message?: string };

type LiveCluster = {
  id: number;
  code: string;
  name: string;
  environment: string;
  businessScopeId: number;
  status: string;
  version: string;
  totalNodes: number;
  readyNodes: number;
  totalPods: number;
  runningPods: number;
  lastSyncedAt: string;
  credentialRefId: number;
  credentialVersion: number;
  credentialStatus: string;
};

type LiveNode = {
  name: string;
  status: string;
  internalIp: string;
  os: string;
  kubeletVersion: string;
  cpuCapacity: string;
  memoryCapacity: string;
  podCapacity: number;
  allocatablePods: number;
};

type LiveWorkload = {
  kind: string;
  name: string;
  namespace: string;
  replicas: number;
  readyReplicas: number;
  images: string[];
  status: string;
};

type LivePod = {
  name: string;
  status: string;
  nodeName: string;
  restarts: number;
};

type LiveEvent = {
  type: string;
  reason: string;
  object: string;
};

type LiveService = {
  name: string;
  namespace: string;
  type: string;
  clusterIP: string;
  ports: Array<{ port: number; targetPort: number | string; protocol: string }>;
};

type LiveConfigMap = {
  name: string;
  namespace: string;
  keyCount: number;
};

async function expectApiSuccess<T>(response: APIResponse): Promise<T> {
  const payload = (await response.json()) as ApiEnvelope<T>;
  expect(response.ok(), `HTTP ${response.status()}: ${payload.message ?? 'request failed'}`).toBeTruthy();
  expect(payload.code, payload.message ?? 'business code must be 200').toBe(200);
  return payload.data;
}

function writeSummary(testInfo: TestInfo, value: unknown): void {
  const file = testInfo.outputPath('k8s-live-summary.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

const kubeconfigPathRaw =
  liveEnv('PANTHEON_LIVE_K8S_KUBECONFIG_PATH') || liveEnv('ACCEPT_K8S_KUBECONFIG_PATH');
const kubeconfigBase64 = liveEnv('PANTHEON_LIVE_K8S_KUBECONFIG_BASE64');
const kubeconfigConfigured = Boolean(kubeconfigPathRaw || kubeconfigBase64);

test.describe('K8s live cluster smoke (opt-in)', () => {
  test('registers a real cluster, creates a bound namespace and reads workloads, services and config maps', async ({
    request,
  }, testInfo) => {
    // Opt-in live smoke: skip when no live kubeconfig is configured.
    test.skip(
      !kubeconfigConfigured,
      'Set ACCEPT_K8S_KUBECONFIG_PATH / PANTHEON_LIVE_K8S_KUBECONFIG_PATH or PANTHEON_LIVE_K8S_KUBECONFIG_BASE64 to run live K8s smoke.',
    );
    test.setTimeout(180_000);
    const kubeconfig = rewriteLiveKubeconfigServer(readLiveKubeconfigText());
    const apiServer = liveEnv('PANTHEON_LIVE_K8S_API_SERVER') || liveEnv('ACCEPT_K8S_API_SERVER');
    const serverUrl = apiServer ? (/^https?:\/\//i.test(apiServer) ? apiServer : `https://${apiServer}`) : '';
    let tempKubeconfigPath = '';
    let kubectlKubeconfigPath = kubeconfigPathRaw ? resolveLivePath(kubeconfigPathRaw) : '';
    const token = `k8s-live-${Date.now()}`;
    const namespaceName = `${token}-ns`;
    const configMapName = `${token}-cm`;
    const serviceName = `${token}-svc`;
    const deploymentName = 'live-verify';
    const deploymentImage =
      liveEnv('PANTHEON_LIVE_K8S_IMAGE') || 'docker.m.daocloud.io/library/nginx:1.27-alpine';
    const login = await loginByApi(request, adminCredentials);
    const headers = apiRequestHeaders(login);
    const me = await expectApiSuccess<{ id: number }>(
      await request.get(`${apiBaseUrl}/auth/me`, { headers }),
    );
    expect(me.id).toBeGreaterThan(0);
    const impersonationSubject = `pantheon:t0:u${me.id}`;
    let scopeId = 0;
    let clusterId = 0;
    let namespaceCreated = false;
    const summary: Record<string, unknown> = { runId: token };

    const sanitizeKubectlText = (value: string) => {
      let sanitized = value;
      if (kubectlKubeconfigPath) {
        sanitized = sanitized.replaceAll(kubectlKubeconfigPath, '<kubeconfig>');
      }
      if (serverUrl) {
        sanitized = sanitized.replaceAll(serverUrl, '<api-server>');
      }
      return sanitized.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<ip>').slice(0, 1200);
    };

    const buildKubectlError = (args: string[], error: unknown): Error => {
      const failure = error as { status?: number; stderr?: string | Buffer; stdout?: string | Buffer };
      const stderr = typeof failure.stderr === 'string' ? failure.stderr : (failure.stderr?.toString('utf8') ?? '');
      const stdout = typeof failure.stdout === 'string' ? failure.stdout : (failure.stdout?.toString('utf8') ?? '');
      const detail = sanitizeKubectlText(`${stderr} ${stdout}`.trim()) || 'no output';
      return new Error(`kubectl ${args[0] ?? 'command'} failed (exit ${failure.status ?? 'unknown'}): ${detail}`);
    };

    const kubectl = (...args: string[]) => {
      if (!kubectlKubeconfigPath) {
        throw new Error('kubectl kubeconfig is not prepared');
      }
      try {
        return execFileSync(
          'kubectl',
          [
            '--kubeconfig',
            kubectlKubeconfigPath,
            ...(serverUrl ? ['--server', serverUrl] : []),
            '--request-timeout=10s',
            ...args,
          ],
          {
            encoding: 'utf8',
            windowsHide: true,
            timeout: 60_000,
          },
        ).trim();
      } catch (error) {
        throw buildKubectlError(args, error);
      }
    };

    try {
      if (!kubectlKubeconfigPath) {
        tempKubeconfigPath = testInfo.outputPath('kubeconfig.runtime.yaml');
        fs.mkdirSync(path.dirname(tempKubeconfigPath), { recursive: true });
        fs.writeFileSync(tempKubeconfigPath, kubeconfig, { encoding: 'utf8', mode: 0o600 });
        kubectlKubeconfigPath = tempKubeconfigPath;
      }

      const scope = await expectApiSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/bizscope`, {
          headers,
          data: {
            code: token,
            name: `${token}-scope`,
            environment: 'dev',
            status: 'active',
            owner: 'k8s-live-smoke',
            remark: token,
          },
        }),
      );
      scopeId = scope.id;
      expect(scopeId).toBeGreaterThan(0);

      const created = await expectApiSuccess<LiveCluster>(
        await request.post(`${apiBaseUrl}/business/k8s/clusters`, {
          headers,
          data: {
            code: token,
            name: `${token}-cluster`,
            environment: 'dev',
            businessScopeId: scopeId,
            kubeconfig,
            remark: token,
          },
        }),
      );
      clusterId = created.id;
      expect(clusterId).toBeGreaterThan(0);
      expect(created.code).toBe(token);
      expect(created.businessScopeId).toBe(scopeId);
      expect(created.credentialRefId).toBeGreaterThan(0);
      expect(created.credentialStatus).toBe('active');
      const createdJson = JSON.stringify(created);
      expect(createdJson).not.toContain('client-key-data');
      expect(createdJson).not.toContain('certificate-authority-data');
      expect(createdJson).not.toContain('client-certificate-data');

      const synced = await expectApiSuccess<LiveCluster>(
        await request.post(`${apiBaseUrl}/business/k8s/clusters/${clusterId}/sync`, { headers }),
      );
      expect(synced.status).toBeTruthy();
      expect(synced.version).toBeTruthy();
      expect(synced.totalNodes).toBeGreaterThan(0);
      expect(synced.readyNodes).toBeGreaterThan(0);
      expect(synced.totalPods).toBeGreaterThan(0);
      expect(synced.lastSyncedAt).toBeTruthy();

      const nodes = await expectApiSuccess<{ items: LiveNode[]; total: number }>(
        await request.get(`${apiBaseUrl}/business/k8s/clusters/${clusterId}/nodes`, { headers }),
      );
      expect(nodes.total).toBeGreaterThan(0);
      expect(nodes.items.length).toBeGreaterThan(0);
      expect(nodes.items.some((node) => /ready/i.test(node.status))).toBeTruthy();
      expect(nodes.items[0].kubeletVersion).toBeTruthy();
      expect(nodes.items[0].os).toBeTruthy();

      const namespace = await expectApiSuccess<{ name: string; status: string }>(
        await request.post(`${apiBaseUrl}/business/k8s/clusters/${clusterId}/namespaces`, {
          headers,
          data: {
            name: namespaceName,
            businessScopeId: scopeId,
            environment: 'dev',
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
            labels: { 'pantheon-live-smoke': token },
          },
        }),
      );
      namespaceCreated = true;
      expect(namespace.name).toBe(namespaceName);

      // Every K8s API call carries the server-derived impersonation identity.
      // Grant the smoke user read-only access inside this temporary namespace
      // (removed together with the namespace) so impersonated reads succeed.
      kubectl(
        '-n',
        namespaceName,
        'create',
        'rolebinding',
        'live-verify-viewer',
        '--clusterrole=view',
        `--user=${impersonationSubject}`,
      );

      const namespaces = await expectApiSuccess<{ items: Array<{ name: string; status: string }>; total: number }>(
        await request.get(`${apiBaseUrl}/business/k8s/clusters/${clusterId}/namespaces`, { headers }),
      );
      expect(namespaces.total).toBeGreaterThan(0);
      expect(namespaces.items.map((item) => item.name)).toContain(namespaceName);

      kubectl('-n', namespaceName, 'create', 'deployment', deploymentName, `--image=${deploymentImage}`, '--replicas=1');
      kubectl('-n', namespaceName, 'rollout', 'status', `deployment/${deploymentName}`, '--timeout=90s');
      kubectl(
        '-n',
        namespaceName,
        'expose',
        `deployment/${deploymentName}`,
        `--name=${serviceName}`,
        '--port=80',
        '--target-port=80',
        '--type=ClusterIP',
      );

      const workloads = await expectApiSuccess<{ items: LiveWorkload[]; total: number }>(
        await request.get(
          `${apiBaseUrl}/business/k8s/workloads?clusterId=${clusterId}&namespace=${encodeURIComponent(namespaceName)}&limit=100`,
          { headers },
        ),
      );
      expect(workloads.total).toBeGreaterThan(0);
      const selectedWorkload = workloads.items.find((item) => item.name === deploymentName) ?? workloads.items[0];
      expect(selectedWorkload.namespace).toBe(namespaceName);
      expect(selectedWorkload.kind).toBeTruthy();
      expect(selectedWorkload.readyReplicas).toBeGreaterThan(0);

      const encodedNs = encodeURIComponent(selectedWorkload.namespace);
      const encodedKind = encodeURIComponent(selectedWorkload.kind);
      const encodedName = encodeURIComponent(selectedWorkload.name);
      const pods = await expectApiSuccess<{ items: LivePod[]; total: number }>(
        await request.get(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/workloads/${encodedNs}/${encodedKind}/${encodedName}/pods?limit=100`,
          { headers },
        ),
      );
      expect(pods.total).toBeGreaterThan(0);
      expect(pods.items.length).toBeGreaterThan(0);
      const events = await expectApiSuccess<{ items: LiveEvent[]; total: number }>(
        await request.get(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/workloads/${encodedNs}/${encodedKind}/${encodedName}/events`,
          { headers },
        ),
      );
      expect(Array.isArray(events.items)).toBeTruthy();
      const workloadYaml = await expectApiSuccess<{ kind: string; namespace: string; name: string; resourceVersion: string; yaml: string }>(
        await request.get(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/workloads/${encodedNs}/${encodedKind}/${encodedName}/yaml`,
          { headers },
        ),
      );
      expect(workloadYaml.name).toBe(selectedWorkload.name);
      expect(workloadYaml.yaml).toContain('apiVersion');

      const createdConfigMap = await expectApiSuccess<{ name: string; namespace: string; data: Record<string, string>; resourceVersion: string }>(
        await request.post(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/configmaps?namespace=${encodeURIComponent(namespaceName)}`,
          {
            headers,
            data: {
              name: configMapName,
              data: { 'live-verify': 'ok', token },
            },
          },
        ),
      );
      expect(createdConfigMap.name).toBe(configMapName);
      expect(createdConfigMap.namespace).toBe(namespaceName);
      expect(createdConfigMap.data['live-verify']).toBe('ok');
      expect(Object.keys(createdConfigMap.data ?? {})).toHaveLength(2);
      const configMaps = await expectApiSuccess<{ items: LiveConfigMap[]; total: number }>(
        await request.get(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/configmaps?namespace=${encodeURIComponent(namespaceName)}&limit=100`,
          { headers },
        ),
      );
      expect(configMaps.total).toBeGreaterThan(0);
      expect(configMaps.items.some((item) => item.name === configMapName)).toBeTruthy();
      const configMapDetail = await expectApiSuccess<{ name: string; namespace: string; data: Record<string, string>; resourceVersion: string }>(
        await request.get(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/configmaps/${encodeURIComponent(configMapName)}?namespace=${encodeURIComponent(namespaceName)}`,
          { headers },
        ),
      );
      expect(configMapDetail.name).toBe(configMapName);
      expect(configMapDetail.namespace).toBe(namespaceName);
      expect(configMapDetail.data['live-verify']).toBe('ok');

      const services = await expectApiSuccess<{ items: LiveService[]; total: number }>(
        await request.get(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/services?namespace=${encodeURIComponent(namespaceName)}`,
          { headers },
        ),
      );
      expect(services.total).toBeGreaterThan(0);
      const selectedService = services.items.find((item) => item.name === serviceName);
      expect(selectedService, 'created live Service must be visible through the product API').toBeTruthy();
      expect(selectedService?.namespace).toBe(namespaceName);
      expect(selectedService?.type).toBe('ClusterIP');
      expect(selectedService?.ports.length).toBeGreaterThan(0);
      const serviceDetail = await expectApiSuccess<LiveService>(
        await request.get(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/services/${encodeURIComponent(serviceName)}?namespace=${encodeURIComponent(namespaceName)}`,
          { headers },
        ),
      );
      expect(serviceDetail.name).toBe(serviceName);

      const deleteNamespace = await expectApiSuccess<{ deleted: boolean } | null>(
        await request.delete(
          `${apiBaseUrl}/business/k8s/clusters/${clusterId}/namespaces/${encodeURIComponent(namespaceName)}`,
          { headers },
        ),
      );
      // Delete handler responds success with nil data; accept both shapes.
      expect(deleteNamespace === null || deleteNamespace.deleted === true).toBeTruthy();
      kubectl('wait', '--for=delete', `namespace/${namespaceName}`, '--timeout=45s');
      namespaceCreated = false;

      const deleted = await expectApiSuccess<{ deleted: boolean } | null>(
        await request.delete(`${apiBaseUrl}/business/k8s/clusters/${clusterId}`, { headers }),
      );
      expect(deleted === null || deleted.deleted === true).toBeTruthy();
      clusterId = 0;
      const clusterList = await expectApiSuccess<{ items: LiveCluster[] }>(
        await request.get(`${apiBaseUrl}/business/k8s/clusters?keyword=${encodeURIComponent(token)}&page=1&pageSize=20`, {
          headers,
        }),
      );
      expect(clusterList.items.some((item) => item.code === token)).toBeFalsy();
      const scopeDeleted = await expectApiSuccess<{ deleted: boolean }>(
        await request.delete(`${apiBaseUrl}/business/bizscope/${scopeId}`, { headers }),
      );
      expect(scopeDeleted.deleted).toBe(true);
      scopeId = 0;

      Object.assign(summary, {
        verdict: 'PASS',
        cluster: {
          status: synced.status,
          version: synced.version,
          totalNodes: synced.totalNodes,
          readyNodes: synced.readyNodes,
          totalPods: synced.totalPods,
          runningPods: synced.runningPods,
          credentialVersion: synced.credentialVersion,
          credentialStatus: synced.credentialStatus,
        },
        reads: {
          nodesTotal: nodes.total,
          namespacesTotal: namespaces.total,
          namespaceBound: namespaceName,
          workloadsTotal: workloads.total,
          workloadKind: selectedWorkload.kind,
          workloadReadyReplicas: selectedWorkload.readyReplicas,
          podsTotal: pods.total,
          eventsTotal: events.total,
          workloadYamlBytes: workloadYaml.yaml.length,
          configMapsTotal: configMaps.total,
          configMapDetailKeyCount: Object.keys(configMapDetail.data ?? {}).length,
          servicesTotal: services.total,
          serviceType: selectedService?.type,
          servicePortCount: selectedService?.ports.length,
        },
        cleanup: { namespaceDeleted: true, clusterDeleted: true, scopeDeleted: true },
      });
    } finally {
      if (namespaceCreated && clusterId) {
        const deleted = await request
          .delete(`${apiBaseUrl}/business/k8s/clusters/${clusterId}/namespaces/${encodeURIComponent(namespaceName)}`, {
            headers,
          })
          .catch(() => undefined);
        if (!deleted || !deleted.ok()) {
          try {
            kubectl('delete', 'namespace', namespaceName, '--ignore-not-found=true', '--wait=false');
          } catch {
            // Best-effort cleanup for an opt-in live fixture; recorded as a test failure if it remains.
          }
        }
      }
      if (clusterId) {
        await request.delete(`${apiBaseUrl}/business/k8s/clusters/${clusterId}`, { headers }).catch(() => undefined);
      }
      if (scopeId) {
        await request.delete(`${apiBaseUrl}/business/bizscope/${scopeId}`, { headers }).catch(() => undefined);
      }
      if (tempKubeconfigPath) {
        fs.rmSync(tempKubeconfigPath, { force: true });
      }
      writeSummary(testInfo, summary);
    }
  });
});
