import { defineConfig } from '@playwright/test';

const externalWebServer = process.env.PANTHEON_EXTERNAL_WEB_SERVER === '1';
const webBaseUrl = process.env.PANTHEON_WEB_BASE_URL ?? 'http://127.0.0.1:5173';

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  // Smoke specs all sign in as the same platform administrator, and the
  // platform keeps one active session per user by default
  // (authsession.DefaultMaxActiveSessionsPerUser). Every login revokes that
  // user's other sessions, so a second spec file running in parallel would
  // silently kill the first one's session and every business route then
  // answers 403 permission.denied. Cross-file parallelism is therefore not
  // available to these suites; per-test isolation still comes from separate
  // browser contexts.
  workers: 1,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: webBaseUrl,
    trace: 'retain-on-failure',
  },
  ...(externalWebServer
    ? {}
    : {
        webServer: {
          command: 'node scripts/start-smoke-vite.mjs --host 127.0.0.1 --port 5173',
          url: webBaseUrl,
          reuseExistingServer: true,
          timeout: 30_000,
        },
      }),
});
