import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { expect, test as base, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
  verifiedApiHeaders,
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
type TemplateRow = {
  id: number;
  description: string;
  packageId: number;
  steps?: Array<{
    stepCode: string;
    stepName: string;
    packageId: number;
    templateCode?: string;
    templateParams?: Record<string, unknown>;
    sort: number;
    stepConfig?: { platformScripts?: Record<string, string> };
  }>;
};
type TaskRow = { id: number; status: string; rollbackTaskId?: number; action?: string; hosts?: Array<{ id: number }> };
type MenuRow = { id: number; path: string; children?: MenuRow[] };

const templatePage = '/business/deploy/template';
const templateApi = '/business/deploy/templates';
const templateListRequest = /\/api\/v1\/business\/deploy\/templates(?:\?.*)?$/;

async function expectSuccess<T>(response: Pick<APIResponse, 'text' | 'ok'>): Promise<T> {
  const text = await response.text();
  expect(response.ok(), text.slice(0, 400)).toBeTruthy();
  const payload = JSON.parse(text) as Envelope<T>;
  expect(payload.code, text.slice(0, 400)).toBe(200);
  return payload.data;
}

function findTemplateMenu(nodes: MenuRow[]): MenuRow | undefined {
  for (const node of nodes) {
    if (node.path === templatePage) return node;
    const match = findTemplateMenu(node.children ?? []);
    if (match) return match;
  }
}

async function createTemplateFixture(request: APIRequestContext, headers: Record<string, string>, token: string, joinSteps = false) {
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
          {
            stepCode: 'first', stepName: '第一步', stepType: 'script', action: 'install', sort: 1,
            stepConfig: { script: 'echo one', platformScripts: { redhat: 'echo redhat' } },
          },
          { stepCode: 'second', stepName: '第二步', stepType: 'script', action: 'install', stepConfig: { script: 'echo two' }, sort: 2 },
          ...(joinSteps ? [{
            stepCode: 'merge', stepName: '汇总步骤', stepType: 'script', action: 'install', sort: 3,
            dependencies: ['first', 'second'], stepConfig: { script: 'echo done' },
          }] : []),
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

async function withTemplateRole(
  page: Page,
  request: APIRequestContext,
  permissionKeys: string[],
  check: (fixture: {
    username: string;
    headers: Record<string, string>;
    create: (path: string, data: Record<string, unknown>) => Promise<number>;
    packageRequests: () => number;
  }) => Promise<void>,
) {
  const username = `template-role-${randomUUID().slice(0, 8)}`;
  const credentials = { username, password: `Role!${randomUUID()}` };
  const admin = await loginByApi(request, adminCredentials);
  const headers = apiRequestHeaders(admin);
  const menus = await expectSuccess<MenuRow[]>(await request.get(`${apiBaseUrl}/system/menu/tree`, { headers }));
  const [department] = await expectSuccess<Array<{ id: number }>>(await request.get(`${apiBaseUrl}/system/dept/tree`, { headers }));
  const menu = findTemplateMenu(menus);
  expect(menu).toBeDefined();
  const cleanup: Array<{ path: string; verified: boolean }> = [];

  async function create(path: string, data: Record<string, unknown>, verified = false) {
    const createHeaders = verified ? await verifiedApiHeaders(request, admin) : headers;
    const row = await expectSuccess<{ id: number }>(await request.post(`${apiBaseUrl}${path}`, { headers: createHeaders, data }));
    cleanup.unshift({ path: `${path}/${row.id}`, verified });
    return row.id;
  }

  try {
    const roleId = await create('/system/role', {
      roleName: username, roleKey: username, dataScope: 'all', status: 1,
      menuIds: [menu!.id], permissionKeys,
    }, true);
    await create('/system/user', {
      ...credentials, nickname: username, deptId: department.id, roleIds: [roleId], status: 1,
    }, true);
    const login = await loginByApi(page.request, credentials);
    await installClientSession(page, login);
    await primeChineseLocale(page);
    let requests = 0;
    page.on('request', (item) => {
      if (new URL(item.url()).pathname === '/api/v1/business/deploy/packages') requests += 1;
    });
    await check({ username, headers: apiRequestHeaders(login), create, packageRequests: () => requests });
  } finally {
    for (const { path, verified } of cleanup) {
      const deleteHeaders = verified ? await verifiedApiHeaders(request, admin) : headers;
      await expectSuccess(await request.delete(`${apiBaseUrl}${path}`, { headers: deleteHeaders }));
    }
  }
}

base('opens the template list without package access and denies writes', async ({ page, request }, testInfo) => {
  base.setTimeout(120_000);
  await withTemplateRole(page, request, ['business:deploy:template:list'], async ({ username, headers, create, packageRequests }) => {
    const template = {
      name: username, version: 'v1', executionMode: 'orchestrated', defaultAction: 'install', status: 'enabled',
      steps: [{ stepCode: 'first', stepName: '第一步', stepType: 'script', action: 'install', sort: 1, stepConfig: { script: 'echo ready' } }],
    };
    const templateId = await create(templateApi, template);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(templatePage, { waitUntil: 'domcontentloaded' });
    const row = page.getByRole('row').filter({ hasText: username });
    await expect(row).toBeVisible();
    expect(packageRequests()).toBe(0);
    await expect(page.locator('.arco-message-error')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '新增', exact: true })).toHaveCount(0);
    await expect(row.getByRole('button', { name: '编辑', exact: true })).toHaveCount(0);
    await expect(row.getByRole('checkbox')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('template-viewer-390.png') });

    const post = await page.request.post(`${apiBaseUrl}${templateApi}`, { headers, data: template });
    const put = await page.request.put(`${apiBaseUrl}${templateApi}/${templateId}`, { headers, data: template });
    expect(await post.json()).toMatchObject({ code: 403, message: 'permission.denied', data: null });
    expect(await put.json()).toMatchObject({ code: 403, message: 'permission.denied', data: null });
  });
});

