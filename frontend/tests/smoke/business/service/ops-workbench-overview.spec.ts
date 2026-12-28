import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
} from '../../helpers/auth';

async function captureWorkbenchState(page: Page, testInfo: TestInfo, name: string) {
  await expect
    .poll(() => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
    .toBe(true);
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/\bbusiness\.opsinit\.[A-Za-z0-9_.-]+\b/);
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, animations: 'disabled' });
  await testInfo.attach(name, { path: screenshotPath, contentType: 'image/png' });
  const evidenceDir = process.env.PANTHEON_S7_EVIDENCE_DIR;
  if (evidenceDir) {
    mkdirSync(evidenceDir, { recursive: true });
    copyFileSync(screenshotPath, join(evidenceDir, `${name}.png`));
  }
}

async function mockWorkbenchSources(
  page: Page,
  data: {
    services?: unknown[];
    instances?: unknown[];
    targets?: unknown[];
    alerts?: unknown[];
  },
) {
  await page.route(/\/api\/v1\/business\/deploy\/tasks(?:\?.*)?$/, async (route) => {
    await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 5 } } });
  });
  await page.route(/\/api\/v1\/business\/service\/services(?:\?.*)?$/, async (route) => {
    const items = data.services ?? [];
    await route.fulfill({
      json: { code: 200, data: { items, total: items.length, page: 1, pageSize: 50 } },
    });
  });
  await page.route(/\/api\/v1\/business\/service\/instances(?:\?.*)?$/, async (route) => {
    const items = data.instances ?? [];
    await route.fulfill({
      json: { code: 200, data: { items, total: items.length, page: 1, pageSize: 100 } },
    });
  });
  await page.route(/\/api\/v1\/business\/observability\/targets(?:\?.*)?$/, async (route) => {
    const items = data.targets ?? [];
    await route.fulfill({
      json: { code: 200, data: { items, total: items.length, page: 1, pageSize: 100 } },
    });
  });
  await page.route(/\/api\/v1\/business\/observability\/alert-events(?:\?.*)?$/, async (route) => {
    const items = data.alerts ?? [];
    await route.fulfill({
      json: { code: 200, data: { items, total: items.length, page: 1, pageSize: 100 } },
    });
  });
}

