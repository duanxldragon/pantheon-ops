import { describe, expect, it } from 'vitest';
import { buildK8sObservabilityLinks } from '../../../../src/modules/business/k8s/components/observabilityLinks';

const NOW = Date.parse('2026-12-28T12:00:00.000Z');

function params(url: string) {
  return new URL(url, 'http://localhost').searchParams;
}

describe('buildK8sObservabilityLinks', () => {
  it('carries namespace and workload context into metrics, logs and traces links', () => {
    const links = buildK8sObservabilityLinks({ namespace: 'payments', workload: 'api', nowMs: NOW });
    const metrics = params(links.metricsUrl);
    expect(metrics.get('tab')).toBe('queries');
    expect(metrics.get('namespace')).toBe('payments');
    expect(metrics.get('workload')).toBe('api');
    expect(metrics.get('start')).toBe('2026-12-28T11:45:00.000Z');
    expect(metrics.get('end')).toBe('2026-12-28T12:00:00.000Z');

    const logs = params(links.logsUrl);
    expect(logs.get('query')).toBe('{namespace="payments", pod=~"api.*"}');
    expect(logs.get('start')).toBe('2026-12-28T11:45:00.000Z');

    const traces = params(links.tracesUrl);
    expect(traces.get('service')).toBe('api');
    expect(traces.get('end')).toBe('2026-12-28T12:00:00.000Z');
  });

  it('uses an exact pod selector and escapes LogQL special characters', () => {
    const links = buildK8sObservabilityLinks({
      namespace: 'team "a"',
      pod: 'api-7d9f9f-abcde',
      nowMs: NOW,
    });
    const logs = params(links.logsUrl);
    expect(logs.get('query')).toBe('{namespace="team \\"a\\"", pod="api-7d9f9f-abcde"}');
  });

  it('supports namespace-only context from the cluster/namespace bar', () => {
    const links = buildK8sObservabilityLinks({ namespace: 'platform', nowMs: NOW });
    expect(params(links.metricsUrl).get('namespace')).toBe('platform');
    expect(params(links.metricsUrl).get('workload')).toBeNull();
    expect(params(links.logsUrl).get('query')).toBe('{namespace="platform"}');
    expect(params(links.tracesUrl).get('service')).toBeNull();
  });
});
