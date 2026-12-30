#!/usr/bin/env node

/**
 * One-Command Full-Stack Isolated Slice Verifier (`npm run verify:slice`).
 *
 * Bridges the gap between local Windows development and GitHub Actions `quality.yml`:
 * 1. Detects changed files in the current slice and maps them to required static gates,
 *    affected Go `-race` packages, frontend i18n/type/lint/unit/build checks, and
 *    real-backend Playwright smoke suites.
 * 2. Provisions ephemeral isolated MySQL (TZ=UTC) + dual Redis instances (via Docker
 *    containers or isolated temporary schema on local MySQL), injects ephemeral AES keys
 *    plus `PANTHEON_TEST_DSN_REQUIRED=true` / `PANTHEON_TEST_REDIS_REQUIRED=true` (preventing
 *    silent test skips), and loads `.env.local` in memory with strict output redaction.
 * 3. Automatically falls back to Linux Docker `go test -race` if Windows host hits
 *    ThreadSanitizer `error code: 87`.
 * 4. Boots the compiled Go backend on a free ephemeral port, runs real-backend Playwright
 *    smoke suites via Vite proxy on a free port, writes a machine-readable failure digest to
 *    `.tmp/verify-slice-report.json`, and tears down all temporary processes/DBs/containers
 *    in `finally`.
 * 5. Enforces `windowsHide: true` and native `node + npm-cli.js` invocation (zero `.cmd` popups).
 */

import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const MINGW_BIN = 'D:\\msys64\\mingw64\\bin';

const DOC_OR_GOVERNANCE_ONLY = [
  /^docs\//,
  /^\.harness\//,
  /^\.agents\//,
  /^(?:README|AGENTS|CLAUDE|CHANGELOG|CONTRIBUTING|SECURITY|DESIGN)(?:\.[a-z]{2})?\.md$/i,
];

export function parseArgs(argv) {
  const options = {
    root: process.cwd(),
    scope: 'auto',
    infra: 'auto',
    raceMode: 'auto',
    files: [],
    dryRun: false,
    json: false,
    skipSmoke: false,
    fullRace: false,
    reportPath: '.tmp/verify-slice-report.json',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--skip-smoke') options.skipSmoke = true;
    else if (arg === '--full-race') options.fullRace = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--root') options.root = path.resolve(argv[++i] ?? '');
    else if (arg === '--scope') options.scope = argv[++i] ?? 'auto';
    else if (arg === '--infra') options.infra = argv[++i] ?? 'auto';
    else if (arg === '--race-mode') options.raceMode = argv[++i] ?? 'auto';
    else if (arg === '--report') options.reportPath = argv[++i] ?? options.reportPath;
    else if (arg === '--files') {
      const raw = argv[++i] ?? '';
      options.files.push(...raw.split(/[,\s]+/).map((item) => item.trim()).filter(Boolean));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

export function resolveNpmCommand(args) {
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (fs.existsSync(npmCli)) {
    return { command: process.execPath, args: [npmCli, ...args] };
  }
  const fallback = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  return { command: fallback, args };
}

export function parseEnvFileInMemory(filePath) {
  const envVars = {};
  const secretValues = [];
  if (!filePath || !fs.existsSync(filePath)) {
    return { envVars, secretValues };
  }
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const cleaned = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIndex = cleaned.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = cleaned.slice(0, eqIndex).trim();
    let value = cleaned.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!key) continue;
    envVars[key] = value;
    if (
      value.length >= 6 &&
      /(?:KEY|TOKEN|SECRET|PASSWORD|PASS|DSN|CREDENTIAL|PRIVATE)/i.test(key) &&
      value !== 'true' &&
      value !== 'false'
    ) {
      secretValues.push(value);
    }
  }
  return { envVars, secretValues };
}

export function redactSecrets(text, secretValues = []) {
  let output = String(text ?? '');
  for (const secret of secretValues) {
    if (secret && secret.length >= 6) {
      output = output.split(secret).join('[REDACTED]');
    }
  }
  return output;
}

export function detectRepoKind(root) {
  if (fs.existsSync(path.join(root, 'business-overlay.json'))) {
    return 'pantheon-ops';
  }
  return 'pantheon-base';
}

export function detectChangedFiles(root) {
  try {
    const output = execFileSync('git', ['-C', root, 'status', '--porcelain', '-uall'], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
    });
    const files = new Set();
    for (const line of output.split(/\r?\n/)) {
      if (line.length < 4) continue;
      let filePath = line.slice(3).trim();
      const arrowIndex = filePath.indexOf(' -> ');
      if (arrowIndex >= 0) {
        filePath = filePath.slice(arrowIndex + 4).trim();
      }
      if (filePath.startsWith('"') && filePath.endsWith('"')) {
        filePath = filePath.slice(1, -1);
      }
      if (filePath) files.add(filePath.replaceAll('\\', '/'));
    }
    return [...files].sort();
  } catch {
    return [];
  }
}

