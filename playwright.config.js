import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  use: {
    browserName: 'chromium',
    channel: 'msedge',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node scripts/test-beta-server.mjs api',
      url:
        'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150) + '/health',
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: 'node scripts/test-beta-server.mjs gestion',
      url: 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174),
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: 'node scripts/test-beta-server.mjs publica',
      url: 'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175),
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
