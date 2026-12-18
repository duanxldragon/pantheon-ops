import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
} from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type {
  DeployTaskPreviewResponse,
  StartDeployTaskPayload,
} from '../../../../src/modules/business/deploy/api';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
} from '../../helpers/auth';

type ApiEnvelope<T> = {
  code: number;
  data: T;
  message?: string;
};

type HostRow = {
  id: number;
  hostname: string;
  ip: string;
  status: string;
};

type BizScopeRow = {
  id: number;
};

type PackageRow = {
  id: number;
  name: string;
  version: string;
  sourceFileName?: string;
  latestDeployedAt?: string;
};

type TemplateRow = {
  id: number;
};

type TaskRow = {
  id: number;
  status: string;
  businessScopeName?: string;
  hosts: Array<{
    id: number;
    status: string;
    hostId: number;
    stdout?: string;
    traceSteps?: Array<{ phase?: string; message?: string }>;
  }>;
};

async function expectSuccess<T>(response: APIResponse): Promise<T> {
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as ApiEnvelope<T>;
  expect(payload.code).toBe(200);
  return payload.data;
}

const wizardTest = test.extend<{
  target: { token: string; scope: BizScopeRow; host: HostRow; headers: Record<string, string> };
}>({
  target: async ({ page, request }, provideTarget) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-wizard-${randomUUID().slice(0, 8)}`;
    const ip = `10.249.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: { code: token, name: `${token}-scope`, environment: 'dev', status: 'active' },
      }),
    );
    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: `${token}-host`,
          ip,
          os: 'linux',
          status: 'online',
          businessScopeId: scope.id,
          labels: [{ key: 'biz', val: token }],
        },
      }),
    );
    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: { name: token, version: '1.0.0', installCommand: 'echo install', status: 'enabled' },
      }),
    );

    try {
      await provideTarget({ token, scope, host, headers });
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
        .catch(() => undefined);
    }
  },
});

async function pickSelectOption(page: Page, container: Locator, label: string, option: string) {
  // Arco Select inputs are not labelable, so drive them through the form item.
  await container
    .locator(`.arco-form-item:has(label:text-is("${label}"))`)
    .locator('.arco-select-view')
    .first()
    .click();
  await page.locator('.arco-select-option').filter({ hasText: option }).click();
}

// StartTask requires a preview (RequirePreview=true) that returns an
// intentVersion; the actual start must echo it. Mirrors deploy-api.spec.ts.
async function previewAndStartTask(
  request: APIRequestContext,
  headers: Record<string, string>,
  taskId: number,
  data: StartDeployTaskPayload = {},
): Promise<TaskRow> {
  const preview = await expectSuccess<DeployTaskPreviewResponse>(
    await request.post(`${apiBaseUrl}/business/deploy/tasks/${taskId}/preview`, { headers, data }),
  );
  expect(preview.intentId).toBe(`deploy:${taskId}`);
  expect(preview.intentVersion).toBeTruthy();
  expect(preview.targetCount).toBeGreaterThan(0);
  return expectSuccess<TaskRow>(
    await request.post(`${apiBaseUrl}/business/deploy/tasks/${taskId}/start`, {
      headers: { ...headers, 'X-Idempotency-Key': randomUUID() },
      data: { ...data, intentVersion: preview.intentVersion },
    }),
  );
}