export function deriveSlicePlan({ root, repoKind, changedFiles, scope = 'auto', skipSmoke = false, fullRace = false }) {
  const normalized = changedFiles.map((f) => f.replaceAll('\\', '/').replace(/^\.\//, ''));
  const pkgJson = fs.existsSync(path.join(root, 'package.json'))
    ? JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts ?? {}
    : {};
  const frontendPkgJson = fs.existsSync(path.join(root, 'frontend', 'package.json'))
    ? JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'package.json'), 'utf8')).scripts ?? {}
    : {};

  const hasScript = (name) => typeof pkgJson[name] === 'string';
  const hasFrontendScript = (name) => typeof frontendPkgJson[name] === 'string';

  const forceFull = scope === 'full';
  const rawBusinessModule =
    /^business:(cmdb|deploy|applications|service|k8s|observability|modulegovernance)$/.exec(scope)?.[1] ??
    (/^(cmdb|deploy|applications|service|k8s|observability|modulegovernance)$/.test(scope) ? scope : null);
  const explicitBusinessModule = rawBusinessModule === 'service' ? 'applications' : rawBusinessModule;

  const nonDocFiles = normalized.filter((f) => !DOC_OR_GOVERNANCE_ONLY.some((re) => re.test(f)));
  const backendTouched =
    forceFull ||
    scope === 'backend' ||
    Boolean(explicitBusinessModule) ||
    normalized.some((f) => f.startsWith('backend/'));
  const frontendTouched =
    forceFull ||
    scope === 'frontend' ||
    scope === 'smoke' ||
    Boolean(explicitBusinessModule) ||
    normalized.some((f) => f.startsWith('frontend/'));
  const scriptsTouched =
    forceFull ||
    normalized.some((f) => f.startsWith('scripts/') || f.startsWith('tests/scripts/') || f === 'package.json');
  const overlayTouched =
    repoKind === 'pantheon-ops' &&
    (forceFull ||
      backendTouched ||
      frontendTouched ||
      normalized.some((f) => f === 'business-overlay.json' || f.startsWith('scripts/business-overlay/')));

  const staticRootScripts = [];
  for (const candidate of [
    'check:encoding',
    'check:harness-encoding',
    'check:structure',
    'check:boundaries',
    'check:harness-permission-contract',
    'check:ui-quality-gate',
  ]) {
    if (hasScript(candidate) && !staticRootScripts.includes(candidate)) {
      if (candidate === 'check:harness-encoding' && staticRootScripts.includes('check:encoding')) continue;
      staticRootScripts.push(candidate);
    }
  }
  if (repoKind === 'pantheon-ops') {
    for (const opsCheck of [
      'check:business-boundaries',
      'check:business-overlay',
      'check:business-ui-contract',
      'check:gorm-sql-literal',
    ]) {
      if (overlayTouched && hasScript(opsCheck)) staticRootScripts.push(opsCheck);
    }
  }
  if (scriptsTouched && hasScript('test:scripts')) {
    staticRootScripts.push('test:scripts');
  }

  const frontendScripts = [];
  if (frontendTouched) {
    for (const feCheck of ['type-check', 'lint', 'audit:i18n-locales', 'test:unit', 'build']) {
      if (hasFrontendScript(feCheck)) frontendScripts.push(feCheck);
    }
  }

  const goPackages = new Set();
  if (backendTouched) {
    if (fullRace || forceFull || explicitBusinessModule === null && normalized.some((f) => /^backend\/(?:pkg|internal|cmd)\//.test(f))) {
      goPackages.add('./...');
    } else if (explicitBusinessModule) {
      const modDir = path.join(root, 'backend', 'modules', 'business', explicitBusinessModule);
      if (fs.existsSync(modDir)) {
        goPackages.add(`./modules/business/${explicitBusinessModule}/...`);
      }
    } else {
      for (const file of normalized) {
        if (!file.startsWith('backend/') || !file.endsWith('.go')) continue;
        const relDir = path.posix.dirname(file.slice('backend/'.length));
        if (relDir !== '.' && !fs.existsSync(path.join(root, 'backend', relDir))) continue;
        goPackages.add(relDir === '.' ? './...' : `./${relDir}/...`);
      }
      if (goPackages.size === 0 && fs.existsSync(path.join(root, 'backend', 'go.mod'))) {
        goPackages.add('./...');
      }
    }
  }

  const smokeSuites = new Set();
  if (!skipSmoke && (frontendTouched || backendTouched || scope === 'smoke')) {
    if (forceFull) {
      if (hasFrontendScript('test:smoke:platform:contracts')) smokeSuites.add('test:smoke:platform:contracts');
      if (hasFrontendScript('test:smoke:system')) smokeSuites.add('test:smoke:system');
      if (repoKind === 'pantheon-ops') {
        for (const s of [
          'test:smoke:business:cmdb',
          'test:smoke:business:deploy:api',
          'test:smoke:business:deploy',
          'test:smoke:business:applications',
          'test:smoke:business:k8s',
          'test:smoke:business:observability',
        ]) {
          if (hasFrontendScript(s)) smokeSuites.add(s);
        }
      }
    } else if (explicitBusinessModule) {
      const map = {
        cmdb: ['test:smoke:business:cmdb'],
        deploy: ['test:smoke:business:deploy:api', 'test:smoke:business:deploy'],
        applications: ['test:smoke:business:applications'],
        k8s: ['test:smoke:business:k8s'],
        observability: ['test:smoke:business:observability'],
        modulegovernance: ['test:smoke:business:module-governance'],
      };
      for (const s of map[explicitBusinessModule] ?? []) {
        if (hasFrontendScript(s)) smokeSuites.add(s);
      }
    } else {
      for (const file of normalized) {
        if (/^(?:frontend\/src\/(?:core|components|modules\/platform)|backend\/modules\/platform)\//.test(file)) {
          if (hasFrontendScript('test:smoke:platform:contracts')) smokeSuites.add('test:smoke:platform:contracts');
        }
        if (/^(?:frontend\/src\/modules\/(?:system|auth)|backend\/modules\/(?:system|auth))\//.test(file)) {
          if (hasFrontendScript('test:smoke:system:routes')) smokeSuites.add('test:smoke:system:routes');
        }
        if (repoKind === 'pantheon-ops') {
          if (/modules\/business\/(?:cmdb|bizscope)\//.test(file) && hasFrontendScript('test:smoke:business:cmdb')) {
            smokeSuites.add('test:smoke:business:cmdb');
          }
          if (/modules\/business\/deploy\//.test(file)) {
            if (hasFrontendScript('test:smoke:business:deploy:api')) smokeSuites.add('test:smoke:business:deploy:api');
            if (hasFrontendScript('test:smoke:business:deploy')) smokeSuites.add('test:smoke:business:deploy');
          }
          if (/modules\/business\/(?:applications|service)\//.test(file) && hasFrontendScript('test:smoke:business:applications')) {
            smokeSuites.add('test:smoke:business:applications');
          }
          if (/modules\/business\/(?:k8s|cicd)\//.test(file) && hasFrontendScript('test:smoke:business:k8s')) {
            smokeSuites.add('test:smoke:business:k8s');
          }
          if (/modules\/business\/(?:observability|filedist)\//.test(file) && hasFrontendScript('test:smoke:business:observability')) {
            smokeSuites.add('test:smoke:business:observability');
          }
          if (/modules\/business\/modulegovernance\//.test(file) && hasFrontendScript('test:smoke:business:module-governance')) {
            smokeSuites.add('test:smoke:business:module-governance');
          }
        }
      }
      if (smokeSuites.size === 0 && nonDocFiles.some((f) => f.startsWith('frontend/src/') || f.startsWith('backend/'))) {
        if (hasFrontendScript('test:smoke:l1')) smokeSuites.add('test:smoke:l1');
        else if (hasFrontendScript('test:smoke:platform:contracts')) smokeSuites.add('test:smoke:platform:contracts');
      }
    }
  }

  const requiresIsolatedStack = goPackages.size > 0 || smokeSuites.size > 0;

  return {
    repoKind,
    scope,
    changedFiles: normalized,
    staticRootScripts,
    frontendScripts,
    goPackages: [...goPackages],
    smokeSuites: [...smokeSuites],
    requiresIsolatedStack,
  };
}

