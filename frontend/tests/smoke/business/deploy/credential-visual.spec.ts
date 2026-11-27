import { expect, test } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
  type BrowserLoginResult,
} from '../../helpers/auth';

test.describe('Deploy credential visual states', () => {
  let login: BrowserLoginResult;
  let credentialId = 0;
  const token = `credential-visual-${Date.now()}`;

  test.beforeEach(async ({ page }) => {
    login = await loginByApi(page.request, adminCredentials);
    await installClientSession(page, login);
    await primeChineseLocale(page);
    const scopes = await page.request.get(`${apiBaseUrl}/business/bizscope/list?page=1&pageSize=1`, { headers: apiRequestHeaders(login) });
    const scopePayload = await scopes.json();
    const scopeId = scopePayload.data?.items?.[0]?.id;
    expect(scopeId).toBeTruthy();
    const created = await page.request.post(`${apiBaseUrl}/business/deploy/credentials`, {
      headers: apiRequestHeaders(login),
      data: {
        name: `${token}-row`,
        businessScopeId: scopeId,
        username: 'root',
        authMode: 'password',
        secret: 'fixture-secret-not-real',
      },
    });
    expect(created.ok()).toBeTruthy();
    const payload = await created.json();
    expect(payload.code).toBe(200);
    credentialId = payload.data.id;
  });

  test.afterEach(async ({ page }) => {
    if (credentialId) {
      await page.request.delete(`${apiBaseUrl}/business/deploy/credentials/${credentialId}`, {
        headers: apiRequestHeaders(login),
      }).catch(() => undefined);
    }
  });

  test('credential list/create/edit/error at desktop and mobile', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/business/deploy/credential', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.system-list__table')).toContainText(`${token}-row`);
    await page.screenshot({ path: testInfo.outputPath('credential-list-1440.png'), fullPage: true });

    await page.getByRole('button', { name: /新增|Add/ }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('.arco-modal-footer .arco-btn-primary').click();
    await expect(dialog.locator('.arco-form-message').first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('credential-create-error-1440.png'), fullPage: true });

    const items = dialog.locator('.arco-form-item');
    await items.nth(0).locator('input').fill(`${token}-ui`);
    await items.nth(1).locator('.arco-select').click();
    await page.locator('.arco-select-option').first().click();
    await items.nth(2).locator('input').fill('root');
    await items.nth(4).locator('input').fill('fixture-secret-not-real');
    await dialog.locator('.arco-modal-footer .arco-btn-primary').click();
    await expect(page.locator('.system-list__table')).toContainText(`${token}-ui`);
    await page.screenshot({ path: testInfo.outputPath('credential-create-success-1440.png'), fullPage: true });

    await page.locator('.system-list__table tbody tr').filter({ hasText: `${token}-row` }).getByRole('button', { name: /编辑|Edit/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('credential-edit-1440.png'), fullPage: true });
    await page.getByRole('dialog').getByRole('button', { name: /取消|Cancel/ }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('credential-list-390.png'), fullPage: true });
  });
});