test.describe('Deploy business module smoke', () => {
  test.beforeEach(async ({ page }) => {
    const login = await loginByApi(page.request, adminCredentials);
    await installClientSession(page, login);
    await primeChineseLocale(page);
  });

  test('deploy pages load under operations platform', async ({ page }, testInfo) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

    await page.goto('/business/deploy/package', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.governance-summary-bar__title-row')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toContainText('软件组件');
    await page.locator('.governance-summary-bar .arco-btn').click();
    await expect(page.locator('.governance-insight-drawer')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar')).toBeVisible();
    await expect(page.locator('.filter-panel')).toBeVisible();
    await expect(page.locator('.system-list__table-card')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('deploy-package-list.png'), fullPage: true });

    await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.governance-summary-bar__title-row')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toContainText('任务模板');
    await page.locator('.governance-summary-bar .arco-btn').click();
    await expect(page.locator('.governance-insight-drawer')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar')).toBeVisible();
    await expect(page.locator('.filter-panel')).toBeVisible();
    await expect(page.locator('.system-list__table-card')).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath('deploy-template-list.png'),
      fullPage: true,
    });

    await page.goto('/business/deploy/task', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect(page.locator('.governance-summary-bar__title-row')).toBeVisible();
    await expect(page.locator('.governance-summary-bar')).toContainText('部署任务');
    await page.locator('.governance-summary-bar .arco-btn').click();
    await expect(page.locator('.governance-insight-drawer')).toBeVisible();
    await expect(page.locator('.table-batch-action-bar')).toBeVisible();
    await expect(page.locator('.filter-panel')).toBeVisible();
    await expect(page.locator('.system-list__table-card')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('deploy-task-list.png'), fullPage: true });
    expect(consoleErrors).toEqual([]);
  });

  test('deploy task detail action navigates to the task detail page', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-detail-modal-${Date.now()}`;

    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: {
          code: token,
          name: token,
          environment: 'dev',
          status: 'active',
        },
      }),
    );

    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: `${token}-host`,
          ip: `10.248.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
          os: 'linux',
          businessScopeId: scope.id,
          labels: [{ key: 'biz', val: token }],
        },
      }),
    );

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: token,
          version: '1.30.2',
          installCommand: 'echo install',
          status: 'enabled',
        },
      }),
    );

    const task = await expectSuccess<TaskRow>(
      await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
        headers,
        data: {
          name: `${token}-task`,
          packageId: pkg.id,
          businessScopeId: scope.id,
          targetType: 'host',
          targetIds: [host.id],
          executorType: 'manual',
        },
      }),
    );

    try {
      const started = await previewAndStartTask(request, headers, task.id);
      expect(started.hosts).toHaveLength(1);

      await expectSuccess(
        await request.post(
          `${apiBaseUrl}/business/deploy/task-hosts/${started.hosts[0].id}/result`,
          {
            headers,
            data: { status: 'success', stdout: 'installed via modal smoke' },
          },
        ),
      );

      await page.goto('/business/deploy/task', { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(/\/business\/deploy\/task$/);
      const taskKeywordInput = page.locator('.search-toolbar input').first();
      await expect(taskKeywordInput).toBeVisible();
      await taskKeywordInput.fill(token);

      const row = page
        .getByRole('row')
        .filter({ hasText: `${token}-task` })
        .first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '详情' }).click();

      await expect(page).toHaveURL(new RegExp(`/business/deploy/task/${task.id}$`));
      const container = page.locator(
        '.page-container:not([data-testid="route-content-fallback"]):visible',
      );
      await expect(container).toBeVisible();
      await expect(container).toContainText(`${token}-task`);
      await expect(container).toContainText(token);
      await expect(container).toContainText(`${token}-host`);
      await page.screenshot({
        path: testInfo.outputPath('deploy-task-detail-route.png'),
        fullPage: true,
      });
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('deploy package detail action opens a modal without leaving the list page', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-package-modal-${Date.now()}`;

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: token,
          version: '1.30.2',
          executionMode: 'fixed',
          templateCode: 'nginx_systemd',
          sourceFileName: 'nginx-1.30.2.tar.gz',
          sourceUrl: `https://example.invalid/${token}.tar.gz`,
          status: 'enabled',
        },
      }),
    );

    try {
      await page.goto('/business/deploy/package', { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(/\/business\/deploy\/package$/);
      const row = page.getByRole('row').filter({ hasText: token }).first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '详情' }).click();

      const modal = page.locator('.arco-modal:visible').last();
      await expect(modal).toBeVisible();
      await expect(modal).toContainText(token);
      await expect(modal).toContainText('nginx-1.30.2.tar.gz');
      await expect(modal).toContainText('模板说明');
      await expect(page).toHaveURL(/\/business\/deploy\/package$/);
      await page.screenshot({
        path: testInfo.outputPath('deploy-package-detail-modal.png'),
        fullPage: true,
      });
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('deploy template detail action opens a modal without leaving the list page', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-template-modal-${Date.now()}`;

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: `${token}-pkg`,
          version: '1.30.2',
          executionMode: 'fixed',
          templateCode: 'nginx_systemd',
          sourceFileName: 'nginx-1.30.2.tar.gz',
          status: 'enabled',
        },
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
          parameterSchema: {
            installRoot: '/data/nginx',
          },
          steps: [
            {
              stepCode: 'prepare',
              stepName: '准备目录',
              stepType: 'script',
              action: 'install',
              stepConfig: {
                script: 'mkdir -p /data/nginx',
              },
              sort: 1,
            },
            {
              stepCode: 'install',
              stepName: '安装组件',
              stepType: 'package',
              action: 'install',
              packageId: pkg.id,
              sort: 2,
            },
          ],
        },
      }),
    );

    try {
      await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(/\/business\/deploy\/template$/);
      const templateKeywordInput = page.locator('.search-toolbar input').first();
      await expect(templateKeywordInput).toBeVisible();
      await templateKeywordInput.fill(token);

      const row = page.getByRole('row').filter({ hasText: token }).first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: '详情' }).click();

      const modal = page.locator('.arco-modal:visible').last();
      await expect(modal).toBeVisible();
      await expect(modal).toContainText(token);
      await expect(modal).toContainText('准备目录');
      await expect(modal).toContainText('安装组件');
      await expect(modal).toContainText('/data/nginx');
      await expect(page).toHaveURL(/\/business\/deploy\/template$/);
      await page.screenshot({
        path: testInfo.outputPath('deploy-template-detail-modal.png'),
        fullPage: true,
      });
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/deploy/templates/${template.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('deploy detail page loads with summary and host table', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-detail-${Date.now()}`;
    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: {
          code: token,
          name: token,
          environment: 'prod',
          status: 'active',
        },
      }),
    );

    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: token,
          ip: `10.244.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
          os: 'linux',
          businessScopeId: scope.id,
          labels: [{ key: 'biz', val: token }],
        },
      }),
    );
    expect(host.status).toBe('assigned');

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: token,
          version: '1.0.0',
          installCommand: 'echo install',
          status: 'enabled',
        },
      }),
    );

    const task = await expectSuccess<TaskRow>(
      await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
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

    try {
      await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'networkidle' });
      await expect(
        page.locator('.page-container:not([data-testid="route-content-fallback"]):visible'),
      ).toBeVisible();
      await expect(page.locator('.ops-kpi-grid')).toBeVisible();
      await expect(page.locator('.system-list__table-card')).toBeVisible();
      await expect(page.locator('.page-header')).toBeVisible();
      await expect(page.getByRole('list', { name: '任务状态流转' })).toBeVisible();
      await expect(page.locator('.deploy-page__status-flow')).toBeVisible();
      await expect(page.getByRole('button', { name: '编辑' })).toBeVisible();
      await expect(page.getByText('主机执行明细', { exact: true })).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('deploy-task-detail.png'),
        fullPage: true,
      });
    } finally {
      await request.delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers });
      await request
        .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('deploy detail requires a reason when marking host failure', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-mark-failed-${Date.now()}`;

    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: {
          code: token,
          name: token,
          environment: 'dev',
          status: 'active',
        },
      }),
    );

    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: `${token}-host`,
          ip: `10.246.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
          os: 'linux',
          businessScopeId: scope.id,
          labels: [{ key: 'biz', val: token }],
        },
      }),
    );

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: token,
          version: '1.0.0',
          installCommand: 'echo install',
          status: 'enabled',
        },
      }),
    );

    const task = await expectSuccess<TaskRow>(
      await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
        headers,
        data: {
          name: `${token}-task`,
          packageId: pkg.id,
          businessScopeId: scope.id,
          targetType: 'host',
          targetIds: [host.id],
          executorType: 'manual',
        },
      }),
    );

    try {
      const started = await previewAndStartTask(request, headers, task.id);
      expect(started.hosts).toHaveLength(1);

      await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: '标记失败' }).first()).toBeVisible();
      await page.getByRole('button', { name: '标记失败' }).first().click();

      const modal = page.locator('.arco-modal:visible').last();
      await expect(modal).toBeVisible();
      await modal.getByRole('button', { name: '保存' }).click();
      await expect(modal).toContainText('标记失败时必须填写错误原因');

      await modal.getByRole('textbox', { name: '错误信息' }).fill('manual smoke failure reason');
      await modal.getByRole('button', { name: '保存' }).click();
      await expect(modal).toBeHidden();
      await expect(page.getByText('manual smoke failure reason').first()).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('deploy-mark-failed-reason-required.png'),
        fullPage: true,
      });
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('deploy template supports script steps and task params render in detail', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-script-template-${Date.now()}`;

    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: {
          code: token,
          name: `${token}-scope`,
          environment: 'dev',
          status: 'active',
        },
      }),
    );

    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: `${token}-host`,
          ip: `10.247.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
          os: 'linux',
          businessScopeId: scope.id,
          labels: [{ key: 'biz', val: token }],
        },
      }),
    );

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: token,
          version: '1.30.2',
          installCommand: 'echo install',
          status: 'enabled',
        },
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
          parameterSchema: {
            installRoot: '/data/nginx',
            serviceName: 'nginx',
            configRoot: '/data/nginx/conf',
          },
          steps: [
            {
              stepCode: 'prepare',
              stepName: '准备目录',
              stepType: 'script',
              action: 'install',
              stepConfig: {
                precheckCommand: 'echo precheck {{hostIp}}',
                script: 'echo render {{installRoot}} {{configRoot}}',
                postcheckCommand: 'echo postcheck {{serviceName}}',
              },
              sort: 1,
            },
            {
              stepCode: 'install',
              stepName: '安装组件',
              stepType: 'package',
              action: 'install',
              packageId: pkg.id,
              sort: 2,
            },
          ],
        },
      }),
    );

    const task = await expectSuccess<TaskRow>(
      await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
        headers,
        data: {
          name: `${token}-task`,
          templateId: template.id,
          businessScopeId: scope.id,
          targetType: 'host',
          targetIds: [host.id],
          executorType: 'manual',
          templateParams: {
            installRoot: '/data/nginx-custom',
            serviceName: 'nginx-custom',
            configRoot: '/data/nginx-custom/conf',
          },
        },
      }),
    );

    try {
      await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
      await page.locator('.search-toolbar input').first().fill(token);
      await expect(page.getByText(token, { exact: true }).first()).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('deploy-script-template-list.png'),
        fullPage: true,
      });

      await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'networkidle' });
      await expect(page.getByText('configRoot', { exact: true })).toBeVisible();
      await expect(page.getByText('/data/nginx-custom/conf', { exact: true })).toBeVisible();
      await expect(page.getByText('/data/nginx-custom', { exact: true })).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('deploy-script-template-task-detail.png'),
        fullPage: true,
      });
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/deploy/templates/${template.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('deploy detail edit action routes back to list and opens edit modal', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-detail-edit-${Date.now()}`;

    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: {
          code: token,
          name: `${token}-scope`,
          environment: 'dev',
          status: 'active',
        },
      }),
    );

    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: `${token}-host`,
          ip: `10.251.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`,
          os: 'linux',
          businessScopeId: scope.id,
          labels: [{ key: 'biz', val: token }],
        },
      }),
    );

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: token,
          version: '1.0.0',
          installCommand: 'echo install',
          status: 'enabled',
        },
      }),
    );

    const task = await expectSuccess<TaskRow>(
      await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
        headers,
        data: {
          name: `${token}-task`,
          packageId: pkg.id,
          businessScopeId: scope.id,
          targetType: 'host',
          targetIds: [host.id],
          executorType: 'manual',
          remark: 'detail edit smoke',
        },
      }),
    );
    expect(task.status).toBe('draft');

    try {
      await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'networkidle' });
      await expect(page.getByRole('button', { name: '编辑' })).toBeVisible();
      await page.getByRole('button', { name: '编辑' }).click();

      await expect(page).toHaveURL(new RegExp(`/business/deploy/task\\?editId=${task.id}$`));
      const modal = page.locator('.arco-modal').last();
      await expect(modal).toBeVisible();
      await expect(modal).toContainText('编辑任务');
      await expect(modal.getByLabel('任务名称')).toHaveValue(`${token}-task`);
      await modal.getByLabel('备注', { exact: true }).fill('detail edit smoke updated');
      // handleSubmit requires a fresh target resolution for host targets before
      // saving; the editor re-validates the selection instead of trusting the
      // persisted one. Resolve so the save PUT actually fires.
      await modal.getByRole('button', { name: '解析并核对目标' }).click();
      await expect(modal.getByRole('status')).toBeVisible();
      await modal.getByRole('button', { name: '保存修改' }).click();
      await expect(modal).toBeHidden();
      await expect(page).toHaveURL(/\/business\/deploy\/task$/);

      const detail = await expectSuccess<TaskRow>(
        await request.get(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, { headers }),
      );
      expect(detail.remark).toBe('detail edit smoke updated');
      await page.screenshot({
        path: testInfo.outputPath('deploy-task-detail-edit-modal.png'),
        fullPage: true,
      });
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('targeted smoke closes cmdb, bizscope, deploy with uploaded source package and visible task trace', async ({
    page,
    request,
  }, testInfo) => {
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `deploy-closed-loop-${Date.now()}`;
    // Keep the synthetic SSH target unique across retries; CMDB enforces IP uniqueness.
    const smokeIp = `127.0.0.${Math.floor(Math.random() * 200) + 20}`;
    const sourceBuffer = gzipSync(Buffer.from('fake nginx source archive for smoke', 'utf8'));

    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: {
          code: token,
          name: `${token}-his-dev`,
          environment: 'dev',
          status: 'active',
        },
      }),
    );

    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: `${token}-host`,
          ip: smokeIp,
          sshPort: 1,
          os: 'linux',
          businessScopeId: scope.id,
          labels: [
            { key: 'biz', val: token },
            { key: 'env', val: 'dev' },
          ],
          remark: token,
        },
      }),
    );
    expect(host.status).toBe('assigned');

    const uploadResponse = await request.post(`${apiBaseUrl}/system/upload?scope=deploy/package`, {
      headers,
      multipart: {
        file: {
          name: 'nginx-1.30.2.tar.gz',
          mimeType: 'application/gzip',
          buffer: sourceBuffer,
        },
      },
    });
    const uploadPayload = await expectSuccess<{
      objectKey: string;
      originalName: string;
      url: string;
    }>(uploadResponse);
    expect(uploadPayload.originalName).toBe('nginx-1.30.2.tar.gz');

    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: {
          name: `${token}-nginx`,
          version: '1.30.2',
          executionMode: 'fixed',
          templateCode: 'nginx_systemd',
          templateConfig: { scenario: 'systemd' },
          sourceObjectKey: uploadPayload.objectKey,
          sourceFileName: uploadPayload.originalName,
          sourceUrl: uploadPayload.url,
          uninstallCommand: 'systemctl stop nginx || true',
          status: 'enabled',
        },
      }),
    );
    expect(pkg.sourceFileName).toBe('nginx-1.30.2.tar.gz');

    const task = await expectSuccess<TaskRow>(
      await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
        headers,
        data: {
          name: `${token}-task`,
          packageId: pkg.id,
          businessScopeId: scope.id,
          targetType: 'host',
          targetIds: [host.id],
          executorType: 'ssh',
          templateParams: {
            installRoot: '/data/nginx',
            serviceName: 'nginx',
          },
          remark: token,
        },
      }),
    );
    expect(task.status).toBe('draft');

    const credential = await expectSuccess<{ id: number }>(
      await request.post(`${apiBaseUrl}/business/deploy/credentials`, {
        headers,
        data: {
          name: `${token}-credential`,
          businessScopeId: scope.id,
          username: 'root',
          authMode: 'password',
          secret: 'smoke-secret',
        },
      }),
    );

    await previewAndStartTask(request, headers, task.id, {
      credentialRefId: credential.id,
      hostFingerprint: 'SHA256:test',
    });
    await expect
      .poll(
        async () => {
          const response = await request.get(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, {
            headers,
          });
          const payload = (await response.json()) as ApiEnvelope<TaskRow>;
          return payload.data.status;
        },
        { timeout: 10_000 },
      )
      .toBe('failed');

    const detail = await expectSuccess<TaskRow>(
      await request.get(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, { headers }),
    );
    expect(detail.businessScopeName).toContain(token);
    expect(detail.hosts).toHaveLength(1);
    expect(detail.hosts[0].traceSteps?.length || 0).toBeGreaterThan(0);
    // Connection setup commits a failed result; traceSteps carry a `result`
    // phase with a `status=failed` message, not a dedicated `error` phase.
    // Mirrors deploy-api.spec.ts's assertion of the same contract.
    expect(detail.hosts[0].traceSteps?.map((step) => step.phase)).toEqual(
      expect.arrayContaining(['start', 'result']),
    );
    expect(detail.hosts[0].traceSteps).toContainEqual(
      expect.objectContaining({ phase: 'result', message: 'status=failed' }),
    );

    await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'domcontentloaded' });
    await expect(
      page.locator('.page-container:not([data-testid="route-content-fallback"]):visible'),
    ).toBeVisible();
    await expect(page.locator('.ops-kpi-grid')).toContainText('目标主机');
    await expect(page.getByRole('cell', { name: '业务域' })).toBeVisible();
    await expect(page.getByText('安装路径', { exact: true })).toBeVisible();
    await expect(page.getByText('/data/nginx', { exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'SSH 执行' })).toBeVisible();
    await expect(page.locator('.system-list__table-card')).toContainText('失败');
    await expect(page.locator('.system-list__table-card')).toContainText('SSH 连接失败');
    await expect(page.locator('.system-list__table-card')).not.toContainText(
      'business.deploy.task.sshConnectFailed',
    );
    await page.screenshot({
      path: testInfo.outputPath('deploy-closed-loop-task-detail.png'),
      fullPage: true,
    });

    const hostDetail = await expectSuccess<HostRow>(
      await request.get(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers }),
    );
    expect(hostDetail.status).toBe('assigned');

    await request
      .delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers })
      .catch(() => undefined);
    await request
      .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
      .catch(() => undefined);
    await request
      .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
      .catch(() => undefined);
    await request
      .delete(`${apiBaseUrl}/business/deploy/credentials/${credential.id}`, { headers })
      .catch(() => undefined);
  });

  wizardTest(
    'deploy task wizard validates, resets context, and returns to the saved draft',
    async ({ page, target }, testInfo) => {
      test.setTimeout(60_000);
      const { token } = target;

      await page.goto('/business/deploy/task', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: '新增', exact: true }).click();
      const modal = page.locator('.arco-modal:visible').last();
      await expect(modal).toContainText('新增任务');
      await expect(modal.locator('.deploy-wizard-steps li.is-active')).toContainText('目标与版本');

      // Step 1 gates the form: an empty required field keeps the workbench here.
      await modal.getByRole('button', { name: '保存并进入执行前确认' }).click();
      await expect(modal.getByLabel('任务名称')).toBeVisible();
      await expect(modal.locator('.deploy-wizard-steps li.is-active')).toContainText('目标与版本');

      await modal.getByLabel('任务名称').fill(`${token}-task`);
      await pickSelectOption(page, modal, '任务来源', '软件组件');
      await pickSelectOption(page, modal, '软件组件', `${token} 1.0.0`);

      await pickSelectOption(page, modal, '业务域', `${token}-scope`);
      await modal
        .locator('.context-selector__option')
        .filter({ hasText: `${token}-host` })
        .getByRole('button', { name: '添加' })
        .click();
      await modal.getByRole('button', { name: '解析并核对目标' }).click();
      await expect(modal.getByRole('status')).toContainText('1');

      // Switching context clears the stale resolution instead of carrying it over.
      await pickSelectOption(page, modal, '目标来源', '分组');
      await expect(modal.getByRole('status')).toHaveCount(0);
      await expect(modal.locator('.context-selector')).toBeHidden();
      await pickSelectOption(page, modal, '目标来源', '主机');
      await pickSelectOption(page, modal, '业务域', `${token}-scope`);
      await modal
        .locator('.context-selector__option')
        .filter({ hasText: `${token}-host` })
        .getByRole('button', { name: '添加' })
        .click();
      await modal.getByRole('button', { name: '解析并核对目标' }).click();
      await expect(modal.getByRole('status')).toContainText('1');

      // Saving enters real server pre-execution confirmation without forcing return to the task list.
      await modal.getByRole('button', { name: '保存并进入执行前确认' }).click();
      await expect(modal.locator('.deploy-wizard-steps li.is-active')).toContainText('执行前确认');
      await expect(modal).toContainText(`${token}-host`);
      await expect(modal).toContainText(`${token}-scope`);
      await expect(modal.getByRole('button', { name: '确认部署' })).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('deploy-task-wizard-review-1440.png'),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect
        .poll(async () =>
          page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1),
        )
        .toBe(true);
      await page.screenshot({
        path: testInfo.outputPath('deploy-task-wizard-review-390.png'),
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 900 });

      // Back navigation keeps the form values and persisted task ID.
      await modal.getByRole('button', { name: '返回修改配置' }).click();
      await expect(modal.getByLabel('任务名称')).toHaveValue(`${token}-task`);
      await page.screenshot({
        path: testInfo.outputPath('deploy-task-wizard-step-source.png'),
        fullPage: true,
      });
      await modal.getByRole('button', { name: '取消' }).click();
      await expect(modal).toBeHidden();
    },
  );

  wizardTest(
    'deploy task wizard prefills a service instance deep link',
    async ({ page, request, target }, testInfo) => {
      test.setTimeout(60_000);
      const { token, scope, host, headers } = target;
      const application = await expectSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/service/applications`, {
          headers,
          data: { code: `${token}-app`, name: `${token}-application`, businessScopeId: scope.id },
        }),
      );
      const service = await expectSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/service/services`, {
          headers,
          data: {
            applicationId: application.id,
            code: `${token}-svc`,
            name: `${token}-service`,
            runtimeType: 'vm',
          },
        }),
      );
      const instance = await expectSuccess<{ id: number }>(
        await request.post(`${apiBaseUrl}/business/service/instances`, {
          headers,
          data: {
            serviceId: service.id,
            environment: 'prod',
            targetType: 'vm',
            hostId: host.id,
            desiredVersion: '1.0.0',
          },
        }),
      );

      try {
        // Service instance deep link prefills scope, host intent, and task name.
        await page.addInitScript(() =>
          globalThis.localStorage?.setItem('pantheon_color_mode', 'dark'),
        );
        await page.goto(
          `/business/deploy/task?createFor=service-instance&serviceId=${service.id}&serviceInstanceId=${instance.id}` +
            `&businessScopeId=${scope.id}&hostId=${host.id}&serviceName=${encodeURIComponent(`${token}-service`)}`,
          { waitUntil: 'domcontentloaded' },
        );
        const linked = page.locator('.arco-modal:visible').last();
        await expect(linked).toContainText(`已关联服务实例 #${instance.id}`);
        await expect(linked.getByLabel('任务名称')).toHaveValue(`${token}-service 部署`);
        await expect(linked.getByText(`${token}-scope`).first()).toBeVisible();
        await pickSelectOption(page, linked, '任务来源', '软件组件');
        await pickSelectOption(page, linked, '软件组件', `${token} 1.0.0`);
        await linked.getByRole('button', { name: '解析并核对目标' }).click();
        await expect(linked.getByRole('status')).toContainText('1');
        await page.screenshot({
          path: testInfo.outputPath('deploy-task-wizard-deep-link.png'),
          fullPage: true,
        });
        await linked.getByRole('button', { name: '取消' }).click();
        await expect(linked).toBeHidden();
      } finally {
        await request
          .delete(`${apiBaseUrl}/business/service/instances/${instance.id}`, { headers })
          .catch(() => undefined);
        await request
          .delete(`${apiBaseUrl}/business/service/services/${service.id}`, { headers })
          .catch(() => undefined);
        await request
          .delete(`${apiBaseUrl}/business/service/applications/${application.id}`, { headers })
          .catch(() => undefined);
      }
    },
  );

  test('CMDB host deploy entry validates context, previews without list return, and returns to host', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(60_000);
    const login = await loginByApi(request, adminCredentials);
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `cmdb-deploy-${Date.now()}`;
    const ip1 = `10.248.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
    const ip2 = `10.248.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;

    const scope = await expectSuccess<BizScopeRow>(
      await request.post(`${apiBaseUrl}/business/bizscope`, {
        headers,
        data: { code: token, name: `${token}-scope`, environment: 'prod', status: 'active' },
      }),
    );
    const host = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: {
          hostname: `${token}-host`,
          ip: ip1,
          os: 'linux',
          status: 'online',
          businessScopeId: scope.id,
        },
      }),
    );
    const unassignedHost = await expectSuccess<HostRow>(
      await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
        headers,
        data: { hostname: `${token}-unassigned`, ip: ip2, os: 'linux', status: 'online' },
      }),
    );
    const pkg = await expectSuccess<PackageRow>(
      await request.post(`${apiBaseUrl}/business/deploy/packages`, {
        headers,
        data: { name: token, version: '2.0.0', installCommand: 'echo install', status: 'enabled' },
      }),
    );

    try {
      await page.goto(`/business/cmdb/host/${host.id}`, { waitUntil: 'domcontentloaded' });
      const deployButton = page.getByRole('button', { name: '发起部署' });
      await expect(deployButton).toBeVisible();
      await deployButton.click();

      const modal = page.locator('.arco-modal:visible').last();
      await expect(modal).toContainText('已核验主机上下文');
      await expect(modal).toContainText(`${token}-host`);
      await expect(modal).toContainText(`${token}-scope`);
      await expect(modal).toContainText('已核验 1 台有效目标');
      await expect(modal.getByLabel('任务名称')).toHaveValue(`${token}-host 部署`);

      await pickSelectOption(page, modal, '任务来源', '软件组件');
      await pickSelectOption(page, modal, '软件组件', `${token} 2.0.0`);
      await pickSelectOption(page, modal, '执行方式', '模拟执行');
      await modal.getByRole('button', { name: '保存并进入执行前确认' }).click();

      await expect(modal.locator('.deploy-wizard-steps li.is-active')).toContainText('执行前确认');
      await expect(modal).toContainText('草稿已持久化');
      await expect(modal.getByRole('button', { name: '确认部署' })).toBeEnabled();
      await page.screenshot({
        path: testInfo.outputPath('cmdb-deploy-confirm.png'),
        fullPage: true,
      });

      // Reload recovers the same persisted draft ID directly in Step 2 confirmation.
      await page.reload({ waitUntil: 'domcontentloaded' });
      const recovered = page.locator('.arco-modal:visible').last();
      await expect(recovered.locator('.deploy-wizard-steps li.is-active')).toContainText(
        '执行前确认',
      );
      await expect(recovered.getByRole('button', { name: '确认部署' })).toBeEnabled();

      await recovered.getByRole('button', { name: '确认部署' }).click();
      await expect(page).toHaveURL(/\/business\/deploy\/task\/\d+/);
      await expect(page.getByRole('button', { name: `回到原主机 ${token}-host` })).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('cmdb-deploy-result.png'),
        fullPage: true,
      });

      await page.getByRole('button', { name: `回到原主机 ${token}-host` }).click();
      await expect(page).toHaveURL(new RegExp(`/business/cmdb/host/${host.id}$`));

      // Unassigned host guides manual target selection and blocks direct start.
      await page.goto(`/business/deploy/task?createFor=cmdb-host&hostId=${unassignedHost.id}`, {
        waitUntil: 'domcontentloaded',
      });
      const blocked = page.locator('.arco-modal:visible').last();
      await expect(blocked).toContainText('主机尚未归属业务域');
      await expect(blocked.getByRole('button', { name: '保存并进入执行前确认' })).toBeDisabled();
      await blocked.getByRole('button', { name: '取消' }).click();
    } finally {
      await request
        .delete(`${apiBaseUrl}/business/deploy/packages/${pkg.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/cmdb/hosts/${host.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/cmdb/hosts/${unassignedHost.id}`, { headers })
        .catch(() => undefined);
      await request
        .delete(`${apiBaseUrl}/business/bizscope/${scope.id}`, { headers })
        .catch(() => undefined);
    }
  });

  test('deploy pages stay within a phone viewport', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto('/business/deploy/package', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect
      .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('deploy-package-list-mobile.png'),
      fullPage: true,
    });

    await page.goto('/business/deploy/template', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect
      .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('deploy-template-list-mobile.png'),
      fullPage: true,
    });

    await page.goto('/business/deploy/task', { waitUntil: 'networkidle' });
    await expect(page.locator('.governance-summary-bar')).toBeVisible();
    await expect
      .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('deploy-task-list-mobile.png'),
      fullPage: true,
    });
  });
});
