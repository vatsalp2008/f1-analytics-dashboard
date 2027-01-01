import { choose, covered, expect, expectNoHorizontalOverflow, garage, insistOn, inWindows, onPhone, reducedMotion, REPLAYS, test } from './site';

const cards = (page) => page.getByRole('list', { name: /^\d{4} races/ }).getByRole('listitem');
const clock = async (page) => { // the race clock, in seconds
  const [minutes, seconds] = (await page.locator('.clock > span').textContent()).split(' / ')[0].split(':').map(Number);
  return minutes * 60 + seconds; // the first hour is enough here
};
const order = (page) => page.getByRole('region', { name: 'Running order' });
const moments = (page) => page.getByRole('region', { name: 'What happened' });
const pressed = (locator) => expect(locator).toHaveAttribute('aria-pressed', 'true');

/** On a phone one list is shown at a time. */
async function show(page, tab) {
  if (onPhone()) await page.getByRole('group', { name: 'What to show' }).getByRole('button', { name: tab }).click();
}

/** Opens a race and waits for its first picture. */
async function watch(page, address) {
  await page.goto(`replay/${address}`);
  await expect(page.locator('.race-view canvas')).toBeVisible();
}

/** It has to fit in the window as it is; its lists scroll inside. */
const outOfReach = (page) => covered(page, '.replay', { fixed: true, except: '.scroller, .pins' });

test('choose a race: both seasons, what your team did, and ways to narrow them down', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('replay');
  await expect(garage(page, 'Which race?')).toBeVisible();
  await expect(page).toHaveTitle(/^Watch a 2026 race/);
  await expect(cards(page)).toHaveCount(23);
  const silverstone = cards(page).filter({ hasText: 'Silverstone' });
  await expect(silverstone).toContainText('Leclerc won');
  await expect(silverstone.locator('.result')).toHaveText(['LEC 1st', 'HAM 3rd']);
  await expectNoHorizontalOverflow(page);

  const close = page.getByRole('button', { name: 'Close finishes' });
  await close.click();
  await expect(cards(page)).toHaveCount(6);
  await expect(silverstone).toContainText('Won by 0.4 s');
  await close.click();
  await expect(cards(page)).toHaveCount(23);

  await page.getByRole('link', { name: '2025', exact: true }).click();
  await expect(page).toHaveURL(/replay\/2025$/);
  await expect(cards(page)).toHaveCount(24);
  await cards(page).filter({ hasText: 'Monaco' }).getByRole('link').click();
  await expect(page).toHaveURL(/replay\/2025\/8$/);
  await expect(garage(page, 'Monaco Grand Prix 2025')).toBeVisible();
  await page.getByRole('link', { name: 'All races' }).click();
  await expect(garage(page, 'Which race?')).toBeVisible();
});

test('choose a race: a season with nothing to watch yet makes way for the one before', async ({ page }) => {
  await page.route('**/data/replay/index.json', (route) => route.fulfill({ json: { races: REPLAYS.races.filter(({ season }) => season < 2026) } }));
  await page.goto('replay');
  await expect(page).toHaveTitle(/^Watch a 2025 race/);
  await expect(cards(page)).toHaveCount(24);
  await expect(page.locator('.stage .word')).toHaveText('2025');
});

test('a race can be watched without choosing a team', async ({ page }) => {
  await page.goto('replay/2026');
  await expect(cards(page)).toHaveCount(23);
  await expect(page.locator('.result')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Pick your team' })).toBeVisible();
  await cards(page).filter({ hasText: 'Silverstone' }).getByRole('link').click();
  await expect(page.getByRole('button', { name: /^Follow/ })).toBeVisible();
  await expect(order(page).getByRole('listitem')).toHaveCount(22);
  await show(page, 'Moments');
  await pressed(moments(page).getByRole('button', { name: 'Whole race' }));
});

test('the controls: play, skip, jump, speed and who to follow', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await watch(page, '2026/9?t=1500');
  // With less motion asked for, it waits to be started
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const pause = page.getByRole('button', { name: 'Pause' });
  if (reducedMotion()) {
    await expect(play).toBeVisible();
    await play.click();
  }
  await pause.click();
  await expect(play).toBeVisible();
  const before = await clock(page);
  expect(before).toBeGreaterThanOrEqual(1500);
  await page.getByRole('button', { name: 'Forward 10 seconds' }).click();
  await expect.poll(() => clock(page)).toBe(before + 10);
  await page.getByRole('slider', { name: 'Race time' }).fill('2400');
  await expect.poll(() => clock(page)).toBe(2400);

  // Pressing a name puts the camera behind that car, at real speed
  await show(page, 'Order');
  await order(page).getByRole('button', { name: /Lewis Hamilton/ }).click();
  await pressed(page.getByRole('button', { name: 'Follow Hamilton' }));
  await pressed(order(page).getByRole('button', { name: /Lewis Hamilton/ }));
  await show(page, 'Driver');
  await expect(page.getByRole('region', { name: 'Lewis Hamilton' })).toContainText('Last lap');
  const speed = page.locator('[aria-label="Speed"]:visible');
  await expect(speed.locator('[aria-pressed="true"], option:checked')).toHaveText('1x');
  await page.getByRole('button', { name: 'Whole track' }).click();
  await expect(speed.locator('[aria-pressed="true"], option:checked')).toHaveText('8x');
});

