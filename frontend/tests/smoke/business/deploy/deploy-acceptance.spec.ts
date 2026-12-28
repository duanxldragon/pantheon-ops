import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  apiBaseUrl,
  apiRequestHeaders,
  adminCredentials,
  installClientSession,
  loginByApi,
  primeChineseLocale,
} from '../../helpers/auth';

type Envelope<T> = { code: number; data: T; message?: string };

type BizScopeRow = { id: number; name: string };
type HostRow = { id: number; hostname: string; ip: string; businessScopeId: number };
type ApplicationRow = { id: number; businessScopeId: number };
type ServiceRow = { id: number; applicationId: number };
type InstanceRow = { id: number; hostId: number };
type PackageRow = { id: number };
type TaskRow = {
  id: number;
  status: string;
  successCount: number;
  hosts: Array<{ id: number; status: string; executionVersion?: string }>;
};
type PreviewRow = { intentVersion: string };

// A raw machine is reused across runs so manual verification never has to pick
// between duplicate hosts. The same IP only ever gets one CMDB row.
const acceptanceHostIp = process.env.PANTHEON_SMOKE_ACCEPTANCE_HOST_IP ?? '115.190.251.143';

async function expectSuccess<T>(response: APIResponse): Promise<T> {
  const text = await response.text();
  expect(response.ok(), text.slice(0, 400)).toBeTruthy();
  const payload = JSON.parse(text) as Envelope<T>;
  expect(payload.code, text.slice(0, 400)).toBe(200);
  return payload.data;
}

async function findOrCreateAcceptanceHost(request: APIRequestContext, headers: Record<string, string>) {
  const scopeList = await expectSuccess<{ items: BizScopeRow[] }>(
    await request.get(`${apiBaseUrl}/business/bizscope/list?page=1&pageSize=1`, { headers }),
  );
  const scope = scopeList.items[0];
  expect(scope, 'a business scope is required for the acceptance host').toBeTruthy();

  const hosts = await expectSuccess<{ items: HostRow[] }>(
    await request.get(
      `${apiBaseUrl}/business/cmdb/hosts?page=1&pageSize=100&keyword=${encodeURIComponent(acceptanceHostIp)}`,
      { headers },
    ),
  );
  const existing = hosts.items.find((item) => item.ip === acceptanceHostIp);
  if (existing) {
    return existing;
  }
  return expectSuccess<HostRow>(
    await request.post(`${apiBaseUrl}/business/cmdb/hosts`, {
      headers,
      data: {
        hostname: 't20-acceptance-host',
        ip: acceptanceHostIp,
        sshPort: 22,
        os: 'linux',
        businessScopeId: scope.id,
        remark: 'T20 acceptance host (reused across runs)',
      },
    }),
  );
}

