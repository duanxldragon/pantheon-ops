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
const summary = { startedAt: new Date().toISOString(), isolation: 'local-docker-isolated-linux', checks: results, cleanup: {} };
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

const port = 18086;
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
const token = `script-accept-${Date.now()}`;
const containerName = `cmdb-script-${Date.now()}`;
let containerStarted = false;
let hostIp = '127.0.0.1';
let hostPort = 0;
let scopeId = 0;
let credentialId = 0;
let hostId = 0;
let privateKey = '';
const scriptIds = [];

async function startServer() {
  server = spawn(path.join(root, '.tmp', 'live-server-phase4-script.exe'), [], {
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

function startTargetContainer() {
  docker(['run', '-d', '--rm', '--name', containerName, '-p', `${hostIp}::22`, 'pantheon-cmdb-isolated-ssh:latest']);
  containerStarted = true;
  const portOutput = docker(['port', containerName, '22/tcp']).trim();
  const parsed = Number(portOutput.split(':').pop());
  if (!parsed || parsed <= 0) throw new Error('unable to determine isolated ssh port');
  hostPort = parsed;
  const keyOutput = docker([
    'exec', containerName, 'sh', '-lc',
    "mkdir -p /root/.ssh /run/sshd && chmod 700 /root/.ssh && rm -f /root/.ssh/authorized_keys /tmp/id_iso /tmp/id_iso.pub && ssh-keygen -q -t ed25519 -N '' -f /tmp/id_iso && cat /tmp/id_iso.pub > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys && cat /tmp/id_iso && rm -f /tmp/id_iso /tmp/id_iso.pub",
  ]);
  privateKey = keyOutput;
  if (!privateKey.includes('BEGIN OPENSSH PRIVATE KEY')) throw new Error('script target key generation failed');
  secrets.push(privateKey, ...privateKey.split(/\r?\n/).filter((line) => line.length > 20));
  docker(['exec', containerName, 'sh', '-lc', 'mkdir -p /run/sshd && /usr/sbin/sshd']);
}

try {
  await startServer();
  record('backend-started-local-real-stack', true);
  startTargetContainer();
  if (!await waitTcp(hostIp, hostPort)) throw new Error('script target sshd did not listen');
  record('isolated-docker-linux-target-started', true);

  browserRef.browser = await chromium.launch({ headless: true });
  browserRef.context = await browserRef.browser.newContext({ baseURL: base });
  const loginResponse = await browserRef.context.request.post(`${base}/api/v1/auth/login`, { data: { username: 'admin', password: '123456' } });
  const loginPayload = await loginResponse.json();
  if (loginPayload.code !== 200) throw new Error(`admin login failed key=${loginPayload.message}`);
  adminCsrf = readAuthCookieSession(loginResponse.headers()).csrfToken;
  record('admin-login', true);

  const scope = await api('POST', '/business/bizscope', {
    data: { code: token, name: token, owner: 'script-acceptance', environment: 'test', status: 'active', remark: token },
  });
  scopeId = Number(scope.data?.id || 0);
  if (!scopeId) throw new Error('bizscope creation returned no id');

  const credential = await api('POST', '/business/deploy/credentials', {
    data: { name: `${token}-key`, username: 'root', authMode: 'private_key', secret: privateKey, businessScopeId: scopeId },
  });
  credentialId = Number(credential.data?.id || 0);
  if (!credentialId) throw new Error('credential creation returned no id');
  privateKey = '';

  const createdHost = await api('POST', '/business/cmdb/hosts', {
    data: {
      hostname: `${token}-linux`,
      ip: hostIp,
      sshPort: hostPort,
      os: 'linux',
      osVersion: 'Alpine',
      businessScopeId: scopeId,
      defaultCredentialRefId: credentialId,
      remark: token,
    },
  });
  hostId = Number(createdHost.data?.id || 0);
  if (!hostId) throw new Error('host creation returned no id');
  await api('POST', `/business/cmdb/hosts/${hostId}/collect/trust-host-key`, {
    data: { credentialId, trustNewHostKey: true },
  });
  const trusted = await api('GET', `/business/cmdb/hosts/${hostId}`);
  if (!trusted.data?.sshHostFingerprint) throw new Error('script target host key not pinned');
  record('isolated-linux-host-created-and-trusted', true);

  const scripts = await api('GET', '/business/cmdb/scripts');
  const builtins = Array.isArray(scripts.data) ? scripts.data : [];
  const builtinKeys = ['uptime', 'disk-usage', 'service-status', 'linux-readiness'];
  assert(
    'builtin-scripts-seeded-readonly',
    builtinKeys.every((key) => builtins.some((item) => item.key === key && item.builtin === true)) &&
      builtins.filter((item) => item.builtin === true).length >= 4,
    `builtins=${builtins.length}`,
  );
  const uptime = builtins.find((item) => item.key === 'uptime');
  const readiness = builtins.find((item) => item.key === 'linux-readiness');
  await expectErrorKey(
    'builtin-script-update-readonly',
    'PUT',
    `/business/cmdb/scripts/${uptime.id}`,
    { key: 'uptime', name: 'hijack', kind: 'command', body: 'uptime' },
    'business.cmdb.script.builtinReadonly',
  );
  await expectErrorKey(
    'builtin-script-delete-readonly',
    'DELETE',
    `/business/cmdb/scripts/${uptime.id}`,
    undefined,
    'business.cmdb.script.builtinReadonly',
  );

  await expectErrorKey('script-key-required-rejected', 'POST', '/business/cmdb/scripts', { key: '', name: 'x', kind: 'command', body: 'uptime' }, 'business.cmdb.script.keyRequired');
  await expectErrorKey('script-key-invalid-rejected', 'POST', '/business/cmdb/scripts', { key: 'Bad Key', name: 'x', kind: 'command', body: 'uptime' }, 'business.cmdb.script.keyInvalid');
  await expectErrorKey('script-body-undeclared-placeholder-rejected', 'POST', '/business/cmdb/scripts', { key: `${token}-badph`, name: 'x', kind: 'command', body: 'echo {{missing}}' }, 'business.cmdb.script.bodyInvalid');
  await expectErrorKey('script-body-required-rejected', 'POST', '/business/cmdb/scripts', { key: `${token}-empty`, name: 'x', kind: 'command', body: ' ' }, 'business.cmdb.script.bodyRequired');
  await expectErrorKey('script-body-too-long-rejected', 'POST', '/business/cmdb/scripts', { key: `${token}-long`, name: 'x', kind: 'command', body: 'a'.repeat(8193) }, 'business.cmdb.script.bodyTooLong');
  await expectErrorKey('script-parameters-invalid-rejected', 'POST', '/business/cmdb/scripts', { key: `${token}-badp`, name: 'x', kind: 'command', body: 'echo {{p}}', parameters: [{ key: 'p', type: 'enum' }] }, 'business.cmdb.script.parametersInvalid');
  await expectErrorKey('script-checks-invalid-rejected', 'POST', '/business/cmdb/scripts', { key: `${token}-badc`, name: 'x', kind: 'inspection', checks: [] }, 'business.cmdb.script.checksInvalid');
  await expectErrorKey('script-timeout-invalid-rejected', 'POST', '/business/cmdb/scripts', { key: `${token}-badto`, name: 'x', kind: 'command', body: 'uptime', timeoutSeconds: 61 }, 'business.cmdb.script.timeoutInvalid');

  const commandPayload = {
    key: `${token}-echo`,
    name: 'Echo injection literal',
    description: 'acceptance command DSL',
    kind: 'command',
    body: "printf '%s' {{value}}",
    parameters: [{ key: 'value', type: 'string', required: true, maxLength: 100 }],
    timeoutSeconds: 10,
    status: 'active',
  };
  const createdCommand = await api('POST', '/business/cmdb/scripts', { data: commandPayload });
  const commandScript = createdCommand.data;
  if (!commandScript?.id) throw new Error('command script creation returned no id');
  scriptIds.push(commandScript.id);
  assert('tenant-command-script-created', commandScript.id > 0 && commandScript.builtin === false && commandScript.version === 1 && commandScript.timeoutSeconds === 10);

  const updatedCommand = await api('PUT', `/business/cmdb/scripts/${commandScript.id}`, {
    data: { ...commandPayload, name: 'Echo injection literal v2' },
  });
  assert('tenant-command-script-updated-version', updatedCommand.data?.version === 2 && updatedCommand.data?.name === 'Echo injection literal v2');

  const injection1 = "hello; touch /tmp/cmdb-script-pwn # '$(id)'";
  const run1 = await api('POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${commandScript.id}`, { data: { params: { value: injection1 } } });
  assert(
    'command-script-posix-quotes-injection',
    run1.data?.result === 'success' && run1.data?.exitCode === 0 && run1.data?.stdout === injection1 && run1.data?.scriptKey === commandScript.key,
    `result=${run1.data?.result} exit=${run1.data?.exitCode}`,
  );
  const injection2 = "'; touch /tmp/cmdb-script-pwn2; echo '";
  const run2 = await api('POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${commandScript.id}`, { data: { params: { value: injection2 } } });
  assert(
    'command-script-quote-escape-literal',
    run2.data?.result === 'success' && run2.data?.exitCode === 0 && run2.data?.stdout === injection2,
    `result=${run2.data?.result} exit=${run2.data?.exitCode}`,
  );
  let sideEffect = false;
  try {
    docker(['exec', containerName, 'sh', '-lc', 'test ! -e /tmp/cmdb-script-pwn -a ! -e /tmp/cmdb-script-pwn2']);
  } catch {
    sideEffect = true;
  }
  assert('command-script-injection-no-filesystem-side-effect', !sideEffect);

  await expectErrorKey('command-script-missing-param-rejected', 'POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${commandScript.id}`, { params: {} }, 'business.cmdb.script.paramRequired');
  await expectErrorKey('command-script-unknown-param-rejected', 'POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${commandScript.id}`, { params: { value: 'ok', extra: 'x' } }, 'business.cmdb.script.paramInvalid');
  await expectErrorKey('command-script-wrong-type-rejected', 'POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${commandScript.id}`, { params: { value: 7 } }, 'business.cmdb.script.paramType');
  await expectErrorKey('command-script-range-rejected', 'POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${commandScript.id}`, { params: { value: 'x'.repeat(101) } }, 'business.cmdb.script.paramRange');

  const disabledScript = await api('POST', '/business/cmdb/scripts', {
    data: { key: `${token}-disabled`, name: 'Disabled script', kind: 'command', body: 'true', status: 'disabled' },
  });
  scriptIds.push(disabledScript.data.id);
  await expectErrorKey('disabled-script-run-rejected', 'POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${disabledScript.data.id}`, { params: {} }, 'business.cmdb.script.disabled');
  await expectErrorKey('script-kind-mismatch-rejected', 'POST', `/business/cmdb/hosts/${hostId}/scripts/inspections/${commandScript.id}`, { params: {} }, 'business.cmdb.script.kindMismatch');

  const uptimeRun = await api('POST', `/business/cmdb/hosts/${hostId}/scripts/commands/${uptime.id}`, { data: { params: {} } });
  assert(
    'builtin-command-script-runs-real-host',
    uptimeRun.data?.result === 'success' && uptimeRun.data?.exitCode === 0 && typeof uptimeRun.data?.stdout === 'string' && uptimeRun.data.stdout.length > 0 && uptimeRun.data?.scriptKey === 'uptime',
    `result=${uptimeRun.data?.result} exit=${uptimeRun.data?.exitCode}`,
  );

  const historyAfterCommand = await api('GET', `/business/cmdb/hosts/${hostId}/operations/history?limit=50`);
  const commandHistoryText = JSON.stringify(historyAfterCommand.data?.items || []);
  assert(
    'command-history-metadata-only',
    commandHistoryText.includes('"category":"command"') && !commandHistoryText.includes('cmdb-script-pwn') && !commandHistoryText.includes('printf') && !commandHistoryText.includes('hello; touch'),
    `length=${commandHistoryText.length}`,
  );

  const marker = `secret-insp-${Date.now()}`;
  const inspectionPayload = {
    key: `${token}-inspect`,
    name: 'Inspection DSL acceptance',
    description: 'acceptance inspection DSL',
    kind: 'inspection',
    timeoutSeconds: 10,
    status: 'active',
    parameters: [{ key: 'marker', type: 'string', required: true, maxLength: 60 }],
    checks: [
      { id: 'contains', label: 'Contains marker', command: "printf 'insp-%s' {{marker}}", expectExitCode: 0, expectContains: 'insp-' },
      { id: 'warn-exit', label: 'Warn exit', command: "sh -c 'exit 3'", expectExitCode: 2, warnOnly: true },
    ],
  };
  const createdInspection = await api('POST', '/business/cmdb/scripts', { data: inspectionPayload });
  const inspectionScript = createdInspection.data;
  if (!inspectionScript?.id) throw new Error('inspection script creation returned no id');
  scriptIds.push(inspectionScript.id);
  const inspectionRun = await api('POST', `/business/cmdb/hosts/${hostId}/scripts/inspections/${inspectionScript.id}`, { data: { params: { marker } } });
  const inspectionData = inspectionRun.data || {};
  assert(
    'tenant-inspection-script-dsl-runs-real-host',
    inspectionData.result === 'success' && inspectionData.profile === `dsl:${inspectionScript.key}` && inspectionData.checkCount === 2 &&
      inspectionData.passCount === 1 && inspectionData.warnCount === 1 &&
      inspectionData.checks?.[0]?.status === 'pass' && inspectionData.checks?.[0]?.summary === 'exit 0, expected output matched' &&
      inspectionData.checks?.[1]?.status === 'warn' && inspectionData.checks?.[1]?.summary === 'exit 3 (expected 2)',
    `result=${inspectionData.result} checks=${inspectionData.checkCount} pass=${inspectionData.passCount} warn=${inspectionData.warnCount}`,
  );
  assert(
    'inspection-dsl-response-no-raw-output',
    !JSON.stringify(inspectionData).includes(marker) && !JSON.stringify(inspectionData).includes("printf 'insp-%s'"),
  );
  const inspectionDetail = await api('GET', `/business/cmdb/hosts/${hostId}/inspections/${inspectionData.id}`);
  assert(
    'inspection-dsl-detail-metadata-only',
    inspectionDetail.data?.checkCount === 2 &&
      !JSON.stringify(inspectionDetail.data).includes(marker) &&
      !JSON.stringify(inspectionDetail.data).includes("printf 'insp-%s'") &&
      !JSON.stringify(inspectionDetail.data).includes("sh -c 'exit 3'"),
  );

  const readinessRun = await api('POST', `/business/cmdb/hosts/${hostId}/scripts/inspections/${readiness.id}`, { data: { params: {} } });
  assert(
    'builtin-inspection-script-runs-real-host',
    readinessRun.data?.result === 'success' && readinessRun.data?.profile === 'dsl:linux-readiness' && readinessRun.data?.checkCount === 4 &&
      readinessRun.data?.checks?.length === 4 &&
      readinessRun.data.checks.every((item) => typeof item.status === 'string' && typeof item.summary === 'string' && item.summary.startsWith('exit ')),
    `result=${readinessRun.data?.result} checks=${readinessRun.data?.checkCount} overall=${readinessRun.data?.overallStatus}`,
  );

  const historyAfterInspection = await api('GET', `/business/cmdb/hosts/${hostId}/operations/history?limit=50`);
  const inspectionHistoryText = JSON.stringify(historyAfterInspection.data?.items || []);
  assert(
    'inspection-history-fixed-summaries-only',
    inspectionHistoryText.includes('"category":"inspection"') &&
      !inspectionHistoryText.includes(marker) &&
      !inspectionHistoryText.includes('secret-insp-') &&
      !inspectionHistoryText.includes("printf 'insp-%s'") &&
      !inspectionHistoryText.includes("sh -c 'exit 3'"),
    `length=${inspectionHistoryText.length}`,
  );

  const listedTenant = await api('GET', `/business/cmdb/scripts?keyword=${token}`);
  assert(
    'tenant-script-list-filter-isolated-from-builtins',
    Array.isArray(listedTenant.data) && listedTenant.data.length === 3 && listedTenant.data.every((item) => item.builtin === false && item.key.startsWith(token)),
    `items=${listedTenant.data?.length}`,
  );

  for (const id of scriptIds) {
    await api('DELETE', `/business/cmdb/scripts/${id}`);
  }
  scriptIds.length = 0;
  await expectErrorKey('deleted-script-not-found', 'GET', `/business/cmdb/scripts/${commandScript.id}`, undefined, 'business.cmdb.script.notFound');
  record('script-crud-cleanup-complete', true);
} catch (error) {
  record('acceptance-run', false, error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  try {
    if (browserRef.context) {
      for (const id of scriptIds) {
        await api('DELETE', `/business/cmdb/scripts/${id}`, { expectCode: null }).catch(() => {});
      }
      if (hostId) {
        await api('DELETE', `/business/cmdb/hosts/${hostId}`, { expectCode: null }).catch(() => {});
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
  if (containerStarted) {
    try {
      docker(['rm', '-f', containerName]);
      summary.cleanup.containerRemoved = true;
    } catch {}
  }
  try { if (browserRef.browser) await browserRef.browser.close(); } catch {}
  await stopServer();
  summary.finishedAt = new Date().toISOString();
  summary.ok = results.every((item) => item.ok);
  const outputPath = process.env.ISOLATED_SCRIPT_SUMMARY || path.join(root, '.tmp', 'isolated-script-summary.json');
  fs.writeFileSync(outputPath, JSON.stringify(summary, null, 2) + '\n');
  console.log(summary.ok ? 'ISOLATED_SCRIPT_ACCEPTANCE_OK' : 'ISOLATED_SCRIPT_ACCEPTANCE_FAILED');
}
