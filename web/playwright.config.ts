import { defineConfig, devices } from '@playwright/test'

// Smoke tests: boot the production build and check the key pages render. Catches the kind of
// render-time breakage (a bad query, a server-component crash) that unit tests can't see.
export default defineConfig({
  testDir: './e2e',
  // A single `next start` instance serves these. Run serially with one worker so concurrent cold
  // requests (some triggering ISR data fetches) don't starve the server and flake the suite.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    navigationTimeout: 45_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run start',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
