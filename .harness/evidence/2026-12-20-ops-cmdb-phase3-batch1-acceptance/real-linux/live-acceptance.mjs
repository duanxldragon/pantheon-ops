import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium, request as playwrightRequest } from 'playwright';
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
  if (
    value.length >= 6 &&
    /(?:KEY|TOKEN|SECRET|PASSWORD|PASS|DSN|CREDENTIAL|PRIVATE)/i.test(key) &&
    value !== 'true' &&
    value !== 'false'
  ) {
    secrets.push(value);
  }
}
const sshHost = envFileVars.ACCEPT_SSH_HOST || '';
const sshPort = Number(envFileVars.ACCEPT_SSH_PORT || '22');
const sshUser = envFileVars.ACCEPT_SSH_USER || '';
const sshPassword = envFileVars.ACCEPT_SSH_PASSWORD || '';
if (!sshHost || !sshUser || !sshPassword) {
  console.error('missing ACCEPT_SSH_HOST/USER/PASSWORD');
  process.exit(2);
}
if (sshHost) secrets.push(sshHost);

function redact(text) {
  let out = String(text ?? '');
  for (const secret of secrets) {
    if (secret && secret.length >= 4) out = out.split(secret).join('[REDACTED]');
  }
  return out;
}

const results = [];
const summary = {
  startedAt: new Date().toISOString(),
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

const port = 18082;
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
const browserRef = { browser: null, context: null, page: null };
let adminCsrf = '';
let scopeId = 0;
let createdScope = false;
let hostId = 0;
let createdHost = false;
let credentialId = 0;
let credentialIds = [];
let originalHost = null;
const token = `p3accept-${Date.now()}`;
const hostState = { fingerprint: '' };

async function startServer() {
  server = spawn(path.join(root, '.tmp', 'live-server.exe'), [], {
    cwd: path.join(root, 'backend'),
    env: serverEnv,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => {
    serverLog = (serverLog + chunk.toString()).slice(-20000);
  });
  server.stderr.on('data', (chunk) => {
    serverLog = (serverLog + chunk.toString()).slice(-20000);
  });
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) break;
    try {
      const res = await fetch(`${base}/api/v1/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  const important = serverLog
    .split(/\r?\n/)
    .filter((line) => /panic|fatal|error/i.test(line))
    .slice(-10)
    .join('\n');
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
    server.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function api(method, route, options = {}) {
  const { data, headers = {}, raw = false, expectCode = 200 } = options;
  const response = await browserRef.context.request.fetch(`${base}/api/v1${route}`, {
    method,
    headers: { 'X-CSRF-Token': adminCsrf, ...headers },
    data,
    failOnStatusCode: false,
    timeout: 120000,
  });
  if (raw) return response;
  const payload = await response.json();
  if (expectCode !== null && payload.code !== expectCode) {
    throw new Error(`${method} ${route.split('?')[0]} code=${payload.code} message=${payload.message}`);
  }
  return payload;
}

async function expectErrorKey(name, method, route, options, expectedKey) {
  const response = await browserRef.context.request.fetch(`${base}/api/v1${route}`, {
    method,
    headers: { 'X-CSRF-Token': adminCsrf, ...(options.headers || {}) },
    data: options.data,
    failOnStatusCode: false,
    timeout: 120000,
  });
  const payload = await response.json();
  assert(name, payload.code !== 200 && payload.message === expectedKey, `code=${payload.code} key=${payload.message}`);
}

async function webshellRun(command, marker, extra) {
  const sessionResp = await api('POST', `/business/cmdb/hosts/${hostId}/webshell/sessions`, {
    data: {},
  });
  const wsPath = sessionResp.data.websocketPath;
  const page = browserRef.page;
  const result = await page.evaluate(
    async ({ path: targetPath, commandText, markerText, includeUtf8 }) => {
      return await new Promise((resolve) => {
        const out = {
          controls: [],
          binaryBytes: 0,
          seenMarker: false,
          seenUtf8: false,
          closed: false,
          errors: [],
          timeout: false,
        };
        const decoder = new TextDecoder('utf-8');
        let textBuffer = '';
        const splitAt = Math.max(1, Math.floor(markerText.length / 2));
        const markerCommand = `printf '%s%s\\n' '${markerText.slice(0, splitAt)}' '${markerText.slice(splitAt)}'`;
        const ws = new WebSocket(`ws://${location.host}${targetPath}`);
        ws.binaryType = 'arraybuffer';
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          resolve(out);
        };
        const timer = setTimeout(() => {
          out.timeout = true;
          try {
            ws.close();
          } catch {}
          finish();
        }, 30000);
        ws.onopen = () => {};
        ws.onerror = () => {
          out.errors.push('ws_error');
        };
        ws.onclose = () => {
          out.closed = true;
          finish();
        };
        ws.onmessage = (event) => {
          if (typeof event.data === 'string') {
            let msg = null;
            try {
              msg = JSON.parse(event.data);
            } catch {
              return;
            }
            if (!msg || typeof msg.type !== 'string') return;
            out.controls.push(msg.type);
            if (msg.type === 'error') out.errors.push(msg.code || 'error');
            if (msg.type === 'ready') {
              ws.send(JSON.stringify({ type: 'resize', cols: 104, rows: 32 }));
              ws.send(
                JSON.stringify({
                  type: 'input',
                  data: `${commandText}\n${markerCommand}\n`,
                }),
              );
            }
            if (msg.type === 'pong' && out.seenMarker) {
              ws.send(JSON.stringify({ type: 'close' }));
            }
            return;
          }
          const bytes = new Uint8Array(event.data);
          out.binaryBytes += bytes.length;
          textBuffer += decoder.decode(bytes, { stream: true });
          if (textBuffer.includes(markerText)) {
            out.seenMarker = true;
            if (textBuffer.includes('你好')) {
              out.seenUtf8 = true;
            }
            if (!out.controls.includes('pong')) {
              ws.send(JSON.stringify({ type: 'ping' }));
            } else {
              ws.send(JSON.stringify({ type: 'close' }));
            }
          }
        };
      });
    },
    {
      path: wsPath,
      commandText: command,
      markerText: marker,
      includeUtf8: Boolean(extra?.utf8),
    },
  );
  return { result, sessionId: sessionResp.data.sessionId };
}

