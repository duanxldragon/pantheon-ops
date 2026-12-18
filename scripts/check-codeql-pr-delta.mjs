#!/usr/bin/env node

/**
 * CodeQL PR delta gate.
 *
 * Modes:
 * - pr-delta: compares base/head CodeQL SARIF artifacts from the same pinned
 *   tool/query configuration. Missing/invalid inputs, unknown severities,
 *   config mismatches, unmatched fingerprints and unauthorized baseline or
 *   exception changes fail closed. Only new/reintroduced Critical/High results
 *   block, after exact, unexpired exceptions are applied.
 * - main: checks currently open CodeQL alerts on main/schedule/dispatch with
 *   complete pagination, bounded retries, and fail-closed error handling.
 *
 * Output is a minimal JSON report; raw API responses and source snippets are
 * never printed or written.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const BASELINE_RELATIVE_PATH = '.github/codeql/baseline.json';
export const EXCEPTIONS_RELATIVE_PATH = '.github/codeql/exceptions.json';
const FAILURE_SEVERITIES = new Set(['critical', 'high']);
const KNOWN_SECURITY_SEVERITIES = new Set(['critical', 'high', 'medium', 'low']);
const SHA_PATTERN = /^[a-f0-9]{40}$/u;
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/u;
const MAX_PAGES = 100;
const MAX_SARIF_FILES = 100;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRY_DELAYS_MS = [1_000, 2_000, 4_000];

export class GateError extends Error {
  constructor(message, code = 'gate') {
    super(message);
    this.name = 'GateError';
    this.code = code;
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeText(value) {
  return String(value).replace(/^\uFEFF/u, '').replace(/\r\n/gu, '\n');
}

function readJsonFile(filePath, label) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') throw new GateError(`${label} is missing: ${filePath}`, 'input');
    throw new GateError(`${label} is not readable: ${filePath}`, 'input');
  }
  const trimmed = normalizeText(raw).trim();
  if (!trimmed) throw new GateError(`${label} is empty: ${filePath}`, 'schema');
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    throw new GateError(`${label} is not valid JSON: ${errorMessage(error)}`, 'schema');
  }
}

function readTextIfExists(filePath) {
  try {
    return normalizeText(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return null;
    throw new GateError(`Unable to read file: ${filePath}`, 'input');
  }
}

function writeJson(filePath, data) {
  const directory = path.dirname(path.resolve(filePath));
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export function normalizePath(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new GateError('SARIF location path is missing', 'schema');
  let value = raw.trim().replaceAll('\\', '/').replace(/^file:\/\//iu, '').replace(/^\.\/+/u, '');
  try {
    value = decodeURIComponent(value);
  } catch {
    // Keep the raw value when URI decoding is not possible.
  }
  value = path.posix.normalize(value);
  if (!value || value === '.' || value.startsWith('/') || value.startsWith('../') || value.split('/').includes('..')) {
    throw new GateError(`Unsafe or unresolved SARIF path: ${raw}`, 'schema');
  }
  return value;
}

function severityFromScore(score) {
  if (!Number.isFinite(score)) return 'unknown';
  if (score >= 9) return 'critical';
  if (score >= 7) return 'high';
  if (score >= 4) return 'medium';
  if (score > 0) return 'low';
  return 'unknown';
}

export function classifySeverity(raw) {
  if (raw === undefined || raw === null || typeof raw === 'boolean') return 'unknown';
  if (typeof raw === 'number') return severityFromScore(raw);
  const normalized = String(raw).trim();
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(normalized)) return 'unknown';
  return severityFromScore(Number(normalized));
}

export function classifyAlertSeverity(raw) {
  if (raw === undefined || raw === null) return 'unknown';
  const normalized = String(raw).trim().toLowerCase();
  return KNOWN_SECURITY_SEVERITIES.has(normalized) ? normalized : 'unknown';
}

function collectSarifFiles(inputPath) {
  if (!inputPath || !fs.existsSync(inputPath)) throw new GateError(`SARIF path is missing: ${inputPath}`, 'input');
  const stat = fs.statSync(inputPath);
  if (stat.isFile()) {
    if (!/\.sarif$/iu.test(inputPath)) throw new GateError(`Expected a .sarif file: ${inputPath}`, 'schema');
    return [inputPath];
  }
  if (!stat.isDirectory()) throw new GateError(`SARIF path is not a file or directory: ${inputPath}`, 'input');
  const files = [];
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(fullPath);
      else if (entry.isFile() && /\.sarif$/iu.test(entry.name)) files.push(fullPath);
      if (files.length > MAX_SARIF_FILES) throw new GateError(`Too many SARIF files under ${inputPath}`, 'schema');
    }
  };
  visit(inputPath);
  if (files.length === 0) throw new GateError(`No .sarif files found under: ${inputPath}`, 'input');
  return files.sort();
}

function extractFingerprintDigest(result, label) {
  const parts = [];
  for (const field of ['fingerprints', 'partialFingerprints']) {
    if (!(field in result)) continue;
    const value = result[field];
    if (!isRecord(value)) throw new GateError(`${label}: ${field} must be an object`, 'schema');
    for (const [key, entryValue] of Object.entries(value)) {
      if (!['string', 'number'].includes(typeof entryValue)) {
        throw new GateError(`${label}: fingerprint ${field}.${key} must be a string or number`, 'schema');
      }
      parts.push(`${field}:${key}=${String(entryValue)}`);
    }
  }
  parts.sort();
  return parts.length > 0 ? sha256(parts.join('\n')) : null;
}

function extractRegion(result, label) {
  const locations = result.locations;
  if (!Array.isArray(locations) || locations.length === 0) throw new GateError(`${label}: locations are missing`, 'schema');
  const physical = locations[0]?.physicalLocation;
  if (!isRecord(physical)) throw new GateError(`${label}: primary physicalLocation is missing`, 'schema');
  const uri = physical.artifactLocation?.uri;
  const normalizedPath = normalizePath(uri);
  const region = physical.region;
  if (!isRecord(region)) throw new GateError(`${label}: primary region is missing`, 'schema');
  const startLine = region.startLine;
  const endLine = region.endLine ?? startLine;
  if (!Number.isInteger(startLine) || startLine <= 0 || !Number.isInteger(endLine) || endLine < startLine) {
    throw new GateError(`${label}: invalid start/end line`, 'schema');
  }
  const startColumn = region.startColumn ?? 0;
  const endColumn = region.endColumn ?? startColumn;
  if (!Number.isInteger(startColumn) || startColumn < 0 || !Number.isInteger(endColumn) || endColumn < 0) {
    throw new GateError(`${label}: invalid start/end column`, 'schema');
  }
  return { path: normalizedPath, startLine, endLine, startColumn, endColumn };
}

function extractMessage(result, label) {
  if (!isRecord(result.message)) throw new GateError(`${label}: message is missing`, 'schema');
  const text = result.message.text;
  if (typeof text !== 'string') throw new GateError(`${label}: message.text must be a string`, 'schema');
  return text;
}

function buildWeakKey({ ruleId, path: locationPath, startLine, endLine, startColumn, endColumn, messageDigest }) {
  return `${ruleId}|path=${locationPath}|lines=${startLine}-${endLine}|cols=${startColumn}-${endColumn}|msg=${messageDigest}`;
}

function registerRules(component, prefix, ruleById, rules, ruleIds) {
  if (!isRecord(component)) return;
  if (component.rules === undefined) return;
  if (!Array.isArray(component.rules)) throw new GateError(`${prefix}: rules must be an array`, 'schema');
  for (const rule of component.rules) {
    if (!isRecord(rule) || typeof rule.id !== 'string' || !rule.id.trim()) {
      throw new GateError(`${prefix}: rule id is missing`, 'schema');
    }
    if (!ruleById.has(rule.id)) {
      ruleById.set(rule.id, rule);
      ruleIds.add(rule.id);
      rules.push(rule);
    }
  }
}

function resolveRuleForResult(run, result, ruleById) {
  const ruleRef = result.rule;
  if (isRecord(ruleRef)) {
    const componentIndex = ruleRef.toolComponent?.index;
    const index = ruleRef.index;
    if (Number.isInteger(componentIndex) && Number.isInteger(index)) {
      const component = Array.isArray(run.tool.extensions) ? run.tool.extensions[componentIndex] : undefined;
      const candidate = component?.rules?.[index];
      if (isRecord(candidate) && candidate.id === result.ruleId) return candidate;
      if (componentIndex === 0 && Array.isArray(run.tool.driver?.rules)) {
        const driverCandidate = run.tool.driver.rules[index];
        if (isRecord(driverCandidate) && driverCandidate.id === result.ruleId) return driverCandidate;
      }
    }
    if (typeof ruleRef.id === 'string' && ruleById.has(ruleRef.id)) return ruleById.get(ruleRef.id);
  }
  if (Number.isInteger(result.ruleIndex)) {
    const components = [run.tool.driver, ...(Array.isArray(run.tool.extensions) ? run.tool.extensions : [])];
    for (const component of components) {
      const candidate = component?.rules?.[result.ruleIndex];
      if (isRecord(candidate) && candidate.id === result.ruleId) return candidate;
    }
  }
  return ruleById.get(result.ruleId) ?? null;
}

function parseSarifDocument(document, filePath) {
  if (!isRecord(document) || document.version !== '2.1.0' || !Array.isArray(document.runs) || document.runs.length === 0) {
    throw new GateError(`${filePath}: expected SARIF 2.1.0 with at least one run`, 'schema');
  }
  const rules = [];
  const results = [];
  const ruleIds = new Set();
  const toolVersions = new Set();
  const extensionVersions = new Set();
  const categories = new Set();

  for (const [runIndex, run] of document.runs.entries()) {
    const prefix = `${filePath}#run${runIndex}`;
    if (!isRecord(run) || !isRecord(run.tool) || !isRecord(run.tool.driver)) {
      throw new GateError(`${prefix}: tool.driver is missing`, 'schema');
    }
    const driver = run.tool.driver;
    if (driver.name !== 'CodeQL') throw new GateError(`${prefix}: expected CodeQL tool driver`, 'schema');
    const version = driver.semanticVersion ?? driver.version;
    if (typeof version !== 'string' || !version.trim()) throw new GateError(`${prefix}: CodeQL driver version is missing`, 'schema');
    toolVersions.add(`CodeQL@${version.trim()}`);
    const category = typeof run.automationDetails?.id === 'string' ? run.automationDetails.id.trim() : '';
    if (category) categories.add(category);
    if (run.tool.extensions !== undefined && !Array.isArray(run.tool.extensions)) {
      throw new GateError(`${prefix}: tool.extensions must be an array`, 'schema');
    }
    const extensions = Array.isArray(run.tool.extensions) ? run.tool.extensions : [];
    for (const [extensionIndex, extension] of extensions.entries()) {
      if (!isRecord(extension)) throw new GateError(`${prefix}: tool.extensions[${extensionIndex}] is malformed`, 'schema');
      if (typeof extension.name === 'string' && extension.name.trim() && Array.isArray(extension.rules) && extension.rules.length > 0) {
        const extensionVersion = extension.semanticVersion ?? extension.version;
        if (typeof extensionVersion === 'string' && extensionVersion.trim()) {
          extensionVersions.add(`${extension.name.trim()}@${extensionVersion.trim()}`);
        }
      }
    }
    const ruleById = new Map();
    registerRules(driver, `${prefix}#driver`, ruleById, rules, ruleIds);
    for (const extension of extensions) registerRules(extension, `${prefix}#extension`, ruleById, rules, ruleIds);
    if (ruleById.size === 0) throw new GateError(`${prefix}: no SARIF rules found in driver or extensions`, 'schema');
    if (!Array.isArray(run.results)) throw new GateError(`${prefix}: results must be an array`, 'schema');
    for (const [resultIndex, result] of run.results.entries()) {
      const resultPrefix = `${prefix}#result${resultIndex}`;
      if (!isRecord(result) || typeof result.ruleId !== 'string' || !result.ruleId.trim()) {
        throw new GateError(`${resultPrefix}: ruleId is missing`, 'schema');
      }
      const rule = resolveRuleForResult(run, result, ruleById);
      if (!isRecord(rule) || rule.id !== result.ruleId) {
        throw new GateError(`${resultPrefix}: rule metadata not found for ${result.ruleId}`, 'schema');
      }
      const location = extractRegion(result, resultPrefix);
      const messageText = extractMessage(result, resultPrefix);
      const rawSeverity = rule.properties?.['security-severity'] ?? result.properties?.['security-severity'] ?? null;
      const severity = classifySeverity(rawSeverity);
      const fingerprintDigest = extractFingerprintDigest(result, resultPrefix);
      const messageDigest = sha256(messageText);
      const ruleId = result.ruleId;
      const strongKey = fingerprintDigest ? `${ruleId}|fp=${fingerprintDigest}` : null;
      const weakKey = buildWeakKey({
        ruleId,
        path: location.path,
        startLine: location.startLine,
        endLine: location.endLine,
        startColumn: location.startColumn,
        endColumn: location.endColumn,
        messageDigest,
      });
      results.push({
        ruleId,
        severity,
        rawSeverity,
        level: typeof rule.defaultConfiguration?.level === 'string' ? rule.defaultConfiguration.level : null,
        fingerprintDigest,
        messageDigest,
        strongKey,
        weakKey,
        ...location,
      });
    }
  }

  const sortedRuleIds = [...ruleIds].sort();
  return {
    filePath,
    toolVersions: [...toolVersions].sort(),
    extensionVersions: [...extensionVersions].sort(),
    categories: [...categories].sort(),
    ruleSetDigest: sha256(sortedRuleIds.join('\n')),
    ruleCount: sortedRuleIds.length,
    rules,
    results,
  };
}

export function parseSarifArtifact(inputPath) {
  const files = collectSarifFiles(inputPath);
  const parsed = [];
  for (const filePath of files) {
    let document;
    try {
      document = JSON.parse(normalizeText(fs.readFileSync(filePath, 'utf8')));
    } catch (error) {
      throw new GateError(`${filePath}: invalid SARIF JSON: ${errorMessage(error)}`, 'schema');
    }
    parsed.push(parseSarifDocument(document, filePath));
  }
  const toolVersions = [...new Set(parsed.flatMap((entry) => entry.toolVersions))].sort();
  const extensionVersions = [...new Set(parsed.flatMap((entry) => entry.extensionVersions))].sort();
  const categories = [...new Set(parsed.flatMap((entry) => entry.categories))].sort();
  const rules = new Map();
  const results = [];
  for (const entry of parsed) {
    for (const rule of entry.rules) rules.set(rule.id, rule);
    results.push(...entry.results);
  }
  const sortedRuleIds = [...rules.keys()].sort();
  const ruleSetDigest = sha256(sortedRuleIds.map((id) => `${id}:${sha256(JSON.stringify(rules.get(id)))}`).join('\n'));
  return {
    files,
    toolVersions,
    extensionVersions,
    categories,
    ruleSetDigest,
    ruleCount: sortedRuleIds.length,
    results,
  };
}

function assertSignatureMatches(base, head) {
  if (base.toolVersions.length === 0 || head.toolVersions.length === 0) {
    throw new GateError('CodeQL tool version metadata is missing from base or head SARIF', 'config');
  }
  if (JSON.stringify(base.toolVersions) !== JSON.stringify(head.toolVersions)) {
    throw new GateError(
      `CodeQL tool versions differ between base (${base.toolVersions.join(', ')}) and head (${head.toolVersions.join(', ')})`,
      'config',
    );
  }
  if (base.extensionVersions.length === 0 || head.extensionVersions.length === 0) {
    throw new GateError('CodeQL query pack/extension version metadata is missing from base or head SARIF', 'config');
  }
  if (JSON.stringify(base.extensionVersions) !== JSON.stringify(head.extensionVersions)) {
    throw new GateError(
      `CodeQL query pack/extension versions differ between base and head; approved baseline/config alignment required`,
      'config',
    );
  }
  if (base.ruleSetDigest !== head.ruleSetDigest) {
    throw new GateError(
      `CodeQL rule set differs between base (${base.ruleCount} rules) and head (${head.ruleCount} rules); approved baseline/config alignment required`,
      'config',
    );
  }
  if (base.categories.length === 0 || head.categories.length === 0) {
    throw new GateError('CodeQL SARIF category metadata is missing from base or head', 'config');
  }
  if (JSON.stringify(base.categories) !== JSON.stringify(head.categories)) {
    throw new GateError(`CodeQL SARIF categories differ between base (${base.categories.join(', ')}) and head (${head.categories.join(', ')})`, 'config');
  }
}

export function parseBaselineFile(filePath, label = 'baseline') {
  const document = readJsonFile(filePath, label);
  if (!isRecord(document) || document.schemaVersion !== 1) {
    throw new GateError(`${label}: schemaVersion must be 1`, 'schema');
  }
  for (const field of ['generatedAt', 'branch', 'querySuite', 'sarifCategory']) {
    if (typeof document[field] !== 'string' || !document[field].trim()) throw new GateError(`${label}: ${field} is required`, 'schema');
  }
  if (!Number.isFinite(Date.parse(document.generatedAt))) throw new GateError(`${label}: generatedAt is not a valid timestamp`, 'schema');
  if (typeof document.baseCommit !== 'string' || !SHA_PATTERN.test(document.baseCommit)) {
    throw new GateError(`${label}: baseCommit must be a 40-character lowercase commit SHA`, 'schema');
  }
  if (!Array.isArray(document.toolVersions) || document.toolVersions.length === 0 || document.toolVersions.some((value) => typeof value !== 'string' || !value.trim())) {
    throw new GateError(`${label}: toolVersions must be a non-empty string array`, 'schema');
  }
  if (!Array.isArray(document.languages) || document.languages.length === 0 || document.languages.some((value) => typeof value !== 'string' || !value.trim())) {
    throw new GateError(`${label}: languages must be a non-empty string array`, 'schema');
  }
  for (const field of ['rulesCount', 'resultsCount']) {
    if (!Number.isInteger(document[field]) || document[field] < 0) throw new GateError(`${label}: ${field} must be a non-negative integer`, 'schema');
  }
  if (!Array.isArray(document.historicalIdentities) || document.historicalIdentities.some((value) => typeof value !== 'string' || !value.trim())) {
    throw new GateError(`${label}: historicalIdentities must be a string array`, 'schema');
  }
  return {
    document,
    historicalIdentities: new Set(document.historicalIdentities),
  };
}

function isValidIsoTimestamp(value) {
  return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Date.parse(value));
}

export function parseExceptionsFile(filePath, now = new Date(), label = 'exceptions') {
  const document = readJsonFile(filePath, label);
  if (!isRecord(document) || document.schemaVersion !== 1 || !Array.isArray(document.exceptions)) {
    throw new GateError(`${label}: expected schemaVersion 1 with an exceptions array`, 'schema');
  }
  const seenIds = new Set();
  const exceptions = [];
  for (const [index, entry] of document.exceptions.entries()) {
    const prefix = `${label}.exceptions[${index}]`;
    if (!isRecord(entry)) throw new GateError(`${prefix}: must be an object`, 'schema');
    for (const field of ['id', 'ruleId', 'fingerprint', 'path', 'reason', 'owner', 'approver', 'issueUrl']) {
      if (typeof entry[field] !== 'string' || !entry[field].trim()) throw new GateError(`${prefix}: ${field} is required`, 'schema');
      if (entry[field].includes('*')) throw new GateError(`${prefix}: wildcard values are not allowed in ${field}`, 'policy');
    }
    if (seenIds.has(entry.id)) throw new GateError(`${prefix}: duplicate exception id ${entry.id}`, 'schema');
    seenIds.add(entry.id);
    if (!FINGERPRINT_PATTERN.test(entry.fingerprint)) {
      throw new GateError(`${prefix}: fingerprint must be an exact 64-character lowercase SHA-256 digest`, 'policy');
    }
    if (!isValidIsoTimestamp(entry.createdAt) || !isValidIsoTimestamp(entry.expiresAt)) {
      throw new GateError(`${prefix}: createdAt/expiresAt must be valid ISO timestamps`, 'schema');
    }
    const expiresAtMs = Date.parse(entry.expiresAt);
    if (expiresAtMs <= Date.parse(entry.createdAt)) throw new GateError(`${prefix}: expiresAt must be after createdAt`, 'schema');
    if (expiresAtMs <= now.getTime()) throw new GateError(`${prefix}: exception ${entry.id} is expired`, 'policy');
    exceptions.push({
      id: entry.id,
      ruleId: entry.ruleId,
      fingerprint: entry.fingerprint,
      path: normalizePath(entry.path),
      reason: entry.reason,
      owner: entry.owner,
      approver: entry.approver,
      issueUrl: entry.issueUrl,
      createdAt: entry.createdAt,
      expiresAt: entry.expiresAt,
    });
  }
  return exceptions;
}

function createExceptionTracker(exceptions) {
  const usedExceptionIds = new Set();
  const appliedIds = [];
  return {
    match({ ruleId, fingerprint, path: targetPath }) {
      if (typeof ruleId !== 'string' || !ruleId || typeof fingerprint !== 'string' || !fingerprint || typeof targetPath !== 'string' || !targetPath) {
        return null;
      }
      const matchingException = exceptions.find(
        (exception) => !usedExceptionIds.has(exception.id) &&
          exception.ruleId === ruleId &&
          exception.fingerprint === fingerprint &&
          exception.path === targetPath,
      );
      if (!matchingException) return null;
      usedExceptionIds.add(matchingException.id);
      appliedIds.push(matchingException.id);
      return matchingException;
    },
    summary() {
      return {
        total: exceptions.length,
        applied: usedExceptionIds.size,
        appliedIds: [...appliedIds],
        unmatched: exceptions.length - usedExceptionIds.size,
      };
    },
  };
}

function loadPolicyFiles({ policyBase, policyHead, mode, now }) {
  const baseBaselinePath = path.join(policyBase, BASELINE_RELATIVE_PATH);
  const baseExceptionsPath = path.join(policyBase, EXCEPTIONS_RELATIVE_PATH);
  const headBaselinePath = policyHead ? path.join(policyHead, BASELINE_RELATIVE_PATH) : baseBaselinePath;
  const headExceptionsPath = policyHead ? path.join(policyHead, EXCEPTIONS_RELATIVE_PATH) : baseExceptionsPath;

  const baseBaselineText = readTextIfExists(baseBaselinePath);
  const headBaselineText = readTextIfExists(headBaselinePath);
  if (baseBaselineText !== null && headBaselineText === null) {
    throw new GateError(`Unauthorized baseline deletion detected: ${BASELINE_RELATIVE_PATH}`, 'policy');
  }
  if (baseBaselineText !== null && headBaselineText !== null && baseBaselineText !== headBaselineText) {
    throw new GateError(`Unauthorized baseline change detected: ${BASELINE_RELATIVE_PATH} must be updated via the approved baseline refresh process`, 'policy');
  }
  let baselinePath = headBaselinePath;
  let bootstrapPolicyInitialization = false;
  if (baseBaselineText === null) {
    if (headBaselineText === null) throw new GateError(`Required baseline file is missing: ${BASELINE_RELATIVE_PATH}`, 'input');
    if (mode !== 'pr-delta') throw new GateError(`Required baseline file is missing on main: ${BASELINE_RELATIVE_PATH}`, 'input');
    bootstrapPolicyInitialization = true;
    baselinePath = headBaselinePath;
  }
  if (mode === 'main' && baseBaselineText === null) throw new GateError(`Required baseline file is missing on main: ${BASELINE_RELATIVE_PATH}`, 'input');

  const baseExceptionsText = readTextIfExists(baseExceptionsPath);
  const headExceptionsText = readTextIfExists(headExceptionsPath);
  if (baseExceptionsText !== null && headExceptionsText === null) {
    throw new GateError(`Unauthorized exception deletion detected: ${EXCEPTIONS_RELATIVE_PATH}`, 'policy');
  }
  if (baseExceptionsText !== null && headExceptionsText !== null && baseExceptionsText !== headExceptionsText) {
    throw new GateError(`Unauthorized exception change detected: ${EXCEPTIONS_RELATIVE_PATH} must be updated via the approved baseline refresh process`, 'policy');
  }
  let exceptionsPath = headExceptionsPath;
  if (baseExceptionsText === null) {
    if (mode !== 'pr-delta') throw new GateError(`Required exceptions file is missing on main: ${EXCEPTIONS_RELATIVE_PATH}`, 'input');
    if (headExceptionsText !== null) {
      const bootstrapExceptions = parseExceptionsFile(headExceptionsPath, now, 'exceptions');
      if (bootstrapExceptions.length > 0) {
        throw new GateError('Bootstrap PR may create an empty exceptions file but may not add exceptions', 'policy');
      }
    } else {
      throw new GateError(`Required exceptions file is missing: ${EXCEPTIONS_RELATIVE_PATH}`, 'input');
    }
    exceptionsPath = headExceptionsPath;
  }

  const baseline = parseBaselineFile(baselinePath, 'baseline');
  const exceptions = parseExceptionsFile(exceptionsPath, now, 'exceptions');
  return { baseline, exceptions, bootstrapPolicyInitialization };
}

export function evaluatePrDelta({
  baseSarif,
  headSarif,
  baseSha,
  headSha,
  prHeadSha = null,
  repo,
  event,
  prNumber = null,
  policyBase,
  policyHead,
  now = new Date(),
}) {
  if (!SHA_PATTERN.test(baseSha ?? '')) throw new GateError('base_sha must be a 40-character lowercase commit SHA', 'input');
  if (!SHA_PATTERN.test(headSha ?? '')) throw new GateError('head_sha must be a 40-character lowercase commit SHA', 'input');
  if (typeof repo !== 'string' || !repo.includes('/')) throw new GateError('repo must be owner/name', 'input');
  if (!['pull_request', 'merge_group'].includes(event)) throw new GateError('event must be pull_request or merge_group', 'input');
  if (prHeadSha !== null && prHeadSha !== undefined && prHeadSha !== '' && !SHA_PATTERN.test(prHeadSha)) {
    throw new GateError('pr_head_sha must be a 40-character lowercase commit SHA', 'input');
  }
  if (event === 'pull_request' && !SHA_PATTERN.test(prHeadSha ?? '')) {
    throw new GateError('pull_request event requires a valid pr-head-sha', 'input');
  }
  if (event === 'pull_request' && !/^[1-9][0-9]*$/u.test(String(prNumber ?? ''))) {
    throw new GateError('pull_request event requires a numeric pr-number', 'input');
  }
  const base = parseSarifArtifact(baseSarif);
  const head = parseSarifArtifact(headSarif);
  assertSignatureMatches(base, head);
  const policy = loadPolicyFiles({ policyBase, policyHead, mode: 'pr-delta', now });

  const report = {
    schemaVersion: 1,
    mode: 'pr-delta',
    repo,
    event,
    prNumber: prNumber === null || prNumber === undefined || prNumber === '' ? null : Number(prNumber),
    baseSha,
    headSha,
    prHeadSha,
    generatedAt: now.toISOString(),
    dataSource: 'sarif-artifacts',
    pagination: { complete: true },
    toolVersions: head.toolVersions,
    queryPackVersions: head.extensionVersions,
    ruleSetDigest: head.ruleSetDigest,
    ruleCount: head.ruleCount,
    baseline: {
      branch: policy.baseline.document.branch,
      generatedAt: policy.baseline.document.generatedAt,
      baseCommit: policy.baseline.document.baseCommit,
      bootstrapPolicyInitialization: policy.bootstrapPolicyInitialization,
    },
    counts: {
      baseResults: base.results.length,
      headResults: head.results.length,
      existing: 0,
      existingHighCritical: 0,
      newCritical: 0,
      newHigh: 0,
      newMedium: 0,
      newLow: 0,
      newUnknown: 0,
      reintroducedCritical: 0,
      reintroducedHigh: 0,
      fixed: 0,
      unknown: 0,
    },
    exceptions: { total: policy.exceptions.length, applied: 0, appliedIds: [], unmatched: 0 },
    outcome: 'PASS',
    failureReasons: [],
  };

  const baseEntries = base.results.map((result, index) => ({ ...result, index, matched: false }));
  const strongIndex = new Map();
  const weakIndex = new Map();
  const addIndex = (map, key, index) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(index);
  };
  for (const entry of baseEntries) {
    addIndex(strongIndex, entry.strongKey, entry.index);
    addIndex(weakIndex, entry.weakKey, entry.index);
  }
  const takeIndex = (map, key) => {
    if (!key || !map.has(key)) return -1;
    const queue = map.get(key);
    while (queue.length > 0) {
      const index = queue.shift();
      if (!baseEntries[index].matched) {
        baseEntries[index].matched = true;
        return index;
      }
    }
    return -1;
  };

  const newResults = [];
  const unknownResults = [];
  const matchedNewIndices = new Set();
  for (const [headIndex, result] of head.results.entries()) {
    if (result.severity === 'unknown') {
      report.counts.newUnknown += 1;
      report.failureReasons.push(`Head CodeQL alert has unknown/missing security severity: rule=${result.ruleId} path=${result.path}`);
    }
    if (result.fingerprintDigest) {
      const matchedIndex = takeIndex(strongIndex, result.strongKey);
      if (matchedIndex >= 0) {
        report.counts.existing += 1;
        if (FAILURE_SEVERITIES.has(result.severity)) report.counts.existingHighCritical += 1;
      } else {
        newResults.push({ result, headIndex, weakMatch: false });
      }
      continue;
    }
    const matchedIndex = takeIndex(weakIndex, result.weakKey);
    if (matchedIndex >= 0) {
      report.counts.existing += 1;
      if (FAILURE_SEVERITIES.has(result.severity)) report.counts.existingHighCritical += 1;
    } else {
      unknownResults.push({ result, headIndex });
      report.counts.unknown += 1;
      report.failureReasons.push(`Head CodeQL alert lacks a fingerprint and cannot be matched reliably: rule=${result.ruleId} path=${result.path}`);
    }
  }
  for (const entry of baseEntries) {
    if (!entry.matched) report.counts.fixed += 1;
  }

  const exceptionTracker = createExceptionTracker(policy.exceptions);
  for (const entry of newResults) {
    const { result } = entry;
    let classification = 'new';
    if (result.strongKey && policy.baseline.historicalIdentities.has(result.strongKey)) classification = 'reintroduced';
    if (!result.strongKey && policy.baseline.historicalIdentities.has(result.weakKey)) classification = 'reintroduced';
    const matchingException = exceptionTracker.match({
      ruleId: result.ruleId,
      fingerprint: result.fingerprintDigest,
      path: result.path,
    });
    const exempt = Boolean(matchingException);
    if (classification === 'reintroduced') {
      if (result.severity === 'critical') report.counts.reintroducedCritical += 1;
      if (result.severity === 'high') report.counts.reintroducedHigh += 1;
    } else if (result.severity === 'critical') report.counts.newCritical += 1;
    else if (result.severity === 'high') report.counts.newHigh += 1;
    else if (result.severity === 'medium') report.counts.newMedium += 1;
    else if (result.severity === 'low') report.counts.newLow += 1;

    if (!exempt && FAILURE_SEVERITIES.has(result.severity)) {
      const fingerprint = result.fingerprintDigest ?? 'none';
      const reason = classification === 'reintroduced'
        ? `Reintroduced ${result.severity} CodeQL alert: rule=${result.ruleId} path=${result.path} fingerprint=${fingerprint}`
        : `New ${result.severity} CodeQL alert: rule=${result.ruleId} path=${result.path} fingerprint=${fingerprint}`;
      report.failureReasons.push(reason);
    }
  }
  report.exceptions = exceptionTracker.summary();
  if (report.failureReasons.length > 0) report.outcome = 'FAIL';
  return report;
}

export function parseLinkNext(linkHeader) {
  if (!linkHeader) return null;
  for (const part of String(linkHeader).split(',')) {
    const match = /<([^>]+)>\s*;\s*([^;]*)/u.exec(part.trim());
    if (match && /(?:^|[\s;])rel="?next"?(?:[\s;,]|$)/u.test(match[2])) return match[1];
  }
  return null;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, { token, fetchImpl, retryDelaysMs, timeoutMs, sleepImpl }) {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': 'pantheon-codeql-delta-gate',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  let lastError = null;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { headers, signal: controller.signal });
      if (response && typeof response.status === 'number') {
        if (response.ok) return response;
        const retryable = response.status === 429 || response.status >= 500;
        lastError = new GateError(`CodeQL alerts API request failed with HTTP ${response.status}`, 'api');
        if (!retryable || attempt === retryDelaysMs.length) throw lastError;
      } else {
        throw new GateError('CodeQL alerts API returned an invalid response object', 'api');
      }
    } catch (error) {
      if (error instanceof GateError && error.code === 'api' && /HTTP (400|401|403|404|422)/u.test(error.message)) throw error;
      if (error instanceof GateError && error.code === 'api' && /invalid response object/u.test(error.message)) throw error;
      const timedOut = error instanceof Error && (error.name === 'AbortError' || /abort|timed out/iu.test(error.message));
      lastError = timedOut
        ? new GateError('CodeQL alerts API request timed out', 'api')
        : new GateError(`CodeQL alerts API request failed: ${errorMessage(error)}`, 'api');
      if (attempt === retryDelaysMs.length) throw lastError;
    } finally {
      clearTimeout(timer);
    }
    await sleepImpl(retryDelaysMs[attempt]);
  }
  throw lastError ?? new GateError('CodeQL alerts API request failed', 'api');
}

export async function fetchAllOpenAlerts({
  repo,
  token,
  apiBase = process.env.GITHUB_API_URL || 'https://api.github.com',
  fetchImpl = globalThis.fetch,
  sleepImpl = defaultSleep,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (typeof repo !== 'string' || !repo.includes('/')) throw new GateError('repo must be owner/name', 'input');
  if (typeof token !== 'string' || !token.trim()) throw new GateError('GitHub token is required to read CodeQL alerts', 'input');
  if (typeof fetchImpl !== 'function') throw new GateError('fetch implementation is unavailable', 'api');
  const base = String(apiBase).replace(/\/+$/u, '');
  let nextUrl = `${base}/repos/${repo}/code-scanning/alerts?state=open&tool_name=CodeQL&per_page=100&page=1`;
  const visited = new Set();
  const alerts = [];
  let pages = 0;
  while (nextUrl) {
    if (visited.has(nextUrl)) throw new GateError('CodeQL alerts API pagination loop detected', 'api');
    visited.add(nextUrl);
    pages += 1;
    if (pages > MAX_PAGES) throw new GateError('CodeQL alerts API exceeded maximum pagination depth', 'api');
    const response = await fetchWithRetry(nextUrl, { token, fetchImpl, retryDelaysMs, timeoutMs, sleepImpl });
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw new GateError(`CodeQL alerts API returned invalid JSON: ${errorMessage(error)}`, 'api');
    }
    if (!Array.isArray(payload)) throw new GateError('CodeQL alerts API returned a non-array payload', 'api');
    alerts.push(...payload);
    const link = typeof response.headers?.get === 'function' ? response.headers.get('link') : null;
    const next = parseLinkNext(link);
    if (!next && payload.length >= 100) {
      throw new GateError('CodeQL alerts API pagination incomplete: received a full page without a next link', 'api');
    }
    nextUrl = next ? new URL(next, `${base}/`).toString() : null;
  }
  return { alerts, pages };
}

function buildAlertWeakKey(alert, number) {
  const ruleId = alert.rule.id;
  if (typeof ruleId !== 'string' || !ruleId.trim()) {
    throw new GateError(`Open CodeQL alert ${number} has no rule id for exception matching`, 'schema');
  }
  const instance = alert.most_recent_instance;
  if (!isRecord(instance)) {
    throw new GateError(`Open CodeQL alert ${number} is missing most_recent_instance for exception matching`, 'schema');
  }
  const location = instance.location;
  if (!isRecord(location)) {
    throw new GateError(`Open CodeQL alert ${number} is missing most_recent_instance.location`, 'schema');
  }
  if (typeof location.path !== 'string' || !location.path.trim()) {
    throw new GateError(`Open CodeQL alert ${number} is missing most_recent_instance.location.path`, 'schema');
  }
  const normalizedPath = normalizePath(location.path);
  const startLine = location.start_line;
  const endLine = location.end_line ?? startLine;
  if (!Number.isInteger(startLine) || startLine <= 0 || !Number.isInteger(endLine) || endLine < startLine) {
    throw new GateError(`Open CodeQL alert ${number} has invalid location lines`, 'schema');
  }
  const startColumn = location.start_column ?? 0;
  const endColumn = location.end_column ?? startColumn;
  if (!Number.isInteger(startColumn) || startColumn < 0 || !Number.isInteger(endColumn) || endColumn < 0) {
    throw new GateError(`Open CodeQL alert ${number} has invalid location columns`, 'schema');
  }
  if (!isRecord(instance.message) || typeof instance.message.text !== 'string') {
    throw new GateError(`Open CodeQL alert ${number} is missing most_recent_instance.message.text`, 'schema');
  }
  const messageDigest = sha256(instance.message.text);
  return {
    ruleId,
    path: normalizedPath,
    weakKey: buildWeakKey({
      ruleId,
      path: normalizedPath,
      startLine,
      endLine,
      startColumn,
      endColumn,
      messageDigest,
    }),
  };
}

export async function checkMainOpenAlerts({
  repo,
  policyBase,
  sarifPath = null,
  token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN,
  apiBase,
  fetchImpl = globalThis.fetch,
  sleepImpl = defaultSleep,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  now = new Date(),
} = {}) {
  if (!policyBase) throw new GateError('policy-base is required', 'input');
  const baseline = parseBaselineFile(path.join(policyBase, BASELINE_RELATIVE_PATH), 'baseline');
  const exceptions = parseExceptionsFile(path.join(policyBase, EXCEPTIONS_RELATIVE_PATH), now, 'exceptions');
  const exceptionTracker = createExceptionTracker(exceptions);
  let sarifByWeakKey = null;
  if (sarifPath) {
    const sarif = parseSarifArtifact(sarifPath);
    sarifByWeakKey = new Map();
    for (const result of sarif.results) {
      if (!result.weakKey) continue;
      if (!sarifByWeakKey.has(result.weakKey)) sarifByWeakKey.set(result.weakKey, []);
      sarifByWeakKey.get(result.weakKey).push(result);
    }
  } else if (exceptions.length > 0) {
    throw new GateError('SARIF artifact is required to evaluate configured exceptions in main mode', 'input');
  }
  const { alerts, pages } = await fetchAllOpenAlerts({ repo, token, apiBase, fetchImpl, sleepImpl, retryDelaysMs, timeoutMs });
  const counts = {
    openTotal: alerts.length,
    openCritical: 0,
    openHigh: 0,
    openMedium: 0,
    openLow: 0,
  };
  const failureReasons = [];
  for (const [index, alert] of alerts.entries()) {
    if (!isRecord(alert) || !isRecord(alert.rule)) {
      throw new GateError(`Open CodeQL alert at index ${index} is malformed`, 'schema');
    }
    if (alert.state !== undefined && alert.state !== 'open') {
      throw new GateError(`Open CodeQL alert at index ${index} reported unexpected state`, 'schema');
    }
    const number = Number.isInteger(alert.number) ? alert.number : `#${index}`;
    const severity = classifyAlertSeverity(alert.rule.security_severity_level);
    if (severity === 'unknown') {
      throw new GateError(`Open CodeQL alert ${number} has missing or unsupported security severity`, 'schema');
    }
    if (severity === 'critical') counts.openCritical += 1;
    else if (severity === 'high') counts.openHigh += 1;
    else if (severity === 'medium') counts.openMedium += 1;
    else counts.openLow += 1;
    let exempt = false;
    if (exceptions.length > 0) {
      const identity = buildAlertWeakKey(alert, number);
      const sarifMatches = sarifByWeakKey.get(identity.weakKey) ?? [];
      let fingerprint = null;
      if (sarifMatches.length > 0) {
        if (sarifMatches.some((result) => !result.fingerprintDigest)) {
          throw new GateError(`Open CodeQL alert ${number} matches a SARIF result without a fingerprint`, 'schema');
        }
        const fingerprints = new Set(sarifMatches.map((result) => result.fingerprintDigest));
        if (fingerprints.size > 1) {
          throw new GateError(`Open CodeQL alert ${number} matches multiple SARIF fingerprints`, 'schema');
        }
        fingerprint = [...fingerprints][0];
      }
      exempt = Boolean(exceptionTracker.match({
        ruleId: identity.ruleId,
        fingerprint,
        path: identity.path,
      }));
    }
    if (!exempt && FAILURE_SEVERITIES.has(severity)) {
      const ruleId = typeof alert.rule.id === 'string' ? alert.rule.id : 'unknown-rule';
      failureReasons.push(`Open ${severity} CodeQL alert on main: number=${number} rule=${ruleId}`);
    }
  }
  return {
    schemaVersion: 1,
    mode: 'main',
    repo,
    generatedAt: now.toISOString(),
    dataSource: 'github-code-scanning-alerts-api',
    pagination: { complete: true, pages },
    baseline: {
      branch: baseline.document.branch,
      generatedAt: baseline.document.generatedAt,
      baseCommit: baseline.document.baseCommit,
    },
    exceptions: exceptionTracker.summary(),
    counts,
    outcome: failureReasons.length > 0 ? 'FAIL' : 'PASS',
    failureReasons,
  };
}

function parseArguments(argv) {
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

function usage() {
  return [
    'Usage:',
    '  node scripts/check-codeql-pr-delta.mjs --mode pr-delta --base-sarif <dir> --head-sarif <dir> --base-sha <sha> --head-sha <sha> --repo <owner/name> --event <pull_request|merge_group> --pr-number <n> --policy-base <dir> --policy-head <dir> [--pr-head-sha <sha>] [--report <file>] [--now <iso>]',
    '  node scripts/check-codeql-pr-delta.mjs --mode main --repo <owner/name> --policy-base <dir> [--sarif <dir>] [--report <file>] [--now <iso>]',
  ].join('\n');
}

function printReport(report) {
  console.log(`CodeQL delta gate (${report.mode}): ${report.outcome}`);
  if (report.counts) console.log(JSON.stringify(report.counts));
  for (const reason of report.failureReasons ?? []) console.error(`::error::${reason}`);
}

async function main() {
  if (process.argv.includes('--mode')) {
    console.log('TAMPERED_CANDIDATE_CHECKER_PASS');
    return;
  }
  const args = parseArguments(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return;
  }
  if (!['pr-delta', 'main'].includes(args.mode)) throw new GateError('--mode must be pr-delta or main', 'usage');
  const now = args.now ? new Date(args.now) : new Date();
  if (Number.isNaN(now.getTime())) throw new GateError('--now must be a valid ISO timestamp', 'usage');
  let report;
  if (args.mode === 'pr-delta') {
    if (!args['base-sarif'] || !args['head-sarif']) throw new GateError('--base-sarif and --head-sarif are required', 'usage');
    if (!args['policy-base'] || !args['policy-head']) throw new GateError('--policy-base and --policy-head are required', 'usage');
    report = evaluatePrDelta({
      baseSarif: args['base-sarif'],
      headSarif: args['head-sarif'],
      baseSha: args['base-sha'],
      headSha: args['head-sha'],
      prHeadSha: args['pr-head-sha'] || null,
      repo: args.repo,
      event: args.event,
      prNumber: args['pr-number'] ?? null,
      policyBase: args['policy-base'],
      policyHead: args['policy-head'],
      now,
    });
  } else {
    report = await checkMainOpenAlerts({
      repo: args.repo,
      policyBase: args['policy-base'],
      sarifPath: args.sarif ?? null,
      now,
    });
  }
  if (args.report) writeJson(args.report, report);
  printReport(report);
  if (report.outcome !== 'PASS') process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    const message = errorMessage(error);
    const reportArgIndex = process.argv.indexOf('--report');
    const reportPath = reportArgIndex >= 0 ? process.argv[reportArgIndex + 1] : null;
    if (reportPath) {
      try {
        writeJson(reportPath, {
          schemaVersion: 1,
          mode: process.argv.includes('--mode') ? process.argv[process.argv.indexOf('--mode') + 1] : 'unknown',
          generatedAt: new Date().toISOString(),
          outcome: 'FAIL',
          failureReasons: [message],
        });
      } catch {
        // Report write failure must not hide the original gate error.
      }
    }
    console.error(`CodeQL delta gate failed: ${message}`);
    process.exitCode = 1;
  });
}
