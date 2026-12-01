// Completed-task visual acceptance sweep over the business pages.
// Logs in with the isolated acceptance admin, visits each completed-page route,
// captures 1440x900 / 390x844 / dark screenshots, and records console errors,
// raw i18n keys, horizontal overflow and blank renders.
import { chromium } from 'file:///D:/workspace/go/pantheon-platform/pantheon-ops/frontend/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const webBase = 'http://127.0.0.1:5173';
const outDir = process.env.VISUAL_OUT_DIR;
const password = process.env.PANTHEON_SMOKE_ADMIN_PASSWORD;

const DESKTOP = [
  ['dashboard', '/dashboard'],
  ['bizscope-list', '/business/business-scope'],
  ['bizscope-environments', '/business/business-scope/environments'],
  ['bizscope-host-binding', '/business/business-scope/host-binding'],
  ['deploy-task-list', '/business/deploy/task'],
  ['deploy-task-detail', '/business/deploy/task/20'],
  ['deploy-template-list', '/business/deploy/template'],
  ['deploy-credential-list', '/business/deploy/credential'],
  ['filedist-list', '/business/filedist/files'],
  ['filedist-detail', '/business/filedist/tasks/5'],
  ['k8s-cluster-list', '/business/k8s/cluster'],
  ['k8s-workload-list', '/business/k8s/workload'],
  ['k8s-release-list', '/business/k8s/release'],
  ['k8s-backup-list', '/business/k8s/backup'],
  ['argocd-workspace', '/business/cicd/argocd'],
  ['observability-monitoring', '/business/observability/monitoring'],
  ['observability-alerts', '/business/observability/alerts'],
  ['observability-logs', '/business/observability/logs'],
  ['observability-traces', '/business/observability/traces'],
  ['cmdb-host-list', '/business/cmdb/host'],
  ['cmdb-host-detail', '/business/cmdb/host/1'],
  ['cmdb-group-list', '/business/cmdb/group'],
  ['cmdb-label-list', '/business/cmdb/label'],
  ['service-catalog', '/business/service-catalog'],
  ['service-applications', '/business/service-catalog/applications'],
  ['service-services', '/business/service-catalog/services'],
  ['service-instances', '/business/service-catalog/instances'],
];
const MOBILE = [
  ['deploy-task-list', '/business/deploy/task'],
  ['deploy-task-detail', '/business/deploy/task/20'],
  ['filedist-list', '/business/filedist/files'],
  ['k8s-backup-list', '/business/k8s/backup'],
  ['cmdb-host-list', '/business/cmdb/host'],
  ['service-instances', '/business/service-catalog/instances'],
];
const DARK = [
  ['deploy-task-list', '/business/deploy/task'],
  ['deploy-template-list', '/business/deploy/template'],
  ['filedist-list', '/business/filedist/files'],
  ['k8s-backup-list', '/business/k8s/backup'],
  ['cmdb-host-list', '/business/cmdb/host'],
  ['argocd-workspace', '/business/cicd/argocd'],
];
const RAW_KEY = /\b(?:business|operations|system|common|auth)\.[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+\b/g;
const BAD_TEXT = /\[object Object\]|NaN\b/;

const result = { startedAt: new Date().toISOString(), checks: [], shots: [], issues: [] };

function note(kind, name, route, extra = {}) {
  const entry = { kind, name, route, at: new Date().toISOString(), ...extra };
  result.checks.push(entry);
  console.log(kind, name, JSON.stringify(extra));
}

async function inspect(page, kind, name, route) {
  const consoleErrors = [];
  const pageErrors = [];
  const onConsole = (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 180)); };
  const onPageError = (e) => pageErrors.push(String(e).slice(0, 180));
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1200);
  const shell = await page.locator('.app-shell').count();
  const body = await page.locator('body').innerText().catch(() => '');
  const rawKeys = [...new Set((body.match(RAW_KEY) || []))];
  const badText = (body.match(BAD_TEXT) || []).slice(0, 3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => -1);
  const textLength = body.replace(/\s+/g, '').length;
  const shot = `${kind}-${name}-${kind === 'mobile' ? '390x844' : '1440x900'}.png`;
  await page.screenshot({ path: path.join(outDir, shot), fullPage: false });
  result.shots.push(shot);
  page.off('console', onConsole);
  page.off('pageerror', onPageError);
  const unexpectedErrors = consoleErrors.filter((t) => !t.includes('Failed to load resource'));
  note(kind, name, route, { shell, textLength, rawKeys, badText, overflow, consoleErrors: unexpectedErrors, allConsoleErrors: consoleErrors, pageErrors });
  if (!shell) result.issues.push({ kind, name, issue: 'app-shell missing (blank/guard?)' });
  if (rawKeys.length) result.issues.push({ kind, name, issue: 'raw i18n keys: ' + rawKeys.join(', ') });
  if (badText.length) result.issues.push({ kind, name, issue: 'bad text: ' + badText.join(', ') });
  if (overflow > 2) result.issues.push({ kind, name, issue: `horizontal overflow ${overflow}px` });
  if (unexpectedErrors.length) result.issues.push({ kind, name, issue: 'console errors: ' + unexpectedErrors.join(' | ').slice(0, 300) });
  if (pageErrors.length) result.issues.push({ kind, name, issue: 'page errors: ' + pageErrors.join(' | ').slice(0, 300) });
}

async function login(context, page) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder(/请输入用户名|username/i).fill('admin');
  await page.getByPlaceholder(/请输入密码|password/i).fill(password);
  await page.getByRole('button', { name: /登录|Sign in|Sign In/ }).click();
  await page.waitForResponse((r) => r.url().includes('/api/v1/auth/login'));
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await page.locator('.app-shell__header').waitFor({ timeout: 30000 });
}

async function main() {
  if (!password) throw new Error('admin password env missing');
  if (!outDir) throw new Error('VISUAL_OUT_DIR missing');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const light = await browser.newContext({ baseURL: webBase, viewport: { width: 1440, height: 900 } });
    let page = await light.newPage();
    await login(light, page);
    note('setup', 'login', '/login', { ok: true });
    for (const [name, route] of DESKTOP) await inspect(page, 'desktop', name, route);
    await light.close();

    const mobile = await browser.newContext({ baseURL: webBase, viewport: { width: 390, height: 844 }, isMobile: true });
    page = await mobile.newPage();
    await login(mobile, page);
    for (const [name, route] of MOBILE) await inspect(page, 'mobile', name, route);
    await mobile.close();

    const dark = await browser.newContext({ baseURL: webBase, viewport: { width: 1440, height: 900 } });
    page = await dark.newPage();
    await dark.addInitScript(() => localStorage.setItem('pantheon_color_mode', 'dark'));
    await login(dark, page);
    for (const [name, route] of DARK) await inspect(page, 'dark', name, route);
    await dark.close();
  } finally {
    await browser.close();
    result.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(outDir, 'visual-acceptance-result.json'), JSON.stringify(result, null, 2));
  }
  console.log('VISUAL ACCEPTANCE COMPLETE', JSON.stringify({ checks: result.checks.length, shots: result.shots.length, issues: result.issues.length }));
  if (result.issues.length) console.log('ISSUES', JSON.stringify(result.issues, null, 2));
}

main().catch((error) => {
  console.error('VISUAL ACCEPTANCE FAIL', error);
  result.finishedAt = new Date().toISOString();
  if (outDir) fs.writeFileSync(path.join(outDir, 'visual-acceptance-result.json'), JSON.stringify(result, null, 2));
  process.exitCode = 1;
});
