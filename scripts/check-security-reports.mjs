#!/usr/bin/env node

/**
 * Strict dependency-security report gate.
 *
 * Validates the JSON reports produced by the dependency-vulnerabilities job
 * instead of trusting only scanner step outcomes or a fragile inline jq filter.
 *
 * Rules:
 * - Missing, empty, malformed or structurally invalid reports fail closed.
 * - govulncheck findings fail even when the tool exited 0 with `-json`.
 * - npm audit reports fail on high/critical vulnerabilities and invalid metadata.
 * - OSV findings are allowed only when each advisory id has an explicit
 *   `experimental_analysis[id].called === false` proof. Findings without call
 *   analysis (for example npm packages) fail closed.
 * - Tool step outcomes must be present; an OSV failure is accepted only when a
 *   valid report contains findings and every finding is explicitly unreachable.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const REPORT_FILES = {
  govulncheck: 'govulncheck.json',
  npmAuditRoot: 'npm-audit-root.json',
  npmAuditFrontend: 'npm-audit-frontend.json',
  osvScanner: 'osv-scanner.json',
};

const RESULT_ENV = {
  govulncheck: 'GOVULNCHECK_RESULT',
  npmAuditRoot: 'NPM_AUDIT_ROOT_RESULT',
  npmAuditFrontend: 'NPM_AUDIT_FRONTEND_RESULT',
  osvScanner: 'OSV_SCANNER_RESULT',
};

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function readReportText(reportsDir, fileName) {
  const reportPath = path.join(reportsDir, fileName);
  if (!fs.existsSync(reportPath)) {
    throw new Error(`report file is missing: ${fileName}`);
  }
  const text = fs.readFileSync(reportPath, 'utf8');
  if (!text.trim()) {
    throw new Error(`report file is empty: ${fileName}`);
  }
  return text;
}

function readSingleJsonReport(reportsDir, fileName) {
  const text = readReportText(reportsDir, fileName);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`invalid JSON in ${fileName}: ${errorMessage(error)}`);
  }
}

/**
 * Splits a stream of concatenated top-level JSON objects (govulncheck -json
 * output) without relying on line-oriented or regex parsing.
 */
export function parseJsonObjectStream(text, fileName = 'govulncheck.json') {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error(`${fileName} is empty`);
  }
  const values = [];
  let index = 0;
  while (index < text.length) {
    while (index < text.length && /\s/u.test(text[index])) {
      index += 1;
    }
    if (index >= text.length) break;
    const first = text[index];
    if (first !== '{' && first !== '[') {
      throw new Error(`${fileName} contains a non-object JSON value at offset ${index}`);
    }
    const start = index;
    const stack = [];
    let inString = false;
    let escaped = false;
    for (; index < text.length; index += 1) {
      const char = text[index];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (char === '\\') {
          escaped = true;
        } else if (char === '"') {
          inString = false;
        }
        continue;
      }
      if (char === '"') {
        inString = true;
      } else if (char === '{' || char === '[') {
        stack.push(char);
      } else if (char === '}' || char === ']') {
        const expected = char === '}' ? '{' : '[';
        if (stack.length === 0 || stack[stack.length - 1] !== expected) {
          throw new Error(`${fileName} has mismatched JSON delimiters at offset ${index}`);
        }
        stack.pop();
        if (stack.length === 0) {
          index += 1;
          break;
        }
      }
    }
    if (inString || stack.length !== 0) {
      throw new Error(`${fileName} contains a truncated JSON object starting at offset ${start}`);
    }
    const raw = text.slice(start, index);
    try {
      values.push(JSON.parse(raw));
    } catch (error) {
      throw new Error(`${fileName} contains invalid JSON object at offset ${start}: ${errorMessage(error)}`);
    }
  }
  return values;
}

