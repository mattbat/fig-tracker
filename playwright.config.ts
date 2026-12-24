import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4319);

const WEBKIT_SPECS = /smoke\.spec\.ts/;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: process.env.CI ? undefined : 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/fig-tracker/`,
    trace: 'retain-on-failure',
    storageState: {
      cookies: [],
      origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'fig-tracker.introSeen', value: '1' }] }],
    },
  },
  projects: [
    {
      name: 'iphone-chromium',
      testIgnore: WEBKIT_SPECS,
      use: { ...devices['Pixel 7'], viewport: { width: 402, height: 874 } },
    },
    {
      name: 'iphone-webkit',
      testMatch: WEBKIT_SPECS,
      ...(process.platform === 'win32' && !process.env.CI ? { dependencies: ['iphone-chromium'] } : {}),
      use: { ...devices['iPhone 15 Pro'], viewport: { width: 402, height: 874 } },
    },
  ],
  webServer: {
    command: `node ./node_modules/vite/bin/vite.js preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/fig-tracker/`,
    reuseExistingServer: !process.env.CI,
  },
});
