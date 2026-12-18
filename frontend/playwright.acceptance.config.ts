import { defineConfig } from '@playwright/test';

const webBaseUrl = process.env.PANTHEON_WEB_BASE_URL ?? 'http://127.0.0.1:5173';

export default defineConfig({
  testDir: './tests/smoke/business/acceptance',
  timeout: 300_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.PANTHEON_ACCEPTANCE_OUTPUT_DIR ?? 'test-results/ops-acceptance-115',
  use: {
    baseURL: webBaseUrl,
    trace: 'retain-on-failure',
    screenshot: 'off',
  },
});
