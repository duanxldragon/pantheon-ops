import { describe, expect, it } from 'vitest';
import type { DeployTargetResolution } from '../../../../src/modules/business/deploy/api';
import {
  FINGERPRINT_PAGE_SIZE,
  parseKnownHostsFingerprints,
  reviewHostFingerprints,
  type FingerprintEntry,
} from '../../../../src/modules/business/filedist/fingerprintReview';

const host = (id: number, stateVersion = 1): DeployTargetResolution['hosts'][number] => ({
  id,
  hostname: `host-${id}`,
  ip: `10.0.0.${id}`,
  status: 'active',
  stateVersion,
  businessScopeId: 7,
  source: 'host',
});
const fingerprint = (seed: string) => `SHA256:${seed.repeat(43).slice(0, 43)}`;
const entry = (value: string, stateVersion = 1): FingerprintEntry => ({ value, stateVersion });

describe('filedist batch fingerprint review', () => {
  it('classifies each target and locates the first problem', () => {
    const review = reviewHostFingerprints(
      [host(11), host(12), host(13), host(14, 2)],
      {
        11: entry(fingerprint('A')),
        12: entry('SHA256:short'),
        13: entry(fingerprint('C')),
        14: entry(fingerprint('D'), 1),
      },
    );
    expect(review.items.map((item) => item.status)).toEqual(['ok', 'invalid', 'ok', 'stale']);
    expect(review).toMatchObject({
      okCount: 2,
      invalidCount: 1,
      staleCount: 1,
      missingCount: 0,
      problemCount: 2,
      firstProblemIndex: 1,
    });
  });

  it('keeps thousands of targets reviewable in bounded pages', () => {
    const hosts = Array.from({ length: 120 }, (_, index) => host(index + 1));
    const review = reviewHostFingerprints(hosts, {});
    expect(review.problemCount).toBe(120);
    expect(review.firstProblemIndex).toBe(0);
    expect(Math.ceil(hosts.length / FINGERPRINT_PAGE_SIZE)).toBe(12);
  });

  it('parses known_hosts and ssh-keygen lines into matched host fingerprints', async () => {
    const hosts = [host(11), host(12), host(13)];
    const directFp = fingerprint('Z');
    const keygenFp = fingerprint('K');
    // Standard known_hosts line with valid base64 payload ("hello-ssh-key")
    const base64Key = Buffer.from('hello-ssh-key').toString('base64');
    const raw = [
      `# comment line`,
      `10.0.0.11 ${directFp}`,
      `256 ${keygenFp} host-12 (ED25519)`,
      `[10.0.0.13]:2222 ssh-ed25519 ${base64Key}`,
    ].join('\n');

    const result = await parseKnownHostsFingerprints(raw, hosts);
    expect(result.matchedCount).toBe(3);
    expect(result.matched['11']?.value).toBe(directFp);
    expect(result.matched['12']?.value).toBe(keygenFp);
    expect(result.matched['13']?.value).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
  });
});
