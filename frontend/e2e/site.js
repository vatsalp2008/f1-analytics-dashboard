/** What every browser test needs: a page that fails the test if it throws, and the questions they all ask of one. */
import { expect, test as base } from '@playwright/test';
import { readData } from '../src/testing/data';

export { expect };
/** The site gets more races as time goes on. The tests see it as it was at the end of 2026, so that what they expect stays true. */
const LAST = 2026;
const known = ({ season }) => season <= LAST;
export const SEASONS = { seasons: readData('seasons.json').seasons.filter(known), default: LAST, next: null };
export const REPLAYS = { races: readData('replay/index.json').races.filter(known) };
export const story = (n, title, text = '') => ({ title, text, link: `https://example.com/${n}`, date: '2026-12-29T08:59:30.000Z' });
export const NEWS = {
  bbc: { stories: [story(1, 'First in the BBC’s order', 'And what it says'), story(2, 'Second in the BBC’s order'), story(3, 'Third in the BBC’s order')] },
  guardian: null,
};

export const test = base.extend({
  context: async ({ context }, provide) => { // what a page is given, unless a test gives it something else
    await context.route('**/data/seasons.json', (route) => route.fulfill({ json: SEASONS }));
    await context.route('**/data/replay/index.json', (route) => route.fulfill({ json: REPLAYS }));
    await context.route('**/api/news', (route) => route.fulfill({ json: NEWS })); // never ask the real news sites
    await provide(context);
  },
  page: async ({ page }, provide) => {
    page.on('pageerror', (err) => { throw err; });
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
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); // on a phone, innerWidth grows with what sticks out
  expect(overflow).toBeLessThanOrEqual(1);
}

/** Wait until the page has answered to a press or a new size of window, and nothing moves any more. */
export const settled = (page) => page.evaluate(async () => {
  for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame);
  const ending = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
  await Promise.all(ending.map((a) => a.finished.catch(() => {})));
});

const SPOTS = [[0.5, 0.5], [0.12, 0.5], [0.88, 0.5], [0.5, 0.2], [0.5, 0.8]]; // across a button, and down it
/**
 * The links and controls in `root` that can't be pressed everywhere, once the page has settled: something lies over
 * them, or they're outside the window. Each is scrolled to first, unless the page has to fit as it is (`fixed`). Those
 * in `except` don't count.
 */
export const covered = (page, root, { fixed = false, except = '[hidden]' } = {}) => settled(page).then(() => page.evaluate(([inside, spots, still, not]) => {
  window.scrollTo(0, 0); // Playwright may have scrolled to press a button, which takes a phone's top bar out of sight
  return [...document.querySelectorAll(`${inside} :is(a, button, select, input)`)]
    .filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest(not) && getComputedStyle(e).pointerEvents !== 'none')
    .filter((e) => {
      if (!still) e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = e.getBoundingClientRect();
      return spots.some(([across, down]) => {
        const top = document.elementFromPoint(box.left + box.width * across, box.top + box.height * down);
        return !top || !(e.contains(top) || top.contains(e));
      });
    })
    .map((e) => e.getAttribute('aria-label') ?? e.textContent);
}, [root, SPOTS, fixed, except]));

/** Runs `check` in each of these windows, if this is the desktop project, or else only in the project's own. */
export async function inWindows(page, sizes, check) {
  const all = test.info().project.name === 'desktop' ? sizes : [page.viewportSize()];
  for (const { width, height } of all) {
    await page.setViewportSize({ width, height });
    await check(`${width}×${height}`);
  }
}