const allocatedPorts = new Set();

function getFreePort() {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const tryPort = () => {
      attempts += 1;
      if (attempts > 500) {
        reject(new Error('unable to allocate a free port in 41000-41999'));
        return;
      }
      // Avoid the OS ephemeral range: Windows reserves large slices of it for
      // Hyper-V/WinNAT, which can surface as EACCES after a probe bind succeeds.
      const port = 41000 + Math.floor(Math.random() * 1000);
      if (allocatedPorts.has(port)) {
        tryPort();
        return;
      }
      const srv = net.createServer();
      srv.unref();
      srv.once('error', (err) => {
        if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
          tryPort();
          return;
        }
        reject(err);
      });
      srv.listen(port, '127.0.0.1', () => {
        const addr = srv.address();
        const actual = typeof addr === 'object' && addr ? addr.port : port;
        allocatedPorts.add(actual);
        srv.close(() => resolve(actual));
      });
    };
    tryPort();
  });
}

function canConnectTcp(host, port, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function waitForHttpOk(url, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not ready';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for backend health at ${url} (${lastError})`);
}

function runHiddenCommand(command, args, { cwd, env, secretValues = [], timeoutMs = 1800000 } = {}) {
  return new Promise((resolve, reject) => {
    const startMs = Date.now();
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          child.kill('SIGTERM');
          setTimeout(() => {
            if (child.exitCode === null) child.kill('SIGKILL');
          }, 5000);
        }, timeoutMs)
      : null;

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk) => {
      const safe = redactSecrets(chunk, secretValues);
      stdout += safe;
      process.stdout.write(safe);
    });
    child.stderr?.on('data', (chunk) => {
      const safe = redactSecrets(chunk, secretValues);
      stderr += safe;
      process.stderr.write(safe);
    });

    child.once('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.once('exit', (code, signal) => {
      if (timer) clearTimeout(timer);
      resolve({
        exitCode: timedOut ? 124 : (code ?? (signal ? 1 : 0)),
        signal: signal ?? null,
        timedOut,
        durationMs: Date.now() - startMs,
        stdoutTail: stdout.slice(-8000),
        stderrTail: stderr.slice(-8000),
      });
    });
  });
}