test.describe('Deploy service-link acceptance', () => {
  test.beforeEach(async ({ page }) => {
    await primeChineseLocale(page);
  });

  test('a service instance deploy task reaches success with a visible terminal trace', async ({ page, request }, testInfo) => {
    test.setTimeout(120_000);
    const login = await loginByApi(request, adminCredentials);
    // admin is limited to one active session; install the same login the API
    // requests use so a second login does not revoke the browser session.
    await installClientSession(page, login);
    const headers = apiRequestHeaders(login);
    const token = `t20-acceptance-${Date.now()}`;
    const host = await findOrCreateAcceptanceHost(request, headers);

    const created = { taskId: 0, instanceId: 0, serviceId: 0, applicationId: 0, packageId: 0 };

    try {
      // The catalog rows are created per run and removed in `finally`, so the
      // only durable acceptance data is the reusable host above.
      const application = await expectSuccess<ApplicationRow>(
        await request.post(`${apiBaseUrl}/business/service/applications`, {
          headers,
          data: { code: `${token}-app`, name: `${token}-app`, businessScopeId: host.businessScopeId, status: 'active' },
        }),
      );
      created.applicationId = application.id;

      const service = await expectSuccess<ServiceRow>(
        await request.post(`${apiBaseUrl}/business/service/services`, {
          headers,
          data: {
            applicationId: application.id,
            code: `${token}-svc`,
            name: `${token}-svc`,
            runtimeType: 'vm',
            status: 'active',
          },
        }),
      );
      created.serviceId = service.id;

      const instance = await expectSuccess<InstanceRow>(
        await request.post(`${apiBaseUrl}/business/service/instances`, {
          headers,
          data: {
            serviceId: service.id,
            environment: 'dev',
            targetType: 'vm',
            hostId: host.id,
            desiredVersion: '1.0.0',
            status: 'active',
          },
        }),
      );
      created.instanceId = instance.id;

      const pkg = await expectSuccess<PackageRow>(
        await request.post(`${apiBaseUrl}/business/deploy/packages`, {
          headers,
          data: {
            name: `${token}-pkg`,
            version: '1.0.0',
            installCommand: 'echo install',
            status: 'enabled',
          },
        }),
      );
      created.packageId = pkg.id;

      const task = await expectSuccess<TaskRow>(
        await request.post(`${apiBaseUrl}/business/deploy/tasks`, {
          headers,
          data: {
            name: `${token}-task`,
            packageId: pkg.id,
            businessScopeId: host.businessScopeId,
            serviceId: service.id,
            serviceInstanceId: instance.id,
            targetType: 'host',
            targetIds: [host.id],
            executorType: 'manual',
          },
        }),
      );
      created.taskId = task.id;

      const preview = await expectSuccess<PreviewRow>(
        await request.post(`${apiBaseUrl}/business/deploy/tasks/${task.id}/preview`, { headers, data: {} }),
      );
      const started = await expectSuccess<TaskRow>(
        await request.post(`${apiBaseUrl}/business/deploy/tasks/${task.id}/start`, {
          headers: { ...headers, 'X-Idempotency-Key': randomUUID() },
          data: { intentVersion: preview.intentVersion },
        }),
      );
      expect(started.status).toBe('running');

      const running = await expectSuccess<TaskRow>(
        await request.get(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, { headers }),
      );
      const taskHost = running.hosts[0];
      expect(taskHost.status).toBe('running');
      // A manual service-linked report must carry the admitted execution
      // version; anything else is rejected as a stale report.
      expect(taskHost.executionVersion).toBeTruthy();

      const reported = await expectSuccess<TaskRow['hosts'][number]>(
        await request.post(`${apiBaseUrl}/business/deploy/task-hosts/${taskHost.id}/result`, {
          headers,
          data: {
            status: 'success',
            executionVersion: taskHost.executionVersion,
            stdout: 'manual report from the acceptance path',
            reportKey: `${token}-report`,
          },
        }),
      );
      expect(reported.status).toBe('success');

      await expect
        .poll(async () => {
          const current = await expectSuccess<TaskRow>(
            await request.get(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, { headers }),
          );
          return current.status;
        }, { timeout: 20_000 })
        .toBe('success');

      const finished = await expectSuccess<TaskRow>(
        await request.get(`${apiBaseUrl}/business/deploy/tasks/${task.id}`, { headers }),
      );
      expect(finished.successCount).toBe(1);

      await page.goto(`/business/deploy/task/${task.id}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.page-header')).toContainText(token);
      await expect(page.locator('.system-list__table-card')).toContainText('成功');
      await expect(page.getByText('status=success')).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('t20-acceptance-terminal-1440.png'), fullPage: true });

      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('.page-header')).toContainText(token);
      await expect
        .poll(async () => page.evaluate(() => document.body.scrollWidth <= globalThis.innerWidth + 1))
        .toBe(true);
      await page.screenshot({ path: testInfo.outputPath('t20-acceptance-terminal-390.png'), fullPage: true });
    } finally {
      if (created.taskId) {
        await request.delete(`${apiBaseUrl}/business/deploy/tasks/${created.taskId}`, { headers }).catch(() => undefined);
      }
      if (created.instanceId) {
        await request.delete(`${apiBaseUrl}/business/service/instances/${created.instanceId}`, { headers }).catch(() => undefined);
      }
      if (created.serviceId) {
        await request.delete(`${apiBaseUrl}/business/service/services/${created.serviceId}`, { headers }).catch(() => undefined);
      }
      if (created.applicationId) {
        await request.delete(`${apiBaseUrl}/business/service/applications/${created.applicationId}`, { headers }).catch(() => undefined);
      }
      if (created.packageId) {
        await request.delete(`${apiBaseUrl}/business/deploy/packages/${created.packageId}`, { headers }).catch(() => undefined);
      }
    }
  });
});
