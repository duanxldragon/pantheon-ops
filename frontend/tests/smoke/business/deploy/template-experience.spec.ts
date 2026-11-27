import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
} from '../../helpers/auth';

type Envelope<T> = { code: number; data: T; message?: string };
type BizScopeRow = { id: number };
type PackageRow = { id: number };
type TemplateRow = { id: number; steps?: Array<{ stepName: string; sort: number }> };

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

test.describe('Deploy template experience', () => {
  test.beforeEach(async ({ page }) => {
    const login = await loginByApi(page.request, adminCredentials);
    await installClientSession(page, login);
    await primeChineseLocale(page);
  });

  test('moves steps with the keyboard-accessible controls and saves the new order', async ({ page, request }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    const headers = apiRequestHeaders(login);
    const token = `deploy-template-order-${Date.now()}`;
    const fixture = await createTemplateFixture(request, headers, token);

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
        await request.get(`${apiBaseUrl}/business/deploy/templates?page=1&pageSize=20&keyword=${token}`, { headers }),
      );
      const saved = listed.items.find((item) => item.id === fixture.template.id);
      expect(saved?.steps?.sort((left, right) => left.sort - right.sort).map((step) => step.stepName))
        .toEqual(['第二步', '第一步']);
    } finally {
      await request.delete(`${apiBaseUrl}/business/deploy/templates/${fixture.template.id}`, { headers }).catch(() => undefined);
      await request.delete(`${apiBaseUrl}/business/deploy/packages/${fixture.pkg.id}`, { headers }).catch(() => undefined);
      await request.delete(`${apiBaseUrl}/business/bizscope/${fixture.scope.id}`, { headers }).catch(() => undefined);
    }
  });

  test('retries business scope options after a load failure', async ({ page }) => {
    // Keep failing until the retry click: StrictMode mounts the page twice in
    // development, so a one-shot abort would be healed by the second load.
    let blocked = true;
    let failures = 0;
    await page.route('**/business/bizscope/options*', async (route) => {
      if (blocked) {
        failures += 1;
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    await page.goto('/business/deploy/task', { waitUntil: 'domcontentloaded' });
    const alert = page.locator('.arco-alert').filter({ hasText: '业务域加载失败' });
    await expect(alert).toBeVisible();
    expect(failures).toBeGreaterThan(0);
    blocked = false;
    await alert.getByRole('button', { name: '重试' }).click();
    await expect(alert).toBeHidden();
  });
});
