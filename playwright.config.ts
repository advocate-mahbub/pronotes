import { defineConfig, devices } from '@playwright/test';

// iPad is the first target. WebKit is the closest engine to iPad Safari, but it is not a real iPad:
// the manual checklist in docs/ipad-checklist.md (from M6) is still required.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  // on GitHub Actions a test that fails once is tried again (a few service-worker/timing tests are flaky under load)
  retries: process.env.CI ? 1 : 0,
  webServer: [
    { command: 'npm run build && npm run preview -- --port 4173 --strictPort', port: 4173, reuseExistingServer: true, timeout: 120_000 },
    // the user's own apps run on a second address (apps.mahbuburrahman.bd; decisions.md 81): its local copy
    { command: 'node tools/build-apps.mjs --no-craft && npm run preview:apps', port: 4174, reuseExistingServer: true, timeout: 120_000 },
  ],
  use: { baseURL: 'http://localhost:4173/' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit-ipad', use: { ...devices['iPad Pro 11 landscape'] } },
  ],
});
