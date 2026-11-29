import { writeFileSync } from 'node:fs';
import { expect, test as base, type APIRequestContext, type APIResponse } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
  type BrowserLoginResult,
} from '../../helpers/auth';

// One login per test: a second admin login revokes the first session when
// login.max_active_sessions_per_user=1, breaking the browser's cookie session.
const test = base.extend<{ login: BrowserLoginResult }>({
  login: [
    async ({ page }, use) => {
      const login = await loginByApi(page.request, adminCredentials);
      await installClientSession(page, login);
      await primeChineseLocale(page);
      await use(login);
    },
    { auto: true },
  ],
});

type Envelope<T> = { code: number; data: T; message?: string };
type BizScopeRow = { id: number };
type HostRow = { id: number };
type PackageRow = { id: number };
type TemplateRow = { id: number; steps?: Array<{ stepName: string; sort: number }> };
type TaskRow = { id: number; status: string; rollbackTaskId?: number; action?: string; hosts?: Array<{ id: number }> };

async function expectSuccess<T>(response: APIResponse): Promise<T> {
  const text = await response.text();
  expect(response.ok(), text.slice(0, 400)).toBeTruthy();
  const payload = JSON.parse(text) as Envelope<T>;
  expect(payload.code, text.slice(0, 400)).toBe(200);
  return payload.data;
}

async function createTemplateFixture(request: APIRequestContext, headers: Record<string, string>, token: string) {
  const scope = await expectSuccess<BizScopeRow>(
    await request.post(`${apiBaseUrl}/business/bizscope`, {
      headers,
      data: { code: token, name: `${token}-scope`, environment: 'dev', status: 'active' },
    }),
  );
  const pkg = await expectSuccess<PackageRow>(
    await request.post(`${apiBaseUrl}/business/deploy/packages`, {
      headers,
      data: { name: token, version: '1.0.0', installCommand: 'echo install', status: 'enabled' },
    }),
  );
  const template = await expectSuccess<TemplateRow>(
    await request.post(`${apiBaseUrl}/business/deploy/templates`, {
      headers,
      data: {
        name: token,
        version: 'v1',
        packageId: pkg.id,
        executionMode: 'orchestrated',
        defaultAction: 'install',
        status: 'enabled',
        steps: [
          { stepCode: 'first', stepName: '第一步', stepType: 'script', action: 'install', stepConfig: { script: 'echo one' }, sort: 1 },
          { stepCode: 'second', stepName: '第二步', stepType: 'script', action: 'install', stepConfig: { script: 'echo two' }, sort: 2 },
        ],
      },
    }),
  );
  return { scope, pkg, template };
}

