import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import test from 'node:test';

const source = fs.readFileSync('.github/workflows/security.yml', 'utf8');

function shellFor(name) {
  const step = source.split('      - name: ' + name)[1];
  assert.ok(step, 'missing workflow step: ' + name);
  const lines = step.split(/\r?\n/);
  const start = lines.findIndex((line) => /^        run: \|\s*$/.test(line));
  assert.ok(start >= 0, 'missing multiline shell');
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() && !line.startsWith('          ')) break;
    body.push(line.slice(10));
  }
  return body.join('\n');
}

// Git for Windows keeps bash in <root>/usr/bin or <root>/bin. `where git` may
// return a mingw64-internal path whose sibling bash does not exist, so walk up
// from that git until a known bash layout is found.
function winBash() {
  const gitPath = execFileSync('where.exe', ['git'], { encoding: 'utf8', windowsHide: true })
    .trim()
    .split(/\r?\n/)[0];
  let dir = path.dirname(gitPath);
  for (let up = 0; up < 4; up += 1) {
    for (const candidate of ['usr/bin/bash.exe', 'bin/bash.exe']) {
      if (fs.existsSync(path.join(dir, candidate))) return path.join(dir, candidate);
    }
    dir = path.dirname(dir);
  }
  return 'bash';
}

const bash = process.platform === 'win32' ? winBash() : 'bash';

function cleanup(fixture) {
  assert.equal(
    path.dirname(path.resolve(fixture)),
    path.resolve(os.tmpdir()),
    'cleanup stays within test temp directory',
  );
  fs.rmSync(fixture, { recursive: true, force: true });
}

for (const name of ['Report root npm vulnerabilities', 'Report frontend npm vulnerabilities']) {
  test(name + ' preserves vulnerability, scan and installation failures', () => {
    for (const [ciCode, auditCode] of [
      [0, 0],
      [0, 1],
      [0, 42],
      [93, 0],
    ]) {
      const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-audit-gate-'));
      try {
        fs.mkdirSync(path.join(fixture, 'security-reports'));
        const frontend = name.includes('frontend');
        const cwd = frontend ? path.join(fixture, 'frontend') : fixture;
        fs.mkdirSync(cwd, { recursive: true });
        const npm = `npm() { if [ "$1" = "ci" ]; then return ${ciCode}; fi; printf '{"fixture":true}\n'; return ${auditCode}; }\n`;
        // The audit step has no `set -e`, but the test banner adds -e, so a failing
        // `npm ci` aborts before `npm audit` runs and the report is not written.
        const result = spawnSync(
          bash,
          ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', npm + shellFor(name)],
          { cwd, encoding: 'utf8', windowsHide: true },
        );
        assert.ifError(result.error);
        assert.equal(result.status, ciCode || auditCode, `ci=${ciCode} audit=${auditCode}: ${result.stderr}`);
        if (!ciCode) {
          const file = path.join(
            fixture,
            'security-reports',
            frontend ? 'npm-audit-frontend.json' : 'npm-audit-root.json',
          );
          assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).fixture, true, 'report survives nonzero exit');
        }
      } finally {
        cleanup(fixture);
      }
    }
  });
}

const summarySuccessEnv = {
  DEPENDENCY_VULNERABILITIES_RESULT: 'success',
  SECRET_SCAN_RESULT: 'success',
  WORKFLOW_POSTURE_RESULT: 'success',
  CODEQL_SECURITY_SCAN_RESULT: 'success',
  CODEQL_DELTA_RESULT: 'success',
};

function runSummary(overrides = {}) {
  const result = spawnSync(
    bash,
    ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', shellFor('Enforce security results')],
    {
      cwd: os.tmpdir(),
      env: { ...process.env, ...summarySuccessEnv, ...overrides },
      encoding: 'utf8',
      windowsHide: true,
    },
  );
  assert.ifError(result.error);
  return result;
}

test('security gates summary passes only when all required jobs succeed', () => {
  const result = runSummary();
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Dependency Vulnerabilities: success/u);
  assert.match(result.stdout, /CodeQL Delta Gate: success/u);
});

test('security gates summary fails for skipped, cancelled, failed, neutral or missing required jobs', () => {
  const required = [
    ['DEPENDENCY_VULNERABILITIES_RESULT', 'Dependency Vulnerabilities'],
    ['SECRET_SCAN_RESULT', 'Secret Scan'],
    ['WORKFLOW_POSTURE_RESULT', 'Workflow Posture'],
    ['CODEQL_SECURITY_SCAN_RESULT', 'CodeQL Security Scan'],
    ['CODEQL_DELTA_RESULT', 'CodeQL Delta Gate'],
  ];
  for (const [envName, label] of required) {
    for (const resultValue of ['failure', 'skipped', 'cancelled', 'neutral', '']) {
      const result = runSummary({ [envName]: resultValue });
      assert.equal(result.status, 1, `${label}=${resultValue || '<empty>'} must fail closed`);
      assert.match(result.stdout, new RegExp(`Required security job '${label}' result '${resultValue}' is not success`, 'u'));
    }
  }
});

test('dependency enforcement step invokes checked-in report gate and keeps diagnostics upload', () => {
  const job = source.split(/^  dependency-vulnerabilities:$/m)[1].split(/^  [a-z][a-z-]*:$/m)[0];
  assert.ok(job, 'missing dependency-vulnerabilities job');
  assert.match(job, /Enforce dependency vulnerability gate[\s\S]*?if:\s*always\(\)/u);
  assert.match(job, /checker="base-policy\/scripts\/check-security-reports\.mjs"/u);
  assert.match(job, /node base-policy\/scripts\/check-security-reports\.mjs --reports-dir security-reports/u);
  assert.match(job, /node scripts\/check-security-reports\.mjs --reports-dir security-reports/u);
  assert.match(job, /Upload dependency reports[\s\S]*?if:\s*always\(\)/u);
  assert.match(job, /name:\s*security-dependency-reports/u);
});
