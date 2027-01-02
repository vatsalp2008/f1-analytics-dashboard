/** Takes public/img/share.jpg, the picture that shared links show, of picture.html: npm run share-picture (needs Google Chrome). */
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  // The page asks for its files as the site does. They're read from disk, so no server has to run
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    const path = [`.${pathname}`, `public${pathname}`].find(existsSync);
    return path ? route.fulfill({ path }) : route.abort();
  });
  await page.goto('http://localhost/share/picture.html');
  await page.locator('body[data-ready]').waitFor({ timeout: 20_000 });
  await page.screenshot({ path: 'public/img/share.jpg', quality: 85 });
} finally {
  await browser.close();
}