async function createHost(request: APIRequestContext, headers: Record<string, string>, token: string, scopeId: number) {
  return expectSuccess<HostRow>(
    await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
      headers,
      data: {
        hostname: `${token}-host`,
        ip: `10.249.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
        os: 'linux',
        businessScopeId: scopeId,
      },
    }),
  );
}

async function createManualTask(
  request: APIRequestContext,
  headers: Record<string, string>,
  data: { name: string; businessScopeId: number; targetIds: number[]; templateId?: number; packageId?: number },
) {
  return expectSuccess<TaskRow>(
    await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
      headers,
      data: { ...data, targetType: 'host', executorType: 'manual' },
    }),
  );
}

async function previewAndStartTask(request: APIRequestContext, headers: Record<string, string>, taskId: number) {
  const preview = await expectSuccess<{ intentVersion: string }>(
    await request.post(`${apiBaseUrl}/business/deploy/tasks/${taskId}/preview`, { headers, data: {} }),
  );
  return expectSuccess<TaskRow>(
    await request.post(`${apiBaseUrl}/business/deploy/tasks/${taskId}/start`, {
      headers: { ...headers, 'X-Idempotency-Key': `${taskId}-${Date.now()}` },
      data: { intentVersion: preview.intentVersion },
    }),
  );
}

test.describe('Deploy template experience', () => {
  test.describe.configure({ timeout: 120_000 });

  test('moves steps with the keyboard-accessible controls and saves the new order', async ({ page, login }, testInfo) => {
    const headers = apiRequestHeaders(login);
    const token = `deploy-template-order-${Date.now()}`;
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    const fixture = await createTemplateFixture(page.request, headers, token);
    let createdHostId = 0;
    let createdTaskId = 0;

    try {
      await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
      await page.locator('.search-toolbar input').first().fill(token);
      await expect(page.getByText(token, { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: '编辑' }).first().click();

      const modal = page.locator('.arco-modal:visible').last();
      await expect(modal).toBeVisible();
      const stepNames = modal.locator('input[id*="stepName"]');
      await expect(stepNames).toHaveCount(2);
      await expect(stepNames.nth(0)).toHaveValue('第一步');
      await expect(stepNames.nth(1)).toHaveValue('第二步');

      const moveDown = modal.getByRole('button', { name: '下移步骤' });
      await expect(moveDown.first()).toBeEnabled();
      await expect(modal.getByRole('button', { name: '上移步骤' }).first()).toBeDisabled();
      await moveDown.first().press('Enter');

      await expect(stepNames.nth(0)).toHaveValue('第二步');
      await expect(stepNames.nth(1)).toHaveValue('第一步');
      await page.screenshot({ path: testInfo.outputPath('template-step-reorder-1440.png'), fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: testInfo.outputPath('template-step-reorder-390.png'), fullPage: true });

      await modal.getByRole('button', { name: '保存' }).click();
      await expect(modal).toBeHidden();

      const listed = await expectSuccess<{ items: TemplateRow[] }>(
        await page.request.get(`${apiBaseUrl}/business/deploy/templates?page=1&pageSize=20&keyword=${token}`, { headers }),
      );
      const saved = listed.items.find((item) => item.id === fixture.template.id);
      expect(saved?.steps?.sort((left, right) => left.sort - right.sort).map((step) => step.stepName))
        .toEqual(['第二步', '第一步']);

      // Reloaded order must reach the frozen preview plan the operator confirms.
      const host = await createHost(page.request, headers, token, fixture.scope.id);
      createdHostId = host.id;
      const task = await createManualTask(page.request, headers, {
        name: `${token}-task`,
        templateId: fixture.template.id,
        businessScopeId: fixture.scope.id,
        targetIds: [host.id],
      });
      createdTaskId = task.id;

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/deploy/task', { waitUntil: 'networkidle' });
      await page.locator('.search-toolbar input').first().fill(token);
      const row = page.getByRole('row').filter({ hasText: `${token}-task` }).first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '启动' }).click();
      await page.locator('.arco-popconfirm:visible').getByRole('button', { name: /确定|确认/ }).click();

      const preview = page.locator('.arco-modal:visible').last();
      await expect(preview).toContainText('执行前预览');
      await expect(preview.getByRole('button', { name: '确认并执行' })).toBeEnabled();
      const planSteps = preview.locator('.deploy-preview-plan .arco-collapse-item-header');
      await expect(planSteps).toHaveCount(2);
      await expect(planSteps.nth(0)).toContainText('第二步');
      await expect(planSteps.nth(1)).toContainText('第一步');
      await page.screenshot({ path: testInfo.outputPath('template-preview-order-1440.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: testInfo.outputPath('template-preview-order-390.png') });
      expect(consoleErrors).toEqual([]);
    } finally {
      if (createdTaskId) {
        await page.request.delete(`${apiBaseUrl}/business/deploy/tasks/${createdTaskId}`, { headers }).catch(() => undefined);
      }
      if (createdHostId) {
        await page.request.delete(`${apiBaseUrl}/business/cmdb/hosts/${createdHostId}`, { headers }).catch(() => undefined);
      }
      await page.request.delete(`${apiBaseUrl}/business/deploy/templates/${fixture.template.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/deploy/packages/${fixture.pkg.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/bizscope/${fixture.scope.id}`, { headers }).catch(() => undefined);
    }
  });

  test('retries business scope options after a load failure', async ({ page }, testInfo) => {
    // Keep failing until the retry click: StrictMode mounts the page twice in
    // development, so a one-shot abort would be healed by the second load.
    let blocked = true;
    let failures = 0;
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    await page.route('**/business/bizscope/options*', async (route) => {
      if (blocked) {
        failures += 1;
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    await page.goto('/business/deploy/task', { waitUntil: 'domcontentloaded' });
    // Scope options load when the create form opens, not on first page paint.
    await page.getByRole('button', { name: '新增' }).click();
    const alert = page.locator('.arco-alert').filter({ hasText: '业务域加载失败' });
    await expect(alert).toBeVisible();
    expect(failures).toBeGreaterThan(0);
    blocked = false;
    await page.keyboard.press('Escape');
    await expect(page.locator('.arco-modal:visible')).toHaveCount(0);
    await alert.getByRole('button', { name: '重试' }).click();
    await expect(alert).toBeHidden();
    // The aborted scope request is the only expected console noise.
    expect(consoleErrors.length).toBeGreaterThan(0);
    expect(consoleErrors.every((text) => /net::ERR_FAILED|Failed to load resource/.test(text))).toBeTruthy();
    writeFileSync(testInfo.outputPath('console-errors.json'), JSON.stringify(consoleErrors, null, 2));
  });

  test('shows a preview failure and recovers after an explicit refresh', async ({ page, login }, testInfo) => {
    const headers = apiRequestHeaders(login);
    const token = `deploy-template-preview-${Date.now()}`;
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    const fixture = await createTemplateFixture(page.request, headers, token);
    let createdHostId = 0;
    let createdTaskId = 0;
    // Keep failing until the refresh click: StrictMode mounts the review twice.
    let blocked = true;
    await page.route('**/business/deploy/tasks/*/preview', async (route) => {
      if (blocked) {
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    try {
      const host = await createHost(page.request, headers, token, fixture.scope.id);
      createdHostId = host.id;
      const task = await createManualTask(page.request, headers, {
        name: `${token}-task`,
        templateId: fixture.template.id,
        businessScopeId: fixture.scope.id,
        targetIds: [host.id],
      });
      createdTaskId = task.id;

      await page.goto('/business/deploy/task', { waitUntil: 'networkidle' });
      await page.locator('.search-toolbar input').first().fill(token);
      const row = page.getByRole('row').filter({ hasText: `${token}-task` }).first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '启动' }).click();
      await page.locator('.arco-popconfirm:visible').getByRole('button', { name: /确定|确认/ }).click();

      const preview = page.locator('.arco-modal:visible').last();
      await expect(preview.getByText('预览加载失败，请重试')).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('template-preview-error-1440.png') });

      blocked = false;
      await preview.getByRole('button', { name: '刷新预览' }).click();
      await expect(preview.locator('.deploy-preview-plan')).toBeVisible();
      await expect(preview.getByRole('button', { name: '确认并执行' })).toBeEnabled();
      // The aborted preview request is the only expected console noise.
      expect(consoleErrors.length).toBeGreaterThan(0);
      expect(consoleErrors.every((text) => /net::ERR_FAILED|Failed to load resource/.test(text))).toBeTruthy();
      writeFileSync(testInfo.outputPath('console-errors.json'), JSON.stringify(consoleErrors, null, 2));
    } finally {
      if (createdTaskId) {
        await page.request.delete(`${apiBaseUrl}/business/deploy/tasks/${createdTaskId}`, { headers }).catch(() => undefined);
      }
      if (createdHostId) {
        await page.request.delete(`${apiBaseUrl}/business/cmdb/hosts/${createdHostId}`, { headers }).catch(() => undefined);
      }
      await page.request.delete(`${apiBaseUrl}/business/deploy/templates/${fixture.template.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/deploy/packages/${fixture.pkg.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/bizscope/${fixture.scope.id}`, { headers }).catch(() => undefined);
    }
  });

  test('navigates between a task and its rollback draft', async ({ page, login }, testInfo) => {
    const headers = apiRequestHeaders(login);
    const token = `deploy-rollback-nav-${Date.now()}`;
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    const scope = await expectSuccess<BizScopeRow>(
      await page.request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: { code: token, name: token, environment: 'dev', status: 'active' },
      }),
    );
    const host = await createHost(page.request, headers, token, scope.id);
    const pkg = await expectSuccess<PackageRow>(
      await page.request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: token,
          version: '1.0.0',
          installCommand: 'echo install',
          uninstallCommand: 'echo uninstall',
          status: 'enabled',
        },
      }),
    );
    const task = await createManualTask(page.request, headers, {
      name: `${token}-task`,
      packageId: pkg.id,
      businessScopeId: scope.id,
      targetIds: [host.id],
    });
    let rollbackId = 0;

    try {
      const started = await previewAndStartTask(page.request, headers, task.id);
      expect(started.hosts?.[0]?.id).toBeTruthy();
      await expectSuccess(
        await page.request.post(`${apiBaseUrl}/business/deploy/task-hosts/${started.hosts![0].id}/result`, {
          headers,
          data: { status: 'success', stdout: 'rollback fixture' },
        }),
      );
      await expect.poll(async () => (
        await expectSuccess<TaskRow>(await page.request.get(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, { headers }))
      ).status, { timeout: 10_000 }).toBe('success');

      const rollback = await expectSuccess<TaskRow>(
        await page.request.post(`${apiBaseUrl}/business/deploy/tasks/${task.id}/rollback`, { headers }),
      );
      rollbackId = rollback.id;
      expect(rollback.rollbackTaskId).toBe(task.id);
      expect(rollback.status).toBe('draft');

      await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'networkidle' });
      await expect(page.getByText('回滚任务', { exact: true })).toBeVisible();
      const childLink = page.getByRole('link', { name: `#${rollback.id}` });
      await expect(childLink).toBeVisible();
      await page.getByText('回滚任务', { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('deploy-task-rollback-parent-1440.png') });

      await childLink.click();
      await expect(page).toHaveURL(new RegExp(`/business/deploy/task/${rollback.id}$`));
      await expect(page.getByText('回滚自任务', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: `#${task.id}` })).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      // At ≤768px the sider is a closed overlay drawer; leave it closed so the
      // rollback card is not obscured, and wait for its slide-out transition.
      await expect(page.locator('.app-shell--mobile-open')).toHaveCount(0);
      const sider = page.locator('.app-shell__sider');
      await expect.poll(async () => {
        const box = await sider.boundingBox();
        return box ? box.x + box.width : 1;
      }).toBeLessThanOrEqual(0);
      await page.getByText('回滚自任务', { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('deploy-task-rollback-child-390.png') });
      expect(consoleErrors).toEqual([]);
    } finally {
      if (rollbackId) {
        await page.request.delete(`${apiBaseUrl}/business/deploy/tasks/${rollbackId}`, { headers }).catch(() => undefined);
      }
      await page.request.delete(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers }).catch(() => undefined);
    }
  });
});