test('the list of moments jumps to each, for one driver or the whole race', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await watch(page, '2026/9');
  await show(page, 'Moments');
  const list = moments(page).getByRole('listitem');
  await expect(list).toHaveText([/Started 2nd/, /^Lap 25\s*Pitted for hard tyres, 2.4 s/, /^Lap 48/, /Won the race/]);
  await list.nth(1).getByRole('button').click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(() => clock(page)).toBeGreaterThan(2350);
  await pressed(page.getByRole('button', { name: 'Follow Leclerc' }));
  await expect(list.first()).toHaveAttribute('aria-current', 'true'); // it starts a few seconds before
  await page.getByRole('slider', { name: 'Race time' }).fill('2400');
  await expect(list.nth(1)).toHaveAttribute('aria-current', 'true');

  await moments(page).getByRole('button', { name: 'Whole race' }).click();
  await moments(page).getByRole('button', { name: 'Lap 48 Safety car' }).click();
  await pressed(page.getByRole('button', { name: 'Whole track' }));
  await expect(page.locator('.tower .state')).toHaveText('Safety car', { timeout: 30_000 }); // a few seconds later
});

test('a link to a moment opens there, behind the same car', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await choose(page, 'ferrari', 'LEC');
  await watch(page, '2026/9?t=1500&driver=VER');
  await pressed(page.getByRole('button', { name: 'Follow Verstappen' }));
  await page.getByRole('button', { name: 'Copy a link to this moment' }).click();
  await expect(page.getByText('Link to this moment copied')).toBeVisible();
  const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  expect(link.pathname).toBe('/f1-analytics-dashboard/replay/2026/9');
  expect(link.searchParams.get('driver')).toBe('VER');
  expect(Number(link.searchParams.get('t'))).toBeGreaterThanOrEqual(1500);
  // An odd link still opens the race
  await watch(page, '2026/9?t=soon&driver=ZZZ');
  await pressed(page.getByRole('button', { name: 'Whole track' }));
});

test('the whole page works from the keyboard', async ({ page }) => {
  test.skip(onPhone(), 'no keyboard');
  await choose(page, 'ferrari', 'LEC');
  await watch(page, '2026/9?t=1530');
  if (!reducedMotion()) await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const before = await clock(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => clock(page)).toBe(before + 10);
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => clock(page)).toBe(1604); // lap 18
  await page.keyboard.press('c');
  await pressed(page.getByRole('button', { name: 'Follow Leclerc' }));
  await page.keyboard.press('n');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(() => clock(page)).toBeGreaterThan(2350);
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Keyboard controls' });
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  // With a button focused, Space presses the button
  await page.getByRole('button', { name: 'Whole track' }).focus();
  await page.keyboard.press('Space');
  await pressed(page.getByRole('button', { name: 'Whole track' }));
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
});

test('on a phone, swiping up over the picture scrolls the page, and swiping sideways looks around', async ({ page, context }) => {
  test.skip(!onPhone(), 'no touch screen');
  await insistOn(page, '3d');
  await choose(page, 'ferrari', 'LEC');
  await watch(page, '2026/9?t=1500');
  const free = page.getByRole('button', { name: 'Free look' });
  await expect(free).toBeVisible();
  const touch = await context.newCDPSession(page);
  const swipe = async (dx, dy) => {
    const { x, y, width, height } = await page.locator('.race-view').boundingBox();
    const at = (part) => [{ x: x + width / 2 + dx * part, y: y + height / 2 + dy * part }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let part = 0.1; part <= 1; part += 0.1) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(part) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(0, -140);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20);
  await pressed(page.getByRole('button', { name: 'Whole track' }));
  await swipe(120, 0);
  await pressed(free);
});

