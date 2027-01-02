import { readData } from '../src/testing/data';
import { choose, expect, expectNoHorizontalOverflow, garage, insistOn, inWindows, NEWS, reducedMotion, settled, story, test } from './site';

const colour = (page) => page.locator('.garage').evaluate((el) => getComputedStyle(el).getPropertyValue('--prim'));

/** Buttons and links drawn over something else in their tile, and anything that runs out of its tile. */
const clashes = (page) => settled(page).then(() => page.evaluate(() => {
  const found = [];
  for (const tile of document.querySelectorAll('.tile, .watch')) {
    const edge = tile.getBoundingClientRect();
    const parts = [...tile.querySelectorAll('h2, p, li, button, a.key, .count > div, .podium')]
      .filter((e) => e.offsetParent && !e.closest('.scroller, [aria-hidden="true"]:not(.podium)'))
      .map((e) => ({ e, name: `${tile.className} "${e.textContent.slice(0, 30)}"`, box: e.getBoundingClientRect() }));
    for (const { name, box } of parts) {
      if (box.left < edge.left - 1 || box.right > edge.right + 1 || box.top < edge.top - 1 || box.bottom > edge.bottom + 1) found.push(`${name} runs out`);
    }
    for (const a of parts.filter((x) => x.e.matches('button, a.key'))) {
      for (const b of parts) {
        const [w, h] = [Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left), Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)];
        if (a.e !== b.e && w > 2 && h > 2) found.push(`${a.name} covers ${b.name}`);
      }
    }
  }
  return found;
}));

// The race on the big screen is a flat map, which is quicker to draw, except in the tests about it
test.beforeEach(async ({ page }, { tags }) => { if (!tags.includes('@picture')) await insistOn(page, 'flat'); });

test('a first visit: pick a team, then a driver, then it’s their garage', async ({ page }) => {
  await page.goto('./');
  await expect(garage(page, 'Pick your team')).toBeVisible();
  await expect(page).toHaveURL(/\/start$/);
  const lanes = page.locator('.lane');
  await expect(lanes).toHaveCount(11);
  await expect(lanes.first()).toHaveAttribute('aria-label', /Mercedes, 1st in 2026/);
  await expectNoHorizontalOverflow(page);
  // Once they've slid in: wherever a team's lane is pressed, it opens that team, unless it's on the next one's car
  await expect.poll(() => lanes.evaluateAll((all) => all.filter((lane) => {
    const { left, top, width, height } = lane.getBoundingClientRect();
    const spots = [0.05, 0.2, 0.4, 0.42, 0.5, 0.7, 0.95].flatMap((x) => [0.1, 0.3, 0.5, 0.9].map((y) => document.elementFromPoint(left + width * x, top + height * y)));
    return spots.some((found) => found && found.closest('.lane') !== lane && !found.closest('.ride')); // below the window there's nothing to find
  }).map((lane) => lane.getAttribute('aria-label')))).toEqual([]);

  await page.getByRole('link', { name: /^Red Bull/ }).click();
  await expect(page).toHaveURL(/\/start\/redbull$/);
  await expect(garage(page, 'Who are you following?')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Max Verstappen' }).click();

  await expect(garage(page, 'Verstappen’s garage: Red Bull')).toBeAttached();
  await expect(page).toHaveURL('/');
  await expect(page).toHaveTitle(/Verstappen’s garage/);
  await expect(page.locator('.stage .car img.real:visible')).toHaveAttribute('alt', /Red Bull’s 2026 car, number 3/);
  await expect(page.locator('.driver-tile')).toContainText('2nd in 2026');

  await page.reload(); // and it's remembered
  await expect(garage(page, 'Verstappen’s garage: Red Bull')).toBeAttached();
});

test('any driver can go with any team', async ({ page }) => {
  await page.goto('start/williams');
  await page.getByRole('button', { name: 'Someone else' }).click();
  const everyone = page.getByRole('dialog', { name: 'Everyone on the 2026 grid' });
  await expect(everyone.getByRole('button')).toHaveCount(22);
  await everyone.getByRole('button', { name: 'Hamilton' }).click();
  await expect(garage(page, 'Hamilton’s garage: Williams')).toBeAttached();
  await expect(page.locator('.driver-tile')).toContainText('Lewis Hamilton');
});

test('changing team changes the whole site’s colours', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('./');
  await expect(garage(page, 'Leclerc’s garage: Ferrari')).toBeAttached();
  const before = await colour(page);
  await page.getByRole('link', { name: 'Leclerc, Ferrari. Change team or driver' }).click();
  await expect(page.getByRole('link', { name: 'Keep Ferrari and Leclerc' })).toBeVisible();
  await page.getByRole('link', { name: /^Mercedes/ }).click();
  await page.getByRole('button', { name: 'Andrea Kimi Antonelli' }).click();
  await expect(garage(page, 'Antonelli’s garage: Mercedes')).toBeAttached();
  expect(await colour(page)).not.toBe(before);
});

