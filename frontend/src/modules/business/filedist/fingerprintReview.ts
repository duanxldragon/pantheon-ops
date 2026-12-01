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
