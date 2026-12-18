import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

import {
  checkMainOpenAlerts,
  classifyAlertSeverity,
  classifySeverity,
  fetchAllOpenAlerts,
  parseSarifArtifact,
} from '../../scripts/check-codeql-pr-delta.mjs';

const SCRIPT = path.resolve('scripts/check-codeql-pr-delta.mjs');
const NOW = '2026-12-18T00:00:00Z';
const BASE_SHA = 'a'.repeat(40);
const HEAD_SHA = 'b'.repeat(40);

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function strongKey(ruleId, fingerprint) {
  return `${ruleId}|fp=${sha256(`partialFingerprints:primaryLocationLineHash=${fingerprint}`)}`;
}

function makeSarif(results, { toolVersion = '2.27.7', extraRuleIds = [], includeExtension = true, category = '/language:go,typescript' } = {}) {
  const rulesById = new Map();
  const defaultRules = {
    'js/test': '8.0',
    'go/test': '7.5',
    'js/critical': '9.8',
    'js/medium': '5.0',
    'js/no-severity': null,
  };
  for (const [ruleId, score] of Object.entries(defaultRules)) {
    const properties = {};
    if (score !== null) properties['security-severity'] = score;
    rulesById.set(ruleId, { id: ruleId, name: ruleId, defaultConfiguration: { level: 'error' }, properties });
  }
  for (const result of results) {
    if (!rulesById.has(result.ruleId)) {
      const properties = {};
      if (result.score !== undefined) properties['security-severity'] = String(result.score);
      rulesById.set(result.ruleId, {
        id: result.ruleId,
        name: result.ruleId,
        defaultConfiguration: { level: result.level ?? 'error' },
        properties,
      });
    }
  }
  for (const ruleId of extraRuleIds) {
    if (!rulesById.has(ruleId)) rulesById.set(ruleId, { id: ruleId, name: ruleId, defaultConfiguration: { level: 'warning' }, properties: {} });
  }
  const rules = [...rulesById.values()];
  const ruleIndex = new Map(rules.map((rule, index) => [rule.id, index]));
  const tool = { driver: { name: 'CodeQL', semanticVersion: toolVersion, rules } };
  if (includeExtension) {
    tool.extensions = [{
      name: 'codeql/test-queries',
      semanticVersion: '1.0.0',
      rules: [{ id: 'test/placeholder', name: 'test/placeholder', defaultConfiguration: { level: 'warning' }, properties: {} }],
    }];
  }
  const run = {
    tool,
    results: results.map((result) => {
      const entry = {
        ruleId: result.ruleId,
        ruleIndex: ruleIndex.get(result.ruleId),
        message: { text: result.message ?? `message for ${result.ruleId}` },
        locations: [{
          physicalLocation: {
            artifactLocation: { uri: result.file ?? 'src/app.ts' },
            region: {
              startLine: result.line ?? 10,
              endLine: result.endLine ?? result.line ?? 10,
              startColumn: result.column ?? 1,
              endColumn: result.endColumn ?? 5,
            },
          },
        }],
      };
      if (result.fingerprint !== null) entry.partialFingerprints = { primaryLocationLineHash: result.fingerprint ?? 'fp-default' };
      if (result.resultScore !== undefined) entry.properties = { 'security-severity': String(result.resultScore) };
      return entry;
    }),
  };
  if (category) run.automationDetails = { id: category };
  return {
    version: '2.1.0',
    runs: [run],
  };
}

function makeBaseline(overrides = {}) {
  return {
    schemaVersion: 1,
    generatedAt: NOW,
    branch: 'main',
    baseCommit: BASE_SHA,
    toolVersions: ['CodeQL@2.27.7'],
    querySuite: 'security-extended',
    sarifCategory: '/language:go,typescript',
    languages: ['go', 'typescript'],
    rulesCount: 10,
    resultsCount: 0,
    historicalIdentities: [],
    ...overrides,
  };
}

