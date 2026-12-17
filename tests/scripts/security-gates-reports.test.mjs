import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  evaluateGovulncheckReport,
  evaluateNpmAuditReport,
  evaluateOsvReport,
  evaluateReports,
  parseJsonObjectStream,
} from '../../scripts/check-security-reports.mjs';

const scriptPath = path.resolve('scripts/check-security-reports.mjs');

function createReportsDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-security-reports-'));
}

function removeReportsDir(dir) {
  assert.equal(
    path.dirname(path.resolve(dir)),
    path.resolve(os.tmpdir()),
    'cleanup stays within test temp directory',
  );
  assert.ok(path.basename(dir).startsWith('pantheon-security-reports-'));
  fs.rmSync(dir, { recursive: true, force: true });
}

const govulncheckClean = [
  '{"config":{"scanner_name":"govulncheck","scanner_version":"v1.3.0"}}',
  '{"SBOM":{"go_version":"go1.26.11","modules":[]}}',
  '{"progress":{"message":"finished"}}',
].join('\n');

function govulncheckWithFindings(ids = ['GO-2026-7037']) {
  return [
    '{"config":{"scanner_name":"govulncheck"}}',
    '{"SBOM":{"modules":[]}}',
    ...ids.map((id) => JSON.stringify({ finding: { osv: id, fixed_version: 'v1.26.12', trace: [] } })),
  ].join('\n');
}

function npmAuditJson({
  info = 0,
  low = 0,
  moderate = 0,
  high = 0,
  critical = 0,
  total = info + low + moderate + high + critical,
  vulnerabilities = {},
} = {}) {
  return JSON.stringify({
    auditReportVersion: 2,
    vulnerabilities,
    metadata: {
      vulnerabilities: { info, low, moderate, high, critical, total },
      dependencies: { prod: 1, dev: 1, total: 2 },
    },
  });
}

function osvReport({
  groups = [],
  packageName = 'github.com/pkg/sftp',
  version = '1.13.11',
  sourcePath = 'backend/go.mod',
  vulnerabilities = [],
} = {}) {
  const packages =
    groups.length || vulnerabilities.length
      ? [
          {
            package: { name: packageName, version, ecosystem: 'Go' },
            groups,
            vulnerabilities,
          },
        ]
      : [];
  return JSON.stringify({
    experimental_config: { licenses: { summary: false, allowlist: null } },
    results: [{ source: { path: sourcePath, type: 'lockfile' }, packages }],
  });
}

const cleanReports = {
  'govulncheck.json': govulncheckClean,
  'npm-audit-root.json': npmAuditJson(),
  'npm-audit-frontend.json': npmAuditJson({ moderate: 1 }),
  'osv-scanner.json': osvReport(),
};

const cleanEnv = {
  GOVULNCHECK_RESULT: 'success',
  NPM_AUDIT_ROOT_RESULT: 'success',
  NPM_AUDIT_FRONTEND_RESULT: 'success',
  OSV_SCANNER_RESULT: 'success',
};

function writeReports(dir, overrides = {}) {
  for (const [fileName, text] of Object.entries({ ...cleanReports, ...overrides })) {
    if (text === null || text === undefined) continue;
    fs.writeFileSync(path.join(dir, fileName), text, 'utf8');
  }
}

function runCli(args, env = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: process.cwd(),
    env: { ...process.env, ...cleanEnv, ...env },
    encoding: 'utf8',
    windowsHide: true,
  });
}

test('parseJsonObjectStream handles nested objects, escaped quotes and braces in strings', () => {
  const values = parseJsonObjectStream(
    '{"note":"}{ \\"quote\\"","nested":{"items":[1,2,{"brace":"}"}]}}\n{"next":true}',
  );
  assert.equal(values.length, 2);
  assert.equal(values[0].note, '}{ "quote"');
  assert.equal(values[0].nested.items[2].brace, '}');
  assert.deepEqual(values[1], { next: true });

  assert.throws(() => parseJsonObjectStream('{"a":1'), /truncated JSON object/u);
  assert.throws(() => parseJsonObjectStream('{"a":[1}'), /mismatched JSON delimiters/u);
  assert.throws(() => parseJsonObjectStream('123'), /non-object JSON value/u);
  assert.throws(() => parseJsonObjectStream(''), /empty/u);
});

