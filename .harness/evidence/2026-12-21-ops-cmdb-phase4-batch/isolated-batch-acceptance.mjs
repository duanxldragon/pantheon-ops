import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { readAuthCookieSession } from '../frontend/scripts/lib/auth-cookie-session.mjs';

const root = process.cwd();
const env = { ...process.env };
const secrets = [];
const envFileVars = {};
for (const raw of fs.readFileSync(path.join(root, '.env.local'), 'utf8').split(/\r?\n/)) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eq = trimmed.indexOf('=');
  if (eq <= 0) continue;
  let key = trimmed.slice(0, eq).trim();
  if (key.startsWith('export ')) key = key.slice(7).trim();
  let value = trimmed.slice(eq + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  envFileVars[key] = value;
  if (env[key] === undefined) env[key] = value;
  if (value.length >= 6 && /(?:KEY|TOKEN|SECRET|PASSWORD|PASS|DSN|CREDENTIAL|PRIVATE)/i.test(key) && value !== 'true' && value !== 'false') {
    secrets.push(value);
  }
}

function redact(text) {
  let out = String(text ?? '');
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) {
    if (secret && secret.length >= 4) out = out.split(secret).join('[REDACTED]');
  }
  out = out.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (ip) => (ip.startsWith('127.') ? ip : '[host]'));
  return out;
}

