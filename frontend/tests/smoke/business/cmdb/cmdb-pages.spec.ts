import { randomUUID } from 'node:crypto';
import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
  verifiedApiHeaders,
} from '../../helpers/auth';

type ApiEnvelope<T> = {
  code: number;
  data: T;
  message?: string;
};

type CmdbHost = {
  id: number;
  hostname: string;
  ip: string;
  os: string;
  status: string;
  labelValues: Array<{ key: string; val: string }>;
};

type CmdbHostList = {
  items: CmdbHost[];
  total: number;
  page: number;
  pageSize: number;
};

type CmdbGroup = {
  id: number;
  name: string;
  description: string;
  memberCount: number;
  conditions: {
    operator: 'AND' | 'OR';
    rules: Array<{ key: string; op: 'eq' | 'neq' | 'in' | 'notIn'; val: string }>;
  };
};

type BizScope = {
  id: number;
  code: string;
  name: string;
  hostCount?: number;
};

type CmdbScript = {
  id: number;
  key: string;
  name: string;
  builtin: boolean;
};

test.beforeEach(() => {
  // Cold Vite transforms and multi-role cleanup on slower local hosts can exceed
  // Playwright's 30s default; keep assertions unchanged with a wider bound.
  test.setTimeout(60_000);
});

async function expectNoVisibleCmdbI18nKeys(page: import('@playwright/test').Page) {
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/\bbusiness\.cmdb\.[A-Za-z0-9_.-]+\b/);
  expect(bodyText).not.toMatch(/\boperations\.cmdb\.[A-Za-z0-9_.-]+\b/);
}

async function expectBusinessSuccess<T>(response: APIResponse): Promise<T> {
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as ApiEnvelope<T>;
  expect(payload.code).toBe(200);
  return payload.data;
}

async function cleanupCmdbFixture(request: APIRequestContext, headers: Record<string, string>, token: string) {
  const agentListResp = await request.get(`${apiBaseUrl}/business/cmdb/agents?keyword=${token}`, {
    headers,
  });
  if (agentListResp.ok()) {
    const payload = (await agentListResp.json()) as ApiEnvelope<Array<{ id: number }>>;
    for (const agent of payload.data ?? []) {
      await request.delete(`${apiBaseUrl}/business/cmdb/agents/${agent.id}`, { headers });
    }
  }

  const hostListResp = await request.get(`${apiBaseUrl}/business/cmdb/hosts?keyword=${token}&page=1&pageSize=50`, {
    headers,
  });
  if (hostListResp.ok()) {
    const payload = (await hostListResp.json()) as ApiEnvelope<CmdbHostList>;
    for (const host of payload.data?.items ?? []) {
      await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers });
    }
  }

  const groupListResp = await request.get(`${apiBaseUrl}/business/cmdb/groups`, { headers });
  if (groupListResp.ok()) {
    const payload = (await groupListResp.json()) as ApiEnvelope<CmdbGroup[]>;
    for (const group of payload.data ?? []) {
      if (group.name.includes(token)) {
        await request.delete(`${apiBaseUrl}/business/cmdb/groups/${group.id}`, { headers });
      }
    }
  }

  const scopeListResp = await request.get(`${apiBaseUrl}/business/bizscope/list?keyword=${token}&page=1&pageSize=50`, {
    headers,
  });
  if (scopeListResp.ok()) {
    const payload = (await scopeListResp.json()) as ApiEnvelope<{ items: BizScope[] }>;
    for (const scope of payload.data?.items ?? []) {
      if (scope.code.includes(token) || scope.name.includes(token)) {
        await request.delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers });
      }
    }
  }

  const scriptListResp = await request.get(`${apiBaseUrl}/business/cmdb/scripts`, { headers });
  if (scriptListResp.ok()) {
    const payload = (await scriptListResp.json()) as ApiEnvelope<CmdbScript[]>;
    for (const script of payload.data ?? []) {
      if (!script.builtin && (script.key.includes(token) || script.name.includes(token))) {
        await request.delete(`${apiBaseUrl}/business/cmdb/scripts/${script.id}`, { headers });
      }
    }
  }

  const scheduleListResp = await request.get(
    `${apiBaseUrl}/business/cmdb/schedules?keyword=${token}`,
    { headers },
  );
  if (scheduleListResp.ok()) {
    const payload = (await scheduleListResp.json()) as ApiEnvelope<Array<{ id: number }>>;
    for (const item of payload.data ?? []) {
      await request.delete(`${apiBaseUrl}/business/cmdb/schedules/${item.id}`, { headers });
    }
  }
}

