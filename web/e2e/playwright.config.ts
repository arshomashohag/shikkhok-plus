/**
 * End-to-end tests for the desktop web app. Started by `scripts/e2e.sh`,
 * which brings up the API, the seeded database and the production build;
 * running Playwright on its own fails here rather than testing nothing.
 *
 * No retries: a test that passes the second time has found something.
 */
import { defineConfig } from '@playwright/test'

const baseURL = process.env.E2E_WEB_URL
if (!baseURL || !process.env.E2E_API_URL)
  throw new Error('Run these tests with scripts/e2e.sh web, which starts what they need.')

const desktop = { viewport: { width: 1366, height: 800 }, locale: 'en-US' }

export default defineConfig({
  testDir: '.',
  outputDir: '../../build/e2e/results',
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: '../../build/e2e/report' }],
    ['junit', { outputFile: '../../build/e2e/web-junit.xml' }],
  ],
  forbidOnly: true,
  retries: 0,
  workers: 3,
  fullyParallel: true,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  use: { baseURL, actionTimeout: 10_000, screenshot: 'only-on-failure', trace: 'off', ...desktop },
  projects: [
    { name: 'sign-in', testMatch: 'sign-in.e2e.ts' },
    {
      name: 'desktop',
      testMatch: '*.e2e.ts',
      testIgnore: 'sign-in.e2e.ts',
      dependencies: ['sign-in'],
    },
  ],
})
