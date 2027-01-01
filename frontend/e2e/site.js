/** What every browser test needs: a page that fails the test if it throws, and the questions they all ask of one. */
import { expect, test as base } from '@playwright/test';

export { expect };
export const story = (n, title, text = '') => ({ title, text, link: `https://example.com/${n}`, date: '2026-12-29T08:59:30.000Z' });
export const NEWS = {
  bbc: { stories: [story(1, 'First in the BBC’s order', 'And what it says'), story(2, 'Second in the BBC’s order'), story(3, 'Third in the BBC’s order')] },
  guardian: null,
};

export const test = base.extend({
  page: async ({ page }, provide) => {
    page.on('pageerror', (err) => { throw err; });
    await page.route('**/api/news', (route) => route.fulfill({ json: NEWS })); // never ask the real news sites
    await provide(page);
  },
});

export const reducedMotion = () => test.info().project.name === 'reduced-motion';
export const onPhone = () => test.info().project.name === 'phone';

/** Arrive as someone who has chosen a team and a driver before. */
export const choose = (page, team, driver) => page.addInitScript((choice) => {
  if (!window.localStorage.getItem('garage-choice')) window.localStorage.setItem('garage-choice', choice);
}, JSON.stringify({ team, driver }));

/** Arrive as someone who has chosen how to see a race before, '3d' or 'flat': it stays so however slow the computer running the tests. */
export const insistOn = (page, picture) => page.addInitScript((chosen) => {
  if (!window.localStorage.getItem('race-picture')) window.localStorage.setItem('race-picture', chosen);
}, JSON.stringify(picture));

export const garage = (page, name) => page.getByRole('heading', { level: 1, name });

export async function expectNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

/** Runs `check` in each of these windows, if this is the desktop project, or else only in the project's own. */
export async function inWindows(page, sizes, check) {
  const all = test.info().project.name === 'desktop' ? sizes : [page.viewportSize()];
  for (const { width, height } of all) {
    await page.setViewportSize({ width, height });
    await check(`${width}×${height}`);
  }
}
