import { defineConfig } from '@playwright/test';
import { existsSync } from 'fs';

// E2E_PROJECT_ID: environment variable, or e2e-smoke/.env (git-ignored).
if (existsSync('e2e-smoke/.env')) { (process as any).loadEnvFile('e2e-smoke/.env'); }

// Its own port and server: another app may be listening on the usual ones.
const baseURL = 'http://localhost:4287';

export default defineConfig({
  testDir: 'e2e-smoke',
  outputDir: 'e2e-smoke/.results',
  timeout: 150_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['./e2e-smoke/issues-reporter.ts']],
  use: {
    baseURL,
    channel: 'chrome', // the installed Chrome: no browser download
    locale: 'en-US',
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block', // or their requests would bypass the read-only guard
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'login', testMatch: 'login.setup.ts', use: { headless: false, trace: 'off', screenshot: 'off' } },
    { name: 'smoke', testMatch: '*.smoke.ts', use: { storageState: 'e2e-smoke/.auth/user.json' } },
  ],
  webServer: {
    command: 'npx ng serve --port 4287 --live-reload=false',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
