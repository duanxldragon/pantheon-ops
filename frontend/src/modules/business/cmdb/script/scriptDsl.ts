import type { StatusTone } from '../../../../components';

export const SCRIPT_KINDS = ['command', 'inspection'] as const;
export const SCRIPT_STATUSES = ['active', 'disabled'] as const;
export const SCRIPT_PARAM_TYPES = ['string', 'number', 'boolean', 'enum'] as const;

export type ScriptKind = (typeof SCRIPT_KINDS)[number];
export type ScriptStatus = (typeof SCRIPT_STATUSES)[number];
export type ScriptParameterType = (typeof SCRIPT_PARAM_TYPES)[number];

export const SCRIPT_MAX_PARAMETERS = 20;
export const SCRIPT_MAX_CHECKS = 5;
export const SCRIPT_MAX_BODY_BYTES = 8 * 1024;
export const SCRIPT_MAX_CHECK_COMMAND_BYTES = 2 * 1024;
export const SCRIPT_MAX_NAME_LENGTH = 100;
export const SCRIPT_MAX_DESCRIPTION_LENGTH = 500;
export const SCRIPT_MAX_PARAM_STRING_LENGTH = 500;
export const SCRIPT_MAX_CHECK_CONTAINS_BYTES = 256;
export const SCRIPT_MAX_DEFINITION_BYTES = 48 * 1024;
export const SCRIPT_KEY_PATTERN = /^[a-z][a-z0-9_-]{0,47}$/;
export const SCRIPT_PARAM_KEY_PATTERN = /^[a-zA-Z]\w{0,31}$/;
export const SCRIPT_CHECK_ID_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;

// API request timeouts cover the bounded script execution ceilings plus
// transport/persistence headroom: 60s single command and 5 checks x 30s.
export const SCRIPT_COMMAND_REQUEST_TIMEOUT_MS = 70_000;
export const SCRIPT_INSPECTION_REQUEST_TIMEOUT_MS = 160_000;

export const SCRIPT_COMMAND_TIMEOUT = { min: 1, max: 60, fallback: 30 } as const;
export const SCRIPT_INSPECTION_TIMEOUT = { min: 1, max: 30, fallback: 15 } as const;

export interface ScriptParameterDef {
  key: string;
  label?: string;
  type: ScriptParameterType;
  required?: boolean;
  default?: string;
  pattern?: string;
  min?: number;
  max?: number;
  options?: string[];
  maxLength?: number;
  description?: string;
}

export interface ScriptCheckDef {
  id: string;
  label?: string;
  command: string;
  expectExitCode?: number;
  expectContains?: string;
  warnOnly?: boolean;
}

export interface ScriptRow {
  id: number;
  key: string;
  name: string;
  description: string;
  kind: ScriptKind;
  body: string;
  parameters: ScriptParameterDef[];
  checks: ScriptCheckDef[];
  timeoutSeconds: number;
  status: ScriptStatus;
  version: number;
  builtin: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScriptPayload {
  key: string;
  name: string;
  description: string;
  kind: ScriptKind;
  body: string;
  parameters: ScriptParameterDef[];
  checks: ScriptCheckDef[];
  timeoutSeconds: number;
  status: ScriptStatus;
}

export interface ScriptListQuery {
  keyword?: string;
  kind?: string;
  status?: string;
}

export type ScriptParamValue = string | number | boolean | undefined;
export type ScriptParamValues = Record<string, ScriptParamValue>;

const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z]\w{0,31})\s*\}\}/g;

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function scriptTimeoutRange(kind: ScriptKind) {
  return kind === 'inspection' ? SCRIPT_INSPECTION_TIMEOUT : SCRIPT_COMMAND_TIMEOUT;
}

export function scriptKindLabelKey(kind: string): string {
  return `business.cmdb.script.kind.${kind}`;
}

export function scriptStatusLabelKey(status: string): string {
  return `business.cmdb.script.status.${status}`;
}

export function scriptKindTone(kind: string): string {
  return kind === 'inspection' ? 'purple' : 'arcoblue';
}

