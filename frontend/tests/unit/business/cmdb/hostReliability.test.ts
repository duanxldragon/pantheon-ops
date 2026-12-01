import { describe, expect, it } from 'vitest';
import { HOST_OBSERVATION_STALE_MS, hostReliability } from '../../../../src/modules/business/cmdb/host/reliability';

const now = Date.parse('2026-12-01T12:00:00Z');

describe('hostReliability', () => {
  it('marks a fresh reachable observation as online', () => {
    expect(
      hostReliability({ connectivityState: 'reachable', connectivityObservedAt: '2026-12-01T11:59:00Z' }, now),
    ).toEqual({ level: 'fresh', tone: 'success' });
  });

  it('marks an old reachable observation as stale', () => {
    const old = new Date(now - HOST_OBSERVATION_STALE_MS - 1000).toISOString();
    expect(hostReliability({ connectivityState: 'reachable', connectivityObservedAt: old }, now).level).toBe(
      'stale',
    );
  });

  it('prefers unreachable over observation age', () => {
    expect(
      hostReliability({ connectivityState: 'unreachable', connectivityObservedAt: '2026-12-01T11:59:00Z' }, now),
    ).toEqual({ level: 'unreachable', tone: 'danger' });
  });

  it('reports an unobserved host as unknown', () => {
    expect(hostReliability({ connectivityState: 'unknown' }, now)).toEqual({ level: 'unknown', tone: 'gray' });
    expect(hostReliability({}, now).level).toBe('unknown');
  });
});
