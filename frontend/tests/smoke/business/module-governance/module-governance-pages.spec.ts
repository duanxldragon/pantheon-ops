import { randomUUID } from 'node:crypto';
import { expect, test, type APIResponse, type TestInfo } from '@playwright/test';
import {
  adminCredentials,
  apiBaseUrl,
  apiRequestHeaders,
  installClientSession,
  installOperationToken,
  loginByApi,
  primeChineseLocale,
  verifiedApiHeaders,
} from '../../helpers/auth';

type ApiEnvelope<T> = { code: number; data: T; message?: string };

async function expectSuccess<T>(response: APIResponse): Promise<T> {
  const payload = (await response.json()) as ApiEnvelope<T>;
  expect(payload.code).toBe(200);
  return payload.data;
}

async function expectNoVisibleGovernanceI18nKeys(page: import('@playwright/test').Page) {
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/\bbusiness\.module_governance\.[A-Za-z0-9_.-]+\b/);
  expect(bodyText).not.toMatch(/\boperations\.module_governance\.[A-Za-z0-9_.-]+\b/);
}

async function expectNoHorizontalOverflow(page: import('@playwright/test').Page) {
  await expect
    .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
    .toBe(true);
}

async function capture(page: import('@playwright/test').Page, testInfo: TestInfo, name: string) {
  await expectNoHorizontalOverflow(page);
  await expectNoVisibleGovernanceI18nKeys(page);
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, { path: screenshotPath, contentType: 'image/png' });
}

async function loginAdminOnPage(page: import('@playwright/test').Page) {
  const login = await loginByApi(page.request, adminCredentials);
  await installClientSession(page, login);
  await installOperationToken(page, login.accessToken);
  await primeChineseLocale(page);
  return login;
}

