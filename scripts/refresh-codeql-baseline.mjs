#!/usr/bin/env node

/**
 * Approved CodeQL baseline metadata refresh helper.
 *
 * This script is only invoked by the protected codeql-baseline-refresh workflow.
 * It never absorbs open High/Critical findings: the main gate runs before this
 * script and must pass, and the latest main analysis must succeed for the same
 * commit that is being recorded.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  BASELINE_RELATIVE_PATH,
  EXCEPTIONS_RELATIVE_PATH,
  GateError,
  parseBaselineFile,
  parseExceptionsFile,
} from './check-codeql-pr-delta.mjs';

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) throw new GateError(`Unexpected argument: ${token}`, 'usage');
    const key = token.slice(2);
    if (key === 'help') {
      args.help = true;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) throw new GateError(`Missing value for --${key}`, 'usage');
    args[key] = value;
    index += 1;
  }
  return args;
}

function readJson(filePath, label) {
  if (!filePath) throw new GateError(`${label} path is missing`, 'input');
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') throw new GateError(`${label} is missing: ${filePath}`, 'input');
    throw new GateError(`${label} is not readable: ${filePath}`, 'input');
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new GateError(`${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, 'schema');
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node scripts/refresh-codeql-baseline.mjs --policy-root <dir> --base-commit <sha> --approved-by <login> --reason <text> --issue-url <url> --main-report <json> --analysis-json <json> [--now <iso>]');
    return;
  }
  for (const field of ['policy-root', 'base-commit', 'approved-by', 'reason', 'issue-url', 'main-report', 'analysis-json']) {
    if (!args[field]) throw new GateError(`Missing required argument --${field}`, 'usage');
  }
  if (!/^[0-9a-f]{40}$/u.test(args['base-commit'])) throw new GateError('--base-commit must be a 40-character lowercase SHA', 'input');
  if (!/^https:\/\//u.test(args['issue-url'])) throw new GateError('--issue-url must be https URL', 'input');
  if (args['approved-by'].includes('*')) throw new GateError('--approved-by cannot contain wildcard', 'policy');
  const now = args.now ? new Date(args.now) : new Date();
  if (Number.isNaN(now.getTime())) throw new GateError('--now must be a valid timestamp', 'input');

  const policyRoot = args['policy-root'];
  const baselinePath = path.join(policyRoot, BASELINE_RELATIVE_PATH);
  const exceptionsPath = path.join(policyRoot, EXCEPTIONS_RELATIVE_PATH);
  const baseline = parseBaselineFile(baselinePath, 'baseline');
  parseExceptionsFile(exceptionsPath, now, 'exceptions');

  const mainReport = readJson(args['main-report'], 'main-report');
  if (mainReport.mode !== 'main' || mainReport.outcome !== 'PASS') {
    throw new GateError('main CodeQL gate must pass before refreshing baseline metadata', 'policy');
  }
  if (!mainReport.counts || mainReport.counts.openCritical !== 0 || mainReport.counts.openHigh !== 0) {
    throw new GateError('baseline refresh cannot absorb open Critical/High CodeQL alerts', 'policy');
  }
  const analysis = readJson(args['analysis-json'], 'analysis-json');
  if (!analysis || typeof analysis !== 'object' || analysis.error) {
    throw new GateError('latest main CodeQL analysis must be successful', 'policy');
  }
  if (analysis.commit_sha !== args['base-commit']) {
    throw new GateError(`latest main CodeQL analysis commit ${analysis.commit_sha ?? '<missing>'} does not match main commit`, 'policy');
  }
  if (analysis.category !== baseline.document.sarifCategory) {
    throw new GateError(`latest main CodeQL analysis category ${analysis.category ?? '<missing>'} does not match baseline category`, 'policy');
  }
  if (analysis.ref !== undefined && analysis.ref !== 'refs/heads/main') {
    throw new GateError(`latest main CodeQL analysis ref ${analysis.ref ?? '<missing>'} is not refs/heads/main`, 'policy');
  }
  if (!Number.isInteger(analysis.results_count) || analysis.results_count < 0 || !Number.isInteger(analysis.rules_count) || analysis.rules_count < 0) {
    throw new GateError('latest main CodeQL analysis counts are invalid', 'schema');
  }

  const updated = {
    ...baseline.document,
    generatedAt: now.toISOString(),
    branch: baseline.document.branch || 'main',
    baseCommit: args['base-commit'],
    rulesCount: analysis.rules_count,
    resultsCount: analysis.results_count,
    openAlerts: mainReport.counts.openTotal,
    approvedBy: args['approved-by'],
    approvalReason: args.reason,
    approvalIssue: args['issue-url'],
  };
  fs.writeFileSync(baselinePath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  console.log(`CodeQL baseline metadata refreshed for ${args['base-commit']} (open alerts=${mainReport.counts.openTotal}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`CodeQL baseline refresh failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
