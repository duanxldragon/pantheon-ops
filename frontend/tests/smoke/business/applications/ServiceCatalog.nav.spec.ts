import { expect, type Page, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { adminCredentials, apiBaseUrl, signInWithUi } from '../../helpers/auth';

const sider = (page: Page) => page.locator('.app-shell__sider');
const siderLabel = (page: Page) => sider(page).locator('.app-shell__menu-entry-label');

async function openOpsWorkspace(page: Page) {
  const switcher = page.locator('.app-shell__workspace-switch');
  await expect(switcher).toBeVisible({ timeout: 15000 });
  await switcher.getByText('运维控制台', { exact: true }).click();
  await expect(page).toHaveURL(/\/ops\/workbench$/, { timeout: 15000 });
  await expect(siderLabel(page).first()).toBeVisible({ timeout: 20000 });
}

const BUSINESS_ENTRIES: Array<[string, RegExp]> = [
  ['/business/cmdb', /主机管理/],
  ['/business/cmdb/host', /主机管理/],
  ['/business/cmdb/group', /主机分组/],
  ['/business/cmdb/label', /标签管理/],
  ['/business/business-scope', /业务域总数/],
  ['/business/business-scope/host-binding', /主机绑定/],
  ['/business/business-scope/environments', /环境管理/],
  ['/business/service-catalog', /新增应用/],
  ['/business/service-catalog/applications', /新增应用/],
  ['/business/service-catalog/services', /新增服务/],
  ['/business/service-catalog/instances', /新增服务实例/],
  ['/business/deploy', /软件组件/],
  ['/business/deploy/package', /软件组件/],
  ['/business/deploy/template', /任务模板/],
  ['/business/deploy/task', /部署任务/],
  ['/business/filedist/files', /文件库/],
  ['/business/filedist/tasks', /分发任务/],
  ['/business/k8s', /K8s 集群|集群管理/],
  ['/business/k8s/cluster', /K8s 集群|集群管理/],
  ['/business/k8s/access', /集群授权|RBAC/],
  ['/business/k8s/sync', /资源同步与漂移|同步数据源/],
  ['/business/k8s/workload', /工作负载/],
  ['/business/k8s/service', /负载均衡服务/],
  ['/business/k8s/release', /创建发布/],
  ['/business/k8s/ingress', /Ingress/],
  ['/business/k8s/storage', /StorageClass/],
  ['/business/k8s/backup', /存储位置/],
  ['/business/cicd/argocd', /服务端/],
  ['/business/observability', /监控中心/],
  ['/business/observability/monitoring', /监控中心/],
  ['/business/observability/alerts', /告警规则/],
  ['/business/observability/logs', /最多日志条数/],
  ['/business/observability/traces', /最多展示 100 条链路/],
];

function resolveLocaleFile(): string {
  const candidates = [
    path.resolve(process.cwd(), 'frontend', 'src', 'i18n', 'resources', 'business', 'zh-CN.ts'),
    path.resolve(process.cwd(), 'src', 'i18n', 'resources', 'business', 'zh-CN.ts'),
  ];
  const found = candidates.find((file) => fs.existsSync(file));
  if (!found) {
    throw new Error('Unable to locate business zh-CN locale source.');
  }
  return found;
}

const zhLabels = Object.fromEntries(
  [...fs.readFileSync(resolveLocaleFile(), 'utf8').matchAll(/['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/g)].map(
    (match) => [match[1], match[2]],
  ),
);

const directoryLabels: Record<string, string> = {
  'operations.navigation.resources': '资源管理',
  'operations.navigation.applicationDelivery': '应用交付',
};

interface MenuNodeRow {
  id: number;
  parentId: number | null;
  path?: string;
  titleKey?: string;
  type: 'M' | 'C' | 'B';
  children: MenuNodeRow[];
}

async function businessTree(page: Page): Promise<MenuNodeRow[]> {
  const response = await page.request.get(`${apiBaseUrl}/system/menu/tree`, { timeout: 30000 });
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  expect(payload.code).toBe(200);
  return payload.data ?? [];
}

function menuLabel(labelKey: string | undefined): string {
  const label = (labelKey ? zhLabels[labelKey] : undefined) ?? (labelKey ? directoryLabels[labelKey] : undefined);
  if (!label) {
    throw new Error(`No zh-CN label found for titleKey ${labelKey}.`);
  }
  return label;
}

function entryButton(page: Page, label: string, level: number) {
  const capped = Math.min(level, 2);
  return sider(page)
    .locator(`.app-shell__menu-entry--level-${capped}:visible`)
    .getByText(label, { exact: true });
}

// Expands a SubMenu group via its header arrow area so the inner group button's
// navigation handler is not triggered, and skips clicks when already expanded.
async function ensureGroupExpanded(page: Page, groupLabel: string, groupLevel: number, childLabel: string) {
  const child = entryButton(page, childLabel, groupLevel + 1).first();
  if (await child.isVisible().catch(() => false)) {
    return;
  }
  const groupBtn = entryButton(page, groupLabel, groupLevel).first();
  await expect(groupBtn).toBeVisible({ timeout: 10000 });
  const header = groupBtn.locator('xpath=ancestor::div[contains(@class,"arco-menu-inline-header")][1]');
  const box = await header.boundingBox();
  if (!box) {
    throw new Error(`Group header not rendered for ${groupLabel}`);
  }
  await page.mouse.click(box.x + box.width - 8, box.y + box.height / 2);
  await expect(child).toBeVisible({ timeout: 10000 });
}

async function ensureServiceCatalogExpanded(page: Page) {
  await ensureGroupExpanded(page, directoryLabels['operations.navigation.applicationDelivery'], 0, '服务目录');
  await ensureGroupExpanded(page, '服务目录', 1, '应用');
}

async function serviceCatalogChild(page: Page, label: string) {
  return entryButton(page, label, 2);
}

async function walkEntry(
  page: Page,
  node: MenuNodeRow,
  ancestors: MenuNodeRow[],
  expectBody: RegExp,
) {
  await page.goto('/ops/workbench', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await expect(siderLabel(page).first()).toBeVisible({ timeout: 20000 });

  for (let index = 0; index < ancestors.length; index += 1) {
    const parent = ancestors[index];
    const nextNode = ancestors[index + 1] ?? node;
    await ensureGroupExpanded(page, menuLabel(parent.titleKey), index, menuLabel(nextNode.titleKey));
  }

  const target = entryButton(page, menuLabel(node.titleKey), ancestors.length).first();
  await expect(target).toBeVisible({ timeout: 10000 });
  await target.click({ timeout: 15000 });
  const isBranch = node.type === 'M' || Boolean(node.children?.length);
  await page.waitForURL(
    (url) => (isBranch ? url.pathname === node.path || url.pathname.startsWith(`${node.path}/`) : url.pathname === node.path),
    { timeout: 20000 },
  );
  if (node.path === '/business/deploy/task') {
    const title = page.locator('main .governance-summary-bar__title');
    await expect(title).toHaveText('部署任务', { timeout: 15000 });
    await expect(title).toBeVisible();
  }
  await expect(page.locator('main'), `main content for ${node.path}`).toContainText(
    expectBody,
    { timeout: 15000 },
  );
  await expect(page.locator('main')).not.toContainText('高频管理入口');
}

test.describe.serial('Business navigation repair', () => {
  test('sidebar groups business modules under Resource Management and Application Delivery directories', async ({ page }) => {
    test.setTimeout(300000);
    await signInWithUi(page, adminCredentials);
    await openOpsWorkspace(page);
    await expect(siderLabel(page).first()).toBeVisible({ timeout: 15000 });

    const tree = await businessTree(page);
    const flatten = (nodes: MenuNodeRow[]): MenuNodeRow[] => nodes.flatMap((item) => [item, ...flatten(item.children ?? [])]);
    const allNodes = flatten(tree);
    expect(allNodes.filter((n) => n.path === '/business/service-catalog')).toHaveLength(1);
    const resourcesDir = tree.find((n) => n.path === '/business/resources');
    const deliveryDir = tree.find((n) => n.path === '/business/application-delivery');
    expect(resourcesDir, 'Resource Management directory must exist at root').toBeTruthy();
    expect(deliveryDir, 'Application Delivery directory must exist at root').toBeTruthy();
    expect((resourcesDir?.children ?? []).map((c) => c.path)).toEqual(expect.arrayContaining(['/business/cmdb', '/business/k8s']));
    expect((deliveryDir?.children ?? []).map((c) => c.path)).toEqual(
      expect.arrayContaining(['/business/service-catalog', '/business/deploy', '/business/cicd/argocd']),
    );
    const governanceRoot = tree.find((node) => node.path === '/business/module-governance');
    expect(governanceRoot, 'module governance root must exist').toBeTruthy();

    await expect(entryButton(page, '资源管理', 0)).toHaveCount(1);
    await expect(entryButton(page, '应用交付', 0)).toHaveCount(1);
    await expect(sider(page).getByText('ArgoCD 应用交付', { exact: true })).toHaveCount(1);

    const rootLabels = (await sider(page).locator('.app-shell__menu-entry--level-0 .app-shell__menu-entry-label').allTextContents()).map((t) =>
      t.replace(/\s+/g, ' ').trim(),
    );
    const resIdx = rootLabels.indexOf('资源管理');
    const delIdx = rootLabels.indexOf('应用交付');
    expect(resIdx, 'Resource Management must render in level-0 roots').toBeGreaterThanOrEqual(0);
    expect(delIdx, 'Application Delivery must render after Resource Management').toBeGreaterThan(resIdx);

    await ensureGroupExpanded(page, '资源管理', 0, 'Kubernetes');
    await ensureGroupExpanded(page, 'Kubernetes', 1, '应用发布');
    await expect(sider(page).getByText('应用发布', { exact: true })).toHaveCount(1);

    await ensureServiceCatalogExpanded(page);
    await expect(sider(page).getByText('服务目录', { exact: true })).toHaveCount(1);
    await expect(entryButton(page, 'ArgoCD 应用交付', 1)).toBeVisible({ timeout: 10000 });
    await expect(entryButton(page, menuLabel(governanceRoot?.titleKey), 0)).toBeVisible();
  });

  test('every business parent/leaf entry loads the expected main content', async ({ page }) => {
    test.setTimeout(600000);
    await signInWithUi(page, adminCredentials);
    await openOpsWorkspace(page);
    const tree = await businessTree(page);
    const businessRoots = tree.filter((node) => node.path?.startsWith('/business/'));
    const byPath = new Map<string, MenuNodeRow>();
    const parentPath = new Map<string, string | null>();
    const flatten = (nodes: MenuNodeRow[], parent: string | null) => {
      for (const node of nodes) {
        const route = node.path ?? '';
        byPath.set(route, node);
        parentPath.set(route, parent);
        flatten(node.children ?? [], route);
      }
    };
    flatten(businessRoots, null);

    for (const [route, body] of BUSINESS_ENTRIES) {
      const node = byPath.get(route);
      if (!node) {
        throw new Error(`seed menu row ${route} is missing from the live menu tree`);
      }
      if (!node.titleKey) {
        throw new Error(`seed menu row ${route} lacks a titleKey`);
      }
      const ancestors: MenuNodeRow[] = [];
      let cursor = parentPath.get(route);
      while (cursor) {
        const parent = byPath.get(cursor);
        if (parent) ancestors.unshift(parent);
        cursor = parentPath.get(cursor);
      }
      await test.step(`click ${route}`, async () => {
        try {
          await walkEntry(page, node, ancestors, body);
        } catch (error) {
          throw new Error(`Failed navigating to ${route}: ${(error as Error).message}`, { cause: error });
        }
      });
    }
  });

  test('ServiceCatalog sidebar 3 items without duplicate in-page tabs, back/forward, reload', async ({ page }) => {
    const badNav: string[] = [];
    page.on('response', (resp) => {
      if (resp.status() === 404 && resp.request().url().includes('/business/service')) badNav.push(resp.url());
    });

    test.setTimeout(240000);
    await signInWithUi(page, adminCredentials);
    await openOpsWorkspace(page);
    await ensureServiceCatalogExpanded(page);
    await expect(sider(page).getByText('服务目录', { exact: true })).toHaveCount(1);

    const catalogCases = [
      { key: 'applications', label: '应用', button: '新增应用' },
      { key: 'services', label: '服务', button: '新增服务' },
      { key: 'instances', label: '服务实例', button: '新增服务实例' },
    ] as const;

    const assertOn = async (item: (typeof catalogCases)[number]) => {
      await expect(page).toHaveURL(new RegExp(`/business/service-catalog/${item.key}$`));
      const main = page.locator('main');
      await expect(main.getByRole('button', { name: item.button, exact: true })).toBeVisible({ timeout: 15000 });
      await expect(main.getByRole('tablist')).toHaveCount(0);
      for (const other of catalogCases) {
        if (other.key !== item.key) {
          await expect(main.getByRole('button', { name: other.button, exact: true })).toHaveCount(0);
        }
      }
      await expect(
        sider(page).locator('.app-shell__menu-entry[aria-current="page"]').getByText(item.label, { exact: true }),
      ).toBeVisible({ timeout: 8000 });
      await ensureServiceCatalogExpanded(page);
      await expect((await serviceCatalogChild(page, item.label)).first()).toBeVisible({ timeout: 8000 });
    };

    for (const item of catalogCases) {
      await test.step(`sidebar click ${item.key}`, async () => {
        await ensureServiceCatalogExpanded(page);
        await (await serviceCatalogChild(page, item.label)).first().click({ timeout: 10000 });
        await assertOn(item);
      });
    }

    for (const item of catalogCases) {
      await test.step(`deep link + reload ${item.key}`, async () => {
        await page.goto(`/business/service-catalog/${item.key}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await assertOn(item);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await assertOn(item);
      });
    }

    await page.goBack();
    await assertOn(catalogCases[1]);
    await page.goForward();
    await assertOn(catalogCases[2]);

    expect(badNav).toEqual([]);
  });
});