test('without 3D there is a flat map, with the same controls', async ({ page }) => {
  await page.addInitScript(() => {
    const open = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(kind, ...rest) { return kind.startsWith('webgl') ? null : open.call(this, kind, ...rest); };
  });
  await choose(page, 'mclaren', 'NOR');
  await watch(page, '2026/9?t=1500');
  await expect(page.getByRole('button', { name: 'Free look' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Flat map' })).toHaveCount(0); // nothing to choose between
  const drawn = () => page.locator('.race-view canvas').evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return data.filter((v, i) => i % 4 === 3 && v > 0).length;
  });
  await expect.poll(drawn).toBeGreaterThan(5000);
  await page.getByRole('button', { name: 'Follow Norris' }).click();
  await pressed(page.getByRole('button', { name: 'Follow Norris' }));
});

test('a computer too slow for 3D gets the flat map, and the race still runs at its own speed', async ({ page }) => {
  await page.addInitScript(() => { // about seven pictures a second
    window.requestAnimationFrame = (draw) => setTimeout(() => draw(performance.now()), 150);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
  });
  await choose(page, 'ferrari', 'LEC');
  await watch(page, '2026/9?t=1500');
  if (reducedMotion()) await page.getByRole('button', { name: 'Play', exact: true }).click();
  await pressed(page.getByRole('button', { name: 'Flat map' }));
  const [from, began] = [await clock(page), Date.now()];
  await expect.poll(() => clock(page)).toBeGreaterThan(from + 40); // five seconds at 8x
  const speed = (await clock(page) - from) / ((Date.now() - began) / 1000);
  expect(speed).toBeGreaterThan(5);
});

test('the flat map, or 3D, stays chosen for the next race', async ({ page }) => {
  await insistOn(page, '3d');
  await watch(page, '2026/9');
  const map = page.getByRole('button', { name: 'Flat map' });
  await map.click();
  await pressed(map);
  await watch(page, '2025/8');
  await pressed(map);
  await map.click();
  await expect(page.getByRole('button', { name: 'Free look' })).toBeVisible();
  await watch(page, '2026/9');
  await expect(page.getByRole('button', { name: 'Free look' })).toBeVisible();
  await expect(map).toHaveAttribute('aria-pressed', 'false');
});

test('at the end: the podium, and where to next', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await watch(page, '2026/9?t=5262&driver=LEC');
  if (reducedMotion()) await page.getByRole('button', { name: 'Play', exact: true }).click();
  const result = page.getByRole('region', { name: 'The result' });
  await expect(result).toContainText('Leclerc wins', { timeout: 30_000 });
  await expect(result.getByRole('listitem')).toHaveText([/Russell/, /Leclerc/, /Hamilton/]);
  await expect.poll(() => outOfReach(page)).toEqual([]);
  await result.getByRole('link', { name: /^Next: / }).click();
  await expect(page).toHaveURL(/replay\/2026\/10$/);
});

test('a race that isn’t there, or doesn’t load, says so and offers a way on', async ({ page }) => {
  await page.goto('replay/1999');
  await expect(page.getByText('There are no races to watch from 1999')).toBeVisible();
  await expect(page.getByRole('link', { name: '2026', exact: true })).toBeVisible();
  await page.goto('replay/2026/99');
  await expect(page.getByText('There’s no replay of that race')).toBeVisible();
  await page.route('**/R09.bin.gz', (route) => route.abort());
  await page.goto('replay/2026/9');
  await expect(page.getByText('This race couldn’t be loaded')).toBeVisible();
  await page.unroute('**/R09.bin.gz');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(order(page)).toBeVisible();
});

test('everything can be reached, on every size of screen', async ({ page }) => {
  await insistOn(page, '3d'); // it has the most buttons
  await choose(page, 'astonmartin', 'ALO');
  await watch(page, '2026/6?t=5300'); // a long name, a safety car, and the note about its positions
  await page.getByRole('button', { name: 'Follow Alonso' }).click();
  const sizes = [[1440, 900], [1181, 800], [1024, 768], [820, 1180], [700, 900], [390, 844], [320, 568], [844, 390], [667, 375]];
  await inWindows(page, sizes.map(([width, height]) => ({ width, height })), async (message) => {
    await expect.poll(() => outOfReach(page), { message }).toEqual([]);
    await expectNoHorizontalOverflow(page);
  });
  await page.setViewportSize({ width: 568, height: 268 }); // a small phone on its side, under the browser's own bar: too low for it all
  await page.evaluate(() => window.scrollTo(0, 120)); // but a little further down are the controls
  await expect(page.getByRole('button', { name: /^(Play|Pause)$/ })).toBeInViewport({ ratio: 1 });
});