test.describe('Ops workbench service overview (S7)', () => {
  test.beforeEach(async ({ page }) => {
    const login = await loginByApi(page.request, adminCredentials);
    await installClientSession(page, login);
    await primeChineseLocale(page);
  });

  test('renders loading, empty, mobile dark theme, and English locale states', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route(/\/api\/v1\/business\/deploy\/tasks(?:\?.*)?$/, async (route) => {
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 5 } } });
    });
    await page.route(/\/api\/v1\/business\/service\/services(?:\?.*)?$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 50 } } });
    });
    await page.route(/\/api\/v1\/business\/service\/instances(?:\?.*)?$/, async (route) => {
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 100 } } });
    });
    await page.route(/\/api\/v1\/business\/observability\/targets(?:\?.*)?$/, async (route) => {
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 100 } } });
    });
    await page.route(/\/api\/v1\/business\/observability\/alert-events(?:\?.*)?$/, async (route) => {
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 100 } } });
    });

    await page.goto('/ops/workbench', { waitUntil: 'domcontentloaded' });
    const overview = page.locator('.ops-workbench__overview');
    await expect(overview.locator('.page-loading')).toBeVisible();
    await expect(overview).toContainText('当前没有可展示的服务');
    await captureWorkbenchState(page, testInfo, 's7-workbench-empty-1440-zh-light');

    await page.addInitScript(() => {
      try {
        globalThis.localStorage?.setItem('pantheon_lang', 'en-US');
        globalThis.localStorage?.setItem('pantheon_lang_explicit', '1');
        globalThis.localStorage?.setItem('pantheon_color_mode', 'dark');
      } catch {
        // opaque origins do not expose storage
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'dark');
    await expect(page.locator('body')).toHaveAttribute('arco-theme', 'dark');
    const englishOverview = page.locator('.ops-workbench__overview');
    await expect(englishOverview).toContainText('Service overview');
    await expect(englishOverview).toContainText('No service to show');
    await expect(englishOverview).toContainText('Open service catalog');
    await captureWorkbenchState(page, testInfo, 's7-workbench-empty-390-en-dark');
  });

  test('restricted role hides observability links and requests while long list is bounded', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const services = Array.from({ length: 10 }, (_, index) => ({
      id: 200 + index,
      applicationId: 1,
      applicationCode: 'app',
      applicationName: 'application',
      businessScopeId: 41,
      code: `restricted-svc-${index + 1}`,
      name: `restricted-service-${index + 1}`,
      runtimeType: 'vm',
      description: '',
      status: 'active',
      instanceCount: 1,
      createdAt: '2026-12-28T01:00:00Z',
      updatedAt: '2026-12-28T01:00:00Z',
    }));
    const instances = services.map((service, index) => ({
      id: 300 + index,
      serviceId: service.id,
      serviceCode: service.code,
      serviceName: service.name,
      applicationId: 1,
      applicationCode: 'app',
      businessScopeId: 41,
      environment: 'prod',
      targetType: 'vm',
      hostId: 400 + index,
      hostName: `restricted-host-${index + 1}`,
      k8sClusterId: 0,
      namespace: '',
      workloadKind: '',
      workloadName: '',
      desiredVersion: '1.2.0',
      currentVersion: '1.2.0',
      rollbackVersion: '',
      desiredState: 'running',
      observedState: 'running',
      healthState: 'healthy',
      healthObservedAt: '2026-12-28T02:00:00Z',
      healthMessage: '',
      healthRevision: '',
      lifecycleVersion: 1,
      status: 'active',
      createdAt: '2026-12-28T01:00:00Z',
      updatedAt: '2026-12-28T02:00:00Z',
    }));
    await mockWorkbenchSources(page, { services, instances });
    await page.route('**/api/v1/auth/me', async (route) => {
      const response = await route.fetch();
      const payload = await response.json();
      payload.data.roles = [];
      payload.data.perms = ['business:opsinit:workbench:view', 'business:service:list'];
      await route.fulfill({ response, json: payload });
    });
    const forbiddenObservabilityRequests: string[] = [];
    await page.route(/\/api\/v1\/business\/observability\//, async (route) => {
      forbiddenObservabilityRequests.push(route.request().url());
      await route.fulfill({ status: 403, json: { code: 403, message: 'Forbidden' } });
    });
    const deployRequests: string[] = [];
    await page.route(/\/api\/v1\/business\/deploy\//, async (route) => {
      deployRequests.push(route.request().url());
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 5 } } });
    });

    await page.goto('/ops/workbench', { waitUntil: 'domcontentloaded' });
    const overview = page.locator('.ops-workbench__overview');
    await expect(overview).toContainText('显示 8 / 共 10 个服务');
    await expect(overview.locator('.ops-workbench__service')).toHaveCount(8);
    await expect(overview).toContainText('无权限');
    await expect(overview.getByRole('link', { name: '实例' })).toHaveCount(8);
    await expect(overview.getByRole('link', { name: '部署任务' })).toHaveCount(0);
    await expect(overview.getByRole('link', { name: '指标' })).toHaveCount(0);
    await expect(overview.getByRole('link', { name: '日志' })).toHaveCount(0);
    await expect(overview.getByRole('link', { name: '链路' })).toHaveCount(0);
    await expect(overview.getByRole('link', { name: '告警' })).toHaveCount(0);
    await expect(overview.locator('a[href^="/business/cmdb/host/"]')).toHaveCount(0);
    expect(forbiddenObservabilityRequests).toEqual([]);
    expect(deployRequests).toEqual([]);
    await captureWorkbenchState(page, testInfo, 's7-workbench-restricted-longlist-1440-zh-light');
  });

  test('shows partial-source warning, load error, and retry recovery', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    let servicesFail = false;
    const instancesFail = true;
    const service = {
      id: 501,
      applicationId: 1,
      applicationCode: 'app',
      applicationName: 'application',
      businessScopeId: 41,
      code: 'partial-svc',
      name: 'partial-service',
      runtimeType: 'vm',
      description: '',
      status: 'active',
      instanceCount: 1,
      createdAt: '2026-12-28T01:00:00Z',
      updatedAt: '2026-12-28T01:00:00Z',
    };
    await page.route(/\/api\/v1\/business\/deploy\/tasks(?:\?.*)?$/, async (route) => {
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 5 } } });
    });
    await page.route(/\/api\/v1\/business\/service\/services(?:\?.*)?$/, async (route) => {
      if (servicesFail) {
        await route.fulfill({ status: 500, json: { code: 500, message: 'service source failed' } });
        return;
      }
      await route.fulfill({
        json: { code: 200, data: { items: [service], total: 1, page: 1, pageSize: 50 } },
      });
    });
    await page.route(/\/api\/v1\/business\/service\/instances(?:\?.*)?$/, async (route) => {
      if (instancesFail) {
        await route.fulfill({ status: 500, json: { code: 500, message: 'instance source failed' } });
        return;
      }
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 100 } } });
    });
    await page.route(/\/api\/v1\/business\/observability\/targets(?:\?.*)?$/, async (route) => {
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 100 } } });
    });
    await page.route(/\/api\/v1\/business\/observability\/alert-events(?:\?.*)?$/, async (route) => {
      await route.fulfill({ json: { code: 200, data: { items: [], total: 0, page: 1, pageSize: 100 } } });
    });

    await page.goto('/ops/workbench', { waitUntil: 'domcontentloaded' });
    const overview = page.locator('.ops-workbench__overview');
    await expect(overview).toContainText('partial-service');
    await expect(overview).toContainText('部分数据源暂不可用');
    await expect(overview).toContainText('数据源不可用');
    await captureWorkbenchState(page, testInfo, 's7-workbench-partial-1440-zh-light');

    servicesFail = true;
    await page.reload({ waitUntil: 'domcontentloaded' });
    const errorOverview = page.locator('.ops-workbench__overview');
    await expect(errorOverview.locator('.arco-result')).toBeVisible();
    await expect(errorOverview).not.toContainText('partial-service');
    await captureWorkbenchState(page, testInfo, 's7-workbench-error-1440-zh-light');
    servicesFail = false;
    await errorOverview.locator('button').first().click();
    await expect(errorOverview).toContainText('partial-service');
  });
});