test.describe('Module governance settings entry smoke', () => {
  test('admin page renders modules, integrations, diagnostics, confirm flow at 1440 and 390', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    await loginAdminOnPage(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/business/module-governance', { waitUntil: 'networkidle' });
    const container = page.locator('.page-container:not([data-testid="route-content-fallback"]):visible');
    await expect(container).toBeVisible();
    await expect(page.getByText('运维平台设置').first()).toBeVisible();
    await expect(page.getByText('模块启停与集成变更将在重启服务后生效；停用模块不会删除数据。')).toBeVisible();

    const cmdbRow = page.getByRole('row').filter({ hasText: 'business.cmdb' }).first();
    await expect(cmdbRow).toBeVisible();
    await expect(cmdbRow).toContainText('期望启用');
    await expect(page.getByText('需要重启后生效')).toHaveCount(0);
    await capture(page, testInfo, 'module-governance-modules-1440');

    // Disabling an optional module shows the data-retention confirm and marks desired state.
    const bizscopeRow = page.getByRole('row').filter({ hasText: 'business.bizscope' }).first();
    await expect(bizscopeRow).toBeVisible();
    await bizscopeRow.getByRole('button', { name: '停用' }).click();
    const popconfirm = page.locator('.arco-popconfirm:visible');
    await expect(popconfirm).toContainText('确认停用该模块？停用后不删除数据，需重启生效。');
    await capture(page, testInfo, 'module-governance-disable-confirm');
    await popconfirm.getByRole('button', { name: '确定' }).click();
    await expect(page.locator('.arco-message:visible').filter({ hasText: '配置已保存，重启后生效' }).first()).toBeVisible();
    await expect(bizscopeRow).toContainText('期望停用', { timeout: 15_000 });
    await expect(bizscopeRow.getByRole('button', { name: '启用' })).toBeVisible();
    // Restore the module so the shared ephemeral database stays at defaults.
    await bizscopeRow.getByRole('button', { name: '启用' }).click();
    await expect(popconfirm).toContainText('确认启用该模块？需重启生效。');
    await popconfirm.getByRole('button', { name: '确定' }).click();
    await expect(bizscopeRow).toContainText('期望启用', { timeout: 15_000 });

    // Integrations tab: required integration is locked and cannot be toggled.
    await page.getByRole('tab', { name: '模块集成' }).click();
    const requiredRow = page.getByRole('row').filter({ hasText: 'deploy.applications.state' }).first();
    await expect(requiredRow).toBeVisible();
    await expect(requiredRow).toContainText('必需集成，不可关闭');
    await expect(requiredRow.getByRole('button', { name: '停用' })).toHaveCount(0);
    const optionalRow = page.getByRole('row').filter({ hasText: 'cmdb.bizscope.ownership' }).first();
    await expect(optionalRow).toBeVisible();
    await expect(optionalRow.getByRole('button', { name: '停用' })).toBeVisible();
    await capture(page, testInfo, 'module-governance-integrations-1440');

    // Diagnostics tab renders module runtime diagnostics.
    await page.getByRole('tab', { name: '模块诊断' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'business.cmdb' }).first()).toBeVisible();
    await capture(page, testInfo, 'module-governance-diagnostics-1440');

    // Platform settings tab only links global business configuration guidance.
    await page.getByRole('tab', { name: '平台业务配置' }).click();
    await expect(page.getByText('密钥与凭据请继续在安全配置页面或凭据管理中维护。')).toBeVisible();

    // Mobile viewport stays within bounds without raw i18n keys.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('row').filter({ hasText: 'business.cmdb' }).first()).toBeVisible();
    await capture(page, testInfo, 'module-governance-modules-390');
  });

  test('dependency errors are explained and restricted roles get real 403', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    const admin = await loginAdminOnPage(page);
    const adminHeaders = apiRequestHeaders(admin);
    const adminVerified = await verifiedApiHeaders(page.request, admin);
    const token = `mg-restricted-${Date.now()}`;
    const createdUsers: number[] = [];
    const createdRoles: number[] = [];

    try {
      // Real backend dependency error: business.deploy requires business.applications.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/module-governance', { waitUntil: 'networkidle' });
      const applicationsRow = page.getByRole('row').filter({ hasText: 'business.applications' }).first();
      await expect(applicationsRow).toBeVisible();
      await applicationsRow.getByRole('button', { name: '停用' }).click();
      const popconfirm = page.locator('.arco-popconfirm:visible');
      await expect(popconfirm).toBeVisible();
      await popconfirm.getByRole('button', { name: '确定' }).click();
      await expect(
        page.locator('.arco-message:visible').filter({ hasText: '必需依赖模块未启用' }).first(),
      ).toBeVisible();
      await expect(applicationsRow).toContainText('期望启用');
      await capture(page, testInfo, 'module-governance-dependency-error-1440');

      // Restricted role with no module governance permission.
      const deptResponse = await page.request.get(`${apiBaseUrl}/system/dept/tree`, { headers: adminHeaders });
      const deptPayload = (await deptResponse.json()) as ApiEnvelope<Array<{ id: number }>>;
      const rootDeptId = deptPayload.data?.[0]?.id;
      expect(rootDeptId).toBeTruthy();

      const role = await expectSuccess<{ id: number }>(
        await page.request.post(`${apiBaseUrl}/system/role`, {
          headers: adminVerified,
          data: {
            roleName: token,
            roleKey: token,
            dataScope: 'dept',
            menuIds: [],
            permissionKeys: [],
            sort: 99,
            status: 1,
          },
        }),
      );
      createdRoles.push(role.id);
      const credentials = { username: token, password: `Rt!${randomUUID().replace(/-/g, '').slice(0, 12)}A1!` };
      const user = await expectSuccess<{ id: number }>(
        await page.request.post(`${apiBaseUrl}/system/user`, {
          headers: adminVerified,
          data: {
            ...credentials,
            nickname: token,
            deptId: rootDeptId,
            roleIds: [role.id],
            status: 1,
          },
        }),
      );
      createdUsers.push(user.id);

      const restricted = await loginByApi(request, credentials);
      const restrictedHeaders = apiRequestHeaders(restricted);
      for (const path of [
        '/business/module-governance/modules',
        '/business/module-governance/integrations',
        '/business/module-governance/diagnostics',
      ]) {
        const response = await request.get(`${apiBaseUrl}${path}`, { headers: restrictedHeaders });
        expect(response.status()).toBe(200);
        const payload = (await response.json()) as ApiEnvelope<unknown>;
        expect(payload.code).toBe(403);
      }
      const putResponse = await request.put(
        `${apiBaseUrl}/business/module-governance/modules/business.cmdb/state`,
        { headers: restrictedHeaders, data: { desiredState: 'disabled' } },
      );
      const putPayload = (await putResponse.json()) as ApiEnvelope<unknown>;
      expect(putPayload.code).toBe(403);

      // UI hides module governance for the restricted role and shows forbidden copy.
      await page.context().clearCookies();
      await installClientSession(page, restricted);
      await primeChineseLocale(page);
      await page.addInitScript(() => {
        try {
          globalThis.localStorage?.removeItem('pantheon_auth_user');
          globalThis.sessionStorage?.clear();
        } catch {
          // Ignore opaque-origin storage failures.
        }
      });
      await page.goto('/business/module-governance', { waitUntil: 'networkidle' });
      // The route guard denies the page before the component renders its own
      // forbidden copy; either way the page data must not load for this role.
      await expect(
        page.getByText(/没有访问当前页面的权限|没有查看模块治理的权限/).first(),
      ).toBeVisible();
      await expect(page.getByRole('row').filter({ hasText: 'business.cmdb' })).toHaveCount(0);
      await capture(page, testInfo, 'module-governance-forbidden-1440');
    } finally {
      const cleanupAdmin = await loginByApi(request, adminCredentials);
      const cleanupVerified = await verifiedApiHeaders(request, cleanupAdmin);
      for (const userId of createdUsers) {
        await request.delete(`${apiBaseUrl}/system/user/${userId}`, { headers: cleanupVerified });
      }
      for (const roleId of createdRoles) {
        await request.delete(`${apiBaseUrl}/system/role/${roleId}`, { headers: cleanupVerified });
      }
    }
  });
});