test.describe('CMDB Host Management', () => {
  test.beforeEach(async ({ page }) => {
    const login = await loginByApi(page.request, adminCredentials);
    await installClientSession(page, login);
    await primeChineseLocale(page);
  });

  test('host list page loads with table', async ({ page }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    await page.goto('/business/cmdb/host', { waitUntil: 'networkidle' });
    await expect(page.locator('.page-container:not([data-testid="route-content-fallback"]):visible')).toBeVisible();
    const operationsMenuLabel = page.locator('.app-shell__menu-entry-label', {
      hasText: '运维平台',
    });
    if (await operationsMenuLabel.count()) {
      await expect(
        operationsMenuLabel.filter({ has: page.locator(':visible') }),
      ).toHaveCount(0);
    }
    await expect(page.locator('.governance-summary-bar__title-row')).toBeVisible();
    await expect(page.locator('.governance-summary-bar__icon')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.filter-panel')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar')).toBeVisible();
    await expect(page.locator('.governance-summary-bar .arco-btn')).toBeVisible();
    await page.locator('.governance-summary-bar .arco-btn').click();
    await expect(page.locator('.governance-insight-drawer')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
    await expectNoVisibleCmdbI18nKeys(page);
    await page.screenshot({ path: testInfo.outputPath('cmdb-host-list.png'), fullPage: true });
    expect(consoleErrors).toEqual([]);
  });

  test('host detail action navigates to the host detail page', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-detail-modal-${Date.now()}`;

    await cleanupCmdbFixture(request, headers, token);

    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: token,
            ip: `10.252.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            cpuCores: 4,
            memoryGb: 8,
            diskGb: 100,
            labels: [{ key: 'biz', val: token }],
            owner: 'cmdb-smoke',
            remark: token,
          },
        }),
      );

      await page.goto('/business/cmdb/host', { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(/\/business\/cmdb\/host$/);
      await page.locator('.search-toolbar input').first().fill(token);

      const row = page.getByRole('row').filter({ hasText: host.hostname }).first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '详情' }).click();

      await expect(page).toHaveURL(new RegExp(`/business/cmdb/host/${host.id}$`));
      const container = page.locator('.page-container:not([data-testid="route-content-fallback"]):visible');
      await expect(container).toBeVisible();
      await expect(container).toContainText(host.hostname);
      await expect(container).toContainText(host.ip);
      await expect(container).toContainText('已装组件');
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-detail-route.png'), fullPage: true });
    } finally {
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host detail loads by ID', async ({ page }, testInfo) => {
    // Use an ID that cannot belong to a seeded host. A literal 1 collides with
    // the first host in a populated acceptance database and turns this
    // missing-ID recovery check into a successful detail render.
    await page.goto('/business/cmdb/host/987654321', { waitUntil: 'networkidle' });
    const container = page.locator('.page-container:not([data-testid="route-content-fallback"]):visible');
    await expect(container).toBeVisible();
    await expect(container).toContainText(/主机不存在|主机详情|加载失败|404/);
    const collectButton = page.getByRole('button', { name: '采集配置' });
    if (await collectButton.count()) {
      await collectButton.click();
      await expect(page.locator('.arco-modal')).toBeVisible();
      await page.keyboard.press('Escape');
    } else {
      await expect(page.getByRole('button', { name: /返回|重试/ }).first()).toBeVisible();
    }
    await expectNoVisibleCmdbI18nKeys(page);
    await page.screenshot({ path: testInfo.outputPath('cmdb-host-detail.png'), fullPage: true });
  });

  test('host import previews rows before writing and then imports them', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-import-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);

    const csv = [
      'hostname,ip,sshPort,os,osVersion,cpuCores,memoryGb,diskGb,labels,businessScopeCode,deptId,owner,status,remark',
      `${token}-preview,10.249.12.34,22,linux,Ubuntu 24.04,2,4,50,env=test,,,cmdb-smoke,pending,${token}`,
    ].join('\n');
    try {
      await page.goto('/business/cmdb/host', { waitUntil: 'networkidle' });
      await page.locator('input[type="file"]').first().setInputFiles({
        name: 'cmdb-hosts.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf8'),
      });
      const modal = page.locator('.arco-modal:visible');
      await expect(modal).toContainText('导入预览');
      await expect(modal).toContainText('将新增');
      await expect(modal).toContainText('1');
      await modal.getByRole('button', { name: '确认导入' }).click();
      const resultModal = page.locator('.arco-modal:visible').last();
      await expect(resultModal).toBeVisible();
      await resultModal.getByRole('button', { name: '确定' }).click();
      await expect(page.locator('.arco-modal:visible')).toHaveCount(0);
      await page.locator('.search-toolbar input').first().fill(token);
      await expect(page.getByRole('row').filter({ hasText: `${token}-preview` }).first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-import-preview.png'), fullPage: true });
    } finally {
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host lifecycle actions assign, maintain and retire from detail', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-lifecycle-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    let hostId = 0;
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: token,
            ip: `10.248.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            owner: 'cmdb-smoke',
            remark: token,
          },
        }),
      );
      hostId = host.id;
      await page.goto(`/business/cmdb/host/${hostId}`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: '分配' }).click();
      await page.getByRole('button', { name: '确定' }).last().click();
      await expect(page.getByText('主机状态已更新')).toBeVisible();
      await expect(page.getByText('已分配').first()).toBeVisible();

      await page.getByRole('button', { name: '进入维护' }).click();
      await page.getByRole('button', { name: '确定' }).last().click();
      await expect(page.getByText('维护中').first()).toBeVisible();

      await page.getByRole('button', { name: '退役' }).click();
      await page.getByRole('button', { name: '确定' }).last().click();
      await expect(page.getByText('已退役').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-lifecycle-retired.png'), fullPage: true });
    } finally {
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host detail lists its service instance and the business scope counts it', async ({ page, request }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-rel-${Date.now()}`;
    let scopeId = 0;
    let hostId = 0;
    let applicationId = 0;
    let serviceId = 0;
    let instanceId = 0;
    let packageId = 0;
    let taskId = 0;

    try {
      const scope = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/bizscope`, {
          headers,
          data: { code: token, name: token, environment: 'prod', status: 'active' },
        }),
      );
      scopeId = scope.id;
      const host = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-host`,
            ip: `10.253.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            labels: [{ key: 'rel', val: token }],
            owner: 'cmdb-relation-smoke',
            remark: token,
          },
        }),
      );
      hostId = host.id;
      await expectBusinessSuccess(
        await request.post(`${apiBaseUrl}/business/bizscope/${scopeId}/hosts/bind`, {
          headers,
          data: { hostIds: [hostId] },
        }),
      );
      const application = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/service/applications`, {
          headers,
          data: { code: `${token}-app`, name: `${token}-application`, businessScopeId: scopeId },
        }),
      );
      applicationId = application.id;
      const service = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/service/services`, {
          headers,
          data: { applicationId, code: `${token}-svc`, name: `${token}-service`, runtimeType: 'vm' },
        }),
      );
      serviceId = service.id;
      const instance = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/service/instances`, {
          headers,
          data: { serviceId, environment: 'prod', targetType: 'vm', hostId, desiredVersion: '2.0.0' },
        }),
      );
      instanceId = instance.id;
      const pkg = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/deploy/packages`, {
          headers,
          data: { name: `${token}-pkg`, version: '1.0.0', installCommand: 'echo install', status: 'enabled' },
        }),
      );
      packageId = pkg.id;
      const task = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
          headers,
          data: {
            name: `${token}-task`,
            packageId,
            businessScopeId: scopeId,
            serviceId,
            serviceInstanceId: instanceId,
            targetType: 'host',
            targetIds: [hostId],
            executorType: 'manual',
          },
        }),
      );
      taskId = task.id;

      await page.goto(`/business/cmdb/host/${hostId}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText('承载服务实例', { exact: true })).toBeVisible();
      const instanceCard = page.locator('.page-panel').filter({ hasText: '承载服务实例' }).first();
      await expect(instanceCard).toContainText(`${token}-service`);
      await expect(page.getByText('最近部署', { exact: true })).toBeVisible();
      await expect(page.getByText(`${token}-task`)).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-relations-1440.png') });

      await page.goto(`/business/business-scope/${scopeId}`, { waitUntil: 'domcontentloaded' });
      const summaryCard = page.locator('.page-panel').filter({ hasText: '服务目录统计' }).first();
      await expect(summaryCard).toBeVisible();
      await expect(summaryCard).toContainText('应用');
      await expect(summaryCard).toContainText('服务');
      await expect(summaryCard).toContainText('实例');
      await page.screenshot({ path: testInfo.outputPath('bizscope-catalog-summary-1440.png') });

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/business/cmdb/host/${hostId}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText('承载服务实例', { exact: true })).toBeVisible();
      await expect
        .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
        .toBe(true);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-relations-390.png') });
    } finally {
      const cleanupFailures: string[] = [];
      const cleanup = async (label: string, responsePromise: Promise<APIResponse>) => {
        try {
          const response = await responsePromise;
          const payload = (await response.json().catch(() => null)) as ApiEnvelope<unknown> | null;
          if (!response.ok() || payload?.code !== 200) {
            cleanupFailures.push(`${label}: HTTP ${response.status()} / code ${payload?.code ?? 'unknown'}`);
          }
        } catch (error) {
          cleanupFailures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
      if (taskId) await cleanup('task', request.delete(`${apiBaseUrl}/business/deploy/tasks/${taskId}`, { headers }));
      if (packageId) await cleanup('package', request.delete(`${apiBaseUrl}/business/deploy/packages/${packageId}`, { headers }));
      if (instanceId) await cleanup('instance', request.delete(`${apiBaseUrl}/business/service/instances/${instanceId}`, { headers }));
      if (serviceId) await cleanup('service', request.delete(`${apiBaseUrl}/business/service/services/${serviceId}`, { headers }));
      if (applicationId) await cleanup('application', request.delete(`${apiBaseUrl}/business/service/applications/${applicationId}`, { headers }));
      if (scopeId && hostId) await cleanup('unbind host', request.delete(`${apiBaseUrl}/business/bizscope/${scopeId}/hosts/${hostId}`, { headers }));
      if (hostId) await cleanup('host', request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers }));
      if (scopeId) await cleanup('scope', request.delete(`${apiBaseUrl}/business/bizscope/${scopeId}`, { headers }));
      expect(cleanupFailures).toEqual([]);
    }
  });

  test('group list page loads', async ({ page }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    await page.goto('/business/cmdb/group', { waitUntil: 'networkidle' });
    await expect(page.locator('.page-container:not([data-testid="route-content-fallback"]):visible')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.cmdb-page__side-panel')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar .arco-btn-primary')).toBeVisible();
    const hasGroups = await page.locator('.arco-tree').count();
    if (hasGroups > 0) {
      await expect(page.locator('.arco-tree')).toBeVisible();
    } else {
      await expect(page.locator('.cmdb-page__side-panel')).toContainText('暂无分组');
    }
    await page.locator('.governance-summary-bar .arco-btn').click();
    await expect(page.locator('.governance-insight-drawer')).toBeVisible();
    await expectNoVisibleCmdbI18nKeys(page);
    await page.screenshot({ path: testInfo.outputPath('cmdb-group-list.png'), fullPage: true });
    expect(consoleErrors).toEqual([]);
  });

  test('business scope page loads as an independent module', async ({ page }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    await page.goto('/business/business-scope', { waitUntil: 'networkidle' });
    await expect(page.locator('.page-container:not([data-testid="route-content-fallback"]):visible')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toContainText('业务域');
    await expect(page.locator('.filter-panel')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar')).toBeVisible();
    await expect(page.locator('.system-list__table-card')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('bizscope-list.png'), fullPage: true });
    expect(consoleErrors).toEqual([]);
  });

  test('business scope detail binds and unbinds hosts', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `bizscope-detail-${Date.now()}`;

    await cleanupCmdbFixture(request, headers, token);

    const createdHostIds: number[] = [];
    let createdScopeId = 0;

    try {
      const scope = await expectBusinessSuccess<BizScope>(
        await request.post(`${apiBaseUrl}/business/bizscope`, {
          headers,
          data: {
            code: `scope-${token}`,
            name: `业务域-${token}`,
            owner: 'bizscope-smoke',
            environment: 'prod',
            status: 'active',
            remark: token,
          },
        }),
      );
      createdScopeId = scope.id;

      const firstHost = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `host-a-${token}`,
            ip: `10.240.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            cpuCores: 4,
            memoryGb: 8,
            diskGb: 100,
            labels: [{ key: 'biz', val: token }],
            owner: 'bizscope-smoke',
            remark: token,
          },
        }),
      );
      createdHostIds.push(firstHost.id);

      const secondHost = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `host-b-${token}`,
            ip: `10.241.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Debian 12',
            cpuCores: 2,
            memoryGb: 4,
            diskGb: 50,
            labels: [{ key: 'biz', val: token }],
            owner: 'bizscope-smoke',
            remark: token,
          },
        }),
      );
      createdHostIds.push(secondHost.id);

      await page.goto(`/business/business-scope/${createdScopeId}`, { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: scope.name })).toBeVisible();
      await expect(page.locator('.ops-kpi-grid')).toContainText('0');

      await page.getByRole('button', { name: '绑定主机' }).first().click();
      const drawer = page.locator('.app-drawer:visible');
      await expect(drawer).toBeVisible();
      await expect(drawer).toContainText(firstHost.hostname);
      await expect(drawer).toContainText(secondHost.hostname);

      const availableFirstHostRow = drawer.getByRole('row').filter({ hasText: firstHost.hostname }).first();
      await availableFirstHostRow.locator('.arco-checkbox-mask').first().click();
      const bindOneHostButton = drawer.getByRole('button', { name: '绑定 1 台主机' });
      await expect(bindOneHostButton).toBeEnabled();
      await bindOneHostButton.click();

      const boundRow = page.getByRole('row').filter({ hasText: firstHost.hostname }).first();
      await expect(boundRow).toBeVisible();
      await expect(boundRow).toContainText('已分配');
      await expect(page.locator('.ops-kpi-grid')).toContainText('1');

      const scopeDetail = await expectBusinessSuccess<BizScope>(
        await request.get(`${apiBaseUrl}/business/bizscope/${createdScopeId}`, { headers }),
      );
      expect(scopeDetail.hostCount).toBe(1);

      const hostDetail = await expectBusinessSuccess<CmdbHost>(
        await request.get(`${apiBaseUrl}/business/cmdb/hosts/${firstHost.id}`, { headers }),
      );
      expect(hostDetail.status).toBe('assigned');

      await boundRow.getByRole('button', { name: '解绑' }).click();
      await page.getByRole('button', { name: '确定' }).last().click();
      await expect(page.getByText(firstHost.hostname)).toHaveCount(0);
      await expect(page.locator('.ops-kpi-grid')).toContainText('0');

      const unboundHost = await expectBusinessSuccess<CmdbHost>(
        await request.get(`${apiBaseUrl}/business/cmdb/hosts/${firstHost.id}`, { headers }),
      );
      expect(unboundHost.status).toBe('pending');

      await page.screenshot({ path: testInfo.outputPath('bizscope-detail-bind-unbind.png'), fullPage: true });
    } finally {
      for (const hostId of createdHostIds.reverse()) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers });
      }
      if (createdScopeId) {
        await request.delete(`${apiBaseUrl}/business/bizscope/${createdScopeId}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('label management page loads without raw i18n keys', async ({ page }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    await page.goto('/business/cmdb/label', { waitUntil: 'networkidle' });
    await expect(page.locator('.page-container:not([data-testid="route-content-fallback"]):visible')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await page.locator('.governance-summary-bar .arco-btn').click();
    await expect(page.locator('.governance-insight-drawer')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar .arco-btn-primary')).toBeVisible();
    await expectNoVisibleCmdbI18nKeys(page);
    await page.screenshot({ path: testInfo.outputPath('cmdb-label-management-list.png'), fullPage: true });
    expect(consoleErrors).toEqual([]);
  });

  test('script marketplace page loads built-in read-only scripts without raw i18n keys', async ({ page }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    await page.goto('/business/cmdb/script', { waitUntil: 'networkidle' });
    await expect(page.locator('.page-container:not([data-testid="route-content-fallback"]):visible')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.search-toolbar')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
    const uptimeRow = page.getByRole('row').filter({ hasText: '系统运行时间' }).first();
    await expect(uptimeRow).toBeVisible();
    await expect(uptimeRow.getByText('只读', { exact: true })).toBeVisible();
    await expect(uptimeRow.getByRole('button', { name: '编辑' })).toHaveCount(0);
    await expect(uptimeRow.getByRole('button', { name: '删除' })).toHaveCount(0);
    await expectNoVisibleCmdbI18nKeys(page);
    await page.screenshot({ path: testInfo.outputPath('cmdb-script-marketplace.png'), fullPage: true });
    expect(consoleErrors).toEqual([]);
  });

  test('cmdb pages stay within a phone viewport', async ({ page }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/business/cmdb/host', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1),
      )
      .toBe(true);
    await page.screenshot({ path: testInfo.outputPath('cmdb-host-list-mobile.png'), fullPage: true });

    await page.goto('/business/cmdb/group', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('cmdb-group-list-mobile.png'), fullPage: true });

    await page.goto('/business/cmdb/label', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('cmdb-label-management-list-mobile.png'), fullPage: true });

    await page.goto('/business/cmdb/script', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '系统运行时间' }).first()).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1),
      )
      .toBe(true);
    await expectNoVisibleCmdbI18nKeys(page);
    await page.screenshot({ path: testInfo.outputPath('cmdb-script-marketplace-mobile.png'), fullPage: true });

    await page.goto('/business/business-scope', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('bizscope-list-mobile.png'), fullPage: true });
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('CMDB Business API Smoke', () => {
  test('host and group lifecycle validates labels, status, members, and cleanup', async ({ request }) => {
    const login = await loginByApi(request, adminCredentials);
    const headers = apiRequestHeaders(login);
    const token = `smoke-${Date.now()}`;
    const hostIds: number[] = [];
    const groupIds: number[] = [];

    await cleanupCmdbFixture(request, headers, token);

    try {
      const prodHost = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `cmdb-${token}-prod`,
            ip: `10.254.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            cpuCores: 4,
            memoryGb: 8,
            diskGb: 100,
            labels: [
              { key: 'env', val: 'production' },
              { key: 'biz', val: token },
              { key: 'region', val: 'east-1' },
            ],
            owner: 'cmdb-smoke',
            remark: token,
          },
        }),
      );
      hostIds.push(prodHost.id);
      expect(prodHost.status).toBe('pending');
      expect(prodHost.labelValues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: 'env', val: 'production' }),
          expect.objectContaining({ key: 'biz', val: token }),
        ]),
      );

      const testHost = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `cmdb-${token}-test`,
            ip: `10.253.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Debian 12',
            cpuCores: 2,
            memoryGb: 4,
            diskGb: 50,
            labels: [
              { key: 'env', val: 'test' },
              { key: 'biz', val: token },
              { key: 'region', val: 'east-1' },
            ],
            owner: 'cmdb-smoke',
            remark: token,
          },
        }),
      );
      hostIds.push(testHost.id);

      await expectBusinessSuccess<null>(
        await request.patch(`${apiBaseUrl}/business/cmdb/hosts/${prodHost.id}/status`, {
          headers,
          data: { status: 'online' },
        }),
      );

      const detail = await expectBusinessSuccess<CmdbHost>(
        await request.get(`${apiBaseUrl}/business/cmdb/hosts/${prodHost.id}`, { headers }),
      );
      expect(detail.status).toBe('online');

      const filtered = await expectBusinessSuccess<CmdbHostList>(
        await request.get(`${apiBaseUrl}/business/cmdb/hosts?keyword=${token}&status=online&page=1&pageSize=20`, {
          headers,
        }),
      );
      expect(filtered.items.map((item) => item.id)).toContain(prodHost.id);
      expect(filtered.items.map((item) => item.id)).not.toContain(testHost.id);

      const prodGroup = await expectBusinessSuccess<CmdbGroup>(
        await request.post(`${apiBaseUrl}/business/cmdb/groups`, {
          headers,
          data: {
            name: `cmdb-${token}-prod-group`,
            description: 'CMDB smoke production group',
            conditions: {
              operator: 'AND',
              rules: [
                { key: 'env', op: 'eq', val: 'production' },
                { key: 'biz', op: 'eq', val: token },
              ],
            },
          },
        }),
      );
      groupIds.push(prodGroup.id);
      expect(prodGroup.memberCount).toBe(1);

      const members = await expectBusinessSuccess<{ groupId: number; groupName: string; members: CmdbHost[] }>(
        await request.get(`${apiBaseUrl}/business/cmdb/groups/${prodGroup.id}/members`, { headers }),
      );
      expect(members.groupId).toBe(prodGroup.id);
      expect(members.members.map((item) => item.id)).toEqual([prodHost.id]);

      const updatedGroup = await expectBusinessSuccess<CmdbGroup>(
        await request.put(`${apiBaseUrl}/business/cmdb/groups/${prodGroup.id}`, {
          headers,
          data: {
            conditions: {
              operator: 'AND',
              rules: [
                { key: 'biz', op: 'eq', val: token },
                { key: 'env', op: 'in', val: 'production,test' },
              ],
            },
          },
        }),
      );
      expect(updatedGroup.memberCount).toBe(2);

      const invalidGroupResp = await request.post(`${apiBaseUrl}/business/cmdb/groups`, {
        headers,
        data: {
          name: `cmdb-${token}-invalid`,
          conditions: { operator: 'AND', rules: [] },
        },
      });
      expect(invalidGroupResp.ok()).toBeTruthy();
      const invalidPayload = (await invalidGroupResp.json()) as ApiEnvelope<unknown>;
      expect(invalidPayload.code).not.toBe(200);
      expect(invalidPayload.message).toContain('business.cmdb.group.');
    } finally {
      for (const id of groupIds.reverse()) {
        await request.delete(`${apiBaseUrl}/business/cmdb/groups/${id}`, { headers });
      }
      for (const id of hostIds.reverse()) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${id}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host list query validation and CSV preview enforce server-side rules', async ({ request }) => {
    const login = await loginByApi(request, adminCredentials);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-query-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    let hostId = 0;
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-b`,
            ip: `10.247.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            labels: [{ key: 'env', val: token }],
            remark: token,
          },
        }),
      );
      hostId = host.id;

      const sorted = await expectBusinessSuccess<CmdbHostList>(
        await request.get(
          `${apiBaseUrl}/business/cmdb/hosts?keyword=${token}&connectivityState=unknown&sortBy=hostname&sortOrder=asc&page=1&pageSize=10`,
          { headers },
        ),
      );
      expect(sorted.items.map((item) => item.id)).toEqual([hostId]);

      const invalidSortResp = await request.get(
        `${apiBaseUrl}/business/cmdb/hosts?sortBy=id%3Bdrop&sortOrder=asc`,
        { headers },
      );
      const invalidSortPayload = (await invalidSortResp.json()) as ApiEnvelope<unknown>;
      expect(invalidSortPayload.code).not.toBe(200);

      const csv = [
        'hostname,ip,sshPort,os,osVersion,cpuCores,memoryGb,diskGb,labels,businessScopeCode,deptId,owner,status,remark',
        `${token}-upload,10.247.200.200,22,linux,Ubuntu 24.04,2,4,50,env=${token},,,cmdb-query,pending,${token}`,
        `${token}-invalid,999.1.1.1,22,linux,,,,,,,,,,`,
      ].join('\n');
      const previewResp = await request.post(`${apiBaseUrl}/business/cmdb/hosts/import/preview`, {
        headers,
        multipart: {
          file: {
            name: 'cmdb-hosts.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(csv, 'utf8'),
          },
        },
      });
      const preview = await expectBusinessSuccess<{
        total: number;
        create: number;
        update: number;
        failed: number;
        applied: boolean;
      }>(previewResp);
      expect(preview.applied).toBe(false);
      expect(preview.total).toBe(2);
      expect(preview.create).toBe(1);
      expect(preview.failed).toBeGreaterThanOrEqual(1);
      const beforeImport = await expectBusinessSuccess<CmdbHostList>(
        await request.get(`${apiBaseUrl}/business/cmdb/hosts?keyword=${token}-upload&page=1&pageSize=10`, { headers }),
      );
      expect(beforeImport.total).toBe(0);
    } finally {
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host phase2 batch labels, collection runs and restore lifecycle work', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-phase2-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    const hostIds: number[] = [];
    try {
      const first = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-a`,
            ip: `10.246.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            labels: [{ key: 'legacy', val: 'old' }],
            remark: token,
          },
        }),
      );
      const second = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-b`,
            ip: `10.245.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            labels: [{ key: 'legacy', val: 'old' }],
            remark: token,
          },
        }),
      );
      hostIds.push(first.id, second.id);

      const batch = await expectBusinessSuccess<{ successCount: number; failedCount: number }>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts/batch/labels`, {
          headers,
          data: {
            hostIds: [first.id, second.id],
            addLabels: [{ key: 'env', val: token }],
            removeLabelKeys: ['legacy'],
          },
        }),
      );
      expect(batch.successCount).toBe(2);
      expect(batch.failedCount).toBe(0);

      const updatedHost = await expectBusinessSuccess<CmdbHost>(
        await request.get(`${apiBaseUrl}/business/cmdb/hosts/${first.id}`, { headers }),
      );
      expect(updatedHost.labelValues).toEqual(
        expect.arrayContaining([{ key: 'env', val: token }]),
      );
      expect(updatedHost.labelValues.some((item) => item.key === 'legacy')).toBeFalsy();

      // Collection without a host key fails closed but records a run.
      const failedCollect = await request.post(`${apiBaseUrl}/business/cmdb/hosts/${first.id}/collect`, {
        headers,
        data: {},
      });
      const failedPayload = (await failedCollect.json()) as ApiEnvelope<unknown>;
      expect(failedPayload.code).not.toBe(200);
      expect(failedPayload.message).toBe('business.cmdb.collect.sshHostKeyRequired');
      const runs = await expectBusinessSuccess<{ items: Array<{ status: string; errorKey?: string }> }>(
        await request.get(`${apiBaseUrl}/business/cmdb/hosts/${first.id}/collection-runs`, { headers }),
      );
      expect(runs.items[0]?.status).toBe('failed');
      expect(runs.items[0]?.errorKey).toBe('business.cmdb.collect.sshHostKeyRequired');

      // assigned/pending hosts may retire directly and retired hosts can restore.
      const retired = await expectBusinessSuccess<{ lifecycleState: string }>(
        await request.patch(`${apiBaseUrl}/business/cmdb/hosts/${first.id}/state`, {
          headers,
          data: { action: 'retire' },
        }),
      );
      expect(retired.lifecycleState).toBe('retired');
      await page.goto(`/business/cmdb/host/${first.id}`, { waitUntil: 'networkidle' });
      await expect(page.getByText('采集信息', { exact: true })).toBeVisible();
      await expect(page.getByText('失败').first()).toBeVisible();
      await expect(page.getByRole('button', { name: '恢复为待分配' })).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-phase2-collection.png'), fullPage: true });
      const restored = await expectBusinessSuccess<{ lifecycleState: string }>(
        await request.patch(`${apiBaseUrl}/business/cmdb/hosts/${first.id}/state`, {
          headers,
          data: { action: 'restore' },
        }),
      );
      expect(restored.lifecycleState).toBe('pending');
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.getByRole('button', { name: '分配' })).toBeVisible();
    } finally {
      for (const id of hostIds.reverse()) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${id}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host workbench runs guarded command and inspection and shows operation history', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-workbench-ui-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    let hostId = 0;
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-linux`,
            ip: `10.246.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            remark: token,
          },
        }),
      );
      hostId = host.id;

      await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'networkidle' });
      await expect(page.getByRole('button', { name: '单机命令' })).toBeVisible();
      await expect(page.getByRole('button', { name: '主机巡检' })).toBeVisible();
      await expect(page.locator('.form-section__title', { hasText: '运维工作台' }).first()).toBeVisible();

      await page.getByRole('button', { name: '单机命令' }).click();
      const commandModal = page.locator('.arco-modal').last();
      await expect(commandModal).toBeVisible();
      await expect(commandModal.getByText(/命令内容与输出不会保存/).first()).toBeVisible();
      await commandModal.locator('textarea').fill('id');
      await commandModal.getByRole('button', { name: '执行命令' }).click();
      await expect(commandModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-command-entry.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(commandModal).toBeHidden();

      await expect(
        page.locator('.cmdb-workbench-history__kind', { hasText: '单机命令' }).first(),
      ).toBeVisible();

      await page.getByRole('button', { name: '主机巡检' }).click();
      const inspectionModal = page.locator('.arco-modal').last();
      await expect(inspectionModal).toBeVisible();
      await expect(inspectionModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(inspectionModal).toBeHidden();

      await expect(
        page.locator('.cmdb-workbench-history__kind', { hasText: '主机巡检' }).first(),
      ).toBeVisible();
      const viewInspection = page.getByRole('button', { name: '查看巡检详情' }).first();
      await expect(viewInspection).toBeVisible();
      await viewInspection.click();
      const inspectionDetailModal = page.locator('.arco-modal').last();
      await expect(inspectionDetailModal).toBeVisible();
      await expect(inspectionDetailModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-workbench-history.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(inspectionDetailModal).toBeHidden();

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'networkidle' });
      await expect(page.locator('.form-section__title', { hasText: '运维工作台' }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: '单机命令' })).toBeVisible();
      await expect(page.getByRole('button', { name: '主机巡检' })).toBeVisible();
      await expect
        .poll(async () =>
          page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1),
        )
        .toBe(true);
      await page.getByRole('button', { name: '单机命令' }).click();
      const mobileCommandModal = page.locator('.arco-modal').last();
      await expect(mobileCommandModal).toBeVisible();
      await expect(
        mobileCommandModal.getByPlaceholder('输入要执行的单条 Shell 命令'),
      ).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-workbench-390.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(mobileCommandModal).toBeHidden();
    } finally {
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host detail exposes WebShell and file manager entry states', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-remote-ui-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    let hostId = 0;
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-linux`,
            ip: `10.244.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            remark: token,
          },
        }),
      );
      hostId = host.id;

      await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'networkidle' });
      const webshellButton = page.getByRole('button', { name: 'WebShell 终端' });
      const fileManagerButton = page.getByRole('button', { name: '文件管理' });
      await expect(webshellButton).toBeVisible();
      await expect(fileManagerButton).toBeVisible();

      await webshellButton.click();
      const webshellModal = page.locator('.arco-modal').last();
      await expect(webshellModal).toBeVisible();
      await expect(webshellModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-webshell-entry.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(webshellModal).toBeHidden();

      await fileManagerButton.click();
      const fileModal = page.locator('.arco-modal').last();
      await expect(fileModal).toBeVisible();
      await expect(fileModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await expect(fileModal.getByRole('button', { name: '重试' })).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-file-manager-entry.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(fileModal).toBeHidden();
    } finally {
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host list batch command and inspection modals isolate per-host results and render at 1440/390', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-batch-ui-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    const hostIds: number[] = [];
    try {
      for (const suffix of ['a', 'b']) {
        const host = await expectBusinessSuccess<CmdbHost>(
          await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
            headers,
            data: {
              hostname: `${token}-${suffix}`,
              ip: `10.243.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
              sshPort: 22,
              os: 'linux',
              osVersion: 'Ubuntu 24.04',
              remark: token,
            },
          }),
        );
        hostIds.push(host.id);
      }

      await page.goto('/business/cmdb/host', { waitUntil: 'networkidle' });
      const waitHostListWithKeyword = () =>
        page.waitForResponse(
          (response) =>
            response.request().method() === 'GET' &&
            response.url().includes('/business/cmdb/hosts?') &&
            response.url().includes('keyword='),
        );
      const searchInput = page.locator('.search-toolbar input').first();
      const initialSearch = waitHostListWithKeyword();
      await searchInput.fill(token);
      await initialSearch;
      const firstRow = page.getByRole('row').filter({ hasText: `${token}-a` }).first();
      const secondRow = page.getByRole('row').filter({ hasText: `${token}-b` }).first();
      await expect(firstRow).toBeVisible();
      await expect(secondRow).toBeVisible();
      const commandAction = page.getByRole('button', { name: '批量命令' });
      const inspectAction = page.getByRole('button', { name: '批量巡检' });
      await expect(commandAction).toBeDisabled();
      await expect(inspectAction).toBeDisabled();

      await firstRow.locator('.arco-checkbox-mask').first().click();
      await secondRow.locator('.arco-checkbox-mask').first().click();
      await expect(commandAction).toBeEnabled();
      await expect(inspectAction).toBeEnabled();

      await commandAction.click();
      const commandModal = page.locator('.arco-modal').last();
      await expect(commandModal).toBeVisible();
      await expect(commandModal.getByText('批量执行命令')).toBeVisible();
      await expect(commandModal.getByText(/命令将在所选主机/).first()).toBeVisible();
      await commandModal.getByPlaceholder('输入要执行的单条 Shell 命令').fill("printf 'batch-ui'");
      await commandModal.getByRole('button', { name: '开始执行' }).click();
      await expect(commandModal.getByText('共 2 台：成功 0 · 失败 2')).toBeVisible();
      await expect(commandModal.getByRole('row').filter({ hasText: `${token}-a` }).first()).toBeVisible();
      await expect(commandModal.getByRole('row').filter({ hasText: `${token}-b` }).first()).toBeVisible();
      await commandModal.getByRole('button', { name: '查看输出' }).first().click();
      await expect(commandModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-batch-command.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(commandModal).toBeHidden();

      await inspectAction.click();
      const inspectionModal = page.locator('.arco-modal').last();
      await expect(inspectionModal).toBeVisible();
      await expect(inspectionModal.getByText('批量主机巡检')).toBeVisible();
      await expect(inspectionModal.getByText(/固定只读基线 linux-baseline-v1/).first()).toBeVisible();
      await inspectionModal.getByRole('button', { name: '开始执行' }).click();
      await expect(inspectionModal.getByText('共 2 台：成功 0 · 失败 2')).toBeVisible();
      await inspectionModal.getByRole('button', { name: '查看巡检详情' }).first().click();
      await expect(inspectionModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await expect(inspectionModal.getByText('暂无检查项')).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-batch-inspection.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(inspectionModal).toBeHidden();

      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'networkidle' });
      const mobileSearch = waitHostListWithKeyword();
      await page.locator('.search-toolbar input').first().fill(token);
      await mobileSearch;
      await expect(firstRow).toBeVisible();
      await firstRow.locator('.arco-checkbox-mask').first().click();
      await expect(commandAction).toBeEnabled();
      await commandAction.click();
      const mobileModal = page.locator('.arco-modal').last();
      await expect(mobileModal).toBeVisible();
      await expect(mobileModal.getByRole('button', { name: '开始执行' })).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await expect
        .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
        .toBe(true);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-batch-command-390.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(mobileModal).toBeHidden();
    } finally {
      for (const id of hostIds.reverse()) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${id}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('host workbench enforces restricted role permissions across command, inspection and history UI', async ({ page, request }, testInfo) => {
    const admin = await loginByApi(request, adminCredentials);
    const adminHeaders = apiRequestHeaders(admin);
    const adminVerified = await verifiedApiHeaders(request, admin);
    const token = `cmdb-restricted-${Date.now()}`;
    await cleanupCmdbFixture(request, adminHeaders, token);
    const createdUsers: number[] = [];
    const createdRoles: number[] = [];
    let hostId = 0;
    try {
      const deptResponse = await request.get(`${apiBaseUrl}/system/dept/tree`, { headers: adminHeaders });
      const deptPayload = (await deptResponse.json()) as ApiEnvelope<Array<{ id: number }>>;
      const rootDeptId = deptPayload.data?.[0]?.id;
      expect(rootDeptId).toBeTruthy();

      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers: adminHeaders,
          data: {
            hostname: `${token}-linux`,
            ip: `10.247.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            deptId: rootDeptId,
            remark: token,
          },
        }),
      );
      hostId = host.id;

      // Seed one command and one inspection metadata row through the existing
      // fail-closed credential path so the history-only role has real rows.
      await request.post(`${apiBaseUrl}/business/cmdb/hosts/${host.id}/commands`, {
        headers: adminVerified,
        data: { command: 'id' },
      });
      await request.post(`${apiBaseUrl}/business/cmdb/hosts/${host.id}/inspections`, {
        headers: adminVerified,
        data: {},
      });

      type MenuNode = { id: number; path?: string; children?: MenuNode[] };
      const menuResponse = await request.get(`${apiBaseUrl}/system/menu/tree`, { headers: adminHeaders });
      const menuPayload = (await menuResponse.json()) as ApiEnvelope<MenuNode[]>;
      expect(menuPayload.code).toBe(200);
      const findMenuId = (nodes: MenuNode[]): number | undefined => {
        for (const node of nodes) {
          if (node.path === '/business/cmdb/host') return node.id;
          const child = node.children ? findMenuId(node.children) : undefined;
          if (child) return child;
        }
        return undefined;
      };
      const hostMenuId = findMenuId(menuPayload.data || []);
      expect(hostMenuId).toBeTruthy();

      const scenarios = [
        { key: 'detail-only', permissions: ['business:cmdb:host:view', 'business:cmdb:host:detail'] },
        { key: 'command-only', permissions: ['business:cmdb:host:view', 'business:cmdb:host:detail', 'business:cmdb:host:command-exec'] },
        { key: 'inspect-only', permissions: ['business:cmdb:host:view', 'business:cmdb:host:detail', 'business:cmdb:host:inspect'] },
        { key: 'history-only', permissions: ['business:cmdb:host:view', 'business:cmdb:host:detail', 'business:cmdb:host:history'] },
      ];
      const users: Array<{ key: string; credentials: { username: string; password: string } }> = [];

      for (const scenario of scenarios) {
        const role = await expectBusinessSuccess<{ id: number }>(
          await request.post(`${apiBaseUrl}/system/role`, {
            headers: adminVerified,
            data: {
              roleName: `${token}-${scenario.key}`,
              roleKey: `${token}-${scenario.key}`,
              dataScope: 'dept',
              menuIds: [hostMenuId],
              permissionKeys: scenario.permissions,
              sort: 99,
              status: 1,
            },
          }),
        );
        createdRoles.push(role.id);
        const credentials = {
          username: `${token}-${scenario.key}`,
          password: `Rt!${randomUUID()}`,
        };
        const user = await expectBusinessSuccess<{ id: number }>(
          await request.post(`${apiBaseUrl}/system/user`, {
            headers: adminVerified,
            data: {
              ...credentials,
              nickname: credentials.username,
              deptId: rootDeptId,
              roleIds: [role.id],
              status: 1,
            },
          }),
        );
        createdUsers.push(user.id);
        users.push({ key: scenario.key, credentials });
      }

      await page.addInitScript(() => {
        try {
          globalThis.localStorage?.removeItem('pantheon_auth_user');
        } catch {
          // Ignore opaque-origin storage failures.
        }
      });

      for (const scenario of users) {
        await page.context().clearCookies();
        const restrictedLogin = await loginByApi(page.request, scenario.credentials);
        await installClientSession(page, restrictedLogin);
        await page.setViewportSize({ width: 1440, height: 900 });
        const requests: Array<{ method: string; url: string }> = [];
        const listener = (req: import('@playwright/test').Request) => {
          const url = req.url();
          if (url.includes('/api/v1/business/cmdb/')) {
            requests.push({ method: req.method(), url });
          }
        };
        page.on('request', listener);
        await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'networkidle' });
        const container = page.locator('.page-container:not([data-testid="route-content-fallback"]):visible');
        await expect(container).toBeVisible();
        await expect(container).toContainText(host.hostname);
        await expectNoVisibleCmdbI18nKeys(page);

        const commandButton = page.getByRole('button', { name: '单机命令' });
        const inspectButton = page.getByRole('button', { name: '主机巡检' });
        const webshellButton = page.getByRole('button', { name: 'WebShell 终端' });
        const fileButton = page.getByRole('button', { name: '文件管理' });
        const workbenchTitle = page.locator('.form-section__title', { hasText: '运维工作台' });
        const historyForbidden = page.getByText('当前账号无权查看运维历史').first();
        const historyKind = page.locator('.cmdb-workbench-history__kind').first();
        await expect(page.getByRole('button', { name: '执行脚本' })).toHaveCount(0);

        if (scenario.key === 'detail-only') {
          await expect(workbenchTitle).toHaveCount(0);
          await expect(commandButton).toHaveCount(0);
          await expect(inspectButton).toHaveCount(0);
          await expect(webshellButton).toHaveCount(0);
          await expect(fileButton).toHaveCount(0);
          expect(requests.some((item) => item.url.includes('/commands'))).toBe(false);
          expect(requests.some((item) => item.url.includes('/inspections'))).toBe(false);
          expect(requests.some((item) => item.url.includes('/operations/history'))).toBe(false);
        } else {
          await expect(workbenchTitle).toBeVisible();
          expect(requests.some((item) => item.method === 'POST')).toBe(false);
          if (scenario.key === 'command-only') {
            await expect(commandButton).toBeVisible();
            await expect(inspectButton).toHaveCount(0);
            await expect(webshellButton).toHaveCount(0);
            await expect(fileButton).toHaveCount(0);
            await expect(historyForbidden).toBeVisible();
            expect(requests.some((item) => item.url.includes('/operations/history'))).toBe(false);
            await commandButton.click();
            const commandModal = page.locator('.arco-modal').last();
            await expect(commandModal).toBeVisible();
            await expect(commandModal.getByText(/命令内容与输出不会保存/).first()).toBeVisible();
            await commandModal.locator('textarea').fill('id');
            await commandModal.getByRole('button', { name: '执行命令' }).click();
            await expect(commandModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(commandModal).toBeHidden();
          } else if (scenario.key === 'inspect-only') {
            await expect(inspectButton).toBeVisible();
            await expect(commandButton).toHaveCount(0);
            await expect(webshellButton).toHaveCount(0);
            await expect(fileButton).toHaveCount(0);
            await expect(historyForbidden).toBeVisible();
            expect(requests.some((item) => item.url.includes('/commands'))).toBe(false);
            expect(requests.some((item) => item.url.includes('/operations/history'))).toBe(false);
            await inspectButton.click();
            const inspectionModal = page.locator('.arco-modal').last();
            await expect(inspectionModal).toBeVisible();
            await expect(inspectionModal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(inspectionModal).toBeHidden();
          } else {
            await expect(commandButton).toHaveCount(0);
            await expect(inspectButton).toHaveCount(0);
            await expect(webshellButton).toHaveCount(0);
            await expect(fileButton).toHaveCount(0);
            await expect(historyKind).toBeVisible();
            await expect(page.locator('.cmdb-workbench-history__kind', { hasText: '单机命令' }).first()).toBeVisible();
            await expect(page.locator('.cmdb-workbench-history__kind', { hasText: '主机巡检' }).first()).toBeVisible();
            expect(requests.some((item) => item.method !== 'GET')).toBe(false);
            const viewInspection = page.getByRole('button', { name: '查看巡检详情' }).first();
            await expect(viewInspection).toBeVisible();
            await viewInspection.click();
            const inspectionDetail = page.locator('.arco-modal').last();
            await expect(inspectionDetail).toBeVisible();
            await expect(inspectionDetail.getByText('主机未配置远程访问凭据').first()).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(inspectionDetail).toBeHidden();
          }
        }

        page.off('request', listener);
        await expect
          .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
          .toBe(true);
        await page.screenshot({
          path: testInfo.outputPath(`cmdb-restricted-${scenario.key}.png`),
          fullPage: true,
        });
        if (scenario.key === 'history-only') {
          await page.setViewportSize({ width: 390, height: 844 });
          await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'networkidle' });
          await expect(page.locator('.form-section__title', { hasText: '运维工作台' })).toBeVisible();
          await expect(historyKind).toBeVisible();
          await expect
            .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
            .toBe(true);
          await expectNoVisibleCmdbI18nKeys(page);
          await page.screenshot({
            path: testInfo.outputPath('cmdb-restricted-history-only-390.png'),
            fullPage: true,
          });
        }
      }
    } finally {
      const cleanupAdmin = await loginByApi(request, adminCredentials);
      const cleanupVerified = await verifiedApiHeaders(request, cleanupAdmin);
      const cleanupHeaders = apiRequestHeaders(cleanupAdmin);
      for (const userId of createdUsers) {
        await request.delete(`${apiBaseUrl}/system/user/${userId}`, { headers: cleanupVerified });
      }
      for (const roleId of createdRoles) {
        await request.delete(`${apiBaseUrl}/system/role/${roleId}`, { headers: cleanupVerified });
      }
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers: cleanupHeaders });
      }
      await cleanupCmdbFixture(request, cleanupHeaders, token);
    }
  });

  test('script marketplace CRUD, search, parameter/check editor and read-only built-ins work', async ({ page, request }, testInfo) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `script-ui-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    try {
      await page.goto('/business/cmdb/script', { waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      const builtinRow = page.getByRole('row').filter({ hasText: '系统运行时间' }).first();
      await expect(builtinRow).toBeVisible();
      await expect(builtinRow.getByText('只读', { exact: true })).toBeVisible();
      await expect(builtinRow.getByRole('button', { name: '编辑' })).toHaveCount(0);
      await expect(builtinRow.getByRole('button', { name: '删除' })).toHaveCount(0);

      const waitAnyScriptList = () =>
        page.waitForResponse(
          (response) =>
            response.request().method() === 'GET' &&
            response.url().includes('/business/cmdb/scripts'),
        );

      const searchInput = page.locator('.search-toolbar input').first();
      const emptySearch = waitAnyScriptList();
      await searchInput.fill(token);
      await emptySearch;
      await expect(page.getByText('暂无匹配的脚本').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);

      // Create one command script through the UI.
      await page.getByRole('button', { name: '新增' }).click();
      const createModal = page.locator('.arco-modal').last();
      await expect(createModal).toBeVisible();
      await createModal.locator('input[placeholder="uptime"]').fill(token);
      await createModal.getByLabel('名称').fill(`${token}-cmd`);
      await createModal.getByLabel('描述').fill('UI created command script');
      await createModal.getByLabel('命令模板').fill('uptime');
      const createResp = waitAnyScriptList();
      await createModal.getByRole('button', { name: '新增' }).click();
      await createResp;
      await expect(createModal).toBeHidden();
      let commandRow = page.getByRole('row').filter({ hasText: `${token}-cmd` }).first();
      await expect(commandRow).toBeVisible();
      await expect(commandRow.getByText('命令脚本')).toBeVisible();
      await expect(commandRow.getByText('租户自定义')).toBeVisible();

      // Edit the tenant script name and verify persisted version bump.
      await commandRow.getByRole('button', { name: '编辑' }).click();
      const editModal = page.locator('.arco-modal').last();
      await expect(editModal).toBeVisible();
      await editModal.getByLabel('名称').fill(`${token}-updated`);
      const updateResp = waitAnyScriptList();
      await editModal.getByRole('button', { name: '保存' }).click();
      await updateResp;
      await expect(editModal).toBeHidden();
      commandRow = page.getByRole('row').filter({ hasText: `${token}-updated` }).first();
      await expect(commandRow).toBeVisible();
      const apiListResp = await request.get(`${apiBaseUrl}/business/cmdb/scripts?keyword=${token}`, { headers });
      const apiList = await expectBusinessSuccess<Array<CmdbScript & { name: string; kind: string; body: string; version: number }>>(apiListResp);
      expect(apiList.some((item) => item.name === `${token}-updated` && item.kind === 'command' && item.body === 'uptime' && item.version === 2)).toBeTruthy();

      // Create one inspection script through the UI using the parameter/check editors.
      await page.getByRole('button', { name: '新增' }).click();
      const inspectionModal = page.locator('.arco-modal').last();
      await expect(inspectionModal).toBeVisible();
      await inspectionModal.locator('input[placeholder="uptime"]').fill(`${token}-insp`);
      await inspectionModal.getByLabel('名称').fill(`${token}-insp`);
      const kindItem = inspectionModal.locator('.arco-form-item').filter({ hasText: '脚本类型' }).first();
      await kindItem.locator('.arco-select-view').click();
      await page.locator('.arco-select-option:visible').filter({ hasText: '巡检脚本' }).click();
      await expect(inspectionModal.getByText('巡检检查项')).toBeVisible();
      await inspectionModal.getByRole('button', { name: '添加参数' }).click();
      const paramCard = inspectionModal.locator('.cmdb-script-editor-card').first();
      await paramCard.locator('label.cmdb-script-field').filter({ hasText: '参数标识' }).locator('input').fill('target');
      await paramCard.locator('label.cmdb-script-field').filter({ hasText: '默认值' }).locator('input').fill('/');
      await inspectionModal.getByRole('button', { name: '添加检查项' }).click();
      const checkCard = inspectionModal.locator('.cmdb-script-editor-card').filter({ hasText: '检查项 1' }).first();
      await checkCard.locator('label.cmdb-script-field').filter({ hasText: '检查标识' }).locator('input').fill('root');
      await checkCard.locator('label.cmdb-script-field').filter({ hasText: '检查命令' }).locator('input').fill('test -r {{target}}');
      const inspectionResp = waitAnyScriptList();
      await inspectionModal.getByRole('button', { name: '新增' }).click();
      await inspectionResp;
      await expect(inspectionModal).toBeHidden();
      const inspectionRow = page.getByRole('row').filter({ hasText: `${token}-insp` }).first();
      await expect(inspectionRow).toBeVisible();
      await expect(inspectionRow.getByText('巡检脚本')).toBeVisible();
      const inspectionDetailResp = await request.get(`${apiBaseUrl}/business/cmdb/scripts?keyword=${token}-insp`, { headers });
      const inspectionList = await expectBusinessSuccess<Array<CmdbScript & { kind: string; parameters: Array<{ key: string }>; checks: Array<{ id: string; command: string }> }>>(inspectionDetailResp);
      expect(inspectionList).toHaveLength(1);
      expect(inspectionList[0].kind).toBe('inspection');
      expect(inspectionList[0].parameters.map((item) => item.key)).toEqual(['target']);
      expect(inspectionList[0].checks).toEqual([
        expect.objectContaining({ id: 'root', command: 'test -r {{target}}' }),
      ]);

      // Delete both tenant scripts through the UI confirmation.
      await commandRow.getByRole('button', { name: '删除' }).click();
      const commandPop = page.locator('.arco-popconfirm:visible').last();
      await expect(commandPop).toBeVisible();
      const commandDeleteResp = waitAnyScriptList();
      await commandPop.getByRole('button', { name: '删除' }).click();
      await commandDeleteResp;
      await expect(page.getByRole('row').filter({ hasText: `${token}-updated` })).toHaveCount(0);

      await inspectionRow.getByRole('button', { name: '删除' }).click();
      const inspectionPop = page.locator('.arco-popconfirm:visible').last();
      await expect(inspectionPop).toBeVisible();
      const inspectionDeleteResp = waitAnyScriptList();
      await inspectionPop.getByRole('button', { name: '删除' }).click();
      await inspectionDeleteResp;
      await expect(page.getByText('暂无匹配的脚本').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-script-marketplace-crud.png'), fullPage: true });
      expect(consoleErrors).toEqual([]);
    } finally {
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('script marketplace hides write actions for a view-only restricted role', async ({ page, request }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    const admin = await loginByApi(request, adminCredentials);
    const adminHeaders = apiRequestHeaders(admin);
    const adminVerified = await verifiedApiHeaders(request, admin);
    const token = `script-restricted-${Date.now()}`;
    const createdUsers: number[] = [];
    const createdRoles: number[] = [];
    try {
      const menuResponse = await request.get(`${apiBaseUrl}/system/menu/tree`, { headers: adminHeaders });
      const menuPayload = (await menuResponse.json()) as ApiEnvelope<Array<{
        id: number;
        path?: string;
        children?: Array<{ id: number; path?: string; children?: unknown[] }>;
      }>>;
      const findMenuId = (nodes: Array<{ id: number; path?: string; children?: Array<{ id: number; path?: string; children?: unknown[] }> }>): number | undefined => {
        for (const node of nodes) {
          if (node.path === '/business/cmdb/script') return node.id;
          const child = node.children ? findMenuId(node.children as typeof nodes) : undefined;
          if (child) return child;
        }
        return undefined;
      };
      const scriptMenuId = findMenuId(menuPayload.data || []);
      expect(scriptMenuId).toBeTruthy();
      const role = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/system/role`, {
          headers: adminVerified,
          data: {
            roleName: `${token}-role`,
            roleKey: `${token}-role`,
            dataScope: 'dept',
            menuIds: [scriptMenuId],
            permissionKeys: ['business:cmdb:script:view'],
            sort: 99,
            status: 1,
          },
        }),
      );
      createdRoles.push(role.id);
      const credentials = { username: `${token}-user`, password: `Rt!${randomUUID()}` };
      const user = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/system/user`, {
          headers: adminVerified,
          data: {
            ...credentials,
            nickname: credentials.username,
            roleIds: [role.id],
            status: 1,
          },
        }),
      );
      createdUsers.push(user.id);
      await page.addInitScript(() => {
        try {
          globalThis.localStorage?.removeItem('pantheon_auth_user');
        } catch {
          // Ignore opaque-origin storage failures.
        }
      });
      await page.context().clearCookies();
      const restrictedLogin = await loginByApi(page.request, credentials);
      await installClientSession(page, restrictedLogin);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/cmdb/script', { waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      await expect(page.getByRole('row').filter({ hasText: '系统运行时间' }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: '新增' })).toHaveCount(0);
      const builtinRow = page.getByRole('row').filter({ hasText: '系统运行时间' }).first();
      await expect(builtinRow.getByRole('button', { name: '编辑' })).toHaveCount(0);
      await expect(builtinRow.getByRole('button', { name: '删除' })).toHaveCount(0);
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-script-marketplace-view-only.png'), fullPage: true });
      expect(consoleErrors).toEqual([]);
    } finally {
      for (const userId of createdUsers) {
        await request.delete(`${apiBaseUrl}/system/user/${userId}`, { headers: adminVerified });
      }
      for (const roleId of createdRoles) {
        await request.delete(`${apiBaseUrl}/system/role/${roleId}`, { headers: adminVerified });
      }
    }
  });

  test('host workbench runs built-in command and inspection scripts fail-closed and refreshes history', async ({ page, request }, testInfo) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `script-run-ui-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    let hostId = 0;
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-linux`,
            ip: `10.245.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            remark: token,
          },
        }),
      );
      hostId = host.id;
      await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'networkidle' });
      const runEntry = page.getByRole('button', { name: '执行脚本' });
      await expect(runEntry).toBeVisible();
      await runEntry.click();
      const modal = page.locator('.arco-modal').last();
      await expect(modal).toBeVisible();
      await expect(modal.getByText('目标主机').first()).toBeVisible();
      await expect(modal.getByText(/原始命令与输出不会保存/).first()).toBeVisible();
      const scriptSelect = modal.locator('.arco-select-view').first();
      await expect(scriptSelect).toBeVisible();

      await scriptSelect.click();
      await page.locator('.arco-select-option:visible').filter({ hasText: '系统运行时间 (uptime)' }).click();
      await expect(modal.getByText('该脚本无需参数，可直接运行')).toBeVisible();
      await modal.getByRole('button', { name: '运行脚本' }).click();
      await expect(modal.getByText('主机未配置远程访问凭据').first()).toBeVisible();

      await scriptSelect.click();
      await page.locator('.arco-select-option:visible').filter({ hasText: '磁盘使用率 (disk-usage)' }).click();
      const pathInput = modal.locator('.cmdb-script-run-field').filter({ hasText: '路径' }).locator('input').first();
      await expect(pathInput).toHaveValue('/');
      await pathInput.fill('');
      await modal.getByRole('button', { name: '运行脚本' }).click();
      await expect(modal.getByText('缺少必填脚本参数').first()).toBeVisible();
      await pathInput.fill('/var/log');
      await modal.getByRole('button', { name: '运行脚本' }).click();
      await expect(modal.getByText('主机未配置远程访问凭据').first()).toBeVisible();

      await scriptSelect.click();
      await page.locator('.arco-select-option:visible').filter({ hasText: 'Linux 基础就绪巡检 (linux-readiness)' }).click();
      await expect(modal.getByText('该脚本无需参数，可直接运行')).toBeVisible();
      await modal.getByRole('button', { name: '运行脚本' }).click();
      await expect(modal.getByText('主机未配置远程访问凭据').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-script-run.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();
      await expect(page.locator('.cmdb-workbench-history__kind', { hasText: '单机命令' }).first()).toBeVisible();
      await expect(page.locator('.cmdb-workbench-history__kind', { hasText: '主机巡检' }).first()).toBeVisible();

      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'networkidle' });
      await expect(runEntry).toBeVisible();
      await runEntry.click();
      const mobileModal = page.locator('.arco-modal').last();
      await expect(mobileModal).toBeVisible();
      await expect(mobileModal.locator('.arco-select-view').first()).toBeVisible();
      await expect
        .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
        .toBe(true);
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-host-script-run-390.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(mobileModal).toBeHidden();
      expect(consoleErrors).toEqual([]);
    } finally {
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('scheduled task center CRUD, preview, run-now history and state toggle work', async ({ page, request }, testInfo) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `schedule-ui-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    let hostId = 0;
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-linux`,
            ip: `10.246.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            remark: token,
          },
        }),
      );
      hostId = host.id;

      await page.goto('/business/cmdb/schedule', { waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
      await expect(page.getByText('暂无匹配的定时任务').first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);

      await page.getByRole('button', { name: '新增' }).click();
      const modal = page.locator('.arco-modal').last();
      await expect(modal).toBeVisible();
      await modal.getByLabel('任务名称').fill(token);
      const scriptItem = modal.locator('.arco-form-item').filter({ hasText: '执行脚本' }).first();
      await expect(scriptItem.locator('.arco-select')).not.toHaveClass(/arco-select-disabled/);
      await scriptItem.locator('.arco-select-view').click();
      await page
        .locator('.arco-select-option:visible')
        .filter({ hasText: '系统运行时间 (uptime)' })
        .click();
      const hostsItem = modal.locator('.arco-form-item').filter({ hasText: '目标主机' }).first();
      await hostsItem.locator('.arco-select-view').click();
      await page
        .locator('.arco-select-option:visible')
        .filter({ hasText: host.hostname })
        .click();
      await modal.locator('.cmdb-schedule-form__top').click();
      const cronInput = modal.getByLabel('Cron 表达式（5 段）');
      await cronInput.fill('*/5 * * * *');
      await modal.getByLabel('时区（IANA）').fill('UTC');
      const previewResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().includes('/business/cmdb/schedules/preview'),
      );
      await modal.getByRole('button', { name: '预览下次触发' }).click();
      await previewResponse;
      await expect(
        modal.locator('.cmdb-schedule-form__cron-preview .arco-tag').filter({ hasText: 'UTC' }),
      ).toBeVisible();
      await expect(modal.getByText('该脚本无需参数，可直接运行')).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('cmdb-schedule-form.png'), fullPage: true });

      const createResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith('/business/cmdb/schedules'),
      );
      await modal.getByRole('button', { name: '新增' }).click();
      await createResponse;
      await expect(modal).toBeHidden();
      let row = page.getByRole('row').filter({ hasText: token }).first();
      await expect(row).toBeVisible();
      await expect(row.getByText('系统运行时间')).toBeVisible();
      await expect(row.getByText('*/5 * * * *')).toBeVisible();
      await expect(row.getByText('已启用')).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-schedule-center.png'), fullPage: true });

      const runResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().includes('/business/cmdb/schedules/') &&
          response.url().endsWith('/run'),
      );
      await row.getByRole('button', { name: '立即执行' }).click();
      const runPayload = await expectBusinessSuccess<{
        status: string;
        errorKey: string;
        hostResults: Array<{ hostId: number; result: string; errorKey: string }>;
      }>(await runResponse);
      expect(runPayload.status).toBe('failed');
      expect(runPayload.errorKey).toBe('business.cmdb.remote.credentialRequired');
      expect(runPayload.hostResults[0].hostId).toBe(host.id);
      expect(runPayload.hostResults[0].result).toBe('failed');
      await expect
        .poll(async () =>
          (await page.getByRole('row').filter({ hasText: token }).first().innerText()).includes('失败'),
        )
        .toBe(true);
      row = page.getByRole('row').filter({ hasText: token }).first();
      await expect(row.getByText('主机未配置远程访问凭据').first()).toBeVisible();

      await row.getByRole('button', { name: '执行历史' }).click();
      const historyModal = page.locator('.arco-modal').last();
      await expect(historyModal).toBeVisible();
      await expect(historyModal.getByText('运行状态')).toBeVisible();
      await expect(historyModal.getByRole('row').filter({ hasText: '失败' }).first()).toBeVisible();
      await expect(historyModal.getByText(host.hostname).first()).toBeVisible();
      await expect(historyModal.getByText(/原始 stdout\/stderr/)).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('cmdb-schedule-history.png'),
        fullPage: true,
      });
      await historyModal.locator('.arco-modal-close-icon').click();
      await expect(historyModal).toBeHidden();

      const disableResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'PATCH' &&
          response.url().endsWith('/state'),
      );
      await row.getByRole('button', { name: '停用' }).click();
      await disableResponse;
      await expect
        .poll(async () =>
          (await page.getByRole('row').filter({ hasText: token }).first().innerText()).includes('已停用'),
        )
        .toBe(true);
      row = page.getByRole('row').filter({ hasText: token }).first();
      const enableResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'PATCH' &&
          response.url().endsWith('/state'),
      );
      await row.getByRole('button', { name: '启用' }).click();
      await enableResponse;
      await expect
        .poll(async () =>
          (await page.getByRole('row').filter({ hasText: token }).first().innerText()).includes('已启用'),
        )
        .toBe(true);

      row = page.getByRole('row').filter({ hasText: token }).first();
      await row.getByRole('button', { name: '编辑' }).click();
      const editModal = page.locator('.arco-modal').last();
      await expect(editModal).toBeVisible();
      await expect(editModal.getByText('系统运行时间 (uptime)').last()).toBeVisible();
      await editModal.getByLabel('任务名称').fill(`${token}-updated`);
      const updateResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().includes('/business/cmdb/schedules/'),
      );
      await editModal.getByRole('button', { name: '保存' }).click();
      await updateResponse;
      await expect(editModal).toBeHidden();
      row = page.getByRole('row').filter({ hasText: `${token}-updated` }).first();
      await expect(row).toBeVisible();

      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      await expect(page.getByRole('row').filter({ hasText: `${token}-updated` }).first()).toBeVisible();
      await expect
        .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
        .toBe(true);
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({
        path: testInfo.outputPath('cmdb-schedule-center-390.png'),
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload({ waitUntil: 'networkidle' });
      row = page.getByRole('row').filter({ hasText: `${token}-updated` }).first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '删除' }).click();
      const popconfirm = page.locator('.arco-popconfirm:visible').last();
      await expect(popconfirm).toBeVisible();
      const deleteResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          response.url().includes('/business/cmdb/schedules/'),
      );
      await popconfirm.getByRole('button', { name: '删除' }).click();
      await deleteResponse;
      await expect(page.getByRole('row').filter({ hasText: `${token}-updated` })).toHaveCount(0);
      expect(consoleErrors).toEqual([]);
    } finally {
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers });
      }
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('scheduled task center hides write actions for a view-only restricted role', async ({ page, request }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    const admin = await loginByApi(request, adminCredentials);
    const adminHeaders = apiRequestHeaders(admin);
    const adminVerified = await verifiedApiHeaders(request, admin);
    const token = `schedule-restricted-${Date.now()}`;
    const createdUsers: number[] = [];
    const createdRoles: number[] = [];
    let hostId = 0;
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers: adminHeaders,
          data: {
            hostname: `${token}-linux`,
            ip: `10.247.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            remark: token,
          },
        }),
      );
      hostId = host.id;
      const scheduleScripts = await expectBusinessSuccess<CmdbScript[]>(
        await request.get(`${apiBaseUrl}/business/cmdb/scripts?keyword=uptime`, {
          headers: adminHeaders,
        }),
      );
      const uptimeScript = scheduleScripts.find((item) => item.key === 'uptime');
      expect(uptimeScript).toBeTruthy();
      await expectBusinessSuccess(
        await request.post(`${apiBaseUrl}/business/cmdb/schedules`, {
          headers: adminHeaders,
          data: {
            name: token,
            description: 'restricted read-only schedule',
            scriptId: uptimeScript?.id,
            hostIds: [host.id],
            params: {},
            cronExpr: '*/5 * * * *',
            timezone: 'UTC',
            enabled: true,
          },
        }),
      );
      const menuResponse = await request.get(`${apiBaseUrl}/system/menu/tree`, {
        headers: adminHeaders,
      });
      const menuPayload = (await menuResponse.json()) as ApiEnvelope<
        Array<{
          id: number;
          path?: string;
          children?: Array<{ id: number; path?: string; children?: unknown[] }>;
        }>
      >;
      const findMenuId = (
        nodes: Array<{
          id: number;
          path?: string;
          children?: Array<{ id: number; path?: string; children?: unknown[] }>;
        }>,
      ): number | undefined => {
        for (const node of nodes) {
          if (node.path === '/business/cmdb/schedule') return node.id;
          const child = node.children ? findMenuId(node.children as typeof nodes) : undefined;
          if (child) return child;
        }
        return undefined;
      };
      const scheduleMenuId = findMenuId(menuPayload.data || []);
      expect(scheduleMenuId).toBeTruthy();
      const role = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/system/role`, {
          headers: adminVerified,
          data: {
            roleName: `${token}-role`,
            roleKey: `${token}-role`,
            dataScope: 'dept',
            menuIds: [scheduleMenuId],
            permissionKeys: ['business:cmdb:schedule:view'],
            sort: 99,
            status: 1,
          },
        }),
      );
      createdRoles.push(role.id);
      const credentials = { username: `${token}-user`, password: `Rt!${randomUUID()}` };
      const user = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/system/user`, {
          headers: adminVerified,
          data: {
            ...credentials,
            nickname: credentials.username,
            roleIds: [role.id],
            status: 1,
          },
        }),
      );
      createdUsers.push(user.id);
      await page.addInitScript(() => {
        try {
          globalThis.localStorage?.removeItem('pantheon_auth_user');
        } catch {
          // Ignore opaque-origin storage failures.
        }
      });
      await page.context().clearCookies();
      const restrictedLogin = await loginByApi(page.request, credentials);
      await installClientSession(page, restrictedLogin);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/cmdb/schedule', { waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      const restrictedRow = page.getByRole('row').filter({ hasText: token }).first();
      await expect(restrictedRow).toBeVisible();
      await expect(page.getByRole('button', { name: '新增' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '立即执行' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '停用' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '编辑' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '删除' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '执行历史' })).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({
        path: testInfo.outputPath('cmdb-schedule-center-view-only.png'),
        fullPage: true,
      });
      expect(consoleErrors).toEqual([]);
    } finally {
      for (const userId of createdUsers) {
        await request.delete(`${apiBaseUrl}/system/user/${userId}`, { headers: adminVerified });
      }
      for (const roleId of createdRoles) {
        await request.delete(`${apiBaseUrl}/system/role/${roleId}`, { headers: adminVerified });
      }
      if (hostId) {
        await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${hostId}`, { headers: adminHeaders });
      }
      await cleanupCmdbFixture(request, adminHeaders, token);
    }
  });

  test('agent management registers, reports real config, rotates token and toggles state', async ({ page, request }, testInfo) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `agent-ui-${Date.now()}`;
    await cleanupCmdbFixture(request, headers, token);
    try {
      const host = await expectBusinessSuccess<CmdbHost & { stateVersion: number }>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: `${token}-linux`,
            ip: `10.248.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            remark: token,
          },
        }),
      );
      await expectBusinessSuccess(
        await request.patch(`${apiBaseUrl}/business/cmdb/hosts/${host.id}/state`, {
          headers,
          data: { action: 'assign', expectedStateVersion: host.stateVersion },
        }),
      );

      await page.goto('/business/cmdb/agent', { waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
      await expect(page.getByRole('button', { name: '接入说明' }).first()).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);

      const hostsResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          response.url().includes('/business/cmdb/hosts?page=1&pageSize=100'),
      );
      await page.getByRole('button', { name: '新增' }).click();
      const formModal = page.getByRole('dialog', { name: '注册 Agent' });
      await expect(formModal).toBeVisible();
      await formModal.getByLabel('Agent 名称').fill(token);
      await hostsResponse;
      const hostItem = formModal.locator('.arco-form-item').filter({ hasText: '绑定主机' }).first();
      await expect(hostItem.locator('.arco-select')).not.toHaveClass(/arco-select-disabled/);
      await hostItem.locator('.arco-select-view').click();
      await page
        .locator('.arco-select-option:visible')
        .filter({ hasText: host.hostname })
        .click();
      await page.screenshot({ path: testInfo.outputPath('cmdb-agent-form.png'), fullPage: true });

      const createResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith('/business/cmdb/agents'),
      );
      await formModal.getByRole('button', { name: '新增' }).click();
      const createdAgent = await expectBusinessSuccess<{
        id: number;
        name: string;
        token: string;
        tokenHint: string;
      }>(await createResponse);
      expect(createdAgent.token).toMatch(/^pantheon_ca_/);
      await expect(formModal).toBeHidden();

      const tokenModal = page.getByRole('dialog', { name: 'Agent 创建成功' });
      await expect(tokenModal).toBeVisible();
      await expect(tokenModal.getByText('Agent 创建成功')).toBeVisible();
      await expect(tokenModal.getByText('令牌仅在此处显示一次', { exact: false })).toBeVisible();
      await expect(tokenModal.getByText('/api/v1/business/cmdb/agent/report')).toBeVisible();
      const shownToken = await tokenModal.getByLabel('一次性令牌').inputValue();
      expect(shownToken).toBe(createdAgent.token);
      await page.screenshot({ path: testInfo.outputPath('cmdb-agent-token.png'), fullPage: true });
      await tokenModal.getByRole('button', { name: '关闭' }).click();
      await expect(tokenModal).toBeHidden();

      let row = page.getByRole('row').filter({ hasText: token }).first();
      await expect(row).toBeVisible();
      await expect(row).toContainText(host.hostname);
      await expect(row).toContainText(createdAgent.tokenHint);
      await expect(row).toContainText('从未上报');

      // Real token-authenticated report endpoint (Bearer + CSRF double-submit).
      const csrfNonce = `agent-csrf-${Date.now()}`;
      const reportPayload = {
        agentVersion: 'smoke-agent-1.0',
        os: 'linux',
        osVersion: 'Ubuntu 24.04 Agent',
        cpuCores: 6,
        memoryGb: 12,
        diskGb: 120,
        installedComponents: [{ name: `${token}-pkg`, version: '1.2.3' }],
      };
      const reportResp = await fetch(`${apiBaseUrl}/business/cmdb/agent/report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${createdAgent.token}`,
          'X-CSRF-Token': csrfNonce,
          Cookie: `pantheon_csrf_token=${csrfNonce}`,
        },
        body: JSON.stringify(reportPayload),
      });
      expect(reportResp.status).toBe(200);
      const reportEnvelope = (await reportResp.json()) as ApiEnvelope<{
        reportCount: number;
        connectivityState: string;
        hostStatus: string;
      }>;
      expect(reportEnvelope.code).toBe(200);
      expect(reportEnvelope.data?.reportCount).toBe(1);
      expect(reportEnvelope.data?.connectivityState).toBe('reachable');
      expect(reportEnvelope.data?.hostStatus).toBe('online');

      await page.reload({ waitUntil: 'networkidle' });
      row = page.getByRole('row').filter({ hasText: token }).first();
      await expect(row).toContainText('上报正常');
      await expect(row).toContainText('smoke-agent-1.0');
      await expect(row.getByRole('cell', { name: '1', exact: true })).toBeVisible();
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-agent-center.png'), fullPage: true });

      // Rotation invalidates the old token and shows the new token once.
      await row.getByRole('button', { name: '轮换令牌' }).click();
      const rotatePopconfirm = page.locator('.arco-popconfirm:visible').last();
      await expect(rotatePopconfirm).toBeVisible();
      const rotateResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().includes('/business/cmdb/agents/') &&
          response.url().endsWith('/rotate'),
      );
      await rotatePopconfirm.getByRole('button', { name: '轮换令牌' }).click();
      const rotatedAgent = await expectBusinessSuccess<{ token: string }>(await rotateResponse);
      expect(rotatedAgent.token).not.toBe(createdAgent.token);
      const rotatedModal = page.getByRole('dialog', { name: '令牌轮换成功' });
      await expect(rotatedModal).toBeVisible();
      const rotatedShown = await rotatedModal.getByLabel('一次性令牌').inputValue();
      expect(rotatedShown).toBe(rotatedAgent.token);
      await rotatedModal.getByRole('button', { name: '关闭' }).click();
      await expect(rotatedModal).toBeHidden();

      const oldTokenResp = await fetch(`${apiBaseUrl}/business/cmdb/agent/report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${createdAgent.token}`,
          'X-CSRF-Token': csrfNonce,
          Cookie: `pantheon_csrf_token=${csrfNonce}`,
        },
        body: JSON.stringify(reportPayload),
      });
      const oldTokenPayload = (await oldTokenResp.json()) as ApiEnvelope<unknown>;
      expect(oldTokenPayload.code).toBe(401);
      expect(oldTokenPayload.message).toBe('business.cmdb.agent.unauthorized');

      // Disable and enable through the row actions.
      row = page.getByRole('row').filter({ hasText: token }).first();
      const disableResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'PATCH' &&
          response.url().endsWith('/state'),
      );
      await row.getByRole('button', { name: '禁用' }).click();
      await disableResponse;
      await expect
        .poll(async () =>
          (await page.getByRole('row').filter({ hasText: token }).first().innerText()).includes('已禁用'),
        )
        .toBe(true);
      row = page.getByRole('row').filter({ hasText: token }).first();
      const enableResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'PATCH' &&
          response.url().endsWith('/state'),
      );
      await row.getByRole('button', { name: '启用' }).click();
      await enableResponse;
      await expect
        .poll(async () =>
          (await page.getByRole('row').filter({ hasText: token }).first().innerText()).includes('已启用'),
        )
        .toBe(true);

      // Edit the display name without rotating the token.
      row = page.getByRole('row').filter({ hasText: token }).first();
      await row.getByRole('button', { name: '编辑' }).click();
      const editModal = page.getByRole('dialog', { name: '编辑 Agent' });
      await expect(editModal).toBeVisible();
      await editModal.getByLabel('Agent 名称').fill(`${token}-updated`);
      const updateResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().includes('/business/cmdb/agents/'),
      );
      await editModal.getByRole('button', { name: '保存' }).click();
      await updateResponse;
      await expect(editModal).toBeHidden();
      row = page.getByRole('row').filter({ hasText: `${token}-updated` }).first();
      await expect(row).toBeVisible();

      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      await expect(page.getByRole('row').filter({ hasText: `${token}-updated` }).first()).toBeVisible();
      await expect
        .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
        .toBe(true);
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({ path: testInfo.outputPath('cmdb-agent-center-390.png'), fullPage: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload({ waitUntil: 'networkidle' });

      row = page.getByRole('row').filter({ hasText: `${token}-updated` }).first();
      await row.getByRole('button', { name: '删除' }).click();
      const deletePopconfirm = page.locator('.arco-popconfirm:visible').last();
      await expect(deletePopconfirm).toBeVisible();
      const deleteResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          response.url().includes('/business/cmdb/agents/'),
      );
      await deletePopconfirm.getByRole('button', { name: '删除' }).click();
      await deleteResponse;
      await expect(page.getByRole('row').filter({ hasText: `${token}-updated` })).toHaveCount(0);
      expect(consoleErrors).toEqual([]);
    } finally {
      await cleanupCmdbFixture(request, headers, token);
    }
  });

  test('agent management hides write actions for a view-only restricted role', async ({ page, request }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    const admin = await loginByApi(request, adminCredentials);
    const adminHeaders = apiRequestHeaders(admin);
    const adminVerified = await verifiedApiHeaders(request, admin);
    const token = `agent-restricted-${Date.now()}`;
    const createdUsers: number[] = [];
    const createdRoles: number[] = [];
    try {
      const host = await expectBusinessSuccess<CmdbHost>(
        await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers: adminHeaders,
          data: {
            hostname: `${token}-linux`,
            ip: `10.249.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
            sshPort: 22,
            os: 'linux',
            osVersion: 'Ubuntu 24.04',
            remark: token,
          },
        }),
      );
      await expectBusinessSuccess(
        await request.post(`${apiBaseUrl}/business/cmdb/agents`, {
          headers: adminHeaders,
          data: { name: token, hostId: host.id },
        }),
      );
      const menuResponse = await request.get(`${apiBaseUrl}/system/menu/tree`, {
        headers: adminHeaders,
      });
      const menuPayload = (await menuResponse.json()) as ApiEnvelope<
        Array<{
          id: number;
          path?: string;
          children?: Array<{ id: number; path?: string; children?: unknown[] }>;
        }>
      >;
      const findMenuId = (
        nodes: Array<{
          id: number;
          path?: string;
          children?: Array<{ id: number; path?: string; children?: unknown[] }>;
        }>,
      ): number | undefined => {
        for (const node of nodes) {
          if (node.path === '/business/cmdb/agent') return node.id;
          const child = node.children ? findMenuId(node.children as typeof nodes) : undefined;
          if (child) return child;
        }
        return undefined;
      };
      const agentMenuId = findMenuId(menuPayload.data || []);
      expect(agentMenuId).toBeTruthy();
      const role = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/system/role`, {
          headers: adminVerified,
          data: {
            roleName: `${token}-role`,
            roleKey: `${token}-role`,
            dataScope: 'dept',
            menuIds: [agentMenuId],
            permissionKeys: ['business:cmdb:agent:view'],
            sort: 99,
            status: 1,
          },
        }),
      );
      createdRoles.push(role.id);
      const credentials = { username: `${token}-user`, password: `Rt!${randomUUID()}` };
      const user = await expectBusinessSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/system/user`, {
          headers: adminVerified,
          data: {
            ...credentials,
            nickname: credentials.username,
            roleIds: [role.id],
            status: 1,
          },
        }),
      );
      createdUsers.push(user.id);
      await page.addInitScript(() => {
        try {
          globalThis.localStorage?.removeItem('pantheon_auth_user');
        } catch {
          // Ignore opaque-origin storage failures.
        }
      });
      await page.context().clearCookies();
      const restrictedLogin = await loginByApi(page.request, credentials);
      await installClientSession(page, restrictedLogin);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/cmdb/agent', { waitUntil: 'networkidle' });
      await expect(page.locator('.governance-summary-bar')).toBeVisible();
      const restrictedRow = page.getByRole('row').filter({ hasText: token }).first();
      await expect(restrictedRow).toBeVisible();
      await expect(restrictedRow).toContainText(host.hostname);
      await expect(page.getByRole('button', { name: '新增' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '接入说明' })).toBeVisible();
      await expect(restrictedRow.getByRole('button', { name: '轮换令牌' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '禁用' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '编辑' })).toHaveCount(0);
      await expect(restrictedRow.getByRole('button', { name: '删除' })).toHaveCount(0);
      await expectNoVisibleCmdbI18nKeys(page);
      await page.screenshot({
        path: testInfo.outputPath('cmdb-agent-center-view-only.png'),
        fullPage: true,
      });
      expect(consoleErrors).toEqual([]);
    } finally {
      for (const userId of createdUsers) {
        await request.delete(`${apiBaseUrl}/system/user/${userId}`, { headers: adminVerified });
      }
      for (const roleId of createdRoles) {
        await request.delete(`${apiBaseUrl}/system/role/${roleId}`, { headers: adminVerified });
      }
      await cleanupCmdbFixture(request, adminHeaders, token);
    }
  });
});