test('govulncheck report fails on findings even when the step outcome is success', () => {
  const clean = evaluateGovulncheckReport({ text: govulncheckClean, outcome: 'success' });
  assert.equal(clean.ok, true);
  assert.match(clean.summary, /findings=0/u);

  const findings = evaluateGovulncheckReport({
    text: govulncheckWithFindings(['GO-2026-7037', 'GO-2026-7049', 'GO-2026-7037']),
    outcome: 'success',
  });
  assert.equal(findings.ok, false);
  assert.match(findings.failures[0], /3 finding\(s\)/u);
  assert.match(findings.failures[0], /GO-2026-7037,GO-2026-7049/u);

  const failedTool = evaluateGovulncheckReport({ text: govulncheckClean, outcome: 'failure' });
  assert.equal(failedTool.ok, false);
  assert.match(failedTool.failures[0], /outcome is 'failure'/u);

  const missingOutcome = evaluateGovulncheckReport({ text: govulncheckClean, outcome: '' });
  assert.equal(missingOutcome.ok, false);

  const truncated = evaluateGovulncheckReport({ text: '{"config":{}', outcome: 'success' });
  assert.equal(truncated.ok, false);
  assert.match(truncated.failures[0], /govulncheck/u);

  const missingMetadata = evaluateGovulncheckReport({ text: '{"config":{}}', outcome: 'success' });
  assert.equal(missingMetadata.ok, false);
  assert.match(missingMetadata.failures[0], /missing required config\/SBOM/u);
});

test('npm audit reports fail on high/critical findings and invalid metadata or tool outcomes', () => {
  const clean = evaluateNpmAuditReport({ label: 'npm-audit-root', text: npmAuditJson(), outcome: 'success' });
  assert.equal(clean.ok, true);
  assert.match(clean.summary, /high=0 critical=0/u);

  const moderate = evaluateNpmAuditReport({
    label: 'npm-audit-frontend',
    text: npmAuditJson({ moderate: 1 }),
    outcome: 'success',
  });
  assert.equal(moderate.ok, true);
  assert.match(moderate.summary, /moderate=1/u);

  for (const severity of [
    { high: 1 },
    { critical: 1 },
  ]) {
    const result = evaluateNpmAuditReport({
      label: 'npm-audit-frontend',
      text: npmAuditJson({ ...severity, total: 1 }),
      outcome: 'success',
    });
    assert.equal(result.ok, false);
    assert.match(result.failures[0], /high=|critical=|vulnerabilities present/u);
  }

  const badTotal = evaluateNpmAuditReport({
    label: 'npm-audit-root',
    text: npmAuditJson({ total: 2 }),
    outcome: 'success',
  });
  assert.equal(badTotal.ok, false);
  assert.match(badTotal.failures[0], /does not match severity sum/u);

  const missingMetadata = evaluateNpmAuditReport({
    label: 'npm-audit-root',
    text: '{"auditReportVersion":2,"vulnerabilities":{}}',
    outcome: 'success',
  });
  assert.equal(missingMetadata.ok, false);
  assert.match(missingMetadata.failures[0], /metadata\.vulnerabilities/u);

  const failedOutcome = evaluateNpmAuditReport({ label: 'npm-audit-root', text: npmAuditJson(), outcome: 'failure' });
  assert.equal(failedOutcome.ok, false);
  assert.match(failedOutcome.failures[0], /outcome is 'failure'/u);

  const invalidJson = evaluateNpmAuditReport({ label: 'npm-audit-root', text: '{', outcome: 'success' });
  assert.equal(invalidJson.ok, false);
  assert.match(invalidJson.failures[0], /invalid JSON/u);
});

