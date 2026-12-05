export type CodeEditorLanguage = 'json' | 'yaml' | 'text';

export interface CodeValidationResult {
  valid: boolean;
  detail?: string;
}

export interface DiffRow {
  kind: 'unchanged' | 'added' | 'removed';
  originalLine?: number;
  modifiedLine?: number;
  text: string;
}

export const DEFAULT_SENSITIVE_KEY_PATTERN = /secret|token|password|credential/i;

function validateJsonSyntax(trimmed: string): CodeValidationResult {
  try {
    JSON.parse(trimmed);
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      detail: err instanceof Error ? err.message : undefined,
    };
  }
}

function getLeadingWhitespaceLength(line: string): { length: number; hasTab: boolean } {
  let index = 0;
  let hasTab = false;
  while (index < line.length) {
    const ch = line[index];
    if (ch === ' ') {
      index += 1;
    } else if (ch === '\t') {
      hasTab = true;
      index += 1;
    } else {
      break;
    }
  }
  return { length: index, hasTab };
}

function hasUnclosedYamlQuotes(content: string): boolean {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (const ch of content) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inDouble) {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble) {
      break;
    }
  }
  return inSingle || inDouble;
}

function isYamlMappingLine(content: string): boolean {
  const colonIdx = content.indexOf(':');
  if (colonIdx <= 0) {
    return false;
  }
  const afterColon = content[colonIdx + 1];
  return afterColon === undefined || afterColon === ' ' || afterColon === '\t';
}

function isYamlBlockScalarHeader(content: string): boolean {
  const colonIdx = content.indexOf(':');
  if (colonIdx <= 0) {
    return false;
  }
  const tail = content.slice(colonIdx + 1).trim();
  if (!tail || (!tail.startsWith('|') && !tail.startsWith('>'))) {
    return false;
  }
  return /^[|>][+-]?\d*$/.test(tail);
}

function isYamlStructuralLine(content: string): boolean {
  if (content === '-' || content.startsWith('- ')) {
    return true;
  }
  if (isYamlMappingLine(content)) {
    return true;
  }
  const first = content[0];
  return first === '{' || first === '[' || first === '}' || first === ']';
}

function isYamlLineContentValid(
  content: string,
  indent: number,
  totalLines: number,
): boolean {
  if (hasUnclosedYamlQuotes(content)) {
    return false;
  }
  if (indent === 0 && totalLines > 1 && !isYamlStructuralLine(content)) {
    return false;
  }
  return true;
}

function evaluateYamlLine(
  rawLine: string,
  totalLines: number,
  blockScalarIndent: number | null,
): { valid: boolean; nextBlockScalarIndent: number | null } {
  const content = rawLine.trim();
  if (!content || content.startsWith('#')) {
    return { valid: true, nextBlockScalarIndent: blockScalarIndent };
  }
  const leading = getLeadingWhitespaceLength(rawLine);
  if (leading.hasTab) {
    return { valid: false, nextBlockScalarIndent: null };
  }
  if (blockScalarIndent !== null && leading.length > blockScalarIndent) {
    return { valid: true, nextBlockScalarIndent: blockScalarIndent };
  }
  if (content === '---' || content === '...') {
    return { valid: true, nextBlockScalarIndent: null };
  }
  if (isYamlBlockScalarHeader(content)) {
    return { valid: true, nextBlockScalarIndent: leading.length };
  }
  return {
    valid: isYamlLineContentValid(content, leading.length, totalLines),
    nextBlockScalarIndent: null,
  };
}

function validateYamlSyntax(source: string): CodeValidationResult {
  const lines = source.split(/\r?\n/);
  let blockScalarIndent: number | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const step = evaluateYamlLine(lines[index], lines.length, blockScalarIndent);
    if (!step.valid) {
      return { valid: false, detail: `L${index + 1}` };
    }
    blockScalarIndent = step.nextBlockScalarIndent;
  }

  return { valid: true };
}

export function validateCodeSyntax(
  source: string,
  language: CodeEditorLanguage,
): CodeValidationResult {
  const trimmed = source.trim();
  if (!trimmed || language === 'text') {
    return { valid: true };
  }
  if (language === 'json') {
    return validateJsonSyntax(trimmed);
  }
  return validateYamlSyntax(source);
}

function isWhitespaceChar(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t';
}

function skipInlineSpaces(line: string, start: number): number {
  let pos = start;
  while (pos < line.length && isWhitespaceChar(line[pos])) {
    pos += 1;
  }
  return pos;
}

function isKeyChar(ch: string): boolean {
  const code = ch.codePointAt(0) ?? -1;
  const isUpper = code >= 65 && code <= 90;
  const isLower = code >= 97 && code <= 122;
  const isDigit = code >= 48 && code <= 57;
  return isUpper || isLower || isDigit || ch === '_' || ch === '.' || ch === '-';
}