try {
  await startServer();
  record('backend-started-local-real-stack', true);

  browserRef.browser = await chromium.launch({ headless: true });
  browserRef.context = await browserRef.browser.newContext({ baseURL: base });
  const loginResponse = await browserRef.context.request.post(`${base}/api/v1/auth/login`, {
    data: { username: 'admin', password: '123456' },
  });
  const loginPayload = await loginResponse.json();
  if (loginPayload.code !== 200) throw new Error(`admin login failed key=${loginPayload.message}`);
  adminCsrf = readAuthCookieSession(loginResponse.headers()).csrfToken;
  record('admin-login', true);
  browserRef.page = await browserRef.context.newPage();
  await browserRef.page.goto(`${base}/api/v1/health`, { waitUntil: 'domcontentloaded' });

  // Unauthenticated direct API rejection.
  const anon = await playwrightRequest.newContext();
  const anonResp = await anon.get(`${base}/api/v1/business/cmdb/hosts/1/files?path=/`);
  const anonPayload = await anonResp.json();
  record('unauthenticated-files-api-rejected', anonPayload.code !== 200, `code=${anonPayload.code}`);
  await anon.dispose();

  // Locate an existing acceptance host; a temporary host cannot reuse its IP.
  const listPayload = await api(
    'GET',
    `/business/cmdb/hosts?keyword=${encodeURIComponent(sshHost)}&page=1&pageSize=50`,
  );
  const existing = (listPayload.data?.items || []).find(
    (item) => item.ip === sshHost && Number(item.sshPort || 22) === sshPort,
  );
  if (existing) {
    if (!existing.businessScopeId || !existing.sshHostFingerprint) {
      throw new Error('existing acceptance host lacks businessScope/fingerprint; refusing mutation');
    }
    hostId = existing.id;
    scopeId = existing.businessScopeId;
    originalHost = (await api('GET', `/business/cmdb/hosts/${hostId}`)).data;
    hostState.fingerprint = originalHost.sshHostFingerprint;
    record('reuse-existing-acceptance-host', true, 'saved original credential reference');
  } else {
    const scope = await api('POST', '/business/bizscope', {
      data: {
        code: token,
        name: token,
        owner: 'acceptance',
        environment: 'test',
        status: 'active',
        remark: token,
      },
    });
    scopeId = Number(scope.data?.id || 0);
    createdScope = true;
    if (!scopeId) throw new Error('bizscope creation returned no id');
    record('create-temp-bizscope', true);
  }

  // Create primary credential in the host scope.
  const cred = await api('POST', '/business/deploy/credentials', {
    data: {
      name: `${token}-primary`,
      username: sshUser,
      authMode: 'password',
      secret: sshPassword,
      businessScopeId: scopeId,
    },
  });
  credentialId = Number(cred.data?.id || 0);
  credentialIds.push(credentialId);
  if (!credentialId) throw new Error('credential creation returned no id');
  record('create-temp-credential', true);

  if (existing) {
    const updated = await api('PUT', `/business/cmdb/hosts/${hostId}`, {
      data: {
        expectedStateVersion: originalHost.stateVersion,
        defaultCredentialRefId: credentialId,
      },
    });
    originalHost.stateVersion = updated.data.stateVersion;
    hostState.fingerprint = updated.data.sshHostFingerprint;
    record('bind-temp-credential-to-existing-host', true);
  } else {
    const host = await api('POST', '/business/cmdb/hosts', {
      data: {
        hostname: token,
        ip: sshHost,
        sshPort,
        os: 'linux',
        osVersion: 'acceptance',
        businessScopeId: scopeId,
        defaultCredentialRefId: credentialId,
        remark: token,
      },
    });
    hostId = Number(host.data?.id || 0);
    createdHost = true;
    if (!hostId) throw new Error('host creation returned no id');
    record('create-temp-host', true);
    // Unknown host key must reject before pinning.
    await expectErrorKey(
      'unknown-host-key-webshell-rejected',
      'POST',
      `/business/cmdb/hosts/${hostId}/webshell/sessions`,
      { data: {} },
      'business.cmdb.remote.hostKeyRequired',
    );
    await expectErrorKey(
      'unknown-host-key-files-rejected',
      'GET',
      `/business/cmdb/hosts/${hostId}/files?path=/`,
      {},
      'business.cmdb.remote.hostKeyRequired',
    );
    await api('POST', `/business/cmdb/hosts/${hostId}/collect/trust-host-key`, {
      data: { credentialId, trustNewHostKey: true },
    });
    const trustedHost = await api('GET', `/business/cmdb/hosts/${hostId}`);
    hostState.fingerprint = trustedHost.data?.sshHostFingerprint || '';
    if (!hostState.fingerprint) throw new Error('trust-host-key did not pin a fingerprint');
    record('trust-host-key-pinned-via-existing-flow', true);
  }

  // WebShell: UTF-8 input/output, resize, ping/pong, close.
  const wsMarker = `ACCEPT-${token}-你好`;
  const ws1 = await webshellRun(`printf 'ACCEPT-%s-你好\\n' '${token}'`, wsMarker, { utf8: true });
  assert(
    'webshell-real-ssh-utf8-resize-close',
    ws1.result.controls.includes('ready') &&
      ws1.result.controls.includes('pong') &&
      ws1.result.seenMarker &&
      ws1.result.seenUtf8 &&
      ws1.result.binaryBytes > 0 &&
      ws1.result.closed &&
      ws1.result.errors.length === 0 &&
      !ws1.result.timeout,
    `controls=${ws1.result.controls.join(',')} bytes=${ws1.result.binaryBytes} errors=${ws1.result.errors.join(',')}`,
  );

  // One-time session attach: second concurrent attach must not become ready.
  const oneTimeSession = await api('POST', `/business/cmdb/hosts/${hostId}/webshell/sessions`, { data: {} });
  const oneTimeResult = await browserRef.page.evaluate(async ({ targetPath }) => {
    return await new Promise((resolve) => {
      const ws1 = new WebSocket(`ws://${location.host}${targetPath}`);
      const ws2 = new WebSocket(`ws://${location.host}${targetPath}`);
      const out = { firstReady: false, secondReady: false, firstClosed: false, secondClosed: false };
      const finish = () => {
        if (out.firstClosed && out.secondClosed) resolve(out);
      };
      setTimeout(() => {
        try {
          ws1.close();
        } catch {}
        try {
          ws2.close();
        } catch {}
        out.timeout = true;
        resolve(out);
      }, 8000);
      ws1.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') out.firstReady = true;
          if (msg.type === 'ready') ws1.send(JSON.stringify({ type: 'close' }));
        } catch {}
      };
      ws2.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') out.secondReady = true;
        } catch {}
      };
      ws1.onclose = () => {
        out.firstClosed = true;
        finish();
      };
      ws2.onclose = () => {
        out.secondClosed = true;
        finish();
      };
    });
  }, { targetPath: oneTimeSession.data.websocketPath });
  // Second connection may be rejected at handshake (browser close without message); exactly one attaches.
  record(
    'webshell-one-time-attach',
    Boolean(oneTimeResult.firstReady) !== Boolean(oneTimeResult.secondReady),
    JSON.stringify(oneTimeResult),
  );

  // File manager: directory, list, upload/download (Unicode name), rename, conflict, overwrite.
  const dirPath = `/${token}`;
  await api('POST', `/business/cmdb/hosts/${hostId}/files/directories`, { data: { path: dirPath } });
  const rootList = await api('GET', `/business/cmdb/hosts/${hostId}/files?path=/`);
  assert(
    'files-mkdir-and-list-root',
    (rootList.data.entries || []).some((entry) => entry.name === token && entry.type === 'directory'),
    `entries=${rootList.data.entries?.length}`,
  );

  const smallBytes = Buffer.from(`hello-世界-${token}`, 'utf8');
  const unicodeName = 'hello 世界.txt';
  const uploadPath = `${dirPath}/${unicodeName}`;
  const upload1 = await api('POST', `/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(uploadPath)}&overwrite=false`, {
    data: smallBytes,
    headers: { 'Content-Type': 'application/octet-stream' },
  });
  assert('files-upload-unicode', upload1.data?.size === smallBytes.length, `size=${upload1.data?.size}`);
  const dirList = await api('GET', `/business/cmdb/hosts/${hostId}/files?path=${encodeURIComponent(dirPath)}`);
  assert(
    'files-list-directory',
    (dirList.data.entries || []).some((entry) => entry.name === unicodeName && entry.type === 'file'),
    `entries=${dirList.data.entries?.length}`,
  );
  const download1 = await api('GET', `/business/cmdb/hosts/${hostId}/files/download?path=${encodeURIComponent(uploadPath)}`, {
    raw: true,
  });
  const download1Body = await download1.body();
  assert(
    'files-download-stream-and-headers',
    download1.status() === 200 &&
      download1.headers()['content-type'] === 'application/octet-stream' &&
      download1.headers()['content-disposition']?.startsWith('attachment;') &&
      download1Body.equals(smallBytes),
    `status=${download1.status()} bytes=${download1Body.length}`,
  );
  await expectErrorKey(
    'files-upload-conflict-rejected',
    'POST',
    `/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(uploadPath)}&overwrite=false`,
    { data: Buffer.from('conflict'), headers: { 'Content-Type': 'application/octet-stream' } },
    'business.cmdb.file.alreadyExists',
  );
  const overwriteBytes = Buffer.from('overwrite-content', 'utf8');
  const overwriteResp = await api('POST', `/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(uploadPath)}&overwrite=true`, {
    data: overwriteBytes,
    headers: { 'Content-Type': 'application/octet-stream' },
  });
  assert('files-upload-explicit-overwrite', overwriteResp.data?.size === overwriteBytes.length);
  const renamedPath = `${dirPath}/renamed.txt`;
  await api('POST', `/business/cmdb/hosts/${hostId}/files/rename`, {
    data: { from: uploadPath, to: renamedPath },
  });
  // Create a second file then verify rename target conflict.
  const secondPath = `${dirPath}/conflict.txt`;
  await api('POST', `/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(secondPath)}&overwrite=false`, {
    data: Buffer.from('second'),
    headers: { 'Content-Type': 'application/octet-stream' },
  });
  await expectErrorKey(
    'files-rename-onto-existing-rejected',
    'POST',
    `/business/cmdb/hosts/${hostId}/files/rename`,
    { data: { from: renamedPath, to: secondPath } },
    'business.cmdb.file.alreadyExists',
  );
  const renamedDownload = await api('GET', `/business/cmdb/hosts/${hostId}/files/download?path=${encodeURIComponent(renamedPath)}`, {
    raw: true,
  });
  assert('files-rename-success-content', (await renamedDownload.body()).equals(overwriteBytes));

  // Large file (12 MiB > default 10 MiB body cap) proves route requestlimits policy.
  const largeSize = 12 * 1024 * 1024;
  const largeBytes = Buffer.alloc(largeSize);
  for (let offset = 0; offset < largeSize; offset += 4096) {
    largeBytes[offset] = (offset / 4096) % 251;
  }
  const largeSha = crypto.createHash('sha256').update(largeBytes).digest('hex');
  const largePath = `${dirPath}/large.bin`;
  const largeUpload = await api(
    'POST',
    `/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(largePath)}&overwrite=false`,
    { data: largeBytes, headers: { 'Content-Type': 'application/octet-stream' } },
  );
  const largeDownload = await api('GET', `/business/cmdb/hosts/${hostId}/files/download?path=${encodeURIComponent(largePath)}`, {
    raw: true,
  });
  const largeDownloadBytes = await largeDownload.body();
  const largeDownloadSha = crypto.createHash('sha256').update(largeDownloadBytes).digest('hex');
  assert(
    'files-large-upload-download-12MiB-streaming',
    largeUpload.data?.size === largeSize && largeDownloadBytes.length === largeSize && largeSha === largeDownloadSha,
    `size=${largeUpload.data?.size} downloaded=${largeDownloadBytes.length}`,
  );

  // Traversal/path-encoding rejection.
  for (const [name, route] of [
    ['files-traversal-list-rejected', `/business/cmdb/hosts/${hostId}/files?path=/../etc`],
    ['files-traversal-encoded-rejected', `/business/cmdb/hosts/${hostId}/files?path=/%2e%2e/etc`],
    ['files-traversal-double-encoded-rejected', `/business/cmdb/hosts/${hostId}/files?path=/%252e%252e%252f`],
  ]) {
    await expectErrorKey(name, 'GET', route, {}, 'business.cmdb.file.invalidPath');
  }

  // Real symlink escape: create symlink via WebShell inside temp dir, then reject via file API.
  const symlinkMarker = `SYMLINK-${token}`;
  const ws2 = await webshellRun(
    `ln -s /etc "$HOME/${token}/escape"`,
    symlinkMarker,
  );
  assert('webshell-create-symlink-test-fixture', ws2.result.seenMarker, `controls=${ws2.result.controls.join(',')}`);
  const symlinkCases = [
    [
      'files-symlink-escape-list-rejected',
      'GET',
      `/business/cmdb/hosts/${hostId}/files?path=${encodeURIComponent(`${dirPath}/escape`)}`,
      {},
      'business.cmdb.file.pathEscape',
    ],
    [
      'files-symlink-escape-download-rejected',
      'GET',
      `/business/cmdb/hosts/${hostId}/files/download?path=${encodeURIComponent(`${dirPath}/escape/passwd`)}`,
      {},
      'business.cmdb.file.pathEscape',
    ],
    [
      'files-symlink-escape-upload-rejected',
      'POST',
      `/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(`${dirPath}/escape/evil`)}&overwrite=false`,
      { data: Buffer.from('x'), headers: { 'Content-Type': 'application/octet-stream' } },
      'business.cmdb.file.pathEscape',
    ],
    [
      'files-symlink-delete-rejected',
      'DELETE',
      `/business/cmdb/hosts/${hostId}/files?path=${encodeURIComponent(`${dirPath}/escape`)}`,
      {},
      'business.cmdb.file.symlinkNotAllowed',
    ],
  ];
  for (const [caseName, method, route, options, expectedKey] of symlinkCases) {
    await expectErrorKey(caseName, method, route, options, expectedKey);
  }

  // Non-empty directory deletion rejected; cleanup via WebShell for symlink then API.
  const subDir = `${dirPath}/sub`;
  await api('POST', `/business/cmdb/hosts/${hostId}/files/directories`, { data: { path: subDir } });
  await api('POST', `/business/cmdb/hosts/${hostId}/files/upload?path=${encodeURIComponent(`${subDir}/keep.txt`)}&overwrite=false`, {
    data: Buffer.from('keep'),
    headers: { 'Content-Type': 'application/octet-stream' },
  });
  await expectErrorKey(
    'files-non-empty-directory-delete-rejected',
    'DELETE',
    `/business/cmdb/hosts/${hostId}/files?path=${encodeURIComponent(subDir)}`,
    {},
    'business.cmdb.file.directoryNotEmpty',
  );

  // Credential fail-closed: disabled credential and wrong password.
  const disabledCred = await api('POST', '/business/deploy/credentials', {
    data: {
      name: `${token}-disabled`,
      username: sshUser,
      authMode: 'password',
      secret: sshPassword,
      businessScopeId: scopeId,
    },
  });
  const disabledCredId = Number(disabledCred.data.id);
  credentialIds.push(disabledCredId);
  let hostNow = (await api('GET', `/business/cmdb/hosts/${hostId}`)).data;
  let updatedHost = await api('PUT', `/business/cmdb/hosts/${hostId}`, {
    data: { expectedStateVersion: hostNow.stateVersion, defaultCredentialRefId: disabledCredId },
  });
  let currentVersion = updatedHost.data.stateVersion;
  // Disable after binding: host updates reject inactive credential refs, and
  // the remote-access layer must also fail closed once a bound credential is disabled.
  await api('PUT', `/business/deploy/credentials/${disabledCredId}`, { data: { status: 'disabled' } });
  await expectErrorKey(
    'credential-inactive-fail-closed',
    'POST',
    `/business/cmdb/hosts/${hostId}/webshell/sessions`,
    { data: {} },
    'business.cmdb.remote.credentialInactive',
  );
  const wrongCred = await api('POST', '/business/deploy/credentials', {
    data: {
      name: `${token}-wrong`,
      username: sshUser,
      authMode: 'password',
      secret: 'wrong-password-for-acceptance',
      businessScopeId: scopeId,
    },
  });
  const wrongCredId = Number(wrongCred.data.id);
  credentialIds.push(wrongCredId);
  updatedHost = await api('PUT', `/business/cmdb/hosts/${hostId}`, {
    data: { expectedStateVersion: currentVersion, defaultCredentialRefId: wrongCredId },
  });
  currentVersion = updatedHost.data.stateVersion;
  await expectErrorKey(
    'credential-auth-failed-rejected',
    'POST',
    `/business/cmdb/hosts/${hostId}/webshell/sessions`,
    { data: {} },
    'business.cmdb.remote.authFailed',
  );
  await api('PUT', `/business/cmdb/hosts/${hostId}`, {
    data: { expectedStateVersion: currentVersion, defaultCredentialRefId: credentialId },
  });

  // Cleanup remote temp files: remove symlink via WebShell, then API deletes.
  const cleanupMarker = `CLEAN-${token}`;
  await webshellRun(`rm -f "$HOME/${token}/escape"`, cleanupMarker);
  for (const pathToDelete of [
    `${dirPath}/renamed.txt`,
    `${dirPath}/conflict.txt`,
    `${dirPath}/large.bin`,
    `${subDir}/keep.txt`,
  ]) {
    await api('DELETE', `/business/cmdb/hosts/${hostId}/files?path=${encodeURIComponent(pathToDelete)}`);
  }
  await api('DELETE', `/business/cmdb/hosts/${hostId}/files?path=${encodeURIComponent(subDir)}`);
  await api('DELETE', `/business/cmdb/hosts/${hostId}/files?path=${encodeURIComponent(dirPath)}`);
  record('remote-temp-directory-cleanup', true);
} catch (error) {
  record('acceptance-run', false, error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  try {
    if (browserRef.context && hostId) {
      // Restore the primary temp credential before best-effort remote cleanup.
      if (credentialId) {
        const currentHost = await api('GET', `/business/cmdb/hosts/${hostId}`).catch(() => null);
        if (currentHost?.data && currentHost.data.defaultCredentialRefId !== credentialId) {
          await api('PUT', `/business/cmdb/hosts/${hostId}`, {
            data: {
              expectedStateVersion: currentHost.data.stateVersion,
              defaultCredentialRefId: credentialId,
            },
          }).catch(() => {});
        }
      }
      if (createdHost) {
        await api('POST', `/business/cmdb/hosts/${hostId}/collect/trust-host-key`, {
          data: { credentialId, trustNewHostKey: true },
        }).catch(() => {});
      }
      // Best-effort remote cleanup if the main run failed midway.
      const cleanupMarker = `CLEANUP-${Date.now()}`;
      try {
        const shellCleanup = await webshellRun(
          `rm -rf "$HOME/${token}"`,
          cleanupMarker,
        ).catch(() => null);
        if (shellCleanup) {
          record('best-effort-remote-cleanup', shellCleanup.result.seenMarker);
        }
      } catch {}
      if (createdHost) {
        await api('DELETE', `/business/cmdb/hosts/${hostId}`, { expectCode: 200 }).catch(() => {});
      } else if (originalHost) {
        const current = await api('GET', `/business/cmdb/hosts/${hostId}`).catch(() => null);
        if (current?.data) {
          const restored = await api('PUT', `/business/cmdb/hosts/${hostId}`, {
            data: {
              expectedStateVersion: current.data.stateVersion,
              defaultCredentialRefId: originalHost.defaultCredentialRefId,
            },
          }).catch(() => null);
          if (restored) {
            record('restore-original-credential-reference', true);
          }
        }
      }
    }
    for (const id of [...new Set(credentialIds)].filter((value) => value > 0)) {
      await api('DELETE', `/business/deploy/credentials/${id}`, { expectCode: null }).catch(() => {});
    }
    if (createdScope && scopeId) {
      await api('DELETE', `/business/bizscope/${scopeId}`, { expectCode: null }).catch(() => {});
    }
    if (createdScope || createdHost || credentialIds.length) {
      summary.cleanup.attempted = true;
    }
  } catch (cleanupError) {
    record('cleanup', false, cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
  }
  try {
    if (browserRef.browser) await browserRef.browser.close();
  } catch {}
  await stopServer();
  summary.finishedAt = new Date().toISOString();
  summary.ok = results.every((item) => item.ok);
  const outputPath = process.env.LIVE_ACCEPTANCE_SUMMARY || path.join(root, '.tmp', 'live-acceptance-summary.json');
  fs.writeFileSync(outputPath, JSON.stringify(summary, null, 2) + '\n');
  console.log(summary.ok ? 'LIVE_ACCEPTANCE_OK' : 'LIVE_ACCEPTANCE_FAILED');
}
