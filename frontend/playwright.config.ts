import { defineConfig } from '@playwright/test';

// E2E against the real stack (docker compose up) through the Angular dev server (/api -> gateway :8080).
// Browser: Zen (Flatpak) driven over WebDriver BiDi — see e2e/zen.sh and e2e/patch-zen.mjs.
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4200',
    browserName: 'firefox',
    channel: 'moz-firefox',
    launchOptions: { executablePath: `${__dirname}/e2e/zen.sh` },
    headless: true,
    locale: 'fr-FR',
    timezoneId: 'Africa/Tunis',
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  webServer: {
    command: 'npm start',
    url: 'http://localhost:4200',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