async function provisionDockerInfra({ sliceId, secretValues }) {
  const mysqlPort = await getFreePort();
  const redisPort = await getFreePort();
  const obsRedisPort = await getFreePort();
  const mysqlPass = `slice_${crypto.randomBytes(8).toString('hex')}`;
  secretValues.push(mysqlPass);

  const mysqlContainer = `pantheon-mysql-${sliceId}`;
  const redisContainer = `pantheon-redis-${sliceId}`;
  const obsRedisContainer = `pantheon-obsredis-${sliceId}`;
  const dbName = `pantheon_${sliceId.replaceAll('-', '_')}`;
  const createdContainers = [];

  const cleanup = async () => {
    if (createdContainers.length > 0) {
      await runHiddenCommand('docker', ['rm', '-f', ...createdContainers], {
        cwd: process.cwd(),
        env: process.env,
        secretValues,
        timeoutMs: 30000,
      }).catch(() => {});
    }
  };

  try {
    const mRes = await runHiddenCommand(
      'docker',
      [
        'run',
        '-d',
        '--rm',
        '--name',
        mysqlContainer,
        '-e',
        `MYSQL_ROOT_PASSWORD=${mysqlPass}`,
        '-e',
        `MYSQL_DATABASE=${dbName}`,
        '-e',
        'TZ=UTC',
        '-p',
        `127.0.0.1:${mysqlPort}:3306`,
        'mysql:8.0',
        '--default-authentication-plugin=mysql_native_password',
        '--character-set-server=utf8mb4',
        '--collation-server=utf8mb4_general_ci',
        '--default-time-zone=+00:00',
      ],
      { cwd: process.cwd(), env: process.env, secretValues, timeoutMs: 120000 },
    );
    if (mRes.exitCode !== 0) {
      throw new Error(`Failed to start Docker MySQL container: ${mRes.stderrTail || mRes.stdoutTail}`);
    }
    createdContainers.push(mysqlContainer);

    for (const [name, port] of [
      [redisContainer, redisPort],
      [obsRedisContainer, obsRedisPort],
    ]) {
      const rRes = await runHiddenCommand(
        'docker',
        ['run', '-d', '--rm', '--name', name, '-p', `127.0.0.1:${port}:6379`, 'redis:7-alpine'],
        { cwd: process.cwd(), env: process.env, secretValues, timeoutMs: 60000 },
      );
      if (rRes.exitCode !== 0) {
        throw new Error(`Failed to start Docker Redis container (${name}): ${rRes.stderrTail}`);
      }
      createdContainers.push(name);
    }

    const deadline = Date.now() + 90000;
    let mysqlReady = false;
    while (Date.now() < deadline) {
      const ping = await runHiddenCommand(
        'docker',
        ['exec', mysqlContainer, 'mysqladmin', 'ping', '-h', '127.0.0.1', '-uroot', `-p${mysqlPass}`, '--silent'],
        { cwd: process.cwd(), env: process.env, secretValues, timeoutMs: 10000 },
      );
      if (ping.exitCode === 0) {
        mysqlReady = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (!mysqlReady) {
      throw new Error('Docker MySQL container did not become healthy within 90s');
    }

    const dsn = `root:${mysqlPass}@tcp(127.0.0.1:${mysqlPort})/${dbName}?charset=utf8mb4&parseTime=True&loc=UTC`;
    secretValues.push(dsn);

    return {
      mode: 'docker',
      dsn,
      redisAddr: `127.0.0.1:${redisPort}`,
      obsRedisAddr: `127.0.0.1:${obsRedisPort}`,
      cleanup,
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

export async function executeSliceVerification(options) {
  const root = path.resolve(options.root);
  const repoKind = detectRepoKind(root);
  const changedFiles = options.files.length > 0 ? options.files : detectChangedFiles(root);
  const plan = deriveSlicePlan({
    root,
    repoKind,
    changedFiles,
    scope: options.scope,
    skipSmoke: options.skipSmoke,
    fullRace: options.fullRace,
  });

  if (options.dryRun) {
    return {
      ok: true,
      dryRun: true,
      root,
      plan,
      steps: [],
    };
  }

  const localEnvCandidates = [
    path.join(root, '.env.local'),
    path.resolve(root, '..', 'pantheon-ops', '.env.local'),
  ];
  const mergedEnv = { ...process.env };
  const secretValues = [];
  for (const candidate of localEnvCandidates) {
    const parsed = parseEnvFileInMemory(candidate);
    for (const [k, v] of Object.entries(parsed.envVars)) {
      if (mergedEnv[k] === undefined) mergedEnv[k] = v;
    }
    secretValues.push(...parsed.secretValues);
  }

  if (process.platform === 'win32' && fs.existsSync(MINGW_BIN)) {
    const pathKeys = Object.keys(mergedEnv).filter((key) => key.toLowerCase() === 'path');
    const currentPath = pathKeys.map((key) => mergedEnv[key]).find(Boolean) ?? '';
    for (const key of pathKeys) delete mergedEnv[key];
    mergedEnv.PATH = `${MINGW_BIN};${currentPath}`;
    mergedEnv.CGO_ENABLED = '1';
  }
  if (!mergedEnv.GOCACHE) {
    mergedEnv.GOCACHE = path.join(root, '.tmp', 'gocache');
  }

  const steps = [];
  const recordStep = (name, commandSummary, res) => {
    steps.push({
      name,
      command: redactSecrets(commandSummary, secretValues),
      exitCode: res.exitCode,
      timedOut: Boolean(res.timedOut),
      durationMs: res.durationMs,
      stderrTail: redactSecrets(res.stderrTail ?? '', secretValues),
      stdoutTail: redactSecrets(res.stdoutTail ?? '', secretValues),
    });
    return res.exitCode === 0;
  };

  let overallOk = true;

  // Stage 1: Root static & contract gates
  for (const scriptName of plan.staticRootScripts) {
    const npmCmd = resolveNpmCommand(['run', scriptName]);
    const res = await runHiddenCommand(npmCmd.command, npmCmd.args, {
      cwd: root,
      env: mergedEnv,
      secretValues,
    });
    if (!recordStep(`root:${scriptName}`, `npm run ${scriptName}`, res)) {
      overallOk = false;
      break;
    }
  }

  // Stage 2: Frontend type-check, lint, 5-locale i18n audit, unit tests, and 14-gate build
  if (overallOk && plan.frontendScripts.length > 0) {
    const feDir = path.join(root, 'frontend');
    for (const feScript of plan.frontendScripts) {
      const npmCmd = resolveNpmCommand(['run', feScript]);
      const res = await runHiddenCommand(npmCmd.command, npmCmd.args, {
        cwd: feDir,
        env: mergedEnv,
        secretValues,
      });
      if (!recordStep(`frontend:${feScript}`, `npm --prefix frontend run ${feScript}`, res)) {
        overallOk = false;
        break;
      }
    }
  }

  // Stage 3 & 4: Ephemeral isolated MySQL + Dual Redis + Go `-race` + True-Backend Playwright Smoke
  if (overallOk && plan.requiresIsolatedStack && options.infra !== 'skip') {
    const sliceId = `${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
    let infra = null;
    let backendChild = null;
    let lastBackendStderr = '';
    let lastBackendStdout = '';
    const tmpDir = path.join(root, '.tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    const serverBin = path.join(
      tmpDir,
      `slice-server-${sliceId}${process.platform === 'win32' ? '.exe' : ''}`,
    );

    const stopBackend = async () => {
      if (backendChild && backendChild.exitCode === null) {
        backendChild.kill('SIGTERM');
        await new Promise((resolve) => {
          const t = setTimeout(() => {
            if (backendChild.exitCode === null) backendChild.kill('SIGKILL');
            resolve();
          }, 4000);
          backendChild.once('exit', () => {
            clearTimeout(t);
            resolve();
          });
        });
      }
      if (fs.existsSync(serverBin)) {
        try {
          fs.rmSync(serverBin, { force: true });
        } catch {
          // ignore file lock race on Windows
        }
      }
    };

    try {
      if (options.infra === 'local' && mergedEnv.PANTHEON_TEST_DSN) {
        const redisReachable = await canConnectTcp('127.0.0.1', 6379);
        if (!redisReachable) {
          throw new Error('Local Redis 127.0.0.1:6379 unreachable under --infra local; use --infra auto or docker');
        }
        infra = {
          mode: 'local-env',
          dsn: mergedEnv.PANTHEON_TEST_DSN,
          redisAddr: mergedEnv.PANTHEON_TEST_REDIS_ADDR ?? '127.0.0.1:6379',
          obsRedisAddr: mergedEnv.PANTHEON_OBSERVABILITY_TEST_REDIS_ADDR ?? '127.0.0.1:6379',
          cleanup: async () => {},
        };
      } else {
        infra = await provisionDockerInfra({ sliceId, secretValues });
      }

      const ephemeralSliceHex = crypto.randomBytes(32).toString('hex');
      const runtimeEnv = {
        ...mergedEnv,
        PANTHEON_DSN: infra.dsn,
        PANTHEON_TEST_DSN: infra.dsn,
        PANTHEON_TEST_DSN_REQUIRED: 'true',
        PANTHEON_REDIS_ADDR: infra.redisAddr,
        PANTHEON_TEST_REDIS_ADDR: infra.redisAddr,
        PANTHEON_TEST_REDIS_REQUIRED: 'true',
        PANTHEON_OBSERVABILITY_TEST_REDIS_ADDR: infra.obsRedisAddr,
        PANTHEON_DEPLOY_CREDENTIAL_KEY: mergedEnv.PANTHEON_DEPLOY_CREDENTIAL_KEY ?? ephemeralSliceHex,
        PANTHEON_K8S_KUBECONFIG_KEY: mergedEnv.PANTHEON_K8S_KUBECONFIG_KEY ?? ephemeralSliceHex,
        PANTHEON_ARGOCD_ENCRYPTION_KEY: mergedEnv.PANTHEON_ARGOCD_ENCRYPTION_KEY ?? ephemeralSliceHex,
      };

      // Stage 3: Go `-race` on affected packages (with automatic Linux Docker fallback on Windows TSan error 87)
      if (plan.goPackages.length > 0) {
        const backendDir = path.join(root, 'backend');
        let raceRes = await runHiddenCommand(
          'go',
          ['test', '-race', '-count=1', ...plan.goPackages],
          { cwd: backendDir, env: runtimeEnv, secretValues, timeoutMs: 1800000 },
        );

        const hitWindowsTsan87 =
          process.platform === 'win32' &&
          options.raceMode !== 'host' &&
          raceRes.exitCode !== 0 &&
          /ThreadSanitizer failed to allocate|error code:\s*87/i.test(
            `${raceRes.stdoutTail}\n${raceRes.stderrTail}`,
          );

        if (hitWindowsTsan87) {
          const dockerDsn = infra.dsn.replace('127.0.0.1:', 'host.docker.internal:');
          const dockerRedis = infra.redisAddr.replace('127.0.0.1:', 'host.docker.internal:');
          const dockerObsRedis = infra.obsRedisAddr.replace('127.0.0.1:', 'host.docker.internal:');
          secretValues.push(dockerDsn);
          raceRes = await runHiddenCommand(
            'docker',
            [
              'run',
              '--rm',
              '--add-host=host.docker.internal:host-gateway',
              '-v',
              `${root}:/workspace`,
              '-w',
              '/workspace/backend',
              '-e',
              'CGO_ENABLED=1',
              '-e',
              `PANTHEON_TEST_DSN=${dockerDsn}`,
              '-e',
              'PANTHEON_TEST_DSN_REQUIRED=true',
              '-e',
              `PANTHEON_TEST_REDIS_ADDR=${dockerRedis}`,
              '-e',
              'PANTHEON_TEST_REDIS_REQUIRED=true',
              '-e',
              `PANTHEON_OBSERVABILITY_TEST_REDIS_ADDR=${dockerObsRedis}`,
              'golang:1.26',
              'go',
              'test',
              '-race',
              '-count=1',
              ...plan.goPackages,
            ],
            { cwd: root, env: mergedEnv, secretValues, timeoutMs: 2400000 },
          );
        }

        if (!recordStep('backend:go-test-race', `go test -race -count=1 ${plan.goPackages.join(' ')}`, raceRes)) {
          overallOk = false;
        }
      }

      // Stage 4: True-backend isolated Playwright smoke
      if (overallOk && plan.smokeSuites.length > 0) {
        const backendPort = await getFreePort();
        const vitePort = await getFreePort();
        const backendDir = path.join(root, 'backend');
        const feDir = path.join(root, 'frontend');

        const buildRes = await runHiddenCommand(
          'go',
          ['build', '-o', serverBin, './cmd/server'],
          { cwd: backendDir, env: runtimeEnv, secretValues, timeoutMs: 300000 },
        );
        if (!recordStep('backend:build-server', 'go build ./cmd/server', buildRes)) {
          overallOk = false;
        } else {
          const serverEnv = {
            ...runtimeEnv,
            PANTHEON_PORT: String(backendPort),
            PANTHEON_WORKSPACE_ROOT: root,
            PANTHEON_API_BASE_URL: `http://127.0.0.1:${backendPort}/api/v1`,
            PANTHEON_API_PROXY_TARGET: `http://127.0.0.1:${backendPort}`,
          };

          let backendStderr = '';
          let lastBackendStdout = '';
          backendChild = spawn(serverBin, [], {
            cwd: backendDir,
            env: serverEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
            shell: false,
            windowsHide: true,
          });
          backendChild.stderr?.setEncoding('utf8');
          backendChild.stderr?.on('data', (chunk) => {
            backendStderr = (backendStderr + redactSecrets(chunk, secretValues)).slice(-8000);
            lastBackendStderr = backendStderr;
          });
          backendChild.stdout?.setEncoding('utf8');
          backendChild.stdout?.on('data', (chunk) => {
            lastBackendStdout = (lastBackendStdout + redactSecrets(chunk, secretValues)).slice(-4000);
          });

          await waitForHttpOk(`http://127.0.0.1:${backendPort}/api/v1/health`, 90000).catch(async () => {
            await waitForHttpOk(`http://127.0.0.1:${backendPort}/healthz`, 15000);
          });

          const frontendPkg = JSON.parse(fs.readFileSync(path.join(feDir, 'package.json'), 'utf8')).scripts ?? {};
          for (const suiteName of plan.smokeSuites) {
            const rawCmd = frontendPkg[suiteName] ?? '';
            const usesSmokeRunner = rawCmd.includes('scripts/run-smoke-suite.mjs');
            // Runner options must be passed through environment: the package
            // script already contains a `-- <spec>` separator, so appending
            // runner flags after it would be forwarded to Playwright instead.
            const npmArgs = ['run', suiteName];
            const smokeEnv = usesSmokeRunner
              ? { ...serverEnv, PANTHEON_SMOKE_WEB_PORT: String(vitePort) }
              : serverEnv;
            const npmCmd = resolveNpmCommand(npmArgs);
            const smokeRes = await runHiddenCommand(npmCmd.command, npmCmd.args, {
              cwd: feDir,
              env: smokeEnv,
              secretValues,
              timeoutMs: 1200000,
            });
            if (!recordStep(`smoke:${suiteName}`, `npm --prefix frontend run ${suiteName}`, smokeRes)) {
              if (backendStderr) {
                steps.at(-1).backendStderrTail = backendStderr;
              }
              overallOk = false;
              break;
            }
          }
        }
      }
    } catch (infraErr) {
      overallOk = false;
      const infraMessage = infraErr instanceof Error ? infraErr.message : String(infraErr);
      const diagnosticParts = [infraMessage];
      if (lastBackendStderr) diagnosticParts.push(`Backend stderr:\n${lastBackendStderr}`);
      if (lastBackendStdout) diagnosticParts.push(`Backend stdout tail:\n${lastBackendStdout}`);
      const diagnostic = diagnosticParts.join('\n');
      steps.push({
        name: 'isolated-infra',
        command: 'provision isolated MySQL/Redis & backend stack',
        exitCode: 1,
        timedOut: false,
        durationMs: 0,
        stderrTail: redactSecrets(diagnostic, secretValues),
        stdoutTail: '',
      });
    } finally {
      await stopBackend();
      if (infra) await infra.cleanup();
    }
  } else if (overallOk && plan.requiresIsolatedStack && options.infra === 'skip') {
    overallOk = false;
    steps.push({
      name: 'isolated-infra-required',
      command: 'verify:slice --infra skip',
      exitCode: 1,
      timedOut: false,
      durationMs: 0,
      stderrTail:
        'Refusing to pass runtime/backend/UI changes with --infra skip (no runtimeGap bypass allowed for locally verifiable slices).',
      stdoutTail: '',
    });
  }

  const report = {
    ok: overallOk,
    timestamp: new Date().toISOString(),
    root,
    repoKind,
    plan,
    failedSteps: steps.filter((s) => s.exitCode !== 0),
    steps,
  };

  const resolvedReportPath = path.isAbsolute(options.reportPath)
    ? options.reportPath
    : path.join(root, options.reportPath);
  fs.mkdirSync(path.dirname(resolvedReportPath), { recursive: true });
  fs.writeFileSync(resolvedReportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return report;
}

function printHelp() {
  console.log(`Usage:
  node scripts/verify-slice.mjs [options]

Options:
  --scope <auto|full|backend|frontend|smoke|cmdb|deploy|service|k8s|observability>
  --files <paths>        Comma/space-separated changed file list override
  --infra <auto|docker|local>
  --race-mode <auto|host|docker>
  --skip-smoke           Skip browser smoke (only valid for non-UI pure unit iterations)
  --full-race            Force full ./backend/... Go race suite
  --dry-run              Print derived slice verification plan without executing
  --report <path>        JSON report output path (default: .tmp/verify-slice-report.json)
  --json                 Emit JSON summary to stdout
`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return 0;
  }
  const report = await executeSliceVerification(options);
  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (report.dryRun) {
    console.log(`[verify:slice] Dry-run plan for ${report.plan.repoKind}:`);
    console.log(`  static  : ${report.plan.staticRootScripts.join(', ') || '(none)'}`);
    console.log(`  frontend: ${report.plan.frontendScripts.join(', ') || '(none)'}`);
    console.log(`  go -race: ${report.plan.goPackages.join(', ') || '(none)'}`);
    console.log(`  smoke   : ${report.plan.smokeSuites.join(', ') || '(none)'}`);
  } else if (report.ok) {
    console.log(`[verify:slice] PASS (${report.steps.length} step(s) green)`);
  } else {
    console.error(`[verify:slice] FAIL (${report.failedSteps.length} failing step(s); see ${options.reportPath})`);
    for (const failed of report.failedSteps) {
      console.error(`  - ${failed.name} (exit ${failed.exitCode})`);
    }
  }
  return report.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(`[verify:slice] Fatal error: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 1;
    },
  );
}