export function evaluateGovulncheckReport({ text, outcome }) {
  if (outcome !== 'success') {
    return {
      ok: false,
      failures: [`govulncheck: tool step outcome is '${outcome || 'missing'}' (expected success)`],
      summary: `govulncheck outcome=${outcome || 'missing'} report=not-evaluated`,
    };
  }
  let objects;
  try {
    objects = parseJsonObjectStream(text, REPORT_FILES.govulncheck);
  } catch (error) {
    return {
      ok: false,
      failures: [`govulncheck: ${errorMessage(error)}`],
      summary: `govulncheck report=parse-failed`,
    };
  }
  const knownKeys = new Set(['config', 'SBOM', 'progress', 'osv', 'finding']);
  let hasConfig = false;
  let hasSbom = false;
  const findingIds = [];
  for (const [objectIndex, entry] of objects.entries()) {
    if (!isRecord(entry)) {
      return {
        ok: false,
        failures: [`govulncheck: JSON stream entry ${objectIndex} is not an object`],
        summary: `govulncheck report=schema-failed`,
      };
    }
    const keys = Object.keys(entry);
    if (!keys.some((key) => knownKeys.has(key))) {
      return {
        ok: false,
        failures: [`govulncheck: JSON stream entry ${objectIndex} has no recognized govulncheck key`],
        summary: `govulncheck report=schema-failed`,
      };
    }
    if (Object.hasOwn(entry, 'config')) hasConfig = true;
    if (Object.hasOwn(entry, 'SBOM')) hasSbom = true;
    if (Object.hasOwn(entry, 'finding')) {
      if (!isRecord(entry.finding)) {
        return {
          ok: false,
          failures: [`govulncheck: JSON stream entry ${objectIndex} has a non-object finding`],
          summary: `govulncheck report=schema-failed`,
        };
      }
      const id = typeof entry.finding.osv === 'string' && entry.finding.osv.trim() ? entry.finding.osv.trim() : '<unknown>';
      findingIds.push(id);
    }
  }
  if (!hasConfig || !hasSbom) {
    return {
      ok: false,
      failures: [`govulncheck: report is missing required config/SBOM metadata`],
      summary: `govulncheck report=schema-failed`,
    };
  }
  if (findingIds.length > 0) {
    const uniqueIds = [...new Set(findingIds)].sort().join(',');
    return {
      ok: false,
      failures: [`govulncheck: ${findingIds.length} finding(s) present (${uniqueIds})`],
      summary: `govulncheck findings=${findingIds.length} outcome=${outcome}`,
    };
  }
  return {
    ok: true,
    failures: [],
    summary: `govulncheck findings=0 outcome=${outcome}`,
  };
}

export function evaluateNpmAuditReport({ label, text, outcome }) {
  const failures = [];
  if (outcome !== 'success') {
    failures.push(`${label}: tool step outcome is '${outcome || 'missing'}' (expected success)`);
  }
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      failures: [...failures, `${label}: invalid JSON report: ${errorMessage(error)}`],
      summary: `${label} report=parse-failed outcome=${outcome || 'missing'}`,
    };
  }
  if (!isRecord(report) || !isRecord(report.vulnerabilities) || !isRecord(report.metadata?.vulnerabilities)) {
    return {
      ok: false,
      failures: [...failures, `${label}: report is missing vulnerabilities/metadata.vulnerabilities objects`],
      summary: `${label} report=schema-failed outcome=${outcome || 'missing'}`,
    };
  }
  const metadata = report.metadata.vulnerabilities;
  const severityKeys = ['info', 'low', 'moderate', 'high', 'critical', 'total'];
  for (const key of severityKeys) {
    if (!Number.isInteger(metadata[key]) || metadata[key] < 0) {
      return {
        ok: false,
        failures: [...failures, `${label}: metadata.vulnerabilities.${key} must be a non-negative integer`],
        summary: `${label} report=schema-failed outcome=${outcome || 'missing'}`,
      };
    }
  }
  const computedTotal = severityKeys
    .filter((key) => key !== 'total')
    .reduce((sum, key) => sum + metadata[key], 0);
  if (computedTotal !== metadata.total) {
    return {
      ok: false,
      failures: [
        ...failures,
        `${label}: metadata.vulnerabilities.total=${metadata.total} does not match severity sum=${computedTotal}`,
      ],
      summary: `${label} report=schema-failed outcome=${outcome || 'missing'}`,
    };
  }
  if (metadata.high > 0 || metadata.critical > 0) {
    failures.push(`${label}: high=${metadata.high} critical=${metadata.critical} vulnerabilities present`);
  }
  return {
    ok: failures.length === 0,
    failures,
    summary: `${label} high=${metadata.high} critical=${metadata.critical} moderate=${metadata.moderate} outcome=${outcome || 'missing'}`,
  };
}

