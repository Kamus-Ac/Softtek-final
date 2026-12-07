import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '../../../tests',
  testMatch: 'simulation-flow.e2e.js',
  outputDir: '../../../test-results/simulation',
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
  webServer: {
    command: 'node scripts/start-simulation.mjs --fresh --qa',
    cwd: '../../..',
    url: 'http://127.0.0.1:15185/la-terraza-simulacion',
    timeout: 120000,
    reuseExistingServer: false,
  },
});