base('preserves package bindings and parameters when a template editor cannot view packages', async ({ page, request }, testInfo) => {
  base.setTimeout(120_000);
  const permissions = ['business:deploy:template:list', 'business:deploy:template:update'];
  await withTemplateRole(page, request, permissions, async ({ username, headers, create, packageRequests }) => {
    const packageName = `${username}-nginx`;
    const packageId = await create('/business/deploy/packages', {
      name: packageName, version: '1.30.2', executionMode: 'fixed', templateCode: 'nginx_systemd',
      sourceFileName: 'nginx-1.30.2.tar.gz', status: 'enabled',
    });
    const binding = { packageId, stepType: 'package', action: 'install' };
    const first = {
      stepCode: 'first', stepName: '第一步', sort: 1,
      templateParams: { installRoot: '/data/nginx-first', serviceName: 'nginx-first', options: { retries: 0, enabled: false } },
    };
    const second = {
      stepCode: 'second', stepName: '第二步', sort: 2,
      templateParams: { installRoot: '/data/nginx-second', serviceName: 'nginx-second' },
    };
    const templateId = await create(templateApi, {
      name: username, version: 'v1', executionMode: 'orchestrated', defaultAction: 'install', status: 'enabled',
      packageId, steps: [{ ...binding, ...first }, { ...binding, ...second }],
    });

    const readTemplate = async () => expectSuccess<TemplateRow>(
      await page.request.get(`${apiBaseUrl}${templateApi}/${templateId}`, { headers }),
    );
    const checkSteps = (saved: TemplateRow, steps: Array<typeof first | typeof second>) => {
      expect(saved.packageId).toBe(packageId);
      expect(saved.steps?.map(({ stepCode, stepName, sort, packageId, templateCode, templateParams }) => (
        { stepCode, stepName, sort, packageId, templateCode, templateParams }
      ))).toEqual(steps.map((step) => ({ ...step, packageId, templateCode: 'nginx_systemd' })));
    };
    checkSteps(await readTemplate(), [first, second]);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(templatePage, { waitUntil: 'domcontentloaded' });
    const edit = page.getByRole('row').filter({ hasText: username }).getByRole('button', { name: '编辑', exact: true });
    const editor = page.getByRole('form', { name: '编辑任务模板' });
    const inspector = editor.getByRole('complementary');
    const save = editor.getByRole('button', { name: '保存', exact: true });

    await edit.click();
    await editor.getByRole('button', { name: '模板设置' }).click();
    const defaultPackage = inspector.getByRole('combobox', { name: '默认组件', exact: true });
    await expect(defaultPackage).toBeDisabled();
    await expect(defaultPackage.getByText(`${packageName} 1.30.2`, { exact: true })).toBeVisible();
    const description = '只更新模板说明';
    await inspector.getByRole('textbox', { name: '说明' }).fill(description);
    await save.click();
    await expect(editor).toBeHidden();
    const saved = await readTemplate();
    expect(saved.description).toBe(description);
    checkSteps(saved, [first, second]);

    await edit.click();
    await editor.locator('.react-flow__node').first().click();
    const stepPackage = inspector.getByRole('combobox', { name: '步骤组件', exact: true });
    await expect(stepPackage).toBeDisabled();
    await expect(stepPackage.getByText(`${packageName} 1.30.2`, { exact: true })).toBeVisible();
    const packageHint = inspector.getByText('当前无法选择软件组件。', { exact: true }).filter({ visible: true });
    await expect(packageHint).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('template-editor-no-packages-1440.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    const stepName = inspector.getByRole('textbox', { name: '步骤名称' });
    await packageHint.scrollIntoViewIfNeeded();
    await expect.poll(() => page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath('template-editor-no-packages-390.png') });
    await stepName.fill('已重命名步骤');
    await inspector.getByRole('textbox', { name: '步骤编码' }).fill('renamed');
    await inspector.getByRole('button', { name: '下移步骤' }).press('Enter');
    await save.click();
    await expect(editor).toBeHidden();
    checkSteps(await readTemplate(), [
      { ...second, sort: 1 },
      { ...first, stepCode: 'renamed', stepName: '已重命名步骤', sort: 2 },
    ]);
    expect(packageRequests()).toBe(0);
  });
});