export function evaluateOsvReport({ text, outcome }) {
  const failures = [];
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      failures: [`osv-scanner: invalid JSON report: ${errorMessage(error)}`],
      summary: `osv-scanner report=parse-failed outcome=${outcome || 'missing'}`,
    };
  }
  if (!isRecord(report) || !Array.isArray(report.results)) {
    return {
      ok: false,
      failures: [`osv-scanner: report must be an object with a results array`],
      summary: `osv-scanner report=schema-failed outcome=${outcome || 'missing'}`,
    };
  }
  if (Object.hasOwn(report, 'experimental_config') && !isRecord(report.experimental_config)) {
    return {
      ok: false,
      failures: [`osv-scanner: experimental_config must be an object when present`],
      summary: `osv-scanner report=schema-failed outcome=${outcome || 'missing'}`,
    };
  }

  let totalFindings = 0;
  let allowedUnreachable = 0;
  const blocked = [];
  for (const [resultIndex, result] of report.results.entries()) {
    if (!isRecord(result)) {
      failures.push(`osv-scanner: results[${resultIndex}] must be an object`);
      continue;
    }
    const sourcePath = typeof result.source?.path === 'string' ? result.source.path : `<result ${resultIndex}>`;
    if (result.packages !== undefined && !Array.isArray(result.packages)) {
      failures.push(`osv-scanner: ${sourcePath}: packages must be an array`);
      continue;
    }
    const packages = result.packages ?? [];
    for (const [packageIndex, pkg] of packages.entries()) {
      if (!isRecord(pkg) || !isRecord(pkg.package)) {
        failures.push(`osv-scanner: ${sourcePath}: packages[${packageIndex}] is missing package metadata`);
        continue;
      }
      const packageName = typeof pkg.package.name === 'string' ? pkg.package.name : `<unknown package>`;
      const packageVersion = typeof pkg.package.version === 'string' ? pkg.package.version : '<unknown version>';
      if (pkg.groups !== undefined && !Array.isArray(pkg.groups)) {
        failures.push(`osv-scanner: ${packageName}@${packageVersion}: groups must be an array`);
        continue;
      }
      const groups = pkg.groups ?? [];
      if (Array.isArray(pkg.vulnerabilities) && pkg.vulnerabilities.length > 0 && groups.length === 0) {
        failures.push(`osv-scanner: ${packageName}@${packageVersion}: vulnerabilities exist without groups`);
        continue;
      }
      for (const [groupIndex, group] of groups.entries()) {
        if (!isRecord(group) || !Array.isArray(group.ids) || group.ids.length === 0) {
          failures.push(`osv-scanner: ${packageName}@${packageVersion}: groups[${groupIndex}] is missing advisory ids`);
          continue;
        }
        const ids = group.ids.map((id) => (typeof id === 'string' ? id.trim() : ''));
        if (ids.some((id) => !id)) {
          failures.push(`osv-scanner: ${packageName}@${packageVersion}: groups[${groupIndex}] has an empty advisory id`);
          continue;
        }
        const analysis = group.experimental_analysis;
        if (analysis !== undefined && !isRecord(analysis)) {
          failures.push(`osv-scanner: ${packageName}@${packageVersion}: groups[${groupIndex}] experimental_analysis must be an object`);
          continue;
        }
        for (const id of ids) {
          totalFindings += 1;
          const entry = analysis?.[id];
          if (entry === undefined) {
            blocked.push(`${packageName}@${packageVersion}:${id} (missing call analysis)`);
          } else if (!isRecord(entry) || typeof entry.called !== 'boolean') {
            blocked.push(`${packageName}@${packageVersion}:${id} (invalid called flag)`);
          } else if (entry.called === false) {
            allowedUnreachable += 1;
          } else {
            blocked.push(`${packageName}@${packageVersion}:${id} (called=true)`);
          }
        }
      }
    }
  }

  if (blocked.length > 10) {
    failures.push(
      `osv-scanner: ${blocked.length} blocked finding(s): ${blocked.slice(0, 10).join('; ')}; ... and ${blocked.length - 10} more`,
    );
  } else if (blocked.length > 0) {
    failures.push(`osv-scanner: ${blocked.length} blocked finding(s): ${blocked.join('; ')}`);
  }

  if (outcome !== 'success') {
    if (outcome === 'failure' && totalFindings > 0 && blocked.length === 0) {
      // OSV exits non-zero for findings; explicit called:false proofs allow the
      // existing unreachable-import policy without treating tool errors as clean.
    } else {
      failures.push(
        `osv-scanner: tool step outcome is '${outcome || 'missing'}' with no fully all-unreachable findings report`,
      );
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    summary: `osv-scanner findings=${totalFindings} blocked=${blocked.length} allowed_unreachable=${allowedUnreachable} outcome=${outcome || 'missing'}`,
  };
}