export function scriptStatusTone(status: string): StatusTone {
  return status === 'active' ? 'success' : 'neutral';
}

export function normalizeParameterDef(raw: Partial<ScriptParameterDef>): ScriptParameterDef {
  return {
    key: String(raw.key || ''),
    label: raw.label ? String(raw.label) : undefined,
    type: (raw.type || 'string') as ScriptParameterType,
    required: Boolean(raw.required),
    default: raw.default !== undefined && raw.default !== null ? String(raw.default) : undefined,
    pattern: raw.pattern ? String(raw.pattern) : undefined,
    min: typeof raw.min === 'number' && Number.isFinite(raw.min) ? raw.min : undefined,
    max: typeof raw.max === 'number' && Number.isFinite(raw.max) ? raw.max : undefined,
    options: Array.isArray(raw.options) ? raw.options.map(String) : undefined,
    maxLength:
      typeof raw.maxLength === 'number' && Number.isFinite(raw.maxLength)
        ? raw.maxLength
        : undefined,
    description: raw.description ? String(raw.description) : undefined,
  };
}

export function normalizeCheckDef(raw: Partial<ScriptCheckDef>): ScriptCheckDef {
  const exitCode =
    typeof raw.expectExitCode === 'number' && Number.isFinite(raw.expectExitCode)
      ? raw.expectExitCode
      : undefined;
  return {
    id: String(raw.id || ''),
    label: raw.label ? String(raw.label) : undefined,
    command: String(raw.command || ''),
    expectExitCode: exitCode,
    expectContains: raw.expectContains ? String(raw.expectContains) : undefined,
    warnOnly: Boolean(raw.warnOnly),
  };
}

export function normalizeScriptRow(raw: Partial<ScriptRow>): ScriptRow {
  const kind = raw.kind === 'inspection' ? 'inspection' : 'command';
  const status = raw.status === 'disabled' ? 'disabled' : 'active';
  return {
    id: Number(raw.id || 0),
    key: String(raw.key || ''),
    name: String(raw.name || ''),
    description: String(raw.description || ''),
    kind,
    body: String(raw.body || ''),
    parameters: Array.isArray(raw.parameters)
      ? raw.parameters.map((item) => normalizeParameterDef(item || {}))
      : [],
    checks: Array.isArray(raw.checks)
      ? raw.checks.map((item) => normalizeCheckDef(item || {}))
      : [],
    timeoutSeconds: Number(raw.timeoutSeconds || scriptTimeoutRange(kind).fallback),
    status,
    version: Number(raw.version || 1),
    builtin: Boolean(raw.builtin),
    createdBy: String(raw.createdBy || ''),
    updatedBy: String(raw.updatedBy || ''),
    createdAt: String(raw.createdAt || ''),
    updatedAt: String(raw.updatedAt || ''),
  };
}

export function extractScriptPlaceholders(template: string): { keys: string[]; valid: boolean } {
  const stripped = template.replace(PLACEHOLDER_PATTERN, '');
  if (stripped.includes('{{') || stripped.includes('}}')) {
    return { keys: [], valid: false };
  }
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_PATTERN)) {
    const key = match[1];
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return { keys, valid: true };
}