test('the big screen shows a race: play, pause, jump, change race', { tag: '@picture' }, async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('./');
  const screen = page.getByRole('region', { name: 'Watch a race' });
  await expect(screen.locator('canvas')).toBeVisible();
  await expect(screen.getByRole('list', { name: 'Running order' })).toContainText('LEC');
  // With less motion asked for, it waits to be started
  await screen.getByRole('button', { name: reducedMotion() ? 'Play' : 'Pause' }).click();
  await expect(screen.getByRole('button', { name: reducedMotion() ? 'Pause' : 'Play' })).toBeVisible();
  if (reducedMotion()) await screen.getByRole('button', { name: 'Pause' }).click();

  await screen.getByRole('slider', { name: 'Race time' }).fill('3000');
  await expect(screen.locator('.lap')).toHaveText(/^Lap (?!1 )\d+ of \d+/);
  const races = screen.getByRole('combobox', { name: 'Race to watch' });
  expect(await races.locator('option').count()).toBeGreaterThanOrEqual(47);
  await races.selectOption('2025/8');
  await expect(races.locator('option:checked')).toHaveText('Monaco Grand Prix 2025');
  await expect(screen.locator('.lap')).toContainText(reducedMotion() ? 'Lights out in a moment' : /Lights out in a moment|Lap 1 of 78/);
});

test('the big screen leads to the race’s own page, at the same second, and to all races', { tag: '@picture' }, async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('./');
  const screen = page.getByRole('region', { name: 'Watch a race' });
  if (!reducedMotion()) await screen.getByRole('button', { name: 'Pause' }).click();
  await screen.getByRole('combobox', { name: 'Race to watch' }).selectOption('2026/9');
  await screen.getByRole('button', { name: 'Follow Leclerc' }).click();
  await screen.getByRole('slider', { name: 'Race time' }).fill('1500');
  await screen.getByRole('link', { name: 'Open this race on its own page' }).click();
  await expect(page).toHaveURL(/replay\/2026\/9\?t=15\d\d&driver=LEC$/);
  await expect(garage(page, 'British Grand Prix 2026')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Follow Leclerc' })).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await screen.getByRole('link', { name: 'All races' }).click();
  await expect(page).toHaveURL(/replay\/2026$/);
  await expect(garage(page, 'Which race?')).toBeVisible();
});

test('a best moment plays on the big screen, with the camera on the driver', { tag: '@picture' }, async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('./');
  const moment = page.locator('.moments-tile').getByRole('button').first();
  const [, race, lap] = (await moment.locator('small').textContent()).match(/^(.+), lap (\d+)$/);
  await moment.click();
  const screen = page.getByRole('region', { name: 'Watch a race' });
  await expect(screen.getByRole('button', { name: 'Follow Leclerc' })).toHaveAttribute('aria-pressed', 'true');
  await expect(screen.locator('option:checked')).toHaveText(race);
  await expect(screen.locator('.lap')).toContainText(new RegExp(`Lap (${lap}|${Number(lap) - 1}) of`));
  await expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(screen).toBeInViewport();
});

test('play: the calculator recounts the title, and both tiles lead to a page of their own', async ({ page }) => {
  await choose(page, 'haas', 'OCO');
  await page.goto('./');
  const title = page.locator('.calc-tile');
  await title.getByRole('button', { name: 'Official' }).click();
  await expect(title.locator('li:not([aria-hidden="true"])').filter({ hasText: 'ANT' })).toContainText('442');
  await title.getByRole('button', { name: 'Only wins' }).click();
  await expect(title.locator('li:not([aria-hidden="true"])').filter({ hasText: 'ANT' })).toHaveText('ANT10');
  await expect(title.locator('li.mine')).toContainText('OCO');

  const daily = page.locator('.daily-tile');
  await expect(daily).toContainText(/Where is this\?|Whose season is this\?|Which race is this\?|Who made the podium\?/);
  await expect(daily).toContainText('Five tries');
  await daily.click({ position: { x: 100, y: 120 } });
  await expect(page).toHaveURL(/play\/daily$/);
  await expect(page.getByText(/^Daily challenge No\. \d+$/)).toBeVisible();
  await page.goBack();

  await title.getByRole('button', { name: 'Only wins' }).click();
  await title.click({ position: { x: 200, y: 20 } }); // the whole tile leads to the calculator, with what's on show
  await expect(page).toHaveURL(/play\/title\/2026\?count=wins$/);
  await expect(garage(page, 'What if…')).toBeVisible();
});

test('news: the BBC whole and in order, the Guardian about your team, or a way to read it elsewhere', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('./');
  const news = page.locator('.news-tile');
  await expect(news.getByRole('link')).toHaveText(NEWS.bbc.stories.map((s) => new RegExp(`^${s.title}`)));
  await expect(news).toContainText('From BBC Sport');

  const guardian = { stories: [story(4, 'McLaren hire a chef'), story(5, 'Ferrari paint it blue')] };
  await page.route('**/api/news', (route) => route.fulfill({ json: { bbc: null, guardian } }));
  await page.reload();
  await expect(news.getByRole('link')).toHaveText(['Ferrari paint it blue']);
  await expect(news).toContainText('from the Guardian');

  await page.route('**/api/news', (route) => route.fulfill({ status: 502, json: { bbc: null, guardian: null } }));
  await page.reload();
  await expect(news.getByRole('link', { name: 'Read it on BBC Sport' })).toBeVisible();
});

