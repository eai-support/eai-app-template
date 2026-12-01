import { defineConfig, devices } from '@playwright/test';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import dotenv from 'dotenv';
// import path from 'path';
// dotenv.config({ path: path.resolve(__dirname, '.env') });

/**
 * See https://playwright.dev/docs/test-configuration.
 */
const appUrl = new URL(process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3107');
const appBasePath = appUrl.pathname.replace(/\/+$/, '');
appUrl.pathname = `${appBasePath}/`;

export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: appUrl.href,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },

    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run your local dev server before starting the tests */
  webServer: {
    command: 'npm run dev:no-turbo -- --hostname 127.0.0.1 --port 3107',
    url: new URL(appBasePath || '/', appUrl).href,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      APP_BASE_PATH: appBasePath,
      NEXT_PUBLIC_APP_BASE_PATH: appBasePath,
      NEXT_PUBLIC_APP_NAME: 'eai-app-template',
      NEXT_PUBLIC_EAI_TENANT_ID: 'template-tenant',
      EAI_PRODUCT_SLUG: 'eai-app-template',
      EAI_TENANT_ID: 'template-tenant',
      TENANT_KEYS: 'template',
      TENANT_TEMPLATE_ID: 'template-tenant',
      WORKFLOW_TEMPLATE_ID: 'template-workflow',
      ROUTING_BOOTSTRAP_PUBLIC_API_URL: 'http://127.0.0.1:3107',
      BASE_URL_PUBLIC_API: 'http://127.0.0.1:3107',
      AUTH_SECRET: 'template-local-playwright-secret',
      AUTH_TRUST_HOST: 'true',
    },
  },
});
