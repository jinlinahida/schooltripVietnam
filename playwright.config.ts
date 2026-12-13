import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 120000,
  expect: { timeout: 10000 },
  use: {
    channel: process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : 'chrome',
    hasTouch: true,
    baseURL: 'http://127.0.0.1:18180',
    viewport: { width: 1280, height: 720 },
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    actionTimeout: 12000,
    launchOptions: { timeout: 100000 },
  },
  webServer: { command: 'node server.mjs', url: 'http://127.0.0.1:18180', reuseExistingServer: true },
})