export function evaluateReports({ reportsDir, env = process.env }) {
  const failures = [];
  const summaries = [];
  const reportTexts = {};
  for (const [key, fileName] of Object.entries(REPORT_FILES)) {
    try {
      reportTexts[key] = readReportText(reportsDir, fileName);
    } catch (error) {
      failures.push(`${key}: ${errorMessage(error)}`);
      reportTexts[key] = null;
    }
  }

  const addResult = (result) => {
    summaries.push(result.summary);
    failures.push(...result.failures);
  };

  if (reportTexts.govulncheck !== null) {
    addResult(evaluateGovulncheckReport({ text: reportTexts.govulncheck, outcome: env[RESULT_ENV.govulncheck] }));
  } else {
    summaries.push(`govulncheck report=missing outcome=${env[RESULT_ENV.govulncheck] || 'missing'}`);
  }
  if (reportTexts.npmAuditRoot !== null) {
    addResult(
      evaluateNpmAuditReport({
        label: 'npm-audit-root',
        text: reportTexts.npmAuditRoot,
        outcome: env[RESULT_ENV.npmAuditRoot],
      }),
    );
  } else {
    summaries.push(`npm-audit-root report=missing outcome=${env[RESULT_ENV.npmAuditRoot] || 'missing'}`);
  }
  if (reportTexts.npmAuditFrontend !== null) {
    addResult(
      evaluateNpmAuditReport({
        label: 'npm-audit-frontend',
        text: reportTexts.npmAuditFrontend,
        outcome: env[RESULT_ENV.npmAuditFrontend],
      }),
    );
  } else {
    summaries.push(`npm-audit-frontend report=missing outcome=${env[RESULT_ENV.npmAuditFrontend] || 'missing'}`);
  }
  if (reportTexts.osvScanner !== null) {
    const osvText = reportTexts.osvScanner;
    // Re-read is unnecessary; evaluate from the already parsed JSON string.
    addResult(evaluateOsvReport({ text: osvText, outcome: env[RESULT_ENV.osvScanner] }));
  } else {
    summaries.push(`osv-scanner report=missing outcome=${env[RESULT_ENV.osvScanner] || 'missing'}`);
  }

  return {
    ok: failures.length === 0,
    failures,
    summaries,
  };
}

function parseArgs(argv) {
  let reportsDir = 'security-reports';
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--reports-dir') {
      const value = argv[index + 1];
      if (!value) throw new Error('--reports-dir requires a directory value');
      reportsDir = value;
      index += 1;
    } else if (arg === '--help' || arg === '-h') {
      return { help: true, reportsDir };
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return { help: false, reportsDir };
}

function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`[security-gates] ${errorMessage(error)}\n`);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    process.stdout.write('Usage: node scripts/check-security-reports.mjs [--reports-dir security-reports]\n');
    return;
  }
  const reportsDir = path.resolve(process.cwd(), options.reportsDir);
  const result = evaluateReports({ reportsDir, env: process.env });
  for (const summary of result.summaries) {
    process.stdout.write(`[security-gates] ${summary}\n`);
  }
  if (!result.ok) {
    for (const failure of result.failures) {
      process.stderr.write(`[security-gates] FAIL ${failure}\n`);
    }
    process.exitCode = 1;
  } else {
    process.stdout.write('[security-gates] PASS dependency security reports\n');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