function maskJsonSensitiveLine(line: string, pattern: RegExp, maskedToken: string): string | null {
  const start = skipInlineSpaces(line, 0);
  if (line[start] !== '"') {
    return null;
  }
  const endQuote = line.indexOf('"', start + 1);
  if (endQuote <= start + 1) {
    return null;
  }
  const key = line.slice(start + 1, endQuote);
  if (!pattern.test(key)) {
    return null;
  }
  const colonPos = skipInlineSpaces(line, endQuote + 1);
  if (line[colonPos] !== ':') {
    return null;
  }
  const valStart = skipInlineSpaces(line, colonPos + 1);
  const rawTail = line.slice(valStart);
  const trimmedEnd = rawTail.trimEnd();
  const trailingSpaces = rawTail.slice(trimmedEnd.length);
  const hasComma = trimmedEnd.endsWith(',');
  const val = (hasComma ? trimmedEnd.slice(0, -1) : trimmedEnd).trim();
  if (!val || val === '{' || val === '[' || val === 'null') {
    return null;
  }
  const suffix = hasComma ? `,${trailingSpaces}` : trailingSpaces;
  return `${line.slice(0, valStart)}"${maskedToken}"${suffix}`;
}

function maskKvSensitiveLine(line: string, pattern: RegExp, maskedToken: string): string | null {
  const start = skipInlineSpaces(line, 0);
  let keyEnd = start;
  while (keyEnd < line.length && isKeyChar(line[keyEnd])) {
    keyEnd += 1;
  }
  if (keyEnd === start) {
    return null;
  }
  const key = line.slice(start, keyEnd);
  if (!pattern.test(key)) {
    return null;
  }
  const sepPos = skipInlineSpaces(line, keyEnd);
  const sep = line[sepPos];
  if (sep !== ':' && sep !== '=') {
    return null;
  }
  const valStart = skipInlineSpaces(line, sepPos + 1);
  const val = line.slice(valStart).trim();
  if (!val || val === '{' || val === '[' || val === '|' || val === '>') {
    return null;
  }
  return `${line.slice(0, valStart)}${maskedToken}`;
}

function maskSensitiveLine(line: string, pattern: RegExp, maskedToken: string): string {
  return (
    maskJsonSensitiveLine(line, pattern, maskedToken) ??
    maskKvSensitiveLine(line, pattern, maskedToken) ??
    line
  );
}

export function maskSensitiveText(
  source: string,
  pattern: RegExp = DEFAULT_SENSITIVE_KEY_PATTERN,
  maskedToken = '***',
): string {
  if (!source) {
    return source;
  }
  return source
    .split(/\r?\n/)
    .map((line) => maskSensitiveLine(line, pattern, maskedToken))
    .join('\n');
}

function computePositionalDiff(left: string[], right: string[]): DiffRow[] {
  const rows: DiffRow[] = [];
  const max = Math.max(left.length, right.length);
  for (let i = 0; i < max; i += 1) {
    const hasLeft = i < left.length;
    const hasRight = i < right.length;
    if (hasLeft && hasRight && left[i] === right[i]) {
      rows.push({ kind: 'unchanged', originalLine: i + 1, modifiedLine: i + 1, text: left[i] });
      continue;
    }
    if (hasLeft) {
      rows.push({ kind: 'removed', originalLine: i + 1, text: left[i] });
    }
    if (hasRight) {
      rows.push({ kind: 'added', modifiedLine: i + 1, text: right[i] });
    }
  }
  return rows;
}

function buildLcsTable(left: string[], right: string[]): number[][] {
  const m = left.length;
  const n = right.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] =
        left[i] === right[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  return dp;
}

function backtrackLcsDiff(left: string[], right: string[], dp: number[][]): DiffRow[] {
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      rows.push({ kind: 'unchanged', originalLine: i + 1, modifiedLine: j + 1, text: left[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ kind: 'removed', originalLine: i + 1, text: left[i] });
      i += 1;
    } else {
      rows.push({ kind: 'added', modifiedLine: j + 1, text: right[j] });
      j += 1;
    }
  }
  while (i < left.length) {
    rows.push({ kind: 'removed', originalLine: i + 1, text: left[i] });
    i += 1;
  }
  while (j < right.length) {
    rows.push({ kind: 'added', modifiedLine: j + 1, text: right[j] });
    j += 1;
  }
  return rows;
}

export function computeLineDiff(original: string, modified: string): DiffRow[] {
  const left = original === '' ? [] : original.split(/\r?\n/);
  const right = modified === '' ? [] : modified.split(/\r?\n/);
  if (left.length * right.length > 250_000) {
    return computePositionalDiff(left, right);
  }
  return backtrackLcsDiff(left, right, buildLcsTable(left, right));
}

export function formatExecutionDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '0ms';
  }
  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`;
  }
  const totalSeconds = durationMs / 1000;
  if (totalSeconds < 60) {
    const rounded = Number(totalSeconds.toFixed(1));
    return `${rounded}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = Math.round(totalSeconds % 60);
  if (remainingSeconds === 60) {
    return `${minutes + 1}m 0s`;
  }
  return `${minutes}m ${remainingSeconds}s`;
}

let fallbackIdCounter = 0;

export function generateConditionNodeId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi !== undefined && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  if (cryptoApi !== undefined && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  fallbackIdCounter += 1;
  return `cond-${Date.now().toString(36)}-${fallbackIdCounter}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!globalThis.navigator?.clipboard?.writeText) {
    return false;
  }
  try {
    await globalThis.navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
