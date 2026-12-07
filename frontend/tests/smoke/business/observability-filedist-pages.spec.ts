import { expect, test, type APIResponse } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
} from '../helpers/auth';

type ApiEnvelope<T> = { code: number; data: T; message?: string };

async function expectSuccess<T>(response: APIResponse): Promise<T> {
  expect(response.ok()).toBeTruthy();
  const payload = await response.json() as ApiEnvelope<T>;
  expect(payload.code).toBe(200);
  return payload.data;
}

test.describe('Observability and file distribution Web smoke', () => {
  test.beforeEach(async ({ page }) => {
    const login = await loginByApi(page.request, adminCredentials);
    await installClientSession(page, login);
  });

  test('observability target, datasource, rule lifecycle is visible in the Web UI', async ({ page, request }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const login = await loginByApi(request, adminCredentials);
    // A fresh login revokes the previous session's business authorization, so
    // the browser must adopt this one instead of the beforeEach session.
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `web-observability-${Date.now()}`;

    const scope = await expectSuccess<{ id: number }>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: { code: token, name: token, environment: 'dev', status: 'active' },
      }),
    );
    const target = await expectSuccess<{ id: number }>(
      await request.post(`${apiBaseUrl}/business/observability/targets`, {
        headers,
        data: {
          businessScopeId: scope.id,
          targetType: 'host',
          targetName: `${token}-target`,
          endpoint: 'http://127.0.0.1:1',
          metricsPath: '/metrics',
        },
      }),
    );
    const datasource = await expectSuccess<{ id: number }>(
      await request.post(`${apiBaseUrl}/business/observability/datasources`, {
        headers,
        data: {
          name: `${token}-prometheus`,
          type: 'prometheus',
          // Datasource URLs pass the SSRF validator (private IPs and
          // non-observability ports are rejected); use a documentation IP.
          url: 'http://203.0.113.10:9090',
          accessMode: 'proxy',
          timeout: 1,
          isDefault: false,
        },
      }),
    );
    const rule = await expectSuccess<{ id: number }>(
      await request.post(`${apiBaseUrl}/business/observability/alert-rules`, {
        headers,
        data: {
          name: `${token}-rule`,
          datasourceId: datasource.id,
          enabled: true,
          query: 'up == 0',
          interval: 10,
          // The Go binding treats zero as missing for the required field.
          forDuration: 1,
          severity: 'warning',
        },
      }),
    );

    try {
      await page.goto('/business/observability/monitoring', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.system-list__table-card')).toContainText(`${token}-target`);
      await expect(page.locator('.system-list__table-card')).not.toContainText('business.observability');
      await page.screenshot({ path: testInfo.outputPath('observability-monitoring-desktop.png') });

      await page.goto('/business/observability/alerts', { waitUntil: 'domcontentloaded' });
      await page.getByRole('tab', { name: /告警规则|Alert Rules/i }).click();
      const ruleCard = page.locator('.arco-tabs-content-item-active .system-list__table-card');
      await expect(ruleCard).toContainText(`${token}-rule`);
      const ruleSwitch = ruleCard.getByRole('switch').first();
      await expect(ruleSwitch).toBeVisible();
      await ruleSwitch.click();
      await expect.poll(async () => {
        const detail = await expectSuccess<{ enabled: boolean }>(
          await request.get(`${apiBaseUrl}/business/observability/alert-rules/${rule.id}`, { headers }),
        );
        return detail.enabled;
      }).toBe(false);
      await page.screenshot({ path: testInfo.outputPath('observability-alerts-desktop.png') });

      await page.goto('/business/observability/logs', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.governance-summary-bar')).toContainText('日志中心');
      await expect(page.locator('.system-list__table-card')).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('observability-logs-desktop.png') });

      await page.goto('/business/observability/traces', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.governance-summary-bar')).toContainText('链路追踪');
      await expect(page.locator('.system-list__table-card')).toBeVisible();
      await expect(page.locator('body')).not.toContainText('business.observability');
      await page.screenshot({ path: testInfo.outputPath('observability-traces-desktop.png') });
    } finally {
      await request.delete(`${apiBaseUrl}/business/observability/alert-rules/${rule.id}`, { headers }).catch(() => undefined);
      await request.delete(`${apiBaseUrl}/business/observability/datasources/${datasource.id}`, { headers }).catch(() => undefined);
      await request.delete(`${apiBaseUrl}/business/observability/targets/${target.id}`, { headers }).catch(() => undefined);
      await request.delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers }).catch(() => undefined);
    }
  });

  test('observability centers remain usable in a phone viewport', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const destinations = [
      { path: '/business/observability/monitoring', title: '监控中心', screenshot: 'observability-monitoring-mobile.png' },
      { path: '/business/observability/alerts', title: '告警中心', screenshot: 'observability-alerts-mobile.png' },
      { path: '/business/observability/logs', title: '日志中心', screenshot: 'observability-logs-mobile.png' },
      { path: '/business/observability/traces', title: '链路追踪', screenshot: 'observability-traces-mobile.png' },
    ];
    for (const destination of destinations) {
      await page.goto(destination.path, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.governance-summary-bar')).toContainText(destination.title);
      await expect
        .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
        .toBe(true);
      await page.screenshot({ path: testInfo.outputPath(destination.screenshot) });
    }
  });

  test('file distribution Web UI uploads and removes a file', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 900 });
    const filename = `filedist-web-${Date.now()}.txt`;
    await page.goto('/business/filedist/files', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: '上传文件' })).toBeVisible();
    await page.getByRole('button', { name: '上传文件' }).click();
    const modal = page.locator('.arco-modal').last();
    await expect(modal).toBeVisible();
    await modal.locator('input[type="file"]').setInputFiles({
      name: filename,
      mimeType: 'text/plain',
      buffer: Buffer.from('file distribution web smoke', 'utf8'),
    });
    await modal.getByRole('button', { name: '确定' }).click();
    await expect(page.locator('.system-list__table-card')).toContainText(filename);

    const login = await loginByApi(page.request, adminCredentials);
    // The API login refreshes the shared browser cookie jar. Keep the page's
    // CSRF snapshot aligned before exercising mutating UI actions.
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const files = await expectSuccess<{ items: Array<{ id: number; fileName?: string; name?: string }> }>(
      await page.request.get(`${apiBaseUrl}/business/filedist/files?page=1&pageSize=100`, { headers }),
    );
    const uploaded = files.items.find((item) => (item.fileName || item.name) === filename);
    expect(uploaded).toBeTruthy();
    const taskToken = `filedist-detail-${Date.now()}`;
    const task = await expectSuccess<{ id: number }>(
      await page.request.post(`${apiBaseUrl}/business/filedist/tasks`, {
        headers,
        data: {
          name: taskToken,
          fileId: uploaded!.id,
          targets: [{ host: '127.0.0.1', port: 1, targetPath: '/tmp/smoke.txt', username: 'root', hostFingerprint: 'SHA256:test', maxRetries: 0 }],
        },
      }),
    );
    await page.goto(`/business/filedist/tasks/${task.id}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText(taskToken);
    await expect(page.locator('body')).not.toContainText('undefined');

    // Verify the tasks list route renders the task row.
    await page.goto('/business/filedist/tasks', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.system-list__table-card')).toContainText(taskToken);

    // The auto-started transfer to 127.0.0.1:1 settles as failed within a
    // couple of seconds. The backend rejects deleting a running task (409), so
    // wait for a terminal state before removing it — otherwise every run leaks
    // a task row into the database.
    await expect
      .poll(
        async () => {
          const detail = await expectSuccess<{ status: string }>(
            await page.request.get(`${apiBaseUrl}/business/filedist/tasks/${task.id}`, { headers }),
          );
          return detail.status;
        },
        { timeout: 20000 },
      )
      .not.toBe('running');
    const deletedTask = await expectSuccess<{ deleted: boolean }>(
      await page.request.delete(`${apiBaseUrl}/business/filedist/tasks/${task.id}`, { headers }),
    );
    expect(deletedTask.deleted).toBe(true);

    // Navigate to the files list by route, not by clicking the Arco tabs: the
    // active tab here is derived from the URL, and tab clicks race React
    // Router's asynchronous URL update — the previous tab's navigation can
    // land after the next click, leaving the file table hidden exactly when
    // the test tries to interact with it.
    await page.goto('/business/filedist/files', { waitUntil: 'domcontentloaded' });
    const row = page.locator('.arco-table-tr').filter({ hasText: filename }).first();
    await expect(row).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('filedist-files-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    // The layout reflow after the viewport change is observed through poll()
    // below; a fixed sleep would only mask it and flake under CI load.
    await expect
      .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
      .toBe(true);
    await page.screenshot({ path: testInfo.outputPath('filedist-files-mobile.png') });
    await page.setViewportSize({ width: 1440, height: 900 });
    await row.getByRole('button', { name: '删除' }).click();
    const deletion = page.waitForResponse((response) =>
      response.request().method() === 'DELETE' &&
      new URL(response.url()).pathname === `/api/v1/business/filedist/files/${uploaded!.id}`
    );
    await page.getByRole('button', { name: '确定' }).last().click();
    expect((await deletion).ok()).toBe(true);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.system-list__table-card')).not.toContainText(filename);
  });

  test('a synthetic host is visible across CMDB, business scope, and deployment UI', async ({
    page,
  }) => {
    const login = await loginByApi(page.request, adminCredentials);
    const headers = apiRequestHeaders(login);
    type CleanupResource = 'deploy/tasks' | 'deploy/packages' | 'cmdb/hosts' | 'bizscope';
    const created: Array<{ resource: CleanupResource; id: number }> = [];
    async function createFixture<T extends { id: number }>(
      resource: CleanupResource,
      response: APIResponse,
    ): Promise<T> {
      const fixture = await expectSuccess<T>(response);
      created.push({ resource, id: fixture.id });
      return fixture;
    }

    const token = `observability-host-${Date.now()}`;
    const ip = `10.245.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
    try {
      const scope = await createFixture<{ id: number }>(
        'bizscope',
        await page.request.post(`${apiBaseUrl}/business/bizscope`, {
          headers,
          data: { code: token, name: token, environment: 'prod', status: 'active' },
        }),
      );
      const host = await createFixture<{ id: number }>(
        'cmdb/hosts',
        await page.request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
          headers,
          data: {
            hostname: token,
            ip,
            os: 'linux',
            businessScopeId: scope.id,
            labels: [{ key: 'smoke', val: token }],
          },
        }),
      );
      const pkg = await createFixture<{ id: number }>(
        'deploy/packages',
        await page.request.post(`${apiBaseUrl}/business/deploy/packages`, {
          headers,
          data: {
            name: token,
            version: '1.0.0',
            installCommand: 'echo install',
            status: 'enabled',
          },
        }),
      );
      const task = await createFixture<{ id: number }>(
        'deploy/tasks',
        await page.request.post(`${apiBaseUrl}/business/deploy/tasks`, {
          headers,
          data: {
            name: token,
            packageId: pkg.id,
            businessScopeId: scope.id,
            targetType: 'host',
            targetIds: [host.id],
            executorType: 'manual',
          },
        }),
      );
      const preview = await expectSuccess<{ intentVersion: string; targetCount: number }>(
        await page.request.post(`${apiBaseUrl}/business/deploy/tasks/${task.id}/preview`, {
          headers,
          data: {},
        }),
      );
      expect(preview.targetCount).toBe(1);
      const started = await expectSuccess<{ hosts: Array<{ id: number }> }>(
        await page.request.post(`${apiBaseUrl}/business/deploy/tasks/${task.id}/start`, {
          headers: { ...headers, 'X-Idempotency-Key': `${token}-start` },
          data: { intentVersion: preview.intentVersion },
        }),
      );
      expect(started.hosts).toHaveLength(1);
      await expectSuccess(
        await page.request.post(
          `${apiBaseUrl}/business/deploy/task-hosts/${started.hosts[0].id}/result`,
          {
            headers,
            data: { status: 'success', stdout: 'smoke completed' },
          },
        ),
      );

      await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'networkidle' });
      await expect(page.getByRole('tab', { name: '主机详情' })).toBeVisible();
      await expect(page.locator('body')).toContainText(ip);
      await expect(page.locator('body')).toContainText(token);

      await page.goto(`/business/business-scope/${scope.id}`, { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: token })).toBeVisible();
      await expect(page.locator('body')).toContainText(ip);

      await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'domcontentloaded' });
      await expect(
        page.locator('.page-container:not([data-testid="route-content-fallback"]):visible'),
      ).toBeVisible();
      await expect(page.locator('body')).toContainText(ip);
    } finally {
      for (const { resource, id } of created.reverse()) {
        const response = await page.request.delete(`${apiBaseUrl}/business/${resource}/${id}`, {
          headers,
        });
        const payload = (await response.json()) as ApiEnvelope<unknown>;
        expect([200, 404]).toContain(response.status());
        expect([200, 404]).toContain(payload.code);
      }
    }
  });
});
