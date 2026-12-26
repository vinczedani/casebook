import { defineConfig, devices } from '@playwright/test';

// The app itself has no dependencies; Playwright is only for these tests.
// Locally they use the installed Chrome. CI adds WebKit, the engine of iPhones.
const ci = !!process.env.CI;
export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: 4,
  reporter: ci ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', locale: 'en-GB' },
  webServer: { command: 'python3 -m http.server 4173 --bind 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: !ci, stderr: 'ignore' },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'], ...(!ci && { channel: 'chrome' }) } },
    ...(ci ? [{ name: 'iphone', use: { ...devices['iPhone 13'] } }] : []),
  ],
});
