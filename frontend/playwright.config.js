import { defineConfig, devices } from '@playwright/test';

// The tests open the built site, served on this computer. SITE_URL has them open one that's already running instead:
//   SITE_URL=https://f1-analytics.example.workers.dev npm run test:e2e
const PORT = 4173;
const SITE_URL = process.env.SITE_URL || `http://localhost:${PORT}`;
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
    baseURL: SITE_URL,
    trace: 'retain-on-failure',
    // Locally, reuse the installed Google Chrome rather than downloading Playwright's build.
    channel: CI ? undefined : 'chrome',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'reduced-motion', use: { ...devices['Desktop Chrome'], reducedMotion: 'reduce' } },
  ],
  webServer: process.env.SITE_URL ? undefined : {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: SITE_URL,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
