import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('pantheon-ops');
const envLocal = {};
for (const line of fs.readFileSync(path.join(root, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
  if (m) envLocal[m[1]] = m[2].replace(/^"|"$/g, '');
}
const requireFe = createRequire(path.join(root, 'frontend', 'package.json'));
const { chromium } = requireFe('playwright');

const backendPort = 18182;
const vitePort = 15174;
const dbName = `pantheon_s0_audit_${Date.now().toString(36)}`;
const dsnMatch = envLocal.PANTHEON_TEST_DSN.match(/^([^:]+):([^@]*)@tcp\(([^:]+):(\d+)\)\/([^?]+)/);
if (!dsnMatch) { console.error('invalid PANTHEON_TEST_DSN'); process.exit(1); }
const [dbUser, dbPass, dbHost, dbPort] = dsnMatch.slice(1, 5);
const mysqlBase = ['-h', dbHost, '-P', dbPort, `-u${dbUser}`, '-e'];
const mysqlEnv = { ...process.env, MYSQL_PWD: dbPass };
const created = spawnSync('mysql', [...mysqlBase, `CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;`], { env: mysqlEnv, encoding: 'utf8' });
if (created.status !== 0) {
  console.error('create db failed', created.stderr?.slice(0, 200));
  process.exit(1);
}
const dsn = `${dbUser}:${dbPass}@tcp(${dbHost}:${dbPort})/${dbName}?charset=utf8mb4&parseTime=True&loc=UTC`;
const outDir = path.resolve('.tmp', 's0-browser');
fs.mkdirSync(outDir, { recursive: true });

const serverBin = path.join(root, '.tmp', 's0-audit-server.exe');
const backendLog = [];
const backend = spawn(serverBin, [], {
  cwd: path.join(root, 'backend'),
  windowsHide: true,
  env: {
    ...process.env,
    PANTHEON_ENV: 'development',
    PANTHEON_DSN: dsn,
    PANTHEON_TEST_DSN: dsn,
    PANTHEON_PORT: String(backendPort),
    PANTHEON_REDIS_ADDR: envLocal.PANTHEON_TEST_REDIS_ADDR,
    PANTHEON_REDIS_PASSWORD: envLocal.PANTHEON_TEST_REDIS_PASSWORD || '',
    PANTHEON_DEPLOY_CREDENTIAL_KEY: envLocal.PANTHEON_DEPLOY_CREDENTIAL_KEY || 's0-audit-key-0123456789abcdef',
    PANTHEON_K8S_KUBECONFIG_KEY: envLocal.PANTHEON_K8S_KUBECONFIG_KEY || 's0-audit-key-0123456789abcdef',
    PANTHEON_ARGOCD_ENCRYPTION_KEY: envLocal.PANTHEON_ARGOCD_ENCRYPTION_KEY || 's0-audit-key-0123456789abcdef',
    PANTHEON_BUSINESS_SECRET_KEY: envLocal.PANTHEON_BUSINESS_SECRET_KEY || 's0-audit-key-0123456789abcdef',
    PANTHEON_WORKSPACE_ROOT: root,
    PANTHEON_MAINTENANCE_ENABLED: 'false',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
backend.stdout.on('data', (d) => backendLog.push(String(d)));
backend.stderr.on('data', (d) => backendLog.push(String(d)));

let vite;
const cleanup = () => {
  try { backend.kill('SIGTERM'); } catch {}
  try { vite?.kill('SIGTERM'); } catch {}
  spawnSync('mysql', [...mysqlBase, `DROP DATABASE IF EXISTS \`${dbName}\`;`], { env: mysqlEnv, encoding: 'utf8' });
};
process.on('exit', cleanup);

async function waitUrl(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

const report = { db: dbName, backendPort, vitePort, checks: [], consoleErrors: [], screenshots: [] };
function addCheck(name, ok, detail) {
  report.checks.push({ name, ok: Boolean(ok), detail });
  console.log(ok ? 'PASS' : 'FAIL', name, detail ? `- ${detail}` : '');
}

try {
  const ready = await waitUrl(`http://127.0.0.1:${backendPort}/readyz`, 150000);
  if (!ready) {
    console.log('BACKEND NOT READY', backendLog.join('').slice(-1500));
    process.exit(1);
  }
  addCheck('backend readyz', true, `port ${backendPort}, isolated db ${dbName}`);

  vite = spawn(process.execPath, ['scripts/start-smoke-vite.mjs', '--host', '127.0.0.1', '--port', String(vitePort), '--proxy-target', `http://127.0.0.1:${backendPort}`], {
    cwd: path.join(root, 'frontend'),
    windowsHide: true,
    env: { ...process.env, PANTHEON_SMOKE: '1', PANTHEON_API_PROXY_TARGET: `http://127.0.0.1:${backendPort}` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  vite.stdout.on('data', () => {});
  vite.stderr.on('data', () => {});
  const webReady = await waitUrl(`http://127.0.0.1:${vitePort}/login`, 120000);
  if (!webReady) {
    addCheck('vite login reachable', false);
    process.exit(1);
  }
  addCheck('vite login reachable', true, `port ${vitePort}`);

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // Simulate a normal user browser so remote i18n pack (DB brand copy) loads;
  // dev automation otherwise disables background network tasks by webdriver flag.
  await context.addInitScript(() => {
    try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch {}
  });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') report.consoleErrors.push(msg.text().slice(0, 200)); });
  page.on('pageerror', (err) => report.consoleErrors.push(`pageerror: ${String(err).slice(0, 200)}`));

  await page.goto(`http://127.0.0.1:${vitePort}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  const brandLogo = page.locator('.auth-login-page__brand-pane .auth-login-page__brand-mark img');
  const logoCount = await brandLogo.count();
  const logoSrc = logoCount ? await brandLogo.first().getAttribute('src') : null;
  const brandTitle = (await page.locator('.auth-login-page__brand-pane .auth-login-page__brand-title').innerText().catch(() => '')).trim();
  const brandSubtitle = (await page.locator('.auth-login-page__brand-pane .auth-login-page__brand-subtitle').innerText().catch(() => '')).trim();
  const visualTitle = (await page.locator('.auth-login-page__headline').innerText().catch(() => '')).trim();
  const loginFooter = (await page.locator('.auth-login-page__footer').innerText().catch(() => '')).trim();
  const entryTag = (await page.locator('.auth-login-page__tag').innerText().catch(() => '')).trim();
  const overflow1440 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const hasThemeSwitcher = await page.locator('.auth-login-page__tools .auth-login-page__tool-btn').count();
  addCheck('login brand logo rendered', logoCount > 0 && /pantheon-ops\.svg/.test(logoSrc || ''), `src=${logoSrc}`);
  addCheck('login brand title Pantheon Ops', brandTitle.includes('Pantheon Ops'), `title=${brandTitle}; subtitle=${brandSubtitle}`);
  addCheck('login Ops brand copy rendered (remote i18n pack)', entryTag.includes('运维') && visualTitle.includes('运维') && loginFooter.includes('Pantheon Ops'), `tag=${entryTag}; title=${visualTitle}; footer=${loginFooter}`);
  addCheck('login 1440 no horizontal overflow', overflow1440 <= 1, `delta=${overflow1440}`);
  addCheck('login theme and language controls present', hasThemeSwitcher >= 2, `count=${hasThemeSwitcher}`);
  await page.screenshot({ path: path.join(outDir, 'login-1440x900-zh.png') });
  report.screenshots.push('login-1440x900-zh.png');

  // language switch via localStorage + reload English
  await page.evaluate(() => { localStorage.setItem('pantheon_lang', 'en-US'); localStorage.setItem('pantheon_lang_explicit', '1'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const enTitle = (await page.locator('.auth-login-page__brand-pane .auth-login-page__brand-title').innerText().catch(() => '')).trim();
  const enSubtitle = (await page.locator('.auth-login-page__brand-pane .auth-login-page__brand-subtitle').innerText().catch(() => '')).trim();
  const enVisualTitle = (await page.locator('.auth-login-page__headline').innerText().catch(() => '')).trim();
  addCheck('login English brand title and Ops copy', enTitle.includes('Pantheon Ops') && enSubtitle.includes('Ops') && enVisualTitle.includes('Operations'), `title=${enTitle}; subtitle=${enSubtitle}; visual=${enVisualTitle}`);

  // mobile viewport
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  const overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  addCheck('login 390 no horizontal overflow', overflow390 <= 1, `delta=${overflow390}`);
  await page.screenshot({ path: path.join(outDir, 'login-390x844-en.png') });
  report.screenshots.push('login-390x844-en.png');

  // keyboard reachability: focus username via Tab sequence
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`http://127.0.0.1:${vitePort}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const focusChain = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    focusChain.push(await page.evaluate(() => {
      const el = document.activeElement;
      return el ? `${el.tagName.toLowerCase()}${el.getAttribute('type') ? `[${el.getAttribute('type')}]` : ''}` : 'none';
    }));
  }
  addCheck('login keyboard focus reaches inputs', focusChain.some((x) => x.includes('input')), focusChain.join(' > '));

  // invalid credentials error state
  const usernameInput = page.getByPlaceholder(/请输入用户名|username/i);
  const passwordInput = page.getByPlaceholder(/请输入密码|password/i);
  await usernameInput.fill('admin');
  await passwordInput.fill('definitely-wrong-password');
  await passwordInput.press('Enter');
  await page.waitForTimeout(1800);
  const stillLogin = page.url().includes('/login');
  const errorVisible = await page.locator('.arco-message-error, .arco-notification-error, .arco-form-message, .arco-alert-error').count();
  addCheck('invalid login rejected with visible error', stillLogin && errorVisible > 0, `url=${page.url()} errorNodes=${errorVisible}`);
  await page.screenshot({ path: path.join(outDir, 'login-error-1440x900.png') });
  report.screenshots.push('login-error-1440x900.png');

  // valid login
  await passwordInput.fill('123456');
  await passwordInput.press('Enter');
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const authedUrl = page.url();
  const appShell = await page.locator('.app-shell').count();
  addCheck('admin login reaches authed shell', !authedUrl.endsWith('/login') && appShell > 0, `url=${authedUrl} shell=${appShell}`);
  const headerLogo = await page.locator('.app-shell__logo, .app-shell__brand img, .app-shell img[src*="pantheon-ops.svg"]').first().getAttribute('src').catch(() => null);
  addCheck('authed shell brand logo present', Boolean(headerLogo && /pantheon-ops\.svg/.test(headerLogo)), `src=${headerLogo}`);
  const authedOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  addCheck('authed shell 1440 no horizontal overflow', authedOverflow <= 1, `delta=${authedOverflow}`);
  await page.screenshot({ path: path.join(outDir, 'dashboard-1440x900.png') });
  report.screenshots.push('dashboard-1440x900.png');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  const authedOverflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  addCheck('authed shell 390 no horizontal overflow', authedOverflow390 <= 1, `delta=${authedOverflow390}`);
  await page.screenshot({ path: path.join(outDir, 'dashboard-390x844.png') });
  report.screenshots.push('dashboard-390x844.png');
  await page.setViewportSize({ width: 1440, height: 900 });

  // session persists across reload
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  addCheck('session persists across reload', !page.url().endsWith('/login'), `url=${page.url()}`);

  // session expiry redirects to login
  await context.clearCookies();
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(`http://127.0.0.1:${vitePort}/system/user`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  addCheck('expired session redirects to login', page.url().includes('/login'), `url=${page.url()}`);

  // logout path via fresh login
  await page.goto(`http://127.0.0.1:${vitePort}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.getByPlaceholder(/请输入用户名|username/i).fill('admin');
  await page.getByPlaceholder(/请输入密码|password/i).fill('123456');
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.locator('.app-shell__user-trigger').click();
  await page.waitForTimeout(400);
  await page.getByText(/退出登录|logout/i).click();
  await page.waitForTimeout(1200);
  addCheck('logout returns to login', page.url().includes('/login'), `url=${page.url()}`);

  // restricted role 403 path is not exercised by this focused audit
  report.gaps = [
    'restricted-role 403/permission failure browser path not exercised by this focused login/brand audit (covered separately by existing smoke suites, not re-run here)',
    'theme light/dark visual comparison screenshots not captured in this focused audit',
  ];
  report.status = report.checks.every((c) => c.ok) ? 'passed' : 'failed';
  report.consoleErrors = [...new Set(report.consoleErrors)];
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(report, null, 2));
  addCheck('no console errors during audit', report.consoleErrors.length === 0, report.consoleErrors.slice(0, 3).join(' | '));
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(report, null, 2));
  await browser.close();
  console.log('BROWSER_AUDIT_STATUS', report.checks.every((c) => c.ok) ? 'PASSED' : 'FAILED');
} catch (err) {
  console.error('browser audit error:', err.message);
  console.error('backend log tail:', backendLog.join('').slice(-1200));
  report.error = String(err.message);
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(report, null, 2));
  process.exitCode = 1;
} finally {
  cleanup();
  setTimeout(() => process.exit(process.exitCode ?? 0), 800);
}
