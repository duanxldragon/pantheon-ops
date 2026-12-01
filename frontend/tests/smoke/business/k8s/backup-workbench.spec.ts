import { expect, test } from '@playwright/test';
import {
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
} from '../../helpers/auth';

async function expectNoVisibleBackupI18nKeys(page: import('@playwright/test').Page) {
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/\bbusiness\.k8s\.backup\.[A-Za-z0-9_.-]+\b/);
}

test.describe('Velero backup workbench', () => {
  test.beforeEach(async ({ page }) => {
    const login = await loginByApi(page.request, adminCredentials);
    await installClientSession(page, login);
    await primeChineseLocale(page);
  });

  test('syncs live Velero resources and exposes schedule editing and storage location state', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/business/k8s/backup', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/business\/k8s\/backup$/);
    await expect(page.locator('.governance-summary-bar')).toBeVisible();

    // Bind the page to the registered live cluster.
    await page.locator('.arco-select-view').first().click();
    await page.locator('.arco-select-option:visible').first().click();
    await expect(page.locator('.system-list__table-card')).toBeVisible();

    // Import the CRDs from the cluster through the product API.
    await page.getByRole('button', { name: '同步集群资源' }).click();
    await expect(page.locator('.arco-message')).toContainText('已同步', { timeout: 20_000 });
    // Wait for the live rows instead of capturing the loading placeholder.
    await expect(page.locator('.arco-table-tr').first()).toBeVisible({ timeout: 20_000 });
    await expectNoVisibleBackupI18nKeys(page);
    await page.screenshot({ path: testInfo.outputPath('velero-backups-desktop.png'), fullPage: false });

    // Schedules tab exposes the live schedule and its edit entry.
    await page.getByRole('tab', { name: /定时备份/ }).click();
    await expect(page.locator('.system-list__table-card')).toBeVisible();
    await expect(page.locator('.arco-table-tr').first()).toBeVisible();
    await expect(page.getByRole('button', { name: '新建定时备份' })).toBeVisible();
    await expectNoVisibleBackupI18nKeys(page);
    await page.screenshot({
      path: testInfo.outputPath('velero-schedules-desktop.png'),
      fullPage: false,
    });

    const firstEdit = page.getByRole('button', { name: '编辑' }).first();
    if (await firstEdit.isVisible().catch(() => false)) {
      await firstEdit.click();
      await expect(page.locator('.arco-modal')).toBeVisible();
      await expect(page.locator('.arco-modal input').first()).not.toHaveValue('');
      await page.getByRole('button', { name: '取消' }).click();
    }

    // Storage locations show provider validation state, including failures.
    await page.getByRole('tab', { name: /存储位置/ }).click();
    await expect(page.locator('.system-list__table-card')).toBeVisible();
    await expect(page.locator('.arco-table-tr').first()).toBeVisible();
    await expect(page.getByRole('button', { name: '新建存储位置' })).toBeVisible();
    await expect(page.locator('.arco-tag', { hasText: 'Available' }).first()).toBeVisible();
    await expectNoVisibleBackupI18nKeys(page);
    await page.screenshot({
      path: testInfo.outputPath('velero-locations-desktop.png'),
      fullPage: false,
    });

    // Narrow viewport keeps the page readable and free of raw keys.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/business/k8s/backup', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /筛选/ }).click();
    await page.locator('.arco-select-view').first().click();
    await page.locator('.arco-select-option:visible').first().click();
    // Arco closes the popover on an outside click, not on Escape.
    await page.mouse.click(20, 360);
    await expect(page.locator('.search-toolbar__popover')).toBeHidden();
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    // The cluster filter lives in the mobile drawer; wait for the live rows so
    // the screenshot shows data instead of the loading placeholder.
    await expect(page.locator('.arco-table-tr').first()).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
      .toBe(true);
    await expectNoVisibleBackupI18nKeys(page);
    await page.screenshot({
      path: testInfo.outputPath('velero-workbench-mobile.png'),
      fullPage: false,
    });
  });
});
