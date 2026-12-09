import type { DeployTargetResolution } from '../deploy/api';

export type FingerprintHost = DeployTargetResolution['hosts'][number];

export const FINGERPRINT_PAGE_SIZE = 10;
export const FINGERPRINT_PATTERN = /^SHA256:[A-Za-z0-9+/]{43}$/;

/** A fingerprint is accepted only while the host keeps the state it was entered for. */
export interface FingerprintEntry {
  value: string;
  stateVersion: number;
}

export type FingerprintStatus = 'ok' | 'invalid' | 'stale' | 'missing';

export interface FingerprintReviewItem {
  index: number;
  host: FingerprintHost;
  status: FingerprintStatus;
}

export interface FingerprintReview {
  items: FingerprintReviewItem[];
  okCount: number;
  invalidCount: number;
  staleCount: number;
  missingCount: number;
  problemCount: number;
  firstProblemIndex: number;
}

export function reviewHostFingerprints(
  hosts: FingerprintHost[],
  entries: Record<string, FingerprintEntry>,
): FingerprintReview {
  let firstProblemIndex = -1;
  const items = hosts.map((host, index) => {
    const entry = entries[String(host.id)];
    let status: FingerprintStatus;
    if (entry && entry.stateVersion !== host.stateVersion) status = 'stale';
    else if (!entry?.value.trim()) status = 'missing';
    else if (!FINGERPRINT_PATTERN.test(entry.value.trim())) status = 'invalid';
    else status = 'ok';
    if (status !== 'ok' && firstProblemIndex < 0) firstProblemIndex = index;
    return { index, host, status };
  });
  const count = (status: FingerprintStatus) =>
    items.reduce((total, item) => total + (item.status === status ? 1 : 0), 0);
  return {
    items,
    okCount: count('ok'),
    invalidCount: count('invalid'),
    staleCount: count('stale'),
    missingCount: count('missing'),
    problemCount: items.length - count('ok'),
    firstProblemIndex,
  };
}

function normalizeHostToken(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(trimmed);
  if (bracketed) return bracketed[1];
  return trimmed.replace(/:\d+$/, '');
}

function decodeBase64ToBytes(encoded: string): Uint8Array | null {
  try {
    const binary = globalThis.atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.codePointAt(i) ?? 0;
    }
    return bytes;
  } catch {
    return null;
  }
}

function encodeBytesToBase64NoPad(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  const encoded = globalThis.btoa(binary);
  let end = encoded.length;
  while (end > 0 && encoded[end - 1] === '=') {
    end -= 1;
  }
  return encoded.slice(0, end);
}

async function computeSha256Fingerprint(keyBase64: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const bytes = decodeBase64ToBytes(keyBase64);
  if (!bytes || bytes.length === 0) return null;
  const digest = await subtle.digest('SHA-256', bytes as BufferSource);
  return `SHA256:${encodeBytesToBase64NoPad(new Uint8Array(digest))}`;
}

export interface KnownHostsParseResult {
  matched: Record<string, FingerprintEntry>;
  matchedCount: number;
}

type HostFingerprintMatch = {
  host: FingerprintHost;
  fingerprint: string;
};

function buildHostTokenIndex(hosts: FingerprintHost[]): Map<string, FingerprintHost[]> {
  const hostByToken = new Map<string, FingerprintHost[]>();
  const register = (token: string, host: FingerprintHost) => {
    const key = normalizeHostToken(token);
    if (!key) return;
    const list = hostByToken.get(key) ?? [];
    list.push(host);
    hostByToken.set(key, list);
  };
  for (const host of hosts) {
    register(host.ip, host);
    register(host.hostname, host);
  }
  return hostByToken;
}

function matchExplicitFingerprintLine(
  line: string,
  hostByToken: Map<string, FingerprintHost[]>,
): HostFingerprintMatch[] | null {
  const fpMatch = /(SHA256:[A-Za-z0-9+/]{43})/.exec(line);
  if (!fpMatch) return null;
  const fingerprint = fpMatch[1];
  const tokens = line
    .replace(fingerprint, ' ')
    .split(/[\s,=]+/)
    .map(normalizeHostToken)
    .filter(Boolean);
  return tokens.flatMap((token) =>
    (hostByToken.get(token) ?? []).map((host) => ({ host, fingerprint })),
  );
}

async function resolveKnownHostsLine(
  line: string,
  hostByToken: Map<string, FingerprintHost[]>,
): Promise<HostFingerprintMatch[]> {
  // Pattern 1: explicit SHA256 fingerprint on the line (e.g. "10.0.0.1 SHA256:...",
  // "10.0.0.1=SHA256:...", or `ssh-keygen -lf` output "256 SHA256:... 10.0.0.1 (ED25519)").
  const explicitMatches = matchExplicitFingerprintLine(line, hostByToken);
  if (explicitMatches !== null) return explicitMatches;

  // Pattern 2: standard known_hosts line "<host1,host2> <key-type> <base64-key> [comment]".
  const parts = line.split(/\s+/);
  if (parts.length < 3 || !/^(?:ssh-|ecdsa-|sk-)/.test(parts[1])) return [];
  const hostTokens = parts[0].split(',').map(normalizeHostToken).filter(Boolean);
  const candidates = hostTokens.flatMap((token) => hostByToken.get(token) ?? []);
  if (candidates.length === 0) return [];
  const fingerprint = await computeSha256Fingerprint(parts[2]);
  if (!fingerprint || !FINGERPRINT_PATTERN.test(fingerprint)) return [];
  return candidates.map((host) => ({ host, fingerprint }));
}

/**
 * Parses pasted `known_hosts`, `ssh-keygen -lf`, or `host SHA256:...` lines and
 * maps each resolved SHA256 fingerprint onto matching target hosts by IP or hostname.
 */
export async function parseKnownHostsFingerprints(
  rawText: string,
  hosts: FingerprintHost[],
): Promise<KnownHostsParseResult> {
  const hostByToken = buildHostTokenIndex(hosts);
  const activeLines = rawText
    .split(/\r?\n/)
    .map((rawLine) => rawLine.trim())
    .filter((line) => Boolean(line) && !line.startsWith('#'));

  const lineMatches = await Promise.all(
    activeLines.map((line) => resolveKnownHostsLine(line, hostByToken)),
  );

  const matched: Record<string, FingerprintEntry> = {};
  for (const entries of lineMatches) {
    for (const { host, fingerprint } of entries) {
      matched[String(host.id)] = { value: fingerprint, stateVersion: host.stateVersion };
    }
  }

  return {
    matched,
    matchedCount: Object.keys(matched).length,
  };
}
