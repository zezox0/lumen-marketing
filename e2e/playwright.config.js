import { defineConfig } from '@playwright/test';

/**
 * Browser tests for the main user journeys. Run against the dev servers:
 *   npm run dev:api   and   npm run dev:web   (from the repo root, with seeded demo data)
 *   cd e2e && npm test
 * Uses the Microsoft Edge already installed on Windows (no browser download).
 * Set E2E_BROWSER=chrome to use Google Chrome instead.
 */
export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  globalSetup: './global-setup.js',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.E2E_BROWSER ?? 'msedge',
    locale: 'en-US',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  outputDir: 'test-results',
});
