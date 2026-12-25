import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIResponse, type TestInfo } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  loginByApi,
} from '../helpers/auth';
import { liveEnv } from './helpers/live-env';

type ApiEnvelope<T> = { code: number; data: T; message?: string };

type DatasourceRow = {
  id: number;
  name: string;
  type: string;
  status: string;
  isDefault?: boolean;
  accessMode?: string;
  timeout?: number;
  revision?: number;
};

type QueryResultShape = {
  result?: {
    status?: string;
    data?: {
      resultType?: string;
      result?: Array<{ metric?: Record<string, string>; value?: [number, string] }>;
    };
  };
};

async function expectApiSuccess<T>(response: APIResponse): Promise<T> {
  const payload = (await response.json()) as ApiEnvelope<T>;
  expect(response.ok(), `HTTP ${response.status()}: ${payload.message ?? 'request failed'}`).toBeTruthy();
  expect(payload.code, payload.message ?? 'business code must be 200').toBe(200);
  return payload.data;
}

function writeSummary(testInfo: TestInfo, value: unknown): void {
  const file = testInfo.outputPath('observability-live-summary.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

test.describe('Observability live Prometheus smoke (opt-in)', () => {
  test('tests a real Prometheus datasource and runs instant, range, label and catalog queries', async ({
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    const login = await loginByApi(request, adminCredentials);
    const headers = apiRequestHeaders(login);
    const explicitIdRaw =
      liveEnv('PANTHEON_LIVE_OBSERVABILITY_DATASOURCE_ID') || liveEnv('ACCEPT_OBSERVABILITY_DATASOURCE_ID');
    const explicitId = Number(explicitIdRaw || '0');
    let datasource: DatasourceRow | undefined;

    if (explicitId > 0) {
      datasource = await expectApiSuccess<DatasourceRow>(
        await request.get(`${apiBaseUrl}/business/observability/datasources/${explicitId}`, { headers }),
      );
    } else {
      const list = await expectApiSuccess<{ items?: DatasourceRow[] }>(
        await request.get(`${apiBaseUrl}/business/observability/datasources?page=1&pageSize=100`, { headers }),
      );
      const items = list.items ?? [];
      datasource =
        items.find((item) => item.type === 'prometheus' && item.status === 'healthy') ??
        items.find((item) => item.type === 'prometheus');
    }

    // Opt-in live smoke: skip when no healthy Prometheus datasource is discovered.
    test.skip(
      !datasource,
      'No Prometheus datasource found. Configure a healthy Prometheus datasource or set PANTHEON_LIVE_OBSERVABILITY_DATASOURCE_ID.',
    );
    if (!datasource) return;
    expect(datasource.type).toBe('prometheus');

    const summary: Record<string, unknown> = {
      runId: `obs-live-${Date.now()}`,
      datasource: {
        id: datasource.id,
        name: datasource.name,
        type: datasource.type,
        status: datasource.status,
        default: Boolean(datasource.isDefault),
      },
    };

    const testResult = await expectApiSuccess<{ healthy?: boolean }>(
      await request.post(`${apiBaseUrl}/business/observability/datasources/${datasource.id}/test`, {
        headers,
        data: {},
      }),
    );
    expect(testResult.healthy).toBe(true);

    const catalog = await expectApiSuccess<{ version?: number; sourceKind?: string; fields?: unknown[]; resultModes?: string[] }>(
      await request.get(`${apiBaseUrl}/business/observability/datasources/${datasource.id}/query-fields`, {
        headers,
      }),
    );
    expect(catalog.sourceKind).toBe('prometheus');
    expect(Array.isArray(catalog.fields)).toBeTruthy();
    expect((catalog.fields ?? []).length).toBeGreaterThan(0);

    const instant = await expectApiSuccess<QueryResultShape>(
      await request.post(`${apiBaseUrl}/business/observability/datasources/${datasource.id}/query`, {
        headers,
        data: {
          rawQuery: 'up',
          time: { mode: 'relative', duration: '15m' },
          limit: 100,
          resultMode: 'table',
        },
      }),
    );
    expect(instant.result?.status).toBe('success');
    expect(instant.result?.data?.resultType).toBe('vector');
    const instantRows = instant.result?.data?.result ?? [];
    expect(instantRows.length).toBeGreaterThan(0);
    expect(instantRows.every((row) => Boolean(row.metric?.__name__ || row.metric?.job || row.metric?.instance))).toBeTruthy();

    const now = Math.floor(Date.now() / 1000);
    const range = await expectApiSuccess<{
      status?: string;
      series?: Array<{ metric: Record<string, string>; points: Array<{ timestamp: number; value: number }> }>;
      data?: { resultType?: string; result?: Array<{ values?: [number, string][] }> };
    }>(
      await request.post(`${apiBaseUrl}/business/observability/datasources/${datasource.id}/query-range`, {
        headers,
        data: {
          query: 'up',
          start: String(now - 900),
          end: String(now),
          step: '60s',
        },
      }),
    );
    expect(range.status).toBe('success');
    expect(range.data?.resultType).toBe('matrix');
    expect(Array.isArray(range.series)).toBeTruthy();
    const rangeSeries = range.series ?? [];
    expect(rangeSeries.length).toBeGreaterThan(0);
    expect(rangeSeries.some((series) => (series.points ?? []).length >= 2)).toBeTruthy();

    const labels = await expectApiSuccess<{ labels?: string[] }>(
      await request.get(`${apiBaseUrl}/business/observability/datasources/${datasource.id}/labels`, { headers }),
    );
    expect(Array.isArray(labels.labels)).toBeTruthy();
    expect(labels.labels ?? []).toContain('__name__');

    const labelValues = await expectApiSuccess<{ values?: string[] }>(
      await request.get(`${apiBaseUrl}/business/observability/datasources/${datasource.id}/label-values?label=__name__`, {
        headers,
      }),
    );
    expect(Array.isArray(labelValues.values)).toBeTruthy();
    expect((labelValues.values ?? []).length).toBeGreaterThan(0);

    Object.assign(summary, {
      verdict: 'PASS',
      connectionTestHealthy: testResult.healthy === true,
      catalog: {
        sourceKind: catalog.sourceKind,
        fieldCount: (catalog.fields ?? []).length,
        resultModes: catalog.resultModes ?? [],
      },
      instantQuery: {
        status: instant.result?.status,
        resultType: instant.result?.data?.resultType,
        resultCount: instantRows.length,
      },
      rangeQuery: {
        status: range.status,
        resultType: range.data?.resultType,
        seriesCount: rangeSeries.length,
        maxPointCount: Math.max(0, ...rangeSeries.map((series) => (series.points ?? []).length)),
      },
      discovery: {
        labelCount: (labels.labels ?? []).length,
        hasNameLabel: (labels.labels ?? []).includes('__name__'),
        metricNameValueCount: (labelValues.values ?? []).length,
      },
    });
    writeSummary(testInfo, summary);
  });
});