test('no style sheet fights an animation', async ({ page }) => {
  // Where one does, a script can take a half-faded label for a finished one and leave it so, as happened on slow phones
  await page.addInitScript(() => {
    window.fights = [];
    const look = () => {
      for (const e of [...document.querySelectorAll('[style]')].filter((el) => el._gsap)) { // those a script is moving
        const { transitionProperty, transitionDuration } = getComputedStyle(e);
        const times = transitionDuration.split(', ').map(parseFloat);
        const moved = [...e.style].filter((name) => !['none', ''].includes(e.style.getPropertyValue(name)));
        const both = transitionProperty.split(', ').filter((name, i) => times[i % times.length] > 0.01 && (name === 'all' || moved.includes(name)));
        const label = `${e.tagName.toLowerCase()}.${e.classList}: ${both}`;
        if (both.length && !window.fights.includes(label)) window.fights.push(label);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const fights = () => page.evaluate(() => window.fights);
  await page.goto('start');
  await page.getByRole('link', { name: /^Ferrari/ }).click();
  await page.getByRole('button', { name: 'Charles Leclerc' }).click();
  await expect(page.locator('.watch')).toBeVisible();
  expect(await fights()).toEqual([]);
  for (const [address, first] of Object.entries({ replay: '.circuits > li', 'replay/2026/9': '.tower', 'predict/2026': '.race-table tbody tr', 'predict/2026/23': '.board li', 'play/title/2025?count=wins': '.standing li', 'play/daily/30': '.answers li' })) {
    await page.goto(address);
    await expect(page.locator(first).first()).toBeVisible();
    expect(await fights(), address).toEqual([]);
  }
});

test('the dashboard fits, on every size of screen', async ({ page }) => {
  await choose(page, 'astonmartin', 'HUL'); // the longest names there are
  await page.goto('./');
  await expect(page.locator('.next-tile')).toContainText(/Grand Prix|season is over/);
  await expect(page.locator('.podium-tile .times li')).toHaveCount(5);
  await expect(page.locator('.watch .order li').first()).toBeVisible();
  await inWindows(page, [{ width: 1440, height: 900 }, { width: 1181, height: 800 }, { width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 344, height: 882 }, { width: 320, height: 568 }], async (message) => {
    await expect.poll(() => clashes(page), { message }).toEqual([]);
    await expectNoHorizontalOverflow(page);
  });
  await page.getByRole('link', { name: 'Photo and data credits' }).click();
  await expect(garage(page, 'Credits')).toBeVisible();
  await expect(page.getByText('unofficial fan project')).toBeVisible();
  await expect(page.locator('section', { hasText: 'Car photos' }).getByRole('listitem')).toHaveCount(22);
  await expectNoHorizontalOverflow(page);
});

test('every page opens with all the races there are by now', async ({ page }) => {
  await page.route('**/data/**', (route) => route.continue()); // those after 2026 too, which the other tests don't see
  const { default: year } = readData('seasons.json');
  const { round } = readData(`${year}/season.json`).races.filter((r) => r.status !== 'scheduled').at(-1);
  await choose(page, 'ferrari', 'LEC');
  for (const [address, first] of Object.entries({ './': '.driver-tile', start: '.lane', replay: '.circuits > li', predict: '.race-table tbody tr', [`predict/${year}/${round}`]: '.board li', 'play/title': '.standing li', 'play/daily': '.answers li' })) {
    await page.goto(address);
    await expect(page.locator(first).first(), address).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test('a shared link shows what the site is, with a picture', async ({ page, request }) => {
  const html = await (await request.get('/replay/2026/9')).text(); // what the apps read: the page as it's sent, before any script
  const says = (name) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`))?.[1];
  for (const name of ['description', 'og:title', 'og:description', 'og:image:alt']) expect(says(name), name).toBeTruthy();
  expect(says('og:url'), 'a link to a race would count as one to the front page').toBeUndefined();

  const { pathname } = new URL(says('og:image')); // the address is the live site's, and this may be another copy
  const picture = await request.get(pathname);
  expect(picture.headers()['content-type']).toBe('image/jpeg');
  expect((await picture.body()).length).toBeLessThan(300_000); // WhatsApp leaves out pictures that are too big
  await page.goto('/credits');
  const size = await page.evaluate(async (src) => { const img = Object.assign(new Image(), { src }); await img.decode(); return [img.naturalWidth, img.naturalHeight]; }, pathname);
  expect(size).toEqual([says('og:image:width'), says('og:image:height')].map(Number));
});

test('unknown addresses lead home', async ({ page }) => {
  await page.goto('no/such/page');
  await expect(garage(page, 'Pick your team')).toBeVisible();
  await page.goto('start/toyota');
  await expect(garage(page, 'Pick your team')).toBeVisible();
});