test('OSV report allows only explicit called:false proofs and blocks called:true or missing analysis', () => {
  const clean = evaluateOsvReport({ text: osvReport(), outcome: 'success' });
  assert.equal(clean.ok, true);
  assert.match(clean.summary, /findings=0 blocked=0 allowed_unreachable=0/u);

  const unreachable = osvReport({
    groups: [
      {
        ids: ['GO-2026-7077'],
        aliases: ['GHSA-2cq8-f6vp-3rjq'],
        experimental_analysis: { 'GO-2026-7077': { called: false, unimportant: false } },
      },
    ],
  });
  const unreachableResult = evaluateOsvReport({ text: unreachable, outcome: 'failure' });
  assert.equal(unreachableResult.ok, true, unreachableResult.failures.join('\n'));
  assert.match(unreachableResult.summary, /findings=1 blocked=0 allowed_unreachable=1/u);

  const calledTrue = osvReport({
    groups: [
      {
        ids: ['GO-2026-7051'],
        experimental_analysis: { 'GO-2026-7051': { called: true, unimportant: false } },
      },
    ],
  });
  for (const outcome of ['success', 'failure']) {
    const result = evaluateOsvReport({ text: calledTrue, outcome });
    assert.equal(result.ok, false);
    assert.match(result.failures[0], /GO-2026-7051/u);
    assert.match(result.failures[0], /called=true/u);
  }

  const missingAnalysis = osvReport({
    packageName: 'semver',
    version: '7.8.2',
    sourcePath: 'frontend/package-lock.json',
    groups: [{ ids: ['GHSA-rfgr-cjwv-66j6'], aliases: ['CVE-2026-137201'] }],
  });
  for (const outcome of ['success', 'failure']) {
    const result = evaluateOsvReport({ text: missingAnalysis, outcome });
    assert.equal(result.ok, false, `missing analysis must fail for outcome=${outcome}`);
    assert.match(result.failures[0], /semver@7\.8\.2:GHSA-rfgr-cjwv-66j6 \(missing call analysis\)/u);
  }

  const invalidCalled = osvReport({
    groups: [
      {
        ids: ['GO-2026-7077'],
        experimental_analysis: { 'GO-2026-7077': { called: 'false' } },
      },
    ],
  });
  const invalidCalledResult = evaluateOsvReport({ text: invalidCalled, outcome: 'failure' });
  assert.equal(invalidCalledResult.ok, false);
  assert.match(invalidCalledResult.failures[0], /invalid called flag/u);

  const mixed = osvReport({
    groups: [
      {
        ids: ['GO-2026-7077'],
        experimental_analysis: { 'GO-2026-7077': { called: false } },
      },
      { ids: ['GHSA-rfgr-cjwv-66j6'] },
    ],
  });
  const mixedResult = evaluateOsvReport({ text: mixed, outcome: 'failure' });
  assert.equal(mixedResult.ok, false);
  assert.match(mixedResult.summary, /blocked=1/u);

  const malformed = evaluateOsvReport({ text: '{"results":{}}', outcome: 'success' });
  assert.equal(malformed.ok, false);
  assert.match(malformed.failures[0], /results array/u);

  const missingIds = osvReport({ groups: [{ ids: [] }] });
  const missingIdsResult = evaluateOsvReport({ text: missingIds, outcome: 'failure' });
  assert.equal(missingIdsResult.ok, false);
  assert.match(missingIdsResult.failures[0], /missing advisory ids/u);

  const findingsWithoutGroups = osvReport({
    groups: [],
    vulnerabilities: [{ id: 'GO-2026-7077' }],
  });
  const noGroupsResult = evaluateOsvReport({ text: findingsWithoutGroups, outcome: 'failure' });
  assert.equal(noGroupsResult.ok, false);
  assert.match(noGroupsResult.failures[0], /vulnerabilities exist without groups/u);

  for (const outcome of ['failure', 'skipped', 'cancelled', '']) {
    const result = evaluateOsvReport({ text: osvReport(), outcome });
    assert.equal(result.ok, false, `empty report with outcome=${outcome || '<empty>'} must fail`);
  }
});

test('report gate CLI passes all clean reports and emits sanitized summaries', () => {
  const reportsDir = createReportsDir();
  try {
    writeReports(reportsDir);
    const secret = 'pantheon-test-secret-never-log';
    const result = runCli(['--reports-dir', reportsDir], { EXTRA_SECRET: secret });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\[security-gates\] PASS dependency security reports/u);
    assert.match(result.stdout, /govulncheck findings=0/u);
    assert.match(result.stdout, /osv-scanner findings=0/u);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(secret, 'u'));
  } finally {
    removeReportsDir(reportsDir);
  }
});