const results = [];
const summary = { startedAt: new Date().toISOString(), isolation: 'local-docker-two-containers', checks: results, cleanup: {} };
function record(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail: redact(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + redact(detail).slice(0, 200) : ''}`);
}
function assert(name, condition, detail = '') {
  record(name, condition, detail);
  if (!condition) throw new Error(`assertion failed: ${name}${detail ? ' :: ' + detail : ''}`);
}

function docker(args, input) {
  if (input !== undefined) {
    const res = spawnSync('docker', args, {
      input,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 60000,
    });
    if (res.status !== 0) throw new Error(`docker ${args[0]} failed`);
    return res.stdout ?? '';
  }
  return execFileSync('docker', args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 60000,
  });
}

function tcpProbe(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(700);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });
}

async function waitTcp(host, port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await tcpProbe(host, port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

const port = 18085;
const base = `http://127.0.0.1:${port}`;
const serverEnv = {
  ...env,
  PANTHEON_PORT: String(port),
  PANTHEON_WORKSPACE_ROOT: root,
  PANTHEON_DSN: envFileVars.PANTHEON_TEST_DSN || envFileVars.PANTHEON_DSN,
  PANTHEON_REDIS_ADDR: envFileVars.PANTHEON_TEST_REDIS_ADDR || envFileVars.PANTHEON_REDIS_ADDR,
  PANTHEON_API_BASE_URL: `${base}/api/v1`,
};
let server = null;
let serverLog = '';
const browserRef = { browser: null, context: null };
let adminCsrf = '';
const token = `batch-accept-${Date.now()}`;
const containers = [];
let scopeId = 0;
let credentialId = 0;
const hostIds = [];
let privateKey = '';

async function startServer() {
  server = spawn(path.join(root, '.tmp', 'live-server-phase4-batch.exe'), [], {
    cwd: path.join(root, 'backend'),
    env: serverEnv,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => { serverLog = (serverLog + chunk.toString()).slice(-20000); });
  server.stderr.on('data', (chunk) => { serverLog = (serverLog + chunk.toString()).slice(-20000); });
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) break;
    try {
      const res = await fetch(`${base}/api/v1/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  const important = serverLog.split(/\r?\n/).filter((line) => /panic|fatal|error/i.test(line)).slice(-10).join('\n');
  throw new Error(`backend health timeout: ${redact(important)}`);
}

async function stopServer() {
  if (!server) return;
  if (server.exitCode === null) server.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (server.exitCode === null) server.kill('SIGKILL');
      resolve();
    }, 3000);
    server.once('exit', () => { clearTimeout(timer); resolve(); });
  });
}

async function rawApi(method, route, options = {}) {
  const { data, headers = {} } = options;
  const response = await browserRef.context.request.fetch(`${base}/api/v1${route}`, {
    method,
    headers: { 'X-CSRF-Token': adminCsrf, ...headers },
    data,
    failOnStatusCode: false,
    timeout: 120000,
  });
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return { code: response.status(), message: text };
  }
}

async function api(method, route, options = {}) {
  const { expectCode = 200 } = options;
  const payload = await rawApi(method, route, options);
  if (expectCode !== null && payload?.code !== expectCode) {
    throw new Error(`${method} ${route.split('?')[0]} code=${payload?.code} message=${payload?.message}`);
  }
  return payload;
}

async function expectErrorKey(name, method, route, data, expectedKey) {
  const payload = await rawApi(method, route, { data });
  assert(name, payload?.code !== 200 && payload?.message === expectedKey, `code=${payload?.code} key=${payload?.message}`);
}

function startTargetContainers() {
  for (let i = 0; i < 2; i += 1) {
    const name = `cmdb-batch-${Date.now()}-${i}`;
    const hostIp = i === 0 ? '127.0.0.1' : '127.0.0.2';
    docker(['run', '-d', '--rm', '--name', name, '-p', `${hostIp}::22`, 'pantheon-cmdb-isolated-ssh:latest']);
    containers.push({ name, hostIp, port: 0 });
    const portOutput = docker(['port', name, '22/tcp']).trim();
    const parsed = Number(portOutput.split(':').pop());
    if (!parsed || parsed <= 0) throw new Error('unable to determine batch target ssh port');
    containers[i].port = parsed;
  }
  const keyOutput = docker([
    'exec', containers[0].name, 'sh', '-lc',
    "mkdir -p /root/.ssh /run/sshd && chmod 700 /root/.ssh && rm -f /root/.ssh/authorized_keys /tmp/id_iso /tmp/id_iso.pub && ssh-keygen -q -t ed25519 -N '' -f /tmp/id_iso && cat /tmp/id_iso.pub > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys && cat /tmp/id_iso && rm -f /tmp/id_iso /tmp/id_iso.pub",
  ]);
  privateKey = keyOutput;
  if (!privateKey.includes('BEGIN OPENSSH PRIVATE KEY')) throw new Error('batch target key generation failed');
  secrets.push(privateKey, ...privateKey.split(/\r?\n/).filter((line) => line.length > 20));
  const publicKey = docker(['exec', containers[0].name, 'cat', '/root/.ssh/authorized_keys']);
  docker(['exec', '-i', containers[1].name, 'sh', '-lc', 'mkdir -p /root/.ssh /run/sshd && chmod 700 /root/.ssh && cat > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys'], publicKey);
  for (const container of containers) {
    docker(['exec', container.name, 'sh', '-lc', 'mkdir -p /run/sshd && /usr/sbin/sshd']);
  }
}

try {
  await startServer();
  record('backend-started-local-real-stack', true);
  startTargetContainers();
  for (const container of containers) {
    if (!await waitTcp(container.hostIp, container.port)) throw new Error('batch target sshd did not listen');
  }
  record('two-isolated-docker-targets-started', true);

  browserRef.browser = await chromium.launch({ headless: true });
  browserRef.context = await browserRef.browser.newContext({ baseURL: base });
  const loginResponse = await browserRef.context.request.post(`${base}/api/v1/auth/login`, { data: { username: 'admin', password: '123456' } });
  const loginPayload = await loginResponse.json();
  if (loginPayload.code !== 200) throw new Error(`admin login failed key=${loginPayload.message}`);
  adminCsrf = readAuthCookieSession(loginResponse.headers()).csrfToken;
  record('admin-login', true);

  const scope = await api('POST', '/business/bizscope', {
    data: { code: token, name: token, owner: 'batch-acceptance', environment: 'test', status: 'active', remark: token },
  });
  scopeId = Number(scope.data?.id || 0);
  if (!scopeId) throw new Error('bizscope creation returned no id');

  const credential = await api('POST', '/business/deploy/credentials', {
    data: { name: `${token}-key`, username: 'root', authMode: 'private_key', secret: privateKey, businessScopeId: scopeId },
  });
  credentialId = Number(credential.data?.id || 0);
  if (!credentialId) throw new Error('credential creation returned no id');
  privateKey = '';

  for (const container of containers) {
    const host = await api('POST', '/business/cmdb/hosts', {
      data: {
        hostname: `${token}-linux-${hostIds.length + 1}`,
        ip: container.hostIp,
        sshPort: container.port,
        os: 'linux',
        osVersion: 'Alpine',
        businessScopeId: scopeId,
        defaultCredentialRefId: credentialId,
        remark: token,
      },
    });
    const id = Number(host.data?.id || 0);
    if (!id) throw new Error('host creation returned no id');
    hostIds.push(id);
    await api('POST', `/business/cmdb/hosts/${id}/collect/trust-host-key`, {
      data: { credentialId, trustNewHostKey: true },
    });
    const trusted = await api('GET', `/business/cmdb/hosts/${id}`);
    if (!trusted.data?.sshHostFingerprint) throw new Error('batch target host key not pinned');
  }
  const windowsHost = await api('POST', '/business/cmdb/hosts', {
    data: {
      hostname: `${token}-windows-3`,
      ip: '127.0.0.3',
      sshPort: 22,
      os: 'windows',
      osVersion: 'Windows Server 2022',
      businessScopeId: scopeId,
      defaultCredentialRefId: credentialId,
      remark: token,
    },
  });
  const windowsHostId = Number(windowsHost.data?.id || 0);
  if (!windowsHostId) throw new Error('windows host creation returned no id');
  hostIds.push(windowsHostId);
  record('two-linux-hosts-and-one-windows-host-created-and-trusted', true);

  await expectErrorKey('batch-command-empty-hosts-rejected', 'POST', '/business/cmdb/hosts/batch/commands', { hostIds: [], command: 'id' }, 'business.cmdb.batch.hostsRequired');
  await expectErrorKey('batch-command-duplicate-host-rejected', 'POST', '/business/cmdb/hosts/batch/commands', { hostIds: [hostIds[0], hostIds[0]], command: 'id' }, 'business.cmdb.batch.invalidHost');
  await expectErrorKey('batch-command-too-many-hosts-rejected', 'POST', '/business/cmdb/hosts/batch/commands', { hostIds: Array.from({ length: 21 }, (_, i) => i + 1), command: 'id' }, 'business.cmdb.batch.tooManyHosts');
  await expectErrorKey('batch-command-timeout-invalid-rejected', 'POST', '/business/cmdb/hosts/batch/commands', { hostIds: [hostIds[0]], command: 'id', timeoutSeconds: 61 }, 'business.cmdb.command.invalid');

  const batchCommand = await api('POST', '/business/cmdb/hosts/batch/commands', {
    data: { hostIds: [hostIds[0], hostIds[1]], command: "printf 'batch-ok-%s' \"$(hostname)\"", timeoutSeconds: 15 },
  });
  const commandData = batchCommand.data || {};
  assert(
    'batch-command-two-real-linux-hosts-succeed',
    commandData.requested === 2 && commandData.succeeded === 2 && commandData.failed === 0 &&
      commandData.results?.length === 2 &&
      commandData.results.every((item) => item.result === 'success' && item.exitCode === 0 && String(item.stdout || '').includes('batch-ok-')),
    `requested=${commandData.requested} ok=${commandData.succeeded} failed=${commandData.failed}`,
  );

  const partialCommand = await api('POST', '/business/cmdb/hosts/batch/commands', {
    data: { hostIds: [hostIds[0], windowsHostId], command: 'printf batch-partial', timeoutSeconds: 10 },
  });
  const partialData = partialCommand.data || {};
  const partialFailed = (partialData.results || []).find((item) => item.hostId === windowsHostId);
  assert(
    'batch-command-partial-failure-isolated-per-host',
    partialData.requested === 2 && partialData.succeeded === 1 && partialData.failed === 1 &&
      partialFailed?.errorKey === 'business.cmdb.remote.hostKeyRequired' &&
      (partialData.results || []).some((item) => item.hostId === hostIds[0] && item.exitCode === 0),
    `succeeded=${partialData.succeeded} failed=${partialData.failed} key=${partialFailed?.errorKey}`,
  );

  const timeoutStarted = Date.now();
  const timeoutCommand = await api('POST', '/business/cmdb/hosts/batch/commands', {
    data: { hostIds: [hostIds[0]], command: 'sleep 5', timeoutSeconds: 1 },
  });
  const timeoutElapsed = Date.now() - timeoutStarted;
  const timeoutResult = timeoutCommand.data?.results?.[0];
  assert(
    'batch-command-real-timeout-mapped',
    timeoutResult?.result === 'timeout' && timeoutResult?.errorKey === 'business.cmdb.remote.timeout' && timeoutElapsed < 15000,
    `result=${timeoutResult?.result} key=${timeoutResult?.errorKey} elapsedMs=${timeoutElapsed}`,
  );

  const batchInspection = await api('POST', '/business/cmdb/hosts/batch/inspections', {
    data: { hostIds: [hostIds[0], hostIds[1]] },
  });
  const inspectionData = batchInspection.data || {};
  assert(
    'batch-inspection-two-real-linux-hosts-succeed',
    inspectionData.requested === 2 && inspectionData.succeeded === 2 && inspectionData.failed === 0 &&
      inspectionData.results?.length === 2 &&
      inspectionData.results.every((item) => item.result === 'success' && item.checkCount === 5 && item.checks?.length === 5 && item.runId > 0),
    `requested=${inspectionData.requested} ok=${inspectionData.succeeded} failed=${inspectionData.failed}`,
  );

  const partialInspection = await api('POST', '/business/cmdb/hosts/batch/inspections', {
    data: { hostIds: [windowsHostId, hostIds[0]] },
  });
  const partialInspectionData = partialInspection.data || {};
  const unsupported = (partialInspectionData.results || []).find((item) => item.hostId === windowsHostId);
  assert(
    'batch-inspection-non-linux-isolated-rejected',
    partialInspectionData.requested === 2 && partialInspectionData.succeeded === 1 && partialInspectionData.failed === 1 &&
      unsupported?.result === 'rejected' && unsupported?.errorKey === 'business.cmdb.inspection.unsupportedOS' &&
      (partialInspectionData.results || []).some((item) => item.hostId === hostIds[0] && item.result === 'success'),
    `succeeded=${partialInspectionData.succeeded} failed=${partialInspectionData.failed} key=${unsupported?.errorKey}`,
  );

  for (const id of [hostIds[0], hostIds[1]]) {
    const history = await api('GET', `/business/cmdb/hosts/${id}/operations/history?limit=50`);
    const items = history.data?.items || [];
    const text = JSON.stringify(items);
    const hasCommand = items.some((item) => item.category === 'command' && item.result === 'success');
    const hasTimeout = items.some((item) => item.category === 'command' && item.result === 'timeout');
    const hasInspection = items.some((item) => item.category === 'inspection' && item.overallStatus && item.passCount !== undefined);
    assert(
      `batch-history-metadata-only-host-${id}`,
      hasCommand && hasInspection && (id !== hostIds[0] || hasTimeout) &&
        !text.includes('batch-ok-') && !text.includes('batch-partial') && !text.includes('sleep 5'),
      `items=${items.length}`,
    );
  }
} catch (error) {
  record('acceptance-run', false, error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  try {
    if (browserRef.context) {
      for (const id of [...hostIds].reverse()) {
        await api('DELETE', `/business/cmdb/hosts/${id}`, { expectCode: null }).catch(() => {});
      }
      if (credentialId) {
        await api('DELETE', `/business/deploy/credentials/${credentialId}`, { expectCode: null }).catch(() => {});
      }
      if (scopeId) {
        await api('DELETE', `/business/bizscope/${scopeId}`, { expectCode: null }).catch(() => {});
      }
      summary.cleanup.resourcesAttempted = true;
    }
  } catch (cleanupError) {
    record('cleanup-api', false, cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
  }
  for (const container of containers) {
    try {
      docker(['rm', '-f', container.name]);
    } catch {}
  }
  summary.cleanup.containersRemoved = containers.length === 2;
  try { if (browserRef.browser) await browserRef.browser.close(); } catch {}
  await stopServer();
  summary.finishedAt = new Date().toISOString();
  summary.ok = results.every((item) => item.ok);
  const outputPath = process.env.ISOLATED_BATCH_SUMMARY || path.join(root, '.tmp', 'isolated-batch-summary.json');
  fs.writeFileSync(outputPath, JSON.stringify(summary, null, 2) + '\n');
  console.log(summary.ok ? 'ISOLATED_BATCH_ACCEPTANCE_OK' : 'ISOLATED_BATCH_ACCEPTANCE_FAILED');
}
