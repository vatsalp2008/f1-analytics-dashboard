import { defineConfig, devices } from '@playwright/test';

// Smoke tests run against the same static build GitHub Pages serves, under the
// /f1-analytics-dashboard/ sub-path.
const BASE_PATH = '/f1-analytics-dashboard/';
const PORT = 4173;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // Several browsers at once, drawing 3D without a graphics card, take a while to get going
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    trace: 'retain-on-failure',
    // Locally, reuse the installed Google Chrome rather than downloading Playwright's build.
    channel: CI ? undefined : 'chrome',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'reduced-motion', use: { ...devices['Desktop Chrome'], reducedMotion: 'reduce' } },
  ],
  webServer: {
    command: `npm run build:pages && npx vite preview --port ${PORT} --strictPort`,
    env: { BASE_PATH },
    url: `http://localhost:${PORT}${BASE_PATH}`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
