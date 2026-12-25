import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let fileEnvCache: Record<string, string> | undefined;

function candidateEnvFiles(): string[] {
  const candidates: string[] = [];
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  // Walk up from the helper directory to repo root .env.local
  for (let depth = 0; depth <= 5; depth += 1) {
    const base = moduleDir.split(path.sep).length > depth ? path.resolve(moduleDir, ...new Array(depth).fill('..')) : '';
    if (base) candidates.push(path.join(base, '.env.local'));
  }
  let current = process.cwd();
  for (let depth = 0; depth <= 6; depth += 1) {
    candidates.push(path.join(current, '.env.local'));
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return [...new Set(candidates)];
}

function parseEnvAssignment(line: string): [string, string] | null {
  const match = /^\s*([A-Za-z_]\w*)=(.*)$/.exec(line);
  if (!match) {
    return null;
  }
  let value = match[2].trim();
  const quoted =
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")));
  if (quoted) {
    value = value.slice(1, -1);
  }
  return [match[1], value];
}

function readRepoEnvFile(): Record<string, string> {
  if (fileEnvCache) {
    return fileEnvCache;
  }
  fileEnvCache = {};
  for (const file of candidateEnvFiles()) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const parsed = parseEnvAssignment(line);
      if (parsed && !(parsed[0] in fileEnvCache)) {
        fileEnvCache[parsed[0]] = parsed[1];
      }
    }
  }
  return fileEnvCache;
}

export function liveEnv(name: string): string {
  const direct = process.env[name];
  if (direct !== undefined && direct.trim() !== '') {
    return direct.trim();
  }
  return (readRepoEnvFile()[name] ?? '').trim();
}

export function resolveLivePath(value: string): string {
  if (!value) return '';
  const expanded = value.startsWith('~') ? path.join(os.homedir(), value.slice(1)) : value;
  if (path.isAbsolute(expanded)) return expanded;
  const candidates = [
    path.resolve(process.cwd(), expanded),
    path.resolve(process.cwd(), '..', expanded),
    path.resolve(process.cwd(), '..', '..', expanded),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? candidates[0];
}

export function readLiveKubeconfigText(): string {
  const inlineBase64 = liveEnv('PANTHEON_LIVE_K8S_KUBECONFIG_BASE64');
  if (inlineBase64) {
    return Buffer.from(inlineBase64, 'base64').toString('utf8');
  }
  const configPath = liveEnv('PANTHEON_LIVE_K8S_KUBECONFIG_PATH') || liveEnv('ACCEPT_K8S_KUBECONFIG_PATH');
  if (!configPath) {
    return '';
  }
  const resolved = resolveLivePath(configPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(
      'Live kubeconfig file not found (check PANTHEON_LIVE_K8S_KUBECONFIG_PATH / ACCEPT_K8S_KUBECONFIG_PATH).',
    );
  }
  return fs.readFileSync(resolved, 'utf8');
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') {
    end -= 1;
  }
  return value.slice(0, end);
}

function rewriteServerLine(line: string, normalized: string): string {
  const trimmedStart = line.trimStart();
  const indent = line.slice(0, line.length - trimmedStart.length);
  if (!trimmedStart.startsWith('server:')) {
    return line;
  }
  const afterColon = trimmedStart.slice('server:'.length);
  const rest = afterColon.trimStart();
  const spaces = afterColon.slice(0, afterColon.length - rest.length);
  if (!/^https?:\/\//i.test(rest)) {
    return line;
  }
  const urlEnd = rest.search(/\s/);
  const suffix = urlEnd < 0 ? '' : rest.slice(urlEnd);
  return `${indent}server:${spaces}${normalized}${suffix}`;
}

export function rewriteLiveKubeconfigServer(kubeconfig: string): string {
  const apiServer = liveEnv('PANTHEON_LIVE_K8S_API_SERVER') || liveEnv('ACCEPT_K8S_API_SERVER');
  if (!apiServer) {
    return kubeconfig;
  }
  const trimmed = stripTrailingSlashes(apiServer);
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return kubeconfig
    .split(/\r?\n/)
    .map((line) => rewriteServerLine(line, normalized))
    .join('\n');
}