function hasControlChars(value: string, allowWhitespace: boolean): boolean {
  for (const char of value) {
    if (char === '\0') {
      return true;
    }
    if (allowWhitespace && (char === '\n' || char === '\r' || char === '\t')) {
      continue;
    }
    const code = char.codePointAt(0) || 0;
    if ((code < 0x20 && !(allowWhitespace && (code === 9 || code === 10 || code === 13))) || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function validPattern(pattern: string): boolean {
  if (utf8ByteLength(pattern) > 256 || pattern.includes('\0')) {
    return false;
  }
  try {
    const re = new RegExp(pattern);
    return !re.test('');
  } catch {
    return false;
  }
}

function validNumberDefault(def: ScriptParameterDef, raw: string): boolean {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return false;
  if (def.min !== undefined && parsed < def.min) return false;
  if (def.max !== undefined && parsed > def.max) return false;
  return true;
}

function validStringDefault(def: ScriptParameterDef, raw: string): boolean {
  if (raw.includes('\0')) {
    return false;
  }
  const maxLength = def.maxLength && def.maxLength > 0 ? def.maxLength : SCRIPT_MAX_PARAM_STRING_LENGTH;
  if ([...raw].length > maxLength || utf8ByteLength(raw) > maxLength * 4) {
    return false;
  }
  if (def.pattern) {
    try {
      if (!new RegExp(def.pattern).test(raw)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function validParameterDefault(def: ScriptParameterDef, options: string[]): boolean {
  const raw = (def.default || '').trim();
  if (!raw) {
    return true;
  }
  if (def.type === 'number') {
    return validNumberDefault(def, raw);
  }
  if (def.type === 'boolean') {
    return raw.toLowerCase() === 'true' || raw.toLowerCase() === 'false';
  }
  if (def.type === 'enum' && !options.includes(raw)) {
    return false;
  }
  return validStringDefault(def, raw);
}

function validateParamOptions(type: ScriptParameterType, options: string[], maxLength?: number): boolean {
  if (type !== 'enum') {
    return options.length === 0;
  }
  if (options.length === 0 || options.length > 50) {
    return false;
  }
  const unique = new Set<string>();
  for (const option of options) {
    if (!option || utf8ByteLength(option) > 100 || hasControlChars(option, false) || unique.has(option)) {
      return false;
    }
    if (maxLength && ([...option].length > maxLength || utf8ByteLength(option) > maxLength * 4)) {
      return false;
    }
    unique.add(option);
  }
  return true;
}

function validateParamPattern(type: ScriptParameterType, pattern?: string): boolean {
  if (!pattern) {
    return true;
  }
  if (type !== 'string' && type !== 'enum') {
    return false;
  }
  return validPattern(pattern);
}

function validateParamRange(type: ScriptParameterType, min?: number, max?: number): boolean {
  if (min === undefined && max === undefined) {
    return true;
  }
  if (type !== 'number') {
    return false;
  }
  if (min !== undefined && max !== undefined && min > max) {
    return false;
  }
  return true;
}

function validateParameterDef(def: ScriptParameterDef, seen: Set<string>): string | null {
  const invalid = 'business.cmdb.script.parametersInvalid';
  const key = def.key.trim();
  const type = def.type;
  if (!SCRIPT_PARAM_KEY_PATTERN.test(key) || seen.has(key) || !SCRIPT_PARAM_TYPES.includes(type)) {
    return invalid;
  }
  seen.add(key);
  if (def.maxLength !== undefined && (def.maxLength < 0 || def.maxLength > SCRIPT_MAX_PARAM_STRING_LENGTH)) {
    return invalid;
  }
  if (def.maxLength && type !== 'string' && type !== 'enum') {
    return invalid;
  }
  const options = (def.options || []).map((item) => item.trim());
  if (!validateParamOptions(type, options, def.maxLength)) {
    return invalid;
  }
  if (!validateParamPattern(type, def.pattern) || !validateParamRange(type, def.min, def.max)) {
    return invalid;
  }
  if (!validParameterDefault(def, options)) {
    return invalid;
  }
  return null;
}

function validateParameters(defs: ScriptParameterDef[]): string | null {
  if (defs.length > SCRIPT_MAX_PARAMETERS) {
    return 'business.cmdb.script.parametersInvalid';
  }
  const seen = new Set<string>();
  for (const def of defs) {
    if (validateParameterDef(def, seen) !== null) {
      return 'business.cmdb.script.parametersInvalid';
    }
  }
  return null;
}

function templateParamsValid(keys: string[], defs: Map<string, ScriptParameterDef>): boolean {
  for (const key of keys) {
    const def = defs.get(key);
    if (!def || (!def.required && (def.default || '').trim() === '')) {
      return false;
    }
  }
  return true;
}

function definitionTooLarge(payload: ScriptPayload): boolean {
  return utf8ByteLength(JSON.stringify(payload)) > SCRIPT_MAX_DEFINITION_BYTES;
}

function checkCommandValid(command: string, declaredParams: Map<string, ScriptParameterDef>): boolean {
  if (!command || utf8ByteLength(command) > SCRIPT_MAX_CHECK_COMMAND_BYTES || hasControlChars(command, true)) {
    return false;
  }
  const placeholders = extractScriptPlaceholders(command);
  return placeholders.valid && templateParamsValid(placeholders.keys, declaredParams);
}

function checkExpectationsValid(check: ScriptCheckDef): boolean {
  if (
    check.expectExitCode !== undefined &&
    (!Number.isInteger(check.expectExitCode) || check.expectExitCode < 0 || check.expectExitCode > 255)
  ) {
    return false;
  }
  const contains = (check.expectContains || '').trim();
  return utf8ByteLength(contains) <= SCRIPT_MAX_CHECK_CONTAINS_BYTES && !hasControlChars(contains, false);
}

function validateChecks(checks: ScriptCheckDef[], declaredParams: Map<string, ScriptParameterDef>): string | null {
  if (checks.length === 0 || checks.length > SCRIPT_MAX_CHECKS) {
    return 'business.cmdb.script.checksInvalid';
  }
  const seen = new Set<string>();
  for (const check of checks) {
    const id = check.id.trim();
    if (!SCRIPT_CHECK_ID_PATTERN.test(id) || seen.has(id)) {
      return 'business.cmdb.script.checksInvalid';
    }
    seen.add(id);
    if (!checkCommandValid(check.command.trim(), declaredParams) || !checkExpectationsValid(check)) {
      return 'business.cmdb.script.checksInvalid';
    }
  }
  return null;
}

function validateCommandBody(payload: ScriptPayload, declaredParams: Map<string, ScriptParameterDef>): string | null {
  const body = payload.body.trim();
  if (!body) {
    return 'business.cmdb.script.bodyRequired';
  }
  if (utf8ByteLength(body) > SCRIPT_MAX_BODY_BYTES) {
    return 'business.cmdb.script.bodyTooLong';
  }
  if (hasControlChars(body, true)) {
    return 'business.cmdb.script.bodyInvalid';
  }
  const placeholders = extractScriptPlaceholders(body);
  if (!placeholders.valid || !templateParamsValid(placeholders.keys, declaredParams)) {
    return 'business.cmdb.script.bodyInvalid';
  }
  if (payload.checks.length > 0) {
    return 'business.cmdb.script.checksInvalid';
  }
  return null;
}

export function validateScriptPayload(payload: ScriptPayload): string | null {
  const key = payload.key.trim();
  if (!key) {
    return 'business.cmdb.script.keyRequired';
  }
  if (!SCRIPT_KEY_PATTERN.test(key)) {
    return 'business.cmdb.script.keyInvalid';
  }
  if (!payload.name.trim()) {
    return 'business.cmdb.script.nameRequired';
  }
  if ([...payload.name.trim()].length > SCRIPT_MAX_NAME_LENGTH || hasControlChars(payload.name.trim(), false)) {
    return 'business.cmdb.script.nameTooLong';
  }
  if (
    [...payload.description.trim()].length > SCRIPT_MAX_DESCRIPTION_LENGTH ||
    hasControlChars(payload.description.trim(), false)
  ) {
    return 'business.cmdb.script.descriptionTooLong';
  }
  if (!SCRIPT_KINDS.includes(payload.kind)) {
    return 'business.cmdb.script.kindInvalid';
  }
  if (!SCRIPT_STATUSES.includes(payload.status)) {
    return 'business.cmdb.script.statusInvalid';
  }
  const timeoutRange = scriptTimeoutRange(payload.kind);
  if (!Number.isInteger(payload.timeoutSeconds) || payload.timeoutSeconds < timeoutRange.min || payload.timeoutSeconds > timeoutRange.max) {
    return 'business.cmdb.script.timeoutInvalid';
  }
  const parameterError = validateParameters(payload.parameters);
  if (parameterError) {
    return parameterError;
  }
  const declaredParams = new Map(
    payload.parameters.map((def) => [def.key.trim(), def] as const),
  );
  let contentError: string | null;
  if (payload.kind === 'command') {
    contentError = validateCommandBody(payload, declaredParams);
  } else if (payload.body.trim()) {
    contentError = 'business.cmdb.script.bodyInvalid';
  } else {
    contentError = validateChecks(payload.checks, declaredParams);
  }
  if (contentError) {
    return contentError;
  }
  return definitionTooLarge(payload) ? 'business.cmdb.script.definitionTooLong' : null;
}

export function buildDefaultScriptParams(defs: ScriptParameterDef[]): ScriptParamValues {
  const values: ScriptParamValues = {};
  for (const def of defs) {
    if (def.type === 'boolean') {
      values[def.key] = (def.default || '').trim().toLowerCase() === 'true';
      continue;
    }
    if (def.type === 'number') {
      if (def.default !== undefined && def.default.trim() !== '') {
        const parsed = Number(def.default.trim());
        values[def.key] = Number.isFinite(parsed) ? parsed : undefined;
      } else {
        values[def.key] = undefined;
      }
      continue;
    }
    values[def.key] = def.default || '';
  }
  return values;
}

function validateStringParamValue(def: ScriptParameterDef, raw: string): string | null {
  if (raw.includes('\0')) {
    return 'business.cmdb.script.paramInvalid';
  }
  const maxLength = def.maxLength && def.maxLength > 0 ? def.maxLength : SCRIPT_MAX_PARAM_STRING_LENGTH;
  if ([...raw].length > maxLength || utf8ByteLength(raw) > maxLength * 4) {
    return 'business.cmdb.script.paramRange';
  }
  if (def.type === 'enum' && !(def.options || []).includes(raw)) {
    return 'business.cmdb.script.paramRange';
  }
  if (def.pattern) {
    try {
      if (!new RegExp(def.pattern).test(raw)) {
        return 'business.cmdb.script.paramInvalid';
      }
    } catch {
      return 'business.cmdb.script.paramInvalid';
    }
  }
  return null;
}

function validateParamValue(def: ScriptParameterDef, raw: ScriptParamValue): string | null {
  if (def.type === 'string' || def.type === 'enum') {
    if (typeof raw !== 'string') {
      return 'business.cmdb.script.paramType';
    }
    return validateStringParamValue(def, raw);
  }
  if (def.type === 'number') {
    if (typeof raw !== 'number' || Number.isNaN(raw) || !Number.isFinite(raw)) {
      return 'business.cmdb.script.paramType';
    }
    if ((def.min !== undefined && raw < def.min) || (def.max !== undefined && raw > def.max)) {
      return 'business.cmdb.script.paramRange';
    }
    return null;
  }
  if (def.type === 'boolean' && typeof raw !== 'boolean') {
    return 'business.cmdb.script.paramType';
  }
  return null;
}

export function validateScriptParamValues(
  defs: ScriptParameterDef[],
  values: ScriptParamValues,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const declared = new Set(defs.map((def) => def.key));
  for (const def of defs) {
    const raw = values[def.key];
    const emptyString = typeof raw === 'string' && raw.trim() === '';
    if (raw === undefined || raw === null || emptyString) {
      if (def.required) {
        errors[def.key] = 'business.cmdb.script.paramRequired';
      }
      continue;
    }
    const error = validateParamValue(def, raw);
    if (error) {
      errors[def.key] = error;
    }
  }
  for (const key of Object.keys(values)) {
    if (!declared.has(key) && values[key] !== undefined) {
      errors[key] = 'business.cmdb.script.paramInvalid';
    }
  }
  return errors;
}

export function collectScriptRunParams(
  defs: ScriptParameterDef[],
  values: ScriptParamValues,
): Record<string, string | number | boolean> {
  const payload: Record<string, string | number | boolean> = {};
  for (const def of defs) {
    const raw = values[def.key];
    if (raw === undefined || raw === null) {
      continue;
    }
    if (typeof raw === 'string') {
      if (raw === '') {
        continue;
      }
      payload[def.key] = raw;
      continue;
    }
    if (typeof raw === 'number') {
      if (Number.isFinite(raw)) {
        payload[def.key] = raw;
      }
      continue;
    }
    payload[def.key] = raw;
  }
  return payload;
}
