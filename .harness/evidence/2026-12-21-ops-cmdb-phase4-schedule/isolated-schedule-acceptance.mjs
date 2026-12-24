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

const port = 18087;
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
const token = `schedule-accept-${Date.now()}`;
const containerName = `cmdb-schedule-${Date.now()}`;
let containerStarted = false;
let hostIp = '127.0.0.1';
let hostPort = 0;
let scopeId = 0;
let credentialId = 0;
let hostId = 0;
let privateKey = '';
const scriptIds = [];
const scheduleIds = [];

async function startServer() {
  server = spawn(path.join(root, '.tmp', 'live-server-phase4-schedule.exe'), [], {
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
  if (!privateKey.includes('BEGIN OPENSSH PRIVATE KEY')) throw new Error('schedule target key generation failed');
  secrets.push(privateKey, ...privateKey.split(/\r?\n/).filter((line) => line.length > 20));
  docker(['exec', containerName, 'sh', '-lc', 'mkdir -p /run/sshd && /usr/sbin/sshd']);
}

try {
  await startServer();
  record('backend-started-local-real-stack', true);
  startTargetContainer();
  if (!await waitTcp(hostIp, hostPort)) throw new Error('schedule target sshd did not listen');
  record('isolated-docker-linux-target-started', true);

  browserRef.browser = await chromium.launch({ headless: true });
  browserRef.context = await browserRef.browser.newContext({ baseURL: base });
  const loginResponse = await browserRef.context.request.post(`${base}/api/v1/auth/login`, { data: { username: 'admin', password: '123456' } });
  const loginPayload = await loginResponse.json();
  if (loginPayload.code !== 200) throw new Error(`admin login failed key=${loginPayload.message}`);
  adminCsrf = readAuthCookieSession(loginResponse.headers()).csrfToken;
  record('admin-login', true);

  const scope = await api('POST', '/business/bizscope', {
    data: { code: token, name: token, owner: 'schedule-acceptance', environment: 'test', status: 'active', remark: token },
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
  if (!trusted.data?.sshHostFingerprint) throw new Error('schedule target host key not pinned');
  record('isolated-linux-host-created-and-trusted', true);

  const scripts = await api('GET', '/business/cmdb/scripts');
  const builtins = Array.isArray(scripts.data) ? scripts.data : [];
  const uptime = builtins.find((item) => item.key === 'uptime');
  const readiness = builtins.find((item) => item.key === 'linux-readiness');
  assert('builtin-scripts-ready', Boolean(uptime?.id && readiness?.id && uptime.builtin && readiness.builtin));

  // Preview validation and timezone-aware output.
  const preview = await api('POST', '/business/cmdb/schedules/preview', {
    data: { cronExpr: '  0   9 * * 1-5  ', timezone: 'Asia/Shanghai' },
  });
  assert(
    'schedule-preview-valid-five-times',
    preview.data?.cronExpr === '0 9 * * 1-5' && preview.data?.timezone === 'Asia/Shanghai' &&
      Array.isArray(preview.data?.nextFireAt) && preview.data.nextFireAt.length === 5 &&
      preview.data.nextFireAt.every((item) => /^\d{4}-\d{2}-\d{2}T09:00:00\+08:00$/.test(item)),
    `count=${preview.data?.nextFireAt?.length}`,
  );
  await expectErrorKey('schedule-preview-invalid-cron', 'POST', '/business/cmdb/schedules/preview', { cronExpr: '61 * * * *', timezone: 'UTC' }, 'business.cmdb.schedule.cronInvalid');
  await expectErrorKey('schedule-preview-macro-cron', 'POST', '/business/cmdb/schedules/preview', { cronExpr: '@daily', timezone: 'UTC' }, 'business.cmdb.schedule.cronInvalid');
  await expectErrorKey('schedule-preview-invalid-timezone', 'POST', '/business/cmdb/schedules/preview', { cronExpr: '0 9 * * *', timezone: 'Mars/Olympus' }, 'business.cmdb.schedule.timezoneInvalid');
  record('schedule-cron-preview-validated', true);

  const baseSchedule = {
    name: token,
    description: 'schedule acceptance task',
    scriptId: uptime.id,
    hostIds: [hostId],
    params: {},
    cronExpr: '*/5 * * * *',
    timezone: 'UTC',
    enabled: true,
  };
  await expectErrorKey('schedule-name-required-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, name: ' ' }, 'business.cmdb.schedule.nameRequired');
  await expectErrorKey('schedule-cron-invalid-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, cronExpr: '* * * *' }, 'business.cmdb.schedule.cronInvalid');
  await expectErrorKey('schedule-timezone-invalid-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, timezone: 'Local' }, 'business.cmdb.schedule.timezoneInvalid');
  await expectErrorKey('schedule-hosts-required-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, hostIds: [] }, 'business.cmdb.schedule.hostsRequired');
  await expectErrorKey('schedule-host-invalid-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, hostIds: [0] }, 'business.cmdb.schedule.invalidHost');
  await expectErrorKey('schedule-too-many-hosts-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, hostIds: Array.from({ length: 21 }, (_, i) => i + 1) }, 'business.cmdb.schedule.tooManyHosts');
  await expectErrorKey('schedule-script-required-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, scriptId: 0 }, 'business.cmdb.schedule.scriptRequired');
  await expectErrorKey('schedule-script-not-found-rejected', 'POST', '/business/cmdb/schedules', { ...baseSchedule, scriptId: 99999999 }, 'business.cmdb.script.notFound');
  record('schedule-create-validation-rejected', true);

  const created = await api('POST', '/business/cmdb/schedules', { data: baseSchedule });
  const job = created.data;
  if (!job?.id) throw new Error('schedule creation returned no id');
  scheduleIds.push(job.id);
  assert(
    'schedule-created-with-next-fire-and-script-snapshot',
    job.enabled === true && typeof job.nextFireAt === 'string' && job.scriptKey === 'uptime' &&
      job.scriptKind === 'command' && job.scriptBuiltin === true && job.timezone === 'UTC' &&
      Array.isArray(job.hostIds) && job.hostIds[0] === hostId,
    `nextFireAt=${job.nextFireAt} script=${job.scriptKey}`,
  );
  await expectErrorKey('schedule-duplicate-name-rejected', 'POST', '/business/cmdb/schedules', baseSchedule, 'business.cmdb.schedule.nameExists');

  const listed = await api('GET', `/business/cmdb/schedules?keyword=${token}&enabled=true&scriptKind=command`);
  assert('schedule-list-filter-finds-job', Array.isArray(listed.data) && listed.data.some((item) => item.id === job.id), `items=${listed.data?.length}`);
  const detail = await api('GET', `/business/cmdb/schedules/${job.id}`);
  assert('schedule-detail-visible', detail.data?.id === job.id && detail.data?.name === token);

  const updatedName = `${token}-updated`;
  const updated = await api('PUT', `/business/cmdb/schedules/${job.id}`, {
    data: { ...baseSchedule, name: updatedName, cronExpr: '0 9 * * *', timezone: 'Asia/Shanghai' },
  });
  assert(
    'schedule-updated-cron-timezone',
    updated.data?.name === updatedName && updated.data?.cronExpr === '0 9 * * *' &&
      updated.data?.timezone === 'Asia/Shanghai' && typeof updated.data?.nextFireAt === 'string',
    `nextFireAt=${updated.data?.nextFireAt}`,
  );
  const disabled = await api('PATCH', `/business/cmdb/schedules/${job.id}/state`, { data: { enabled: false } });
  assert('schedule-disabled-clears-next-fire', disabled.data?.enabled === false && !disabled.data?.nextFireAt);
  const enabled = await api('PATCH', `/business/cmdb/schedules/${job.id}/state`, { data: { enabled: true } });
  assert('schedule-enabled-recomputes-next-fire', enabled.data?.enabled === true && typeof enabled.data?.nextFireAt === 'string');
  record('schedule-crud-state-updated', true);

  // Real run-now through script/command service on the isolated container.
  const run = await api('POST', `/business/cmdb/schedules/${job.id}/run`);
  const runData = run.data || {};
  assert(
    'schedule-run-now-success-metadata-only',
    runData.status === 'success' && runData.triggerSource === 'manual' && runData.hostCount === 1 &&
      runData.successCount === 1 && runData.failedCount === 0 && runData.hostResults?.length === 1 &&
      runData.hostResults[0].hostId === hostId && runData.hostResults[0].result === 'success' &&
      runData.hostResults[0].exitCode === 0 && runData.hostResults[0].recordId > 0,
    `status=${runData.status} success=${runData.successCount}/${runData.hostCount}`,
  );
  const serializedRun = JSON.stringify(runData);
  assert(
    'schedule-run-response-no-raw-output-or-host-address',
    !serializedRun.includes('load average') && !serializedRun.includes('"stdout"') && !serializedRun.includes('"stderr"') &&
      !serializedRun.includes(hostIp) && !serializedRun.includes('uptime'),
    `length=${serializedRun.length}`,
  );
  const runs = await api('GET', `/business/cmdb/schedules/${job.id}/runs?limit=10`);
  const runsText = JSON.stringify(runs.data || []);
  assert(
    'schedule-run-history-metadata-only',
    Array.isArray(runs.data) && runs.data.length === 1 && runs.data[0].id === runData.id &&
      runs.data[0].status === 'success' && !runsText.includes('"stdout"') && !runsText.includes('"stderr"') &&
      !runsText.includes('load average') && !runsText.includes(hostIp),
    `runs=${runs.data?.length} length=${runsText.length}`,
  );
  const history = await api('GET', `/business/cmdb/hosts/${hostId}/operations/history?limit=50`);
  const historyText = JSON.stringify(history.data?.items || []);
  assert(
    'schedule-host-history-metadata-only',
    historyText.includes('"category":"command"') && !historyText.includes('load average') &&
      !historyText.includes('"stdout"') && !historyText.includes(hostIp),
    `length=${historyText.length}`,
  );

  // Parameter snapshot schedule: POSIX shell quoting must keep the payload literal.
  const echoScript = await api('POST', '/business/cmdb/scripts', {
    data: {
      key: `${token}-echo`,
      name: 'Schedule echo injection literal',
      description: 'schedule parameter injection check',
      kind: 'command',
      body: "printf '%s' {{value}}",
      parameters: [{ key: 'value', type: 'string', required: true, maxLength: 100 }],
      timeoutSeconds: 10,
      status: 'active',
    },
  });
  const echoId = Number(echoScript.data?.id || 0);
  if (!echoId) throw new Error('echo script creation returned no id');
  scriptIds.push(echoId);
  const injection = "hello; touch /tmp/cmdb-schedule-pwn # '$(id)'";
  await expectErrorKey('schedule-param-invalid-type-rejected', 'POST', '/business/cmdb/schedules', {
    ...baseSchedule, name: `${token}-badparam`, scriptId: echoId, params: { value: 7 }, enabled: false,
  }, 'business.cmdb.script.paramType');
  await expectErrorKey('schedule-param-too-long-rejected', 'POST', '/business/cmdb/schedules', {
    ...baseSchedule, name: `${token}-longparam`, scriptId: echoId, params: { value: 'x'.repeat(17000) }, enabled: false,
  }, 'business.cmdb.schedule.paramsTooLong');
  const echoJob = await api('POST', '/business/cmdb/schedules', {
    data: { ...baseSchedule, name: `${token}-echo`, scriptId: echoId, params: { value: injection }, enabled: false },
  });
  const echoJobId = Number(echoJob.data?.id || 0);
  if (!echoJobId) throw new Error('echo schedule creation returned no id');
  scheduleIds.push(echoJobId);
  const echoRun = await api('POST', `/business/cmdb/schedules/${echoJobId}/run`);
  assert(
    'schedule-param-snapshot-run-success',
    echoRun.data?.status === 'success' && echoRun.data?.successCount === 1 &&
      echoRun.data?.hostResults?.[0]?.result === 'success',
    `status=${echoRun.data?.status}`,
  );
  const echoRunsText = JSON.stringify(await api('GET', `/business/cmdb/schedules/${echoJobId}/runs?limit=10`));
  assert(
    'schedule-param-snapshot-not-persisted-in-history',
    !echoRunsText.includes('cmdb-schedule-pwn') && !echoRunsText.includes('printf') &&
      !echoRunsText.includes('$(id)') && !Object.keys(echoRun.data || {}).includes('params'),
  );
  let sideEffect = false;
  try {
    docker(['exec', containerName, 'sh', '-lc', 'test ! -e /tmp/cmdb-schedule-pwn']);
  } catch {
    sideEffect = true;
  }
  assert('schedule-param-injection-no-container-side-effect', !sideEffect);

  // Inspection DSL schedule records fixed summary metadata only.
  const inspectJob = await api('POST', '/business/cmdb/schedules', {
    data: { ...baseSchedule, name: `${token}-inspect`, scriptId: readiness.id, enabled: false },
  });
  const inspectJobId = Number(inspectJob.data?.id || 0);
  if (!inspectJobId) throw new Error('inspection schedule creation returned no id');
  scheduleIds.push(inspectJobId);
  const inspectRun = await api('POST', `/business/cmdb/schedules/${inspectJobId}/run`);
  const inspectResult = inspectRun.data?.hostResults?.[0] || {};
  assert(
    'schedule-inspection-run-metadata-only',
    inspectRun.data?.status === 'success' && inspectResult.result === 'success' &&
      typeof inspectResult.inspectionOverallStatus === 'string' && inspectResult.checkCount >= 4 &&
      inspectResult.recordId > 0 && !JSON.stringify(inspectRun.data).includes('"checks"') &&
      !JSON.stringify(inspectRun.data).includes('load average'),
    `status=${inspectRun.data?.status} checks=${inspectResult.checkCount} overall=${inspectResult.inspectionOverallStatus}`,
  );

  const beforeDelete = await api('GET', `/business/cmdb/schedules?keyword=${token}`);
  assert(
    'schedule-list-tenant-filter',
    Array.isArray(beforeDelete.data) && beforeDelete.data.length === 3 &&
      beforeDelete.data.every((item) => item.name.startsWith(token)),
    `items=${beforeDelete.data?.length}`,
  );
  for (const id of scheduleIds) {
    await api('DELETE', `/business/cmdb/schedules/${id}`);
  }
  const afterDelete = await api('GET', `/business/cmdb/schedules?keyword=${token}`);
  assert('schedule-delete-cleans-list-and-runs', Array.isArray(afterDelete.data) && afterDelete.data.length === 0);
  await expectErrorKey('deleted-schedule-runs-not-found', 'GET', `/business/cmdb/schedules/${job.id}/runs`, undefined, 'business.cmdb.schedule.notFound');
  scheduleIds.length = 0;
  record('schedule-cleanup-complete', true);

  for (const id of scriptIds) {
    await api('DELETE', `/business/cmdb/scripts/${id}`);
  }
  scriptIds.length = 0;
} catch (error) {
  record('acceptance-run', false, error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  try {
    if (browserRef.context) {
      for (const id of scheduleIds) {
        await api('DELETE', `/business/cmdb/schedules/${id}`, { expectCode: null }).catch(() => {});
      }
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
  const outputPath = process.env.ISOLATED_SCHEDULE_SUMMARY || path.join(root, '.tmp', 'isolated-schedule-summary.json');
  fs.writeFileSync(outputPath, JSON.stringify(summary, null, 2) + '\n');
  console.log(summary.ok ? 'ISOLATED_SCHEDULE_ACCEPTANCE_OK' : 'ISOLATED_SCHEDULE_ACCEPTANCE_FAILED');
}
