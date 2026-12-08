import { describe, expect, it } from 'vitest';
import {
  parseAlertKeywordDeepLink,
  parseLogsDeepLink,
  parseMetricsDeepLink,
} from '../../../../src/modules/business/observability/observabilityDeepLink';

describe('observability deep-link parameter parsing', () => {
  it('builds safe PromQL instance query from ip/instance/host deep links', () => {
    expect(parseMetricsDeepLink('?host=web-01&ip=10.20.30.40')).toMatchObject({
      tab: 'queries',
      query: 'up{instance=~"10\\\\.20\\\\.30\\\\.40.*"}',
    });

    expect(parseMetricsDeepLink('?host=app-01')).toMatchObject({
      tab: 'queries',
      query: 'up{instance=~"app-01.*"}',
    });

    expect(parseMetricsDeepLink('?tab=targets&query=node_cpu_seconds_total')).toMatchObject({
      tab: 'targets',
      query: 'node_cpu_seconds_total',
    });

    expect(parseMetricsDeepLink('')).toMatchObject({
      tab: 'targets',
      query: '',
    });

    expect(
      parseMetricsDeepLink(
        '?tab=queries&namespace=prod-orders&workload=order-api-v1&serviceId=3&serviceInstanceId=9&serviceName=order-api',
      ),
    ).toMatchObject({
      tab: 'queries',
      query: 'up{namespace="prod-orders",pod=~"order-api-v1.*"}',
      serviceId: 3,
      serviceInstanceId: 9,
      serviceName: 'order-api',
    });

    expect(
      parseMetricsDeepLink(
        '?tab=targets&hostId=12&keyword=10.20.30.40&serviceId=3&serviceInstanceId=9&serviceName=order-api',
      ),
    ).toMatchObject({
      tab: 'targets',
      query: '',
      hostId: 12,
      targetKeyword: '10.20.30.40',
      serviceId: 3,
      serviceInstanceId: 9,
      serviceName: 'order-api',
    });

    expect(parseMetricsDeepLink('?tab=queries&hostId=12')).toMatchObject({
      tab: 'queries',
      query: 'up{host_id="12"}',
      hostId: 12,
    });
  });

  it('builds safe LogQL filter from keyword/host/service deep links', () => {
    const fixedNow = Date.parse('2026-12-07T08:00:00Z');
    expect(parseLogsDeepLink('?host=web-01', fixedNow).query).toBe('{app=~".+"} |= "web-01"');
    expect(parseLogsDeepLink('?keyword=timeout "504"', fixedNow).query).toBe(
      '{app=~".+"} |= "timeout \\"504\\""',
    );
    expect(parseLogsDeepLink('?service=order-api&host=web-01', fixedNow).query).toBe(
      '{service="order-api"}',
    );
    expect(parseLogsDeepLink('?keyword=line1%0Aline2', fixedNow).query).toBe(
      '{app=~".+"} |= "line1 line2"',
    );
    expect(parseMetricsDeepLink('?host=web-01%0Aweb-02').query).toBe(
      'up{instance=~"web-01 web-02.*"}',
    );
    expect(parseMetricsDeepLink('?host=a\\b"c').query).toBe(
      'up{instance=~"a\\\\\\\\b\\"c.*"}',
    );
  });

  it('parses alert keyword from keyword or host query params', () => {
    expect(parseAlertKeywordDeepLink('?host=web-01')).toBe('web-01');
    expect(parseAlertKeywordDeepLink('?keyword=HighCPU&host=web-01')).toBe('HighCPU');
    expect(parseAlertKeywordDeepLink('')).toBe('');
  });
});
