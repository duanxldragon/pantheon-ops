import type { HostRow } from './api';

export type HostReliabilityLevel = 'fresh' | 'stale' | 'unreachable' | 'unknown';
export type HostReliabilityTone = 'success' | 'warning' | 'danger' | 'gray';

export interface HostReliability {
  level: HostReliabilityLevel;
  tone: HostReliabilityTone;
}

/** Observations older than this are shown as stale instead of online. */
export const HOST_OBSERVATION_STALE_MS = 10 * 60 * 1000;

type ReliabilityInput = Pick<HostRow, 'connectivityState' | 'connectivityObservedAt'>;

/**
 * Derives a readable reliability state from the lifecycle-neutral connectivity
 * observation. Retired/maintenance lifecycle states stay a separate concern.
 */
export function hostReliability(host: ReliabilityInput, now: number = Date.now()): HostReliability {
  const state = (host.connectivityState || '').trim().toLowerCase();
  if (state === 'unreachable') {
    return { level: 'unreachable', tone: 'danger' };
  }
  const observedAt = host.connectivityObservedAt ? Date.parse(host.connectivityObservedAt) : Number.NaN;
  if (state === 'reachable') {
    const fresh = Number.isFinite(observedAt) && now - observedAt <= HOST_OBSERVATION_STALE_MS;
    return fresh ? { level: 'fresh', tone: 'success' } : { level: 'stale', tone: 'warning' };
  }
  return { level: 'unknown', tone: 'gray' };
}
