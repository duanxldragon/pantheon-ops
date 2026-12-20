import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { readAuthCookieSession } from '../frontend/scripts/lib/auth-cookie-session.mjs';

const root = process.cwd();
const envPath = path.join(root, '.env.local');
const env = { ...process.env };
const secrets = [];
const envFileVars = {};
for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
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
const summary = {
  startedAt: new Date().toISOString(),
  isolation: 'local-docker-container',
  checks: results,
  cleanup: {},
};
function record(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail: redact(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + redact(detail).slice(0, 200) : ''}`);
}
function assert(name, condition, detail = '') {
  record(name, condition, detail);
  if (!condition) throw new Error(`assertion failed: ${name}${detail ? ' :: ' + detail : ''}`);
}

function docker(args) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 60000,
  });
}

function tcpProbe(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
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

async function waitTcp(port, open, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await tcpProbe(port)) === open) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

const port = 18084;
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
const token = `isolated-cmdb-${Date.now()}`;
let containerName = '';
let sshPort = 0;
let scopeId = 0;
let createdScope = false;
let primaryCredentialId = 0;
let credentialIds = [];
let hostId = 0;
let createdHost = false;
let privateKey = '';

async function startServer() {
  server = spawn(path.join(root, '.tmp', 'live-server-hardening.exe'), [], {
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

async function expectErrorKey(name, method, route, options, expectedKeys) {
  const expected = Array.isArray(expectedKeys) ? expectedKeys : [expectedKeys];
  const payload = await rawApi(method, route, options);
  assert(
    name,
    payload?.code !== 200 && expected.includes(payload?.message),
    `code=${payload?.code} key=${payload?.message}`,
  );
}

async function startTargetContainer() {
  containerName = `cmdb-isolated-${Date.now()}`;
  docker(['run', '-d', '--rm', '--name', containerName, '-p', '127.0.0.1::22', 'pantheon-cmdb-isolated-ssh:latest']);
  const portOutput = docker(['port', containerName, '22/tcp']).trim();
  const parsed = Number(portOutput.split(':').pop());
  if (!parsed || parsed <= 0) throw new Error(`unable to determine isolated ssh port from ${portOutput}`);
  sshPort = parsed;
  const keyOutput = docker([
    'exec', containerName, 'sh', '-lc',
    "mkdir -p /root/.ssh /run/sshd && chmod 700 /root/.ssh && rm -f /root/.ssh/authorized_keys /tmp/id_iso /tmp/id_iso.pub && ssh-keygen -q -t ed25519 -N '' -f /tmp/id_iso && cat /tmp/id_iso.pub > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys && cat /tmp/id_iso && rm -f /tmp/id_iso /tmp/id_iso.pub",
  ]);
  privateKey = keyOutput;
  if (!privateKey.includes('BEGIN OPENSSH PRIVATE KEY') && !privateKey.includes('BEGIN PRIVATE KEY')) {
    throw new Error('isolated target key generation failed');
  }
  secrets.push(privateKey, ...privateKey.split(/\r?\n/).filter((line) => line.length > 20));
  docker(['exec', containerName, 'sh', '-lc', 'mkdir -p /run/sshd && /usr/sbin/sshd']);
  if (!(await waitTcp(sshPort, true, 15000))) {
    throw new Error(`isolated sshd did not listen on host port ${sshPort}`);
  }
}

function restartSshd() {
  docker(['exec', containerName, 'sh', '-lc', 'pkill -x sshd 2>/dev/null || true; sleep 0.3; mkdir -p /run/sshd; /usr/sbin/sshd']);
}

function rotateOrClearHostKeys() {
  docker([
    'exec', containerName, 'sh', '-lc',
    'pkill -x sshd 2>/dev/null || true; sleep 0.3; rm -f /etc/ssh/ssh_host_*; ssh-keygen -A >/dev/null; mkdir -p /run/sshd; /usr/sbin/sshd',
  ]);
}

function stopSshd() {
  docker(['exec', containerName, 'sh', '-lc', 'pkill -x sshd 2>/dev/null || true']);
}

try {
  await startServer();
  record('backend-started-local-real-stack', true);
  await startTargetContainer();
  record('isolated-docker-target-started', true);

  browserRef.browser = await chromium.launch({ headless: true });
  browserRef.context = await browserRef.browser.newContext({ baseURL: base });
  const loginResponse = await browserRef.context.request.post(`${base}/api/v1/auth/login`, { data: { username: 'admin', password: '123456' } });
  const loginPayload = await loginResponse.json();
  if (loginPayload.code !== 200) throw new Error(`admin login failed key=${loginPayload.message}`);
  adminCsrf = readAuthCookieSession(loginResponse.headers()).csrfToken;
  record('admin-login', true);

  // Clean any leftover isolated hosts from prior failed runs before binding the unique loopback IP.
  const stale = await api('GET', '/business/cmdb/hosts?keyword=127.0.0.1&page=1&pageSize=100');
  for (const item of stale.data?.items || []) {
    if (String(item.remark || '').startsWith('isolated-cmdb-')) {
      await api('DELETE', `/business/cmdb/hosts/${item.id}`, { expectCode: null });
    }
  }

  const scope = await api('POST', '/business/bizscope', {
    data: { code: token, name: token, owner: 'isolated-acceptance', environment: 'test', status: 'active', remark: token },
  });
  scopeId = Number(scope.data?.id || 0);
  createdScope = scopeId > 0;
  if (!scopeId) throw new Error('bizscope creation returned no id');

  const cred = await api('POST', '/business/deploy/credentials', {
    data: { name: `${token}-key`, username: 'root', authMode: 'private_key', secret: privateKey, businessScopeId: scopeId },
  });
  primaryCredentialId = Number(cred.data?.id || 0);
  credentialIds.push(primaryCredentialId);
  if (!primaryCredentialId) throw new Error('credential creation returned no id');
  privateKey = '';

  const host = await api('POST', '/business/cmdb/hosts', {
    data: {
      hostname: token, ip: '127.0.0.1', sshPort, os: 'linux', osVersion: 'Alpine',
      businessScopeId: scopeId, defaultCredentialRefId: primaryCredentialId, remark: token,
    },
  });
  hostId = Number(host.data?.id || 0);
  createdHost = hostId > 0;
  if (!hostId) throw new Error('host creation returned no id');
  record('isolated-host-created-temp', true);

  await expectErrorKey(
    'host-key-missing-rejected-before-trust', 'POST', `/business/cmdb/hosts/${hostId}/commands`,
    { data: { command: 'printf ok' } }, 'business.cmdb.remote.hostKeyRequired',
  );
  await api('POST', `/business/cmdb/hosts/${hostId}/collect/trust-host-key`, {
    data: { credentialId: primaryCredentialId, trustNewHostKey: true },
  });
  const trustedHost = await api('GET', `/business/cmdb/hosts/${hostId}`);
  assert('host-key-pinned-via-trust-flow', Boolean(trustedHost.data?.sshHostFingerprint));

  const baseline = await api('POST', `/business/cmdb/hosts/${hostId}/commands`, {
    data: { command: "printf 'isolated-baseline-ok\\n'", timeoutSeconds: 10 },
  });
  assert(
    'baseline-command-over-isolated-ssh',
    baseline.data?.result === 'success' && baseline.data?.exitCode === 0 && String(baseline.data?.stdout || '').includes('isolated-baseline-ok'),
    `exit=${baseline.data?.exitCode} bytes=${baseline.data?.outputBytes}`,
  );
  const baselineInspection = await api('POST', `/business/cmdb/hosts/${hostId}/inspections`, { data: {} });
  assert('baseline-inspection-completes', Boolean(baselineInspection.data?.id) && Array.isArray(baselineInspection.data?.checks), `overall=${baselineInspection.data?.overallStatus}`);

  rotateOrClearHostKeys();
  if (!(await waitTcp(sshPort, true, 15000))) throw new Error('sshd did not return after host key rotation');
  await expectErrorKey(
    'host-key-rotation-command-mismatch', 'POST', `/business/cmdb/hosts/${hostId}/commands`,
    { data: { command: 'printf rotated' } }, 'business.cmdb.remote.hostKeyMismatch',
  );
  await expectErrorKey(
    'host-key-rotation-inspection-mismatch', 'POST', `/business/cmdb/hosts/${hostId}/inspections`,
    { data: {} }, 'business.cmdb.remote.hostKeyMismatch',
  );
  await api('POST', `/business/cmdb/hosts/${hostId}/collect/trust-host-key`, {
    data: { credentialId: primaryCredentialId, trustNewHostKey: true },
  });
  const afterRotation = await api('POST', `/business/cmdb/hosts/${hostId}/commands`, {
    data: { command: 'printf rotated-retrusted', timeoutSeconds: 10 },
  });
  assert('host-key-rotation-retrust-recovers', afterRotation.data?.exitCode === 0 && String(afterRotation.data?.stdout || '').includes('rotated-retrusted'));

  rotateOrClearHostKeys();
  if (!(await waitTcp(sshPort, true, 15000))) throw new Error('sshd did not return after host key clear');
  await expectErrorKey(
    'host-key-clear-and-regenerate-mismatch', 'POST', `/business/cmdb/hosts/${hostId}/commands`,
    { data: { command: 'printf cleared' } }, 'business.cmdb.remote.hostKeyMismatch',
  );
  await api('POST', `/business/cmdb/hosts/${hostId}/collect/trust-host-key`, {
    data: { credentialId: primaryCredentialId, trustNewHostKey: true },
  });
  const afterClear = await api('POST', `/business/cmdb/hosts/${hostId}/commands`, {
    data: { command: 'printf cleared-retrusted', timeoutSeconds: 10 },
  });
  assert('host-key-clear-retrust-recovers', afterClear.data?.exitCode === 0 && String(afterClear.data?.stdout || '').includes('cleared-retrusted'));

  stopSshd();
  await new Promise((resolve) => setTimeout(resolve, 500));
  await expectErrorKey(
    'ssh-stopped-command-fails-closed', 'POST', `/business/cmdb/hosts/${hostId}/commands`,
    { data: { command: 'printf stopped', timeoutSeconds: 5 } },
    ['business.cmdb.remote.networkFailed', 'business.cmdb.remote.connectionFailed'],
  );
  restartSshd();
  if (!(await waitTcp(sshPort, true, 15000))) throw new Error('sshd did not return after restart');
  const afterRestart = await api('POST', `/business/cmdb/hosts/${hostId}/commands`, {
    data: { command: 'printf ssh-restarted', timeoutSeconds: 10 },
  });
  assert('ssh-restart-recovers', afterRestart.data?.exitCode === 0 && String(afterRestart.data?.stdout || '').includes('ssh-restarted'));

  docker(['pause', containerName]);
  const timeoutStarted = Date.now();
  await expectErrorKey(
    'network-hang-command-times-out', 'POST', `/business/cmdb/hosts/${hostId}/commands`,
    { data: { command: 'printf hung', timeoutSeconds: 2 } }, 'business.cmdb.remote.timeout',
  );
  const timeoutElapsed = Date.now() - timeoutStarted;
  assert('network-hang-timeout-bounded', timeoutElapsed < 12000, `elapsedMs=${timeoutElapsed}`);
  docker(['unpause', containerName]);
  if (!(await waitTcp(sshPort, true, 15000))) throw new Error('sshd did not recover after unpause');
  const afterUnpause = await api('POST', `/business/cmdb/hosts/${hostId}/commands`, {
    data: { command: 'printf unpaused', timeoutSeconds: 10 },
  });
  assert('network-unpause-recovers', afterUnpause.data?.exitCode === 0 && String(afterUnpause.data?.stdout || '').includes('unpaused'));

  const first = rawApi('POST', `/business/cmdb/hosts/${hostId}/commands`, { data: { command: 'sleep 3; printf busy-1', timeoutSeconds: 10 } });
  const second = rawApi('POST', `/business/cmdb/hosts/${hostId}/commands`, { data: { command: 'sleep 3; printf busy-2', timeoutSeconds: 10 } });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const third = await rawApi('POST', `/business/cmdb/hosts/${hostId}/commands`, { data: { command: 'printf busy-3', timeoutSeconds: 5 } });
  assert(
    'extreme-concurrency-rejects-third-command',
    third?.code !== 200 && third?.message === 'business.cmdb.command.tooMany',
    `code=${third?.code} key=${third?.message}`,
  );
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert(
    'extreme-concurrency-running-commands-finish',
    firstResult?.code === 200 && secondResult?.code === 200 &&
      firstResult?.data?.exitCode === 0 && secondResult?.data?.exitCode === 0,
    `first=${firstResult?.code} second=${secondResult?.code}`,
  );

  const history = await api('GET', `/business/cmdb/hosts/${hostId}/operations/history?limit=50`);
  const historyText = JSON.stringify(history.data?.items || []);
  assert(
    'history-records-fault-injection-metadata-without-content',
    (history.data?.items || []).some((item) => item.category === 'command' && item.result === 'timeout') &&
      !historyText.includes('isolated-baseline-ok') && !historyText.includes('printf busy'),
    `items=${(history.data?.items || []).length}`,
  );
} catch (error) {
  record('acceptance-run', false, error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  try {
    if (browserRef.context && hostId) {
      await api('DELETE', `/business/cmdb/hosts/${hostId}`, { expectCode: null }).catch(() => {});
    }
    for (const id of [...new Set(credentialIds)].filter((value) => value > 0)) {
      await api('DELETE', `/business/deploy/credentials/${id}`, { expectCode: null }).catch(() => {});
    }
    if (createdScope && scopeId) {
      await api('DELETE', `/business/bizscope/${scopeId}`, { expectCode: null }).catch(() => {});
    }
    summary.cleanup.resourcesAttempted = Boolean(createdHost || credentialIds.length || createdScope);
  } catch (cleanupError) {
    record('cleanup-api', false, cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
  }
  if (containerName) {
    try {
      docker(['rm', '-f', containerName]);
      summary.cleanup.containerRemoved = true;
    } catch (containerError) {
      record('cleanup-container', false, containerError instanceof Error ? containerError.message : String(containerError));
    }
  }
  try { if (browserRef.browser) await browserRef.browser.close(); } catch {}
  await stopServer();
  summary.finishedAt = new Date().toISOString();
  summary.ok = results.every((item) => item.ok);
  const outputPath = process.env.ISOLATED_ACCEPTANCE_SUMMARY || path.join(root, '.tmp', 'isolated-destructive-summary.json');
  fs.writeFileSync(outputPath, JSON.stringify(summary, null, 2) + '\n');
  console.log(summary.ok ? 'ISOLATED_ACCEPTANCE_OK' : 'ISOLATED_ACCEPTANCE_FAILED');
}