test('report gate CLI fails closed for missing, malformed or failing reports', () => {
  const cases = [
    {
      name: 'missing report',
      mutate: (dir) => fs.rmSync(path.join(dir, 'osv-scanner.json')),
      env: {},
      expected: /report file is missing: osv-scanner\.json/u,
    },
    {
      name: 'empty report',
      overrides: { 'npm-audit-root.json': '' },
      env: {},
      expected: /report file is empty: npm-audit-root\.json/u,
    },
    {
      name: 'invalid JSON report',
      overrides: { 'npm-audit-frontend.json': '{bad' },
      env: {},
      expected: /invalid JSON/u,
    },
    {
      name: 'govulncheck findings with success outcome',
      overrides: { 'govulncheck.json': govulncheckWithFindings(['GO-2026-7037']) },
      env: { GOVULNCHECK_RESULT: 'success' },
      expected: /GO-2026-7037/u,
    },
    {
      name: 'OSV missing call analysis',
      overrides: {
        'osv-scanner.json': osvReport({
          packageName: 'semver',
          version: '6.3.1',
          sourcePath: 'frontend/package-lock.json',
          groups: [{ ids: ['GHSA-rfgr-cjwv-66j6'] }],
        }),
      },
      env: { OSV_SCANNER_RESULT: 'failure' },
      expected: /semver@6\.3\.1:GHSA-rfgr-cjwv-66j6 \(missing call analysis\)/u,
    },
    {
      name: 'scanner outcome failure with clean report',
      env: { OSV_SCANNER_RESULT: 'failure' },
      expected: /osv-scanner: tool step outcome is 'failure'/u,
    },
    {
      name: 'missing step outcome',
      env: { NPM_AUDIT_ROOT_RESULT: '' },
      expected: /npm-audit-root: tool step outcome is 'missing'/u,
    },
  ];
  for (const testCase of cases) {
    const reportsDir = createReportsDir();
    try {
      writeReports(reportsDir, testCase.overrides ?? {});
      if (testCase.mutate) testCase.mutate(reportsDir);
      const result = runCli(['--reports-dir', reportsDir], testCase.env);
      assert.ifError(result.error);
      assert.equal(result.status, 1, testCase.name);
      assert.match(result.stderr + result.stdout, testCase.expected, testCase.name);
    } finally {
      removeReportsDir(reportsDir);
    }
  }
});

test('report gate CLI accepts unreachable OSV findings when every advisory is called:false', () => {
  const reportsDir = createReportsDir();
  try {
    writeReports(reportsDir, {
      'osv-scanner.json': osvReport({
        groups: [
          {
            ids: ['GO-2026-7077'],
            experimental_analysis: { 'GO-2026-7077': { called: false, unimportant: false } },
          },
        ],
      }),
    });
    const result = runCli(['--reports-dir', reportsDir], { OSV_SCANNER_RESULT: 'failure' });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /osv-scanner findings=1 blocked=0 allowed_unreachable=1/u);
  } finally {
    removeReportsDir(reportsDir);
  }
});

test('report gate CLI handles help, invalid arguments and a missing reports directory', () => {
  const help = runCli(['--help']);
  assert.ifError(help.error);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: node scripts\/check-security-reports\.mjs/u);

  const invalidArg = runCli(['--not-a-flag']);
  assert.ifError(invalidArg.error);
  assert.equal(invalidArg.status, 1);
  assert.match(invalidArg.stderr, /unknown argument/u);

  const missingDir = runCli(['--reports-dir', path.join(os.tmpdir(), 'pantheon-missing-reports-dir-999999')]);
  assert.ifError(missingDir.error);
  assert.equal(missingDir.status, 1);
  assert.match(missingDir.stderr, /report file is missing/u);

  const direct = evaluateReports({
    reportsDir: path.join(os.tmpdir(), 'pantheon-missing-reports-dir-999999'),
    env: cleanEnv,
  });
  assert.equal(direct.ok, false);
  assert.equal(direct.failures.length, 4);
});
