import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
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
const summary = { startedAt: new Date().toISOString(), isolation: 'local-real-backend-isolated-test-stack', checks: results, cleanup: {} };
function record(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail: redact(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + redact(detail).slice(0, 180) : ''}`);
}
function assert(name, condition, detail = '') {
  record(name, condition, detail);
  if (!condition) throw new Error(`assertion failed: ${name}${detail ? ' :: ' + detail : ''}`);
}

const port = 18088;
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
let admin = null;
const token = `agent-accept-${Date.now()}`;
const retireHost = `${token}-retired`;
const hostIds = [];
const agentIds = [];

async function startServer() {
  server = spawn(path.join(root, '.tmp', 'live-server-phase4-agent.exe'), [], {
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

async function expectErrorKey(name, method, route, data, expectedKey, expectedCode = null) {
  const payload = await rawApi(method, route, { data });
  const codeOk = expectedCode === null || payload?.code === expectedCode;
  assert(name, payload?.code !== 200 && payload?.message === expectedKey && codeOk, `code=${payload?.code} key=${payload?.message}`);
}

async function reportRequest(agentToken, payload, options = {}) {
  const csrf = options.csrf ?? `agent-accept-csrf-${Date.now()}`;
  const csrfHeader = options.csrfHeader ?? csrf;
  const csrfCookie = options.csrfCookie ?? csrf;
  const headers = {
    'Content-Type': 'application/json',
    'X-CSRF-Token': csrfHeader,
    Cookie: `pantheon_csrf_token=${csrfCookie}`,
  };
  if (agentToken) headers.Authorization = `Bearer ${agentToken}`;
  if (options.omitCsrfHeader) delete headers['X-CSRF-Token'];
  if (options.omitCsrfCookie) delete headers.Cookie;
  const body = options.rawBody ?? JSON.stringify(payload);
  const response = await fetch(`${base}/api/v1/business/cmdb/agent/report`, {
    method: 'POST',
    headers,
    body,
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, json, text };
}

try {
  await startServer();
  record('backend-started-real-isolated-stack', true);

  browserRef.browser = await chromium.launch({ headless: true });
  browserRef.context = await browserRef.browser.newContext({ baseURL: base });
  const loginResponse = await browserRef.context.request.post(`${base}/api/v1/auth/login`, {
    data: { username: 'admin', password: '123456' },
  });
  const loginPayload = await loginResponse.json();
  if (loginPayload.code !== 200) throw new Error(`admin login failed key=${loginPayload.message}`);
  admin = loginPayload.data;
  adminCsrf = readAuthCookieSession(loginResponse.headers()).csrfToken;
  record('admin-login', true);

  const createdHost = await api('POST', '/business/cmdb/hosts', {
    data: {
      hostname: `${token}-linux`,
      ip: `10.250.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
      sshPort: 22,
      os: 'linux',
      osVersion: 'Ubuntu 22.04',
      cpuCores: 2,
      memoryGb: 4,
      diskGb: 80,
      labels: [{ key: 'env', val: token }],
      owner: 'owner-keep',
      remark: 'remark-keep',
    },
  });
  let hostId = Number(createdHost.data?.id || 0);
  if (!hostId) throw new Error('host creation returned no id');
  hostIds.push(hostId);
  const assign = await api('PATCH', `/business/cmdb/hosts/${hostId}/state`, {
    data: { action: 'assign', expectedStateVersion: createdHost.data.stateVersion },
  });
  assert('host-assigned', assign.data?.lifecycleState === 'assigned' && assign.data?.status === 'assigned', `status=${assign.data?.status}`);

  const retired = await api('POST', '/business/cmdb/hosts', {
    data: { hostname: retireHost, ip: `10.250.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`, sshPort: 22, os: 'linux' },
  });
  const retireHostId = Number(retired.data?.id || 0);
  if (!retireHostId) throw new Error('retired host creation returned no id');
  hostIds.push(retireHostId);
  const retiredResp = await api('PATCH', `/business/cmdb/hosts/${retireHostId}/state`, {
    data: { action: 'retire', expectedStateVersion: retired.data.stateVersion },
  });
  assert('retired-host-prepared', retiredResp.data?.lifecycleState === 'retired');

  await expectErrorKey('agent-name-required-rejected', 'POST', '/business/cmdb/agents', { name: ' ', hostId }, 'business.cmdb.agent.nameRequired');
  await expectErrorKey('agent-host-required-rejected', 'POST', '/business/cmdb/agents', { name: `${token}-nohost`, hostId: 0 }, 'business.cmdb.agent.hostRequired');
  await expectErrorKey('agent-missing-host-rejected', 'POST', '/business/cmdb/agents', { name: `${token}-missing`, hostId: 99999999 }, 'business.cmdb.agent.hostNotFound');
  await expectErrorKey('agent-retired-host-rejected', 'POST', '/business/cmdb/agents', { name: `${token}-retired`, hostId: retireHostId }, 'business.cmdb.agent.hostRetired');
  record('agent-create-validation-rejected', true);

  const created = await api('POST', '/business/cmdb/agents', { data: { name: token, hostId } });
  const agent = created.data || {};
  const agentId = Number(agent.id || 0);
  if (!agentId) throw new Error('agent creation returned no id');
  agentIds.push(agentId);
  const agentToken = String(agent.token || '');
  const tokenHash = crypto.createHash('sha256').update(agentToken).digest('hex');
  assert(
    'agent-created-one-time-token',
    agentId > 0 && /^pantheon_ca_/.test(agentToken) && agentToken.length > 50 &&
      typeof agent.tokenHint === 'string' && agent.tokenHint.includes('...') &&
      agent.status === 'active' && agent.hostName === `${token}-linux` && agent.reportCount === 0,
    `hint=${agent.tokenHint}`,
  );
  await expectErrorKey('agent-duplicate-name-rejected', 'POST', '/business/cmdb/agents', { name: token, hostId }, 'business.cmdb.agent.nameExists');
  await expectErrorKey('agent-duplicate-host-rejected', 'POST', '/business/cmdb/agents', { name: `${token}-bound`, hostId }, 'business.cmdb.agent.hostBound');

  const listed = await api('GET', `/business/cmdb/agents?keyword=${token}`);
  const listedText = JSON.stringify(listed.data || []);
  assert(
    'agent-list-one-time-secret-not-returned',
    Array.isArray(listed.data) && listed.data.some((item) => item.id === agentId) &&
      !listedText.includes(agentToken) && !listedText.includes(tokenHash) && !listedText.includes('tokenHash'),
    `items=${listed.data?.length}`,
  );
  const detail = await api('GET', `/business/cmdb/agents/${agentId}`);
  const detailText = JSON.stringify(detail.data || {});
  assert(
    'agent-detail-secret-not-returned',
    detail.data?.id === agentId && detail.data?.hostName === `${token}-linux` &&
      !detailText.includes(agentToken) && !detailText.includes(tokenHash) && !('token' in (detail.data || {})),
  );

  // CSRF and bearer token validation on the real isolated backend.
  const payload = {
    agentVersion: 'accept-agent-1.0',
    os: 'linux',
    osVersion: 'Ubuntu 24.04 Agent',
    cpuCores: 6,
    memoryGb: 12,
    diskGb: 120,
    installedComponents: [{ name: `${token}-pkg`, version: '1.2.3' }],
  };
  function assertFailure(name, response, expectedCode, expectedKey) {
    assert(
      name,
      response.json?.code === expectedCode && response.json?.message === expectedKey,
      `code=${response.json?.code} key=${response.json?.message}`,
    );
  }
  const noCsrf = await reportRequest(agentToken, payload, { omitCsrfHeader: true });
  assertFailure('report-missing-csrf-rejected', noCsrf, 403, 'csrf.missing');
  const badCsrf = await reportRequest(agentToken, payload, { csrfHeader: 'mismatched-csrf-header' });
  assertFailure('report-mismatched-csrf-rejected', badCsrf, 403, 'csrf.mismatch');
  const noToken = await reportRequest('', payload);
  assertFailure('report-missing-bearer-rejected', noToken, 401, 'business.cmdb.agent.unauthorized');
  const wrongToken = await reportRequest('not-a-valid-token', payload);
  assertFailure('report-unknown-token-rejected', wrongToken, 401, 'business.cmdb.agent.unauthorized');

  const reported = await reportRequest(agentToken, payload);
  assert(
    'report-authenticated-success-ack',
    reported.status === 200 && reported.json?.code === 200 && reported.json?.data?.reportCount === 1 &&
      reported.json?.data?.connectivityState === 'reachable' && reported.json?.data?.hostStatus === 'online' &&
      !reported.text.includes(agentToken) && !reported.text.includes(tokenHash),
    `status=${reported.status} count=${reported.json?.data?.reportCount}`,
  );
  const hostAfter = await api('GET', `/business/cmdb/hosts/${hostId}`);
  const h = hostAfter.data || {};
  const labelsText = JSON.stringify(h.labelValues || []);
  const componentsText = JSON.stringify(h.installedComponents || []);
  assert(
    'report-updates-allowed-host-config-and-connectivity',
    h.os === 'linux' && h.osVersion === 'Ubuntu 24.04 Agent' && h.cpuCores === 6 && h.memoryGb === 12 &&
      h.diskGb === 120 && h.connectivityState === 'reachable' && typeof h.connectivityObservedAt === 'string' &&
      h.status === 'online' && h.lifecycleState === 'assigned' && componentsText.includes(`${token}-pkg`) &&
      h.stateVersion === assign.data.stateVersion + 1 && h.updatedBy === `agent:${agentId}`,
    `status=${h.status} version=${h.stateVersion}`,
  );
  assert(
    'report-preserves-protected-host-fields',
    h.owner === 'owner-keep' && h.remark === 'remark-keep' && h.sourceType === 'manual' &&
      labelsText.includes(token) && h.businessScopeId === 0 && h.deptId === 0 && h.sshPort === 22,
  );
  const detailAfter = await api('GET', `/business/cmdb/agents/${agentId}`);
  assert(
    'report-updates-agent-metadata-only',
    detailAfter.data?.reportCount === 1 && detailAfter.data?.lastAgentVersion === 'accept-agent-1.0' &&
      typeof detailAfter.data?.lastReportAt === 'string' && !JSON.stringify(detailAfter.data).includes(agentToken),
  );

  // Payload validation and disabled token behavior.
  for (const [name, bad] of Object.entries({
    'empty-os': { ...payload, os: ' ' },
    'negative-cpu': { ...payload, cpuCores: -1 },
    'too-many-components': { ...payload, installedComponents: Array.from({ length: 101 }, (_, i) => ({ name: `c${i}`, version: '1' })) },
    'duplicate-components': { ...payload, installedComponents: [{ name: 'Dup', version: '1' }, { name: 'dup', version: '2' }] },
    'long-agent-version': { ...payload, agentVersion: 'v'.repeat(65) },
  })) {
    const badResp = await reportRequest(agentToken, bad);
    assertFailure(`report-invalid-payload-${name}`, badResp, 400, 'business.cmdb.agent.reportInvalid');
  }
  const malformed = await reportRequest(agentToken, {}, { rawBody: 'not-json' });
  assertFailure('report-malformed-json-rejected', malformed, 400, 'common.param_invalid');
  const afterInvalid = await api('GET', `/business/cmdb/hosts/${hostId}`);
  assert('invalid-reports-do-not-mutate-host', afterInvalid.data?.stateVersion === h.stateVersion);

  await api('PATCH', `/business/cmdb/agents/${agentId}/state`, { data: { status: 'disabled' } });
  const disabledResp = await reportRequest(agentToken, payload);
  assertFailure('disabled-agent-report-rejected', disabledResp, 403, 'business.cmdb.agent.disabled');
  await expectErrorKey('agent-invalid-state-rejected', 'PATCH', `/business/cmdb/agents/${agentId}/state`, { status: 'paused' }, 'business.cmdb.agent.statusInvalid');
  await api('PATCH', `/business/cmdb/agents/${agentId}/state`, { data: { status: 'active' } });
  const reenabledResp = await reportRequest(agentToken, payload);
  assert('reenabled-agent-report-success', reenabledResp.status === 200 && reenabledResp.json?.data?.reportCount === 2, `count=${reenabledResp.json?.data?.reportCount}`);

  // Token rotation invalidates old token; new token works; delete invalidates new token.
  const rotated = await api('POST', `/business/cmdb/agents/${agentId}/rotate`);
  const newToken = String(rotated.data?.token || '');
  const newHash = crypto.createHash('sha256').update(newToken).digest('hex');
  assert('agent-token-rotated-one-time', /^pantheon_ca_/.test(newToken) && newToken !== agentToken && rotated.data?.tokenHint !== agent.tokenHint);
  const oldAfterRotate = await reportRequest(agentToken, payload);
  assertFailure('rotated-old-token-rejected', oldAfterRotate, 401, 'business.cmdb.agent.unauthorized');
  const newReport = await reportRequest(newToken, payload);
  assert('rotated-new-token-report-success', newReport.status === 200 && newReport.json?.data?.reportCount === 3, `count=${newReport.json?.data?.reportCount}`);
  const getAfterRotate = await api('GET', `/business/cmdb/agents/${agentId}`);
  const rotateText = JSON.stringify(getAfterRotate.data || {});
  assert(
    'rotated-secrets-never-returned',
    !rotateText.includes(agentToken) && !rotateText.includes(newToken) && !rotateText.includes(tokenHash) && !rotateText.includes(newHash),
  );
  const updated = await api('PUT', `/business/cmdb/agents/${agentId}`, { data: { name: `${token}-updated`, hostId } });
  assert('agent-updated-without-token', updated.data?.name === `${token}-updated` && !('token' in (updated.data || {})));
  await api('DELETE', `/business/cmdb/agents/${agentId}`);
  agentIds.length = 0;
  const afterDelete = await reportRequest(newToken, payload);
  assertFailure('deleted-agent-token-rejected', afterDelete, 401, 'business.cmdb.agent.unauthorized');
  await expectErrorKey('deleted-agent-not-found', 'GET', `/business/cmdb/agents/${agentId}`, undefined, 'business.cmdb.agent.notFound', 404);
  const listAfterDelete = await api('GET', `/business/cmdb/agents?keyword=${token}`);
  assert('agent-list-cleanup-complete', Array.isArray(listAfterDelete.data) && listAfterDelete.data.length === 0);
  record('agent-acceptance-complete', true);
} catch (error) {
  record('acceptance-run', false, error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  try {
    if (browserRef.context) {
      for (const id of agentIds) {
        await api('DELETE', `/business/cmdb/agents/${id}`, { expectCode: null }).catch(() => {});
      }
      for (const id of hostIds) {
        await api('DELETE', `/business/cmdb/hosts/${id}`, { expectCode: null }).catch(() => {});
      }
      summary.cleanup.resourcesAttempted = true;
    }
  } catch (cleanupError) {
    record('cleanup-api', false, cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
  }
  try { if (browserRef.browser) await browserRef.browser.close(); } catch {}
  await stopServer();
  summary.finishedAt = new Date().toISOString();
  summary.ok = results.every((item) => item.ok);
  const outputPath = process.env.ISOLATED_AGENT_SUMMARY || path.join(root, '.tmp', 'isolated-agent-summary.json');
  fs.writeFileSync(outputPath, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(summary.ok ? 'ISOLATED_AGENT_ACCEPTANCE_OK' : 'ISOLATED_AGENT_ACCEPTANCE_FAILED');
}