function writePolicy(root, { baseline = makeBaseline(), exceptions = [], writeBaseline = true, writeExceptions = true } = {}) {
  const directory = path.join(root, '.github', 'codeql');
  fs.mkdirSync(directory, { recursive: true });
  if (writeBaseline) fs.writeFileSync(path.join(directory, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`);
  if (writeExceptions) fs.writeFileSync(path.join(directory, 'exceptions.json'), `${JSON.stringify({ schemaVersion: 1, exceptions }, null, 2)}\n`);
}

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-codeql-delta-'));
  const baseDir = path.join(root, 'base-sarif');
  const headDir = path.join(root, 'head-sarif');
  const policyBase = path.join(root, 'policy-base');
  const policyHead = path.join(root, 'policy-head');
  fs.mkdirSync(baseDir);
  fs.mkdirSync(headDir);
  writePolicy(policyBase);
  writePolicy(policyHead);
  return {
    root,
    baseDir,
    headDir,
    policyBase,
    policyHead,
    writeBase(results, options) {
      fs.writeFileSync(path.join(baseDir, 'base.sarif'), JSON.stringify(makeSarif(results, options)));
    },
    writeHead(results, options) {
      fs.writeFileSync(path.join(headDir, 'head.sarif'), JSON.stringify(makeSarif(results, options)));
    },
    run(overrides = {}) {
      const args = [
        SCRIPT,
        '--mode', 'pr-delta',
        '--base-sarif', overrides.baseSarif ?? baseDir,
        '--head-sarif', overrides.headSarif ?? headDir,
        '--base-sha', overrides.baseSha ?? BASE_SHA,
        '--head-sha', overrides.headSha ?? HEAD_SHA,
        '--pr-head-sha', overrides.prHeadSha ?? HEAD_SHA,
        '--repo', 'owner/repo',
        '--event', overrides.event ?? 'pull_request',
        '--pr-number', overrides.prNumber ?? '42',
        '--policy-base', overrides.policyBase ?? policyBase,
        '--policy-head', overrides.policyHead ?? policyHead,
        '--report', path.join(root, 'report.json'),
        '--now', overrides.now ?? NOW,
      ];
      const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', windowsHide: true });
      let report = null;
      if (fs.existsSync(path.join(root, 'report.json'))) {
        report = JSON.parse(fs.readFileSync(path.join(root, 'report.json'), 'utf8'));
      }
      return { result, report };
    },
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

function writeException(root, exceptions) {
  const file = path.join(root, '.github', 'codeql', 'exceptions.json');
  fs.writeFileSync(file, `${JSON.stringify({ schemaVersion: 1, exceptions }, null, 2)}\n`);
}

function validException(overrides = {}) {
  const result = { ruleId: 'js/test', file: 'src/app.ts', line: 10, column: 1, endColumn: 5, fingerprint: 'fp-1' };
  const region = {
    startLine: result.line,
    endLine: result.line,
    startColumn: result.column,
    endColumn: result.endColumn,
  };
  const weak = `${result.ruleId}|path=${result.file}|lines=${region.startLine}-${region.endLine}|cols=${region.startColumn}-${region.endColumn}|msg=${sha256('message for js/test')}`;
  return {
    id: 'EX-001',
    ruleId: 'js/test',
    fingerprint: sha256('partialFingerprints:primaryLocationLineHash=fp-1'),
    path: 'src/app.ts',
    reason: 'approved temporary exception',
    owner: 'owner',
    approver: 'approver',
    issueUrl: 'https://github.com/owner/repo/issues/1',
    createdAt: '2026-12-01T00:00:00Z',
    expiresAt: '2026-12-31T00:00:00Z',
    _weak: weak,
    ...overrides,
  };
}

test('severity classification is numeric-only for SARIF and label-only for alerts API', () => {
  assert.equal(classifySeverity('9.8'), 'critical');
  assert.equal(classifySeverity(9), 'critical');
  assert.equal(classifySeverity('7.0'), 'high');
  assert.equal(classifySeverity('4.0'), 'medium');
  assert.equal(classifySeverity('0.1'), 'low');
  assert.equal(classifySeverity('critical'), 'unknown');
  assert.equal(classifySeverity('high'), 'unknown');
  assert.equal(classifySeverity('note'), 'unknown');
  assert.equal(classifySeverity('0x10'), 'unknown');
  assert.equal(classifySeverity(''), 'unknown');
  assert.equal(classifySeverity('not-a-severity'), 'unknown');
  assert.equal(classifySeverity(undefined), 'unknown');
  assert.equal(classifyAlertSeverity('critical'), 'critical');
  assert.equal(classifyAlertSeverity('HIGH'), 'high');
  assert.equal(classifyAlertSeverity('9.8'), 'unknown');
  assert.equal(classifyAlertSeverity(undefined), 'unknown');
});

test('SARIF parser rejects malformed, empty and non-CodeQL input', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-codeql-schema-'));
  try {
    const emptyDirectory = path.join(root, 'empty-dir');
    fs.mkdirSync(emptyDirectory);
    assert.throws(() => parseSarifArtifact(emptyDirectory), /No \.sarif files/u);
    const empty = path.join(root, 'empty.sarif');
    fs.writeFileSync(empty, '');
    assert.throws(() => parseSarifArtifact(empty), /invalid SARIF JSON/u);
    const wrongVersion = path.join(root, 'wrong.sarif');
    fs.writeFileSync(wrongVersion, JSON.stringify({ version: '1.0.0', runs: [] }));
    assert.throws(() => parseSarifArtifact(wrongVersion), /SARIF 2\.1\.0/u);
    const nonCodeql = path.join(root, 'other.sarif');
    fs.writeFileSync(nonCodeql, JSON.stringify({ version: '2.1.0', runs: [{ tool: { driver: { name: 'Other', version: '1.0' } }, results: [] }] }));
    assert.throws(() => parseSarifArtifact(nonCodeql), /CodeQL/u);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('SARIF parser resolves CodeQL extension rules via toolComponent index', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-codeql-extension-'));
  try {
    const file = path.join(root, 'javascript.sarif');
    fs.writeFileSync(file, JSON.stringify({
      version: '2.1.0',
      runs: [{
        tool: {
          driver: { name: 'CodeQL', semanticVersion: '2.27.7', rules: [] },
          extensions: [
            { name: 'codeql-action/pr-diff-range', semanticVersion: '0.0.0' },
            {
              name: 'codeql/javascript-queries',
              semanticVersion: '2.5.2',
              rules: [{
                id: 'js/file-system-race',
                defaultConfiguration: { level: 'warning' },
                properties: { 'security-severity': '7.7' },
              }],
            },
          ],
        },
        automationDetails: { id: '/language:go,typescript/' },
        results: [{
          ruleId: 'js/file-system-race',
          rule: { id: 'js/file-system-race', index: 0, toolComponent: { index: 1 } },
          message: { text: 'race' },
          locations: [{ physicalLocation: { artifactLocation: { uri: 'scripts/check.mjs' }, region: { startLine: 10, startColumn: 1, endColumn: 9 } } }],
          partialFingerprints: { primaryLocationLineHash: 'hash:1' },
        }],
      }],
    }));
    const parsed = parseSarifArtifact(file);
    assert.equal(parsed.ruleCount, 1);
    assert.equal(parsed.results.length, 1);
    assert.equal(parsed.results[0].severity, 'high');
    assert.equal(parsed.results[0].path, 'scripts/check.mjs');
    assert.ok(parsed.extensionVersions.includes('codeql/javascript-queries@2.5.2'));
    assert.ok(!parsed.extensionVersions.some((entry) => entry.startsWith('codeql-action/pr-diff-range')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('no new alerts passes and reports existing/fixed counts', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-base' }]);
    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-base' }]);
    const { result, report } = fixture.run();
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(report.outcome, 'PASS');
    assert.equal(report.counts.existing, 1);
    assert.equal(report.counts.existingHighCritical, 1);
    assert.equal(report.counts.fixed, 0);
    assert.equal(report.mode, 'pr-delta');
    assert.equal(report.repo, 'owner/repo');
    assert.equal(report.event, 'pull_request');
    assert.equal(report.prNumber, 42);
    assert.equal(report.baseSha, BASE_SHA);
    assert.equal(report.headSha, HEAD_SHA);
  } finally {
    fixture.cleanup();
  }
});

test('new High and Critical findings fail independently', () => {
  for (const [ruleId, score, label] of [['js/test', 8.0, 'high'], ['js/critical', 9.8, 'critical']]) {
    const fixture = makeFixture();
    try {
      fixture.writeBase([]);
      fixture.writeHead([{ ruleId, score, fingerprint: `fp-${label}` }]);
      const { result, report } = fixture.run();
      assert.equal(result.status, 1, `${label}: ${result.stdout}`);
      assert.equal(report.outcome, 'FAIL');
      assert.match(report.failureReasons.join('\n'), new RegExp(`New ${label} CodeQL alert`, 'u'));
      assert.equal(label === 'high' ? report.counts.newHigh : report.counts.newCritical, 1);
    } finally {
      fixture.cleanup();
    }
  }
});

test('existing High matches across line and path changes by fingerprint', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([{ ruleId: 'go/test', score: '7.5', fingerprint: 'stable-fp', file: 'backend/a.go', line: 10 }]);
    fixture.writeHead([{ ruleId: 'go/test', score: '7.5', fingerprint: 'stable-fp', file: 'backend/moved/b.go', line: 220 }]);
    const { result, report } = fixture.run();
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(report.outcome, 'PASS');
    assert.equal(report.counts.existingHighCritical, 1);
    assert.equal(report.counts.newHigh, 0);
  } finally {
    fixture.cleanup();
  }
});

test('fixed historical alert does not fail and reintroduced baseline identity fails', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fixed-fp' }]);
    fixture.writeHead([]);
    const fixed = fixture.run();
    assert.equal(fixed.result.status, 0, fixed.result.stderr || fixed.result.stdout);
    assert.equal(fixed.report.counts.fixed, 1);

    fixture.writeBase([]);
    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'reintroduced-fp' }]);
    writePolicy(fixture.policyBase, { baseline: makeBaseline({ historicalIdentities: [strongKey('js/test', 'reintroduced-fp')] }) });
    writePolicy(fixture.policyHead, { baseline: makeBaseline({ historicalIdentities: [strongKey('js/test', 'reintroduced-fp')] }) });
    const reintroduced = fixture.run();
    assert.equal(reintroduced.result.status, 1);
    assert.equal(reintroduced.report.outcome, 'FAIL');
    assert.equal(reintroduced.report.counts.reintroducedHigh, 1);
    assert.match(reintroduced.report.failureReasons.join('\n'), /Reintroduced high CodeQL alert/u);
  } finally {
    fixture.cleanup();
  }
});

test('new Medium passes but reports count', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([]);
    fixture.writeHead([{ ruleId: 'js/medium', score: 5.0, fingerprint: 'medium-fp' }]);
    const { result, report } = fixture.run();
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(report.outcome, 'PASS');
    assert.equal(report.counts.newMedium, 1);
  } finally {
    fixture.cleanup();
  }
});

test('missing optional fingerprints fail closed when unmatchable, or weak-match exact base location', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([]);
    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: null, file: 'src/app.ts', line: 10 }]);
    const unmatchable = fixture.run();
    assert.equal(unmatchable.result.status, 1);
    assert.equal(unmatchable.report.outcome, 'FAIL');
    assert.equal(unmatchable.report.counts.unknown, 1);
    assert.match(unmatchable.report.failureReasons.join('\n'), /lacks a fingerprint/u);

    fixture.writeBase([{ ruleId: 'js/test', score: 8.0, fingerprint: null, file: 'src/app.ts', line: 10 }]);
    const weakMatch = fixture.run();
    assert.equal(weakMatch.result.status, 0, weakMatch.result.stderr || weakMatch.result.stdout);
    assert.equal(weakMatch.report.counts.existingHighCritical, 1);
  } finally {
    fixture.cleanup();
  }
});

test('unknown/missing security severity fails closed', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([]);
    fixture.writeHead([{ ruleId: 'js/no-severity', score: undefined, fingerprint: 'unknown-sev' }]);
    const { result, report } = fixture.run();
    assert.equal(result.status, 1);
    assert.equal(report.outcome, 'FAIL');
    assert.equal(report.counts.newUnknown, 1);
    assert.match(report.failureReasons.join('\n'), /unknown\/missing security severity/u);
  } finally {
    fixture.cleanup();
  }
});

test('missing base/head SHA, malformed SARIF and tool/rule/config metadata mismatch fail closed', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }]);
    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }]);
    assert.equal(fixture.run({ baseSha: '' }).result.status, 1);
    assert.equal(fixture.run({ headSha: 'not-a-sha' }).result.status, 1);
    assert.equal(fixture.run({ prHeadSha: 'not-a-sha' }).result.status, 1);

    fs.writeFileSync(path.join(fixture.headDir, 'head.sarif'), '{"version":');
    assert.equal(fixture.run().result.status, 1);

    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }], { toolVersion: '2.99.0' });
    const toolMismatch = fixture.run();
    assert.equal(toolMismatch.result.status, 1);
    assert.match(String(toolMismatch.result.stderr), /tool versions differ/u);

    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }], { extraRuleIds: ['js/extra-rule'] });
    const ruleMismatch = fixture.run();
    assert.equal(ruleMismatch.result.status, 1);
    assert.match(String(ruleMismatch.result.stderr), /rule set differs/u);

    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }], { includeExtension: false });
    const extensionMissing = fixture.run();
    assert.equal(extensionMissing.result.status, 1);
    assert.match(String(extensionMissing.result.stderr), /query pack\/extension version metadata is missing/u);

    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }], { category: null });
    const categoryMissing = fixture.run();
    assert.equal(categoryMissing.result.status, 1);
    assert.match(String(categoryMissing.result.stderr), /category metadata is missing/u);
  } finally {
    fixture.cleanup();
  }
});

test('exact unexpired exception exempts only matching alert; expired and wildcard fail', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([]);
    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }]);
    const exception = validException();
    writeException(fixture.policyBase, [exception]);
    writeException(fixture.policyHead, [exception]);
    const applied = fixture.run();
    assert.equal(applied.result.status, 0, applied.result.stderr || applied.result.stdout);
    assert.equal(applied.report.counts.newHigh, 1);
    assert.equal(applied.report.exceptions.applied, 1);

    writeException(fixture.policyBase, [{ ...exception, expiresAt: '2026-12-17T00:00:00Z' }]);
    writeException(fixture.policyHead, [{ ...exception, expiresAt: '2026-12-17T00:00:00Z' }]);
    const expired = fixture.run();
    assert.equal(expired.result.status, 1);
    assert.match(String(expired.result.stderr), /expired/u);

    writeException(fixture.policyBase, [{ ...exception, fingerprint: '*' }]);
    writeException(fixture.policyHead, [{ ...exception, fingerprint: '*' }]);
    const wildcard = fixture.run();
    assert.equal(wildcard.result.status, 1);
    assert.match(String(wildcard.result.stderr), /wildcard|fingerprint/u);
  } finally {
    fixture.cleanup();
  }
});

test('unauthorized baseline/exception changes fail; bootstrap empty policy is allowed', () => {
  const fixture = makeFixture();
  try {
    fixture.writeBase([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }]);
    fixture.writeHead([{ ruleId: 'js/test', score: 8.0, fingerprint: 'fp-1' }]);
    writePolicy(fixture.policyHead, { baseline: makeBaseline({ generatedAt: '2026-12-19T00:00:00Z' }) });
    const baselineDiff = fixture.run();
    assert.equal(baselineDiff.result.status, 1);
    assert.match(String(baselineDiff.result.stderr), /Unauthorized baseline change/u);

    writePolicy(fixture.policyBase);
    writePolicy(fixture.policyHead);
    writeException(fixture.policyHead, [validException()]);
    const exceptionDiff = fixture.run();
    assert.equal(exceptionDiff.result.status, 1);
    assert.match(String(exceptionDiff.result.stderr), /Unauthorized exception change/u);

    writePolicy(fixture.policyHead);
    const bootstrapBase = path.join(fixture.root, 'bootstrap-base');
    fs.mkdirSync(bootstrapBase);
    const bootstrap = fixture.run({ policyBase: bootstrapBase });
    assert.equal(bootstrap.result.status, 0, bootstrap.result.stderr || bootstrap.result.stdout);
    assert.equal(bootstrap.report.baseline.bootstrapPolicyInitialization, true);

    writeException(fixture.policyHead, [validException()]);
    const badBootstrap = fixture.run({ policyBase: bootstrapBase });
    assert.equal(badBootstrap.result.status, 1);
    assert.match(String(badBootstrap.result.stderr), /Bootstrap PR may create an empty exceptions file/u);
  } finally {
    fixture.cleanup();
  }
});

test('main alert API pagination follows links and fails on incomplete pagination', async () => {
  const pageLink = '<https://api.github.com/repos/owner/repo/code-scanning/alerts?page=2>; rel="next"';
  const fetchImpl = async (url) => {
    if (url.includes('page=2') || url.includes('?page=2')) {
      return { ok: true, status: 200, headers: new Headers({ link: '' }), json: async () => [] };
    }
    return { ok: true, status: 200, headers: new Headers({ link: pageLink }), json: async () => [] };
  };
  const result = await fetchAllOpenAlerts({ repo: 'owner/repo', token: 'test-token', fetchImpl, retryDelaysMs: [] });
  assert.equal(result.pages, 2);
  assert.equal(result.alerts.length, 0);

  const fullPage = Array.from({ length: 100 }, (_, index) => ({ number: index + 1, rule: { id: 'r', security_severity_level: 'medium' } }));
  await assert.rejects(
    () => fetchAllOpenAlerts({
      repo: 'owner/repo',
      token: 'test-token',
      fetchImpl: async () => ({ ok: true, status: 200, headers: new Headers({ link: '' }), json: async () => fullPage }),
      retryDelaysMs: [],
    }),
    /pagination incomplete/u,
  );
});

test('main alert API fails closed on 403, 429 exhaustion, 5xx exhaustion, unknown severity and open High', async () => {
  let calls = 0;
  await assert.rejects(
    () => fetchAllOpenAlerts({
      repo: 'owner/repo',
      token: 'test-token',
      fetchImpl: async () => { calls += 1; return { ok: false, status: 403, headers: new Headers(), json: async () => ({}) }; },
      retryDelaysMs: [0, 0],
      sleepImpl: async () => {},
    }),
    /HTTP 403/u,
  );
  assert.equal(calls, 1);

  calls = 0;
  await assert.rejects(
    () => fetchAllOpenAlerts({
      repo: 'owner/repo',
      token: 'test-token',
      fetchImpl: async () => { calls += 1; return { ok: false, status: 429, headers: new Headers(), json: async () => ({}) }; },
      retryDelaysMs: [0, 0],
      sleepImpl: async () => {},
    }),
    /HTTP 429|request failed/u,
  );
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    () => fetchAllOpenAlerts({
      repo: 'owner/repo',
      token: 'test-token',
      fetchImpl: async () => { calls += 1; return { ok: false, status: 503, headers: new Headers(), json: async () => ({}) }; },
      retryDelaysMs: [0, 0],
      sleepImpl: async () => {},
    }),
    /HTTP 503|request failed/u,
  );
  assert.equal(calls, 3);

  const policyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pantheon-codeql-main-'));
  try {
    writePolicy(policyRoot);
    for (const [alert, expected] of [
      [{ number: 1, rule: { id: 'js/test', security_severity_level: 'high' } }, 'outcome'],
      [{ number: 2, rule: { id: 'js/test' } }, 'missing or unsupported security severity'],
    ]) {
      if (expected === 'outcome') {
        const report = await checkMainOpenAlerts({
          repo: 'owner/repo',
          policyBase: policyRoot,
          token: 'test-token',
          fetchImpl: async () => ({ ok: true, status: 200, headers: new Headers({ link: '' }), json: async () => [alert] }),
          retryDelaysMs: [],
          now: new Date(NOW),
        });
        assert.equal(report.outcome, 'FAIL');
        assert.equal(report.counts.openHigh, 1);
      } else {
        await assert.rejects(
          () => checkMainOpenAlerts({
            repo: 'owner/repo',
            policyBase: policyRoot,
            token: 'test-token',
            fetchImpl: async () => ({ ok: true, status: 200, headers: new Headers({ link: '' }), json: async () => [alert] }),
            retryDelaysMs: [],
            now: new Date(NOW),
          }),
          new RegExp(expected, 'u'),
        );
      }
    }
  } finally {
    fs.rmSync(policyRoot, { recursive: true, force: true });
  }
});