test.describe('Deploy template experience', () => {
  test.describe.configure({ timeout: 120_000 });

  test('recovers from a list failure using one inline error', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let failList = true;
    await page.route(templateListRequest, async (route) => {
      if (failList) {
        await route.fulfill({ status: 500, json: { code: 500, message: 'request.failed' } });
      } else {
        await route.fulfill({ json: { code: 200, data: { items: [], total: 0 } } });
      }
    });

    await page.goto(templatePage, { waitUntil: 'domcontentloaded' });
    const retry = page.getByRole('main').getByRole('button', { name: '重试', exact: true });
    await expect(retry).toBeVisible();
    await expect(page.locator('.arco-message-error')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('template-error-390.png') });
    failList = false;
    await retry.click();
    await expect(page.getByText('暂无任务模板')).toBeVisible();
  });

  test('moves steps with the keyboard-accessible controls and saves the new order', async ({ page, login }, testInfo) => {
    const headers = apiRequestHeaders(login);
    const token = `deploy-template-order-${Date.now()}`;
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    const fixture = await createTemplateFixture(page.request, headers, token, true);
    let createdHostId = 0;
    let createdTaskId = 0;

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
      const filter = page.locator('.search-toolbar input').first();
      await filter.fill(token);
      const templateRow = page.getByRole('row').filter({ hasText: token });
      await expect(templateRow).toBeVisible();
      await templateRow.getByRole('button', { name: '编辑' }).click();

      const editor = page.getByRole('form', { name: '编辑任务模板' });
      const inspector = editor.getByRole('complementary');
      const canvas = editor.locator('.pantheon-graph-stage');
      const selectedStep = canvas.locator('.react-flow__node.selected');
      const configureStep = editor.getByRole('button', { name: '步骤配置' });
      const configureTemplate = editor.getByRole('button', { name: '模板设置' });
      const save = editor.getByRole('button', { name: '保存' });
      await expect(canvas).toBeVisible();
      await expect(filter).toBeHidden();
      await expect(inspector).toBeHidden();
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);
      const fullWidth = (await canvas.boundingBox())!.width;
      await page.screenshot({ path: testInfo.outputPath('template-canvas-1440.png') });

      await canvas.locator('.react-flow__node').first().click();
      const stepName = inspector.getByRole('textbox', { name: '步骤名称' });
      await expect(stepName).toHaveValue('第一步');
      await expect(inspector.getByRole('button', { name: '上移步骤' })).toBeDisabled();
      await inspector.getByRole('button', { name: '下移步骤' }).press('Enter');
      await expect(selectedStep).toContainText('2. 第一步');
      await expect(stepName).toHaveValue('第一步');
      await expect(inspector.getByRole('button', { name: '上移步骤' })).toBeEnabled();

      await configureTemplate.click();
      await expect(inspector.getByRole('textbox', { name: '模板名称' })).toHaveValue(token);
      await expect(selectedStep).toContainText('2. 第一步');
      await inspector.getByRole('button', { name: '关闭' }).click();
      await expect(inspector).toBeHidden();
      await expect(configureTemplate).toBeFocused();
      await expect.poll(async () => (await canvas.boundingBox())?.width).toBe(fullWidth);
      await expect(selectedStep).toContainText('2. 第一步');

      await editor.getByRole('button', { name: '新增步骤' }).click();
      await expect(canvas.locator('.react-flow__node')).toHaveCount(4);
      await expect(stepName).toBeFocused();
      await inspector.getByRole('button', { name: '删除', exact: true }).click();
      await page.locator('.arco-popconfirm:visible').getByRole('button', { name: /确定|确认/ }).click();
      await expect(canvas.locator('.react-flow__node')).toHaveCount(3);
      await expect(selectedStep).toContainText('3. 汇总步骤');
      await canvas.locator('.react-flow__node').filter({ hasText: '第一步' }).first().click();

      await page.setViewportSize({ width: 1280, height: 900 });
      const editorHeader = editor.locator('.page-header');
      await expect(editorHeader).toHaveCSS('flex-direction', 'row');
      const titleBox = (await editorHeader.getByRole('heading').boundingBox())!;
      const saveBox = (await save.boundingBox())!;
      expect(titleBox.x + titleBox.width).toBeLessThan(saveBox.x);
      expect(titleBox.y).toBeLessThan(saveBox.y + saveBox.height);
      expect(saveBox.y).toBeLessThan(titleBox.y + titleBox.height);
      await page.screenshot({ path: testInfo.outputPath('template-inspector-1280.png') });
      const script = inspector.getByRole('textbox', { name: '执行脚本', exact: true });
      await script.fill('');
      await configureStep.click();
      await expect(inspector).toBeHidden();
      await save.click();
      await expect(script).toBeFocused();
      await expect(editor).toBeVisible();
      await script.fill('echo one');

      let rejectSave = true;
      await page.route(`**/business/deploy/templates/${fixture.template.id}`, async (route) => {
        if (route.request().method() === 'PUT' && rejectSave) {
          rejectSave = false;
          await route.fulfill({ json: { code: 500, message: 'request.failed' } });
          return;
        }
        await route.continue();
      });
      await configureStep.click();
      await save.click();
      await expect(page.getByText('请求失败，请稍后重试')).toBeVisible();
      await expect(selectedStep).toContainText('2. 第一步');
      await expect(editor).toBeVisible();

      await page.setViewportSize({ width: 390, height: 844 });
      await expect(editorHeader).toHaveCSS('flex-direction', 'column');
      await expect.poll(async () => (await editor.boundingBox())!.x + (await editor.boundingBox())!.width).toBeLessThanOrEqual(391);
      await expect.poll(() => page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBeLessThanOrEqual(1);
      await expect(page.getByText('请求失败，请稍后重试')).toBeHidden();
      await page.screenshot({ path: testInfo.outputPath('template-canvas-390.png'), animations: 'disabled' });
      await configureStep.click();
      await expect(script).toHaveValue('echo one');
      await stepName.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('template-inspector-390.png') });

      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'dark');
      await page.screenshot({ path: testInfo.outputPath('template-inspector-dark-390.png'), animations: 'disabled' });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });

      await save.click();
      await expect(editor).toBeHidden();
      await expect(filter).toHaveValue(token);
      await expect(templateRow).toBeVisible();

      const listed = await expectSuccess<{ items: TemplateRow[] }>(
        await page.request.get(`${apiBaseUrl}/business/deploy/templates?page=1&pageSize=20&keyword=${token}`, { headers }),
      );
      const saved = listed.items.find((item) => item.id === fixture.template.id);
      expect(saved?.steps?.sort((left, right) => left.sort - right.sort).map((step) => step.stepName))
        .toEqual(['第二步', '第一步', '汇总步骤']);
      expect(saved?.steps?.[1].stepConfig?.platformScripts?.redhat).toBe('echo redhat');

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
      await expect(planSteps).toHaveCount(3);
      await expect(planSteps.nth(0)).toContainText('第二步');
      await expect(planSteps.nth(1)).toContainText('第一步');
      await expect(planSteps.nth(2)).toContainText('汇总步骤');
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

  test('drags a palette step and connects dependencies on the canvas', async ({ page, login }, testInfo) => {
    const headers = apiRequestHeaders(login);
    const token = `deploy-template-drag-${Date.now()}`;
    const fixture = await createTemplateFixture(page.request, headers, token, false);
    let putRequests = 0;
    const countPut = (request: { method: () => string; url: () => string }) => {
      if (
        request.method() === 'PUT' &&
        new URL(request.url()).pathname === `/api/v1/business/deploy/templates/${fixture.template.id}`
      ) {
        putRequests += 1;
      }
    };
    page.on('request', countPut);

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
      const filter = page.locator('.search-toolbar input').first();
      await filter.fill(token);
      const row = page.getByRole('row').filter({ hasText: token });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '编辑' }).click();

      const editor = page.getByRole('form', { name: '编辑任务模板' });
      const canvas = editor.locator('.pantheon-graph-stage');
      const dropZone = editor.locator('.deploy-template-workbench__canvas-shell');
      const inspector = editor.getByRole('complementary');
      const closeInspectorIfOpen = async () => {
        if (await inspector.isVisible()) {
          await inspector.getByRole('button', { name: '关闭' }).click();
        }
        await expect(inspector).toBeHidden();
      };
      await expect(canvas.locator('.react-flow__node')).toHaveCount(2);

      await editor.locator('.deploy-template-workbench__palette-item').nth(0).click();
      await expect(canvas.locator('.react-flow__node')).toHaveCount(3);
      await inspector.getByRole('button', { name: '删除', exact: true }).click();
      await page.locator('.arco-popconfirm:visible').getByRole('button', { name: /确定|确认/ }).click();
      await expect(canvas.locator('.react-flow__node')).toHaveCount(2);

      await editor.locator('.deploy-template-workbench__palette-item').nth(1).dragTo(dropZone);
      await expect(canvas.locator('.react-flow__node')).toHaveCount(3);
      await inspector.getByRole('button', { name: '删除', exact: true }).click();
      await page.locator('.arco-popconfirm:visible').getByRole('button', { name: /确定|确认/ }).click();
      await expect(canvas.locator('.react-flow__node')).toHaveCount(2);
      await closeInspectorIfOpen();

      await canvas.locator('.react-flow__node[data-id="step-0"]').focus();
      await page.keyboard.press('Enter');
      await expect(inspector).toBeVisible();
      await expect(inspector.getByRole('textbox', { name: '步骤名称', exact: true })).toHaveValue('第一步');
      await inspector.getByRole('button', { name: '关闭' }).click();
      await expect(inspector).toBeHidden();

      const handlesInsideCanvas = async () => {
        const canvasBox = await canvas.boundingBox();
        if (!canvasBox) return false;
        const handles = canvas.locator('.react-flow__handle');
        const count = await handles.count();
        if (count === 0) return false;
        for (let index = 0; index < count; index += 1) {
          const box = await handles.nth(index).boundingBox();
          if (!box) return false;
          if (
            box.x < canvasBox.x ||
            box.x + box.width > canvasBox.x + canvasBox.width ||
            box.y < canvasBox.y ||
            box.y + box.height > canvasBox.y + canvasBox.height
          ) {
            return false;
          }
        }
        return true;
      };
      const canvasLayoutSignature = () =>
        canvas.evaluate((element) =>
          Array.from(
            element.querySelectorAll(
              '.react-flow__node[data-id], .react-flow__handle, .react-flow__edge[data-id]',
            ),
          )
            .map((item) => {
              const rect = item.getBoundingClientRect();
              const id = item.getAttribute('data-id') || item.tagName;
              return `${id}:${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.width)},${Math.round(rect.height)}`;
            })
            .join('|'),
        );
      const waitForCanvasSettled = async () => {
        let previousSignature = '';
        await expect.poll(async () => {
          if (!(await handlesInsideCanvas())) return false;
          const signature = await canvasLayoutSignature();
          const stable = signature.length > 0 && signature === previousSignature;
          previousSignature = signature;
          return stable;
        }, { timeout: 5000, intervals: [220] }).toBe(true);
      };
      const connect = async (from: string, to: string) => {
        await waitForCanvasSettled();
        const source = canvas.locator(`.react-flow__node[data-id="${from}"] .react-flow__handle.source`);
        const target = canvas.locator(`.react-flow__node[data-id="${to}"] .react-flow__handle.target`);
        await expect(source).toBeVisible();
        await expect(target).toBeVisible();
        const sourceBox = await source.boundingBox();
        const targetBox = await target.boundingBox();
        expect(sourceBox).not.toBeNull();
        expect(targetBox).not.toBeNull();
        await page.mouse.move(sourceBox!.x + sourceBox!.width / 2, sourceBox!.y + sourceBox!.height / 2);
        await page.mouse.down();
        await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, { steps: 12 });
        await page.mouse.up();
      };
      const selectEdge = async (edgeId: string) => {
        await waitForCanvasSettled();
        const edge = canvas.locator(`.react-flow__edge[data-id="${edgeId}"]`);
        await expect(edge).toHaveCount(1);
        await canvas.scrollIntoViewIfNeeded();
        const box = await edge.locator('.react-flow__edge-interaction').boundingBox();
        expect(box).not.toBeNull();
        await page.mouse.click(box!.x + 8, box!.y);
      };

      await connect('step-0', 'step-1');
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(1);
      await selectEdge('edge-0-1');
      await editor.getByRole('button', { name: '删除依赖边', exact: true }).click();
      await page.locator('.arco-popconfirm:visible').getByRole('button', { name: /确定|确认/ }).click();
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(0);
      await closeInspectorIfOpen();

      await connect('step-0', 'step-1');
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(1);
      await selectEdge('edge-0-1');
      await page.keyboard.press('Delete');
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(0);
      await closeInspectorIfOpen();

      await connect('step-0', 'step-1');
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(1);
      await canvas.locator('.react-flow__edge[data-id="edge-0-1"]').focus();
      await page.keyboard.press('Enter');
      await expect(editor.getByRole('button', { name: '删除依赖边', exact: true })).toBeVisible();
      await page.keyboard.press('Delete');
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(0);
      await closeInspectorIfOpen();

      await connect('step-0', 'step-1');
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(1);
      await connect('step-1', 'step-0');
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);
      await expect(canvas.locator('.pantheon-graph-node.is-status-danger')).toHaveCount(2);

      await editor.getByRole('button', { name: '保存', exact: true }).click();
      await expect(page.locator('.arco-message-error').filter({ hasText: '循环依赖' })).toBeVisible();
      expect(putRequests).toBe(0);

      await selectEdge('edge-1-0');
      await editor.getByRole('button', { name: '删除依赖边', exact: true }).click();
      await page.locator('.arco-popconfirm:visible').getByRole('button', { name: /确定|确认/ }).click();
      await expect(canvas.locator('.react-flow__edge')).toHaveCount(1);
      await expect(canvas.locator('.pantheon-graph-node.is-status-danger')).toHaveCount(0);
      await waitForCanvasSettled();

      await canvas.locator('.react-flow__node[data-id="step-0"]').click();
      await expect(inspector).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('template-drag-light-1440.png') });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.screenshot({ path: testInfo.outputPath('template-drag-light-1280.png') });

      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'dark');
      await page.screenshot({ path: testInfo.outputPath('template-drag-dark-1280.png') });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({ path: testInfo.outputPath('template-drag-dark-1440.png') });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(() => page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBeLessThanOrEqual(1);
      await editor.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('template-drag-dark-390.png'), animations: 'disabled' });

      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
      await page.screenshot({ path: testInfo.outputPath('template-drag-light-390.png'), animations: 'disabled' });

      await page.setViewportSize({ width: 720, height: 450 });
      await expect(editor.locator('.deploy-template-workbench__palette')).toBeVisible();
      await expect(canvas).toBeVisible();
      await expect.poll(() => page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath('template-drag-zoom200-720.png'), animations: 'disabled' });

      await page.setViewportSize({ width: 1440, height: 900 });
      const savedResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname === `/api/v1/business/deploy/templates/${fixture.template.id}` &&
        response.request().method() === 'PUT',
      );
      await editor.getByRole('button', { name: '保存', exact: true }).click();
      await expectSuccess<TemplateRow>(await savedResponse);
      const saved = await expectSuccess<TemplateRow>(
        await page.request.get(`${apiBaseUrl}/business/deploy/templates/${fixture.template.id}`, { headers }),
      );
      expect(saved.steps?.find((step) => step.stepCode === 'second')?.dependencies).toEqual(['first']);
      expect(saved.steps?.find((step) => step.stepCode === 'first')?.dependencies || []).toEqual([]);
    } finally {
      page.off('request', countPut);
      await page.request.delete(`${apiBaseUrl}/business/deploy/templates/${fixture.template.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/deploy/packages/${fixture.pkg.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/bizscope/${fixture.scope.id}`, { headers }).catch(() => undefined);
    }
  });

  test('locates duplicate and empty step codes on the canvas and blocks save', async ({ page, login }) => {
    const headers = apiRequestHeaders(login);
    const token = `deploy-template-invalid-${Date.now()}`;
    const fixture = await createTemplateFixture(page.request, headers, token, false);
    let putRequests = 0;
    const countPut = (request: { method: () => string; url: () => string }) => {
      if (
        request.method() === 'PUT' &&
        new URL(request.url()).pathname === `/api/v1/business/deploy/templates/${fixture.template.id}`
      ) {
        putRequests += 1;
      }
    };
    page.on('request', countPut);

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
      await page.locator('.search-toolbar input').first().fill(token);
      const row = page.getByRole('row').filter({ hasText: token });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '编辑' }).click();

      const editor = page.getByRole('form', { name: '编辑任务模板' });
      const canvas = editor.locator('.pantheon-graph-stage');
      const inspector = editor.getByRole('complementary');
      await expect(canvas.locator('.react-flow__node')).toHaveCount(2);

      await canvas.locator('.react-flow__node[data-id="step-0"]').click();
      const stepCode = inspector.getByRole('textbox', { name: '步骤编码', exact: true });
      await expect(stepCode).toHaveValue('first');
      await stepCode.fill('second');
      await expect(canvas.locator('.pantheon-graph-node.is-status-danger')).toHaveCount(1);

      await editor.getByRole('button', { name: '保存', exact: true }).click();
      await expect(page.locator('.arco-message-error').filter({ hasText: 'second' })).toBeVisible();
      expect(putRequests).toBe(0);

      await canvas.locator('.react-flow__node[data-id="step-1"]').click();
      await expect(inspector.getByRole('textbox', { name: '步骤名称', exact: true })).toHaveValue('第二步');
      await canvas.locator('.react-flow__node[data-id="step-0"]').click();
      await expect(inspector.getByRole('textbox', { name: '步骤名称', exact: true })).toHaveValue('第一步');
      await stepCode.fill('');
      await expect(canvas.locator('.pantheon-graph-node.is-status-danger')).toHaveCount(1);

      await editor.getByRole('button', { name: '保存', exact: true }).click();
      await expect(page.locator('.arco-message-error').filter({ hasText: '不能为空' })).toBeVisible();
      expect(putRequests).toBe(0);
    } finally {
      page.off('request', countPut);
      await page.request.delete(`${apiBaseUrl}/business/deploy/templates/${fixture.template.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/deploy/packages/${fixture.pkg.id}`, { headers }).catch(() => undefined);
      await page.request.delete(`${apiBaseUrl}/business/bizscope/${fixture.scope.id}`, { headers }).catch(() => undefined);
    }
  });

  test('creates a task template from the canvas workbench', async ({ page, login }) => {
    const headers = apiRequestHeaders(login);
    const name = `deploy-template-create-${Date.now()}`;
    let templateId = 0;

    try {
      await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: '新增', exact: true }).click();

      const editor = page.getByRole('form', { name: '新增任务模板' });
      const save = editor.getByRole('button', { name: '保存', exact: true });
      const inspector = editor.getByRole('complementary');
      await expect(editor.locator('.react-flow__node')).toHaveCount(1);
      await expect(inspector).toBeHidden();

      await save.click();
      const templateName = inspector.getByRole('textbox', { name: '模板名称', exact: true });
      await expect(templateName).toBeFocused();
      await templateName.fill(name);
      await inspector.getByRole('textbox', { name: '版本', exact: true }).fill('v1');

      await save.click();
      const script = inspector.getByRole('textbox', { name: '执行脚本', exact: true });
      await expect(script).toBeFocused();
      await inspector.getByRole('textbox', { name: '步骤名称', exact: true }).fill('首个步骤');
      await script.fill('echo ready');

      const savedResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname === '/api/v1/business/deploy/templates' && response.request().method() === 'POST',
      );
      await save.click();
      const saved = await expectSuccess<TemplateRow>(await savedResponse);
      templateId = saved.id;
      await expect(editor).toBeHidden();
      await expect(page.getByRole('row').filter({ hasText: name })).toBeVisible();
    } finally {
      if (templateId) {
        await page.request.delete(`${apiBaseUrl}/business/deploy/templates/${templateId}`, { headers }).catch(() => undefined);
      }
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
    await page.getByRole('dialog', { name: '新增任务' }).getByRole('button', { name: '取消', exact: true }).click();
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
      await expect(preview.getByRole('alert').getByText('预览加载失败，请重试')).toBeVisible();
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
