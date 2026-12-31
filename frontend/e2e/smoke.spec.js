import { expect, test } from '@playwright/test';

const reducedMotion = () => test.info().project.name === 'reduced-motion';

// Fail any test that throws in the page.
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => { throw err; });
});

async function skipIntroForThisSession(page) {
  await page.addInitScript(() => window.sessionStorage.setItem('rosso-intro-seen', '1'));
}

async function expectNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test('lights-out intro plays once and can be skipped', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.hero h1')).toContainText('Sunday');
  const skip = page.getByRole('button', { name: 'Skip intro' });
  if (reducedMotion()) {
    await expect(skip).toHaveCount(0);
    return;
  }
  await skip.click();
  await expect(skip).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.hero h1')).toBeVisible();
  await expect(skip).toHaveCount(0);
});

test('landing page shows the season, the all-races table and the Ferrari drivers', async ({ page }) => {
  await skipIntroForThisSession(page);
  await page.goto('./');
  await expect(page.getByRole('link', { name: /Make your Ferrari call/ })).toBeVisible();
  const rows = page.locator('#races tbody tr');
  await rows.first().scrollIntoViewIfNeeded(); // rows reveal on scroll
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThanOrEqual(20);
  await expect(page.locator('#drivers')).toContainText('Leclerc');
  await expect(page.locator('#drivers')).toContainText('Hamilton');
  await expect(page.locator('footer')).toContainText('Unofficial fan project');
  await expectNoHorizontalOverflow(page);
});

test('race flow: pick a podium, see the model and the result, get a score', async ({ page }) => {
  await skipIntroForThisSession(page);
  await page.goto('race/2025/8');
  await expect(page.getByRole('heading', { level: 1, name: 'Monaco Grand Prix' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'LEC' }).first()).toBeVisible();

  const next = page.locator('.stage-nav').getByRole('button', { name: /Next|Lock it in/ });
  await next.click();
  await expect(page.getByRole('heading', { level: 2, name: 'Call the podium' })).toBeVisible();
  await expect(next).toBeDisabled();
  await page.getByRole('button', { name: 'Ferrari heart' }).click();
  await expect(page.locator('.my-podium .slot.filled')).toHaveCount(3);

  await next.click();
  await expect(page.getByRole('heading', { level: 2, name: "The model's call" })).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { level: 2, name: 'What happened' })).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { level: 2, name: 'The score' })).toBeVisible();

  // Leclerc, Hamilton and Norris (pole) vs the real podium Norris, Leclerc, Piastri.
  await expect(page.locator('.final h3').first()).toContainText('Copying the starting grid beat you both.');
  await expect(page.locator('.score b')).toHaveText(['2', '4', '9']);
  await expect(page.locator('svg path.ln').first()).toBeAttached();
  await expectNoHorizontalOverflow(page);

  // The pick is remembered on reload.
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'The starting grid' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.my-podium .slot.filled')).toHaveCount(3);
});

test('deep links load directly and unknown paths fall back to the landing page', async ({ page }) => {
  await skipIntroForThisSession(page);
  await page.goto('race/2025/3');
  await expect(page.getByRole('heading', { level: 1, name: 'Japanese Grand Prix' })).toBeVisible();
  await page.getByRole('link', { name: 'Next race' }).click();
  await expect(page).toHaveURL(/race\/2025\/4$/);
  await page.goto('no/such/page');
  await expect(page.locator('.hero h1')).toBeVisible();
});

test('the hosted build explains the replay runs locally', async ({ page }) => {
  await skipIntroForThisSession(page);
  await page.goto('replay');
  await expect(page.getByRole('heading', { name: 'Runs on your own machine' })).toBeVisible();
  await expect(page.locator('header.nav').getByRole('link', { name: 'Replay' })).toHaveCount(0);
});
