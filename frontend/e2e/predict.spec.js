import { choose, covered, expect, expectNoHorizontalOverflow, garage, inWindows, onPhone, reducedMotion, SEASONS, settled, test } from './site';

const says = (page, name) => expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
const driver = (page, name) => page.getByRole('region', { name: 'Qualifying' }).getByRole('button', { name: new RegExp(`, [^.]*${name}\\.`) });
const podium = (page) => page.getByRole('list', { name: 'Your podium' }).getByRole('button');
const points = (page) => page.getByRole('group', { name: 'The score' }).getByText(/^\d points?$/);
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();

/** Who stands on the first, second and third step, or null. */
const standing = (page) => podium(page).evaluateAll((steps) => steps.map((s) => s.getAttribute('aria-label').match(/^\d\w\w: (?!nobody)(.+)\. Take/)?.[1] ?? null));

/** From the model's call to the score. With less motion asked for, the race isn't acted out. */
async function race(page) {
  await press(page, 'Start the race');
  if (!reducedMotion()) await press(page, 'Skip to the flag');
  await press(page, 'See the score');
}

/** The site as it is on a race Saturday: Abu Dhabi has qualified and the model has made its call, but the race is still to come. */
async function beforeAbuDhabi(page) {
  const change = (file, edit) => page.route(`**/data/${file}`, async (route) => route.fulfill({ json: edit(await (await route.fetch()).json()) }));
  await page.route('**/data/seasons.json', (route) => route.fulfill({ json: { ...SEASONS, next: { season: 2026, round: 23 } } }));
  await change('2026/season.json', (season) => ({
    ...season,
    races: season.races.map((r) => (r.round === 23 ? { ...r, status: 'predicted', metrics: null } : r)),
    drivers: Object.fromEntries(Object.entries(season.drivers).map(([code, d]) => [code, { ...d, rounds: d.rounds.filter((r) => r.round !== 23) }])),
  }));
  await change('2026/races/R23.json', (run) => ({
    ...run, status: 'predicted', metrics: null, result: [], laps: undefined, forecast: { rain: 0.1, temp: 24 },
    entrants: run.result.map(({ code, number, name, team, color }) => ({ code, number, name, team, color })),
  }));
}

test('call a race: three drivers, then the model’s call, the race and the score', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('predict/2025/8');
  await expect(garage(page, 'Call the podium: Monaco Grand Prix 2025')).toBeAttached();
  await expect(page).toHaveTitle(/^Call the Monaco GP 2025/);
  await says(page, 'Who made the podium?');
  await expect(page.locator('[data-mine="driver"]')).toContainText('Leclerc');
  await expect(page.locator('[data-mine="team"]')).toContainText('Hamilton');
  await expect(page.getByRole('button', { name: 'Pick three drivers' })).toBeDisabled();

  await press(page, 'With my heart'); // their driver, the other Ferrari, and whoever was on pole
  expect(await standing(page)).toEqual(['Leclerc', 'Hamilton', 'Norris']);
  await press(page, 'Lock it in');
  await says(page, 'The model’s call');
  await expect(page.getByRole('list', { name: 'The model’s podium' }).getByRole('listitem')).toHaveCount(3);
  await press(page, 'Start the race');
  if (!reducedMotion()) {
    await says(page, /^(On the grid|Lap \d+ of 78)$/);
    await press(page, 'Skip to the flag');
  }
  await says(page, 'Norris wins');
  await says(page, 'The result');
  await press(page, 'See the score');
  await says(page, 'The model beat you');
  await expect(points(page)).toHaveText(['2 points', '4 points', '9 points']);
  await expect(page.getByText('Copying the qualifying order would have beaten you both, with 9 points.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Watch this race' })).toHaveAttribute('href', /\/replay\/2025\/8$/);

  await page.reload(); // and the score is still there
  await says(page, 'The model beat you');
  await press(page, 'Next: Spanish GP');
  await expect(page).toHaveURL(/predict\/2025\/9$/);
  await expect(garage(page, 'Call the podium: Spanish Grand Prix 2025')).toBeAttached();
  await says(page, 'Who made the podium?');
  await page.goBack();
  await press(page, 'Call it again');
  await says(page, 'Who made the podium?');
  expect(await standing(page)).toEqual([null, null, null]);
});

test('the podium fills from the top, or from the step you press', async ({ page }) => {
  await page.goto('predict/2026/23'); // anyone can, without choosing a team
  const shadow = page.locator('.rostrum [data-shadow]');
  await driver(page, 'Verstappen').click();
  await expect(shadow).toHaveCount(0); // the mouse is still on him, but he's up there already
  if (!onPhone()) {
    await driver(page, 'Norris').hover();
    await expect(shadow).toHaveCount(1);
  }
  await podium(page).nth(2).click();
  await driver(page, 'Piastri').click();
  expect(await standing(page)).toEqual(['Verstappen', null, 'Piastri']);
  await expect(page.getByRole('button', { name: 'Pick one more' })).toBeDisabled();
  await driver(page, 'Antonelli').click();
  expect(await standing(page)).toEqual(['Verstappen', 'Antonelli', 'Piastri']);
  await driver(page, 'Hadjar').click({ force: true }); // there's no room left
  expect(await standing(page)).toEqual(['Verstappen', 'Antonelli', 'Piastri']);
  await driver(page, 'Verstappen').click(); // pressed again, a driver steps down
  await podium(page).nth(1).click();
  expect(await standing(page)).toEqual([null, null, 'Piastri']);
  await page.reload(); // half a podium is remembered too
  await expect(podium(page).nth(2)).toHaveAccessibleName(/Piastri/);
  await press(page, 'Clear');
  expect(await standing(page)).toEqual([null, null, null]);
});

test('drivers can be dragged onto the podium, around it and off it', async ({ page }) => {
  test.skip(onPhone(), 'a finger scrolls, so it presses instead');
  await page.goto('predict/2026/23');
  const middle = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    return [x + width / 2, y + height / 2];
  };
  const step = (place) => page.locator('.rostrum .block').nth(place - 1);
  const drag = async (from, to) => {
    const ends = [await middle(from), await middle(to)];
    await page.mouse.move(...ends[0]);
    await page.mouse.down();
    await page.mouse.move(...ends[1], { steps: 8 });
    await expect(page.locator('.carried img')).toBeVisible();
    await page.mouse.up();
    await expect(page.locator('.carried')).toHaveCount(0);
  };
  await says(page, 'Who made the podium?');
  await drag(driver(page, 'Verstappen'), step(2));
  await drag(driver(page, 'Piastri'), step(1));
  expect(await standing(page)).toEqual(['Piastri', 'Verstappen', null]);
  await drag(step(1), step(2)); // they swap
  expect(await standing(page)).toEqual(['Verstappen', 'Piastri', null]);
  await drag(driver(page, 'Antonelli'), page.getByRole('heading', { name: 'Who made the podium?' })); // let go of in mid-air
  await drag(step(2), page.getByRole('heading', { name: 'Who made the podium?' }));
  expect(await standing(page)).toEqual(['Verstappen', null, null]);
});

test('it all works from the keyboard', async ({ page }) => {
  test.skip(onPhone(), 'no keyboard');
  await page.goto('predict/2026/23');
  for (const [name, key] of [['Antonelli', '3'], ['Verstappen', '1'], ['Piastri', '2']]) {
    await driver(page, name).focus();
    await page.keyboard.press(key); // that step
  }
  expect(await standing(page)).toEqual(['Verstappen', 'Piastri', 'Antonelli']);
  for (const shortcut of ['Alt+1', 'Control+3']) await driver(page, 'Piastri').press(shortcut); // these are the browser's own
  expect(await standing(page)).toEqual(['Verstappen', 'Piastri', 'Antonelli']);
  await page.keyboard.press('ArrowRight'); // not before it's locked in
  await says(page, 'Who made the podium?');
  await page.getByRole('button', { name: 'Lock it in' }).focus();
  await page.keyboard.press('Enter');
  await says(page, 'The model’s call');
  await expect(page.getByText('You agree on all three.')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Your call is locked in.')).toBeVisible();
  await expect(podium(page)).toHaveCount(0); // nothing to press any more
  await page.keyboard.press('ArrowRight');
  await race(page);
  await says(page, 'Level with the model');
  await page.getByRole('slider', { name: 'Lap' }).focus();
  await page.keyboard.press('ArrowLeft'); // along the chart, and not back a step
  await says(page, 'Lap 57 of 58');
});

test('look back at any lap of the race', async ({ page }) => {
  await choose(page, 'redbull', 'VER');
  await page.goto('predict/2026/23');
  await press(page, 'With my heart');
  await press(page, 'Lock it in');
  await race(page);
  const board = page.getByRole('region', { name: 'The result' });
  await expect(board.getByRole('listitem').first()).toContainText('Verstappen');
  const lap = page.getByRole('slider', { name: 'Lap' });
  await lap.fill('0');
  await expect(page.getByRole('region', { name: 'On the grid' }).getByRole('listitem').first()).toContainText('Hadjar');
  await expect(lap).toHaveAttribute('aria-valuetext', 'On the grid: Verstappen 4th, Hadjar 1st, Antonelli 2nd');
  await lap.fill('30');
  await expect(page.getByRole('region', { name: 'Lap 30 of 58' }).getByRole('listitem')).toHaveCount(22);
  await lap.fill('58');
  await expect(board).toBeVisible();
});

test('a finger on the lap chart: the lap stays, so that the order further down can be read', async ({ page }) => {
  test.skip(!onPhone(), 'no touchscreen');
  await page.addInitScript(() => localStorage.setItem('podium-calls', JSON.stringify({ '2026/23': { pick: ['VER', 'PIA', 'ANT'], step: 3 } })));
  await page.goto('predict/2026/23');
  const chart = page.locator('.plot');
  await expect(chart.locator('path').first()).toBeAttached();
  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const { x, y, width, height } = await chart.boundingBox();
  const finger = await page.context().newCDPSession(page);
  const touch = (type, ...at) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: at.length ? [{ x: at[0], y: at[1] }] : [] });
  const swipe = async ([fromX, fromY], [toX, toY]) => {
    await touch('touchStart', fromX, fromY);
    for (let i = 1; i <= 10; i += 1) await touch('touchMove', fromX + ((toX - fromX) * i) / 10, fromY + ((toY - fromY) * i) / 10);
    await touch('touchEnd');
  };
  await swipe([x + width * 0.3, y + height / 2], [x + width / 2, y + height / 2]);
  await says(page, /^Lap (2\d|3\d) of 58$/);
  await expect(chart.locator('.cursor')).toBeAttached();
  expect(await chart.boundingBox()).toEqual({ x, y, width, height }); // and the chart hasn't moved away from under it
  await page.touchscreen.tap(x + width * 0.2, y + height / 2);
  await says(page, /^Lap ([5-9]|1\d) of 58$/);
  await page.touchscreen.tap(x + width - 20, y + height / 2); // past the last lap
  await says(page, 'The result');
  const before = await page.evaluate(() => window.scrollY);
  await swipe([x + width / 2, y + height * 0.8], [x + width / 2, y]); // that's scrolling
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 50);
  await says(page, 'The result');
});

test('a race weekend: call it before the start, and come back to see how you did', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await beforeAbuDhabi(page);
  const tile = page.locator('.podium-tile');
  await page.goto('./');
  await expect(tile).toContainText('Abu Dhabi GP: the model has made its call');
  await expect(tile.getByRole('link', { name: 'Pick another race' })).toBeVisible();
  await tile.getByRole('link', { name: 'Call the podium' }).click();
  await expect(page).toHaveURL(/predict\/2026\/23$/);
  await says(page, 'Call the podium');
  await expect(page.getByText('24°C, 10% chance of rain')).toBeVisible();
  await press(page, 'With my heart');
  await press(page, 'Lock it in');
  await expect(page.getByText('Saved on this device. Come back after the race')).toBeVisible();
  for (const step of ['The race', 'The score']) await expect(page.getByRole('list', { name: 'Steps' }).getByRole('button', { name: step })).toBeDisabled();
  await press(page, 'Change my call');
  expect(await standing(page)).toEqual(['Leclerc', 'Hamilton', 'Hadjar']);
  await press(page, 'Lock it in');
  await expect(page.getByRole('button', { name: 'Next: Australian GP' })).toBeVisible();
  await page.goto('./');
  await expect(tile.getByRole('heading')).toHaveText('Your call is in');
  await expect(tile).toContainText('Abu Dhabi GP is still to come');

  await page.unrouteAll(); // and on Sunday evening
  await page.reload();
  await expect(tile).toContainText('Abu Dhabi GP: see the score');
  await tile.getByRole('link', { name: 'How did you do?' }).click();
  await race(page);
  await says(page, 'The model beat you');
  await expect(points(page)).toHaveText(['0 points', '9 points', '1 point']);
  await page.goto('./');
  await tile.getByRole('link', { name: 'The model leads you by 9' }).click();
  await expect(garage(page, 'You against the model')).toBeVisible();
  await says(page, 'The model leads you by 9');
});

test('a race can be called even if its times, its laps, a driver’s qualifying and another season are missing', async ({ page }) => {
  const bare = (race) => {
    const others = (codes) => codes.filter((code) => code !== 'NOR');
    return { ...race, quali: undefined, laps: { total: 0, positions: {} }, grid: others(race.grid), modelOrder: others(race.modelOrder) };
  };
  await page.route('**/data/2026/races/R23.json', async (route) => route.fulfill({ json: bare(await (await route.fetch()).json()) }));
  await page.route('**/data/2025/season.json', (route) => route.fulfill({ status: 503 }));
  await choose(page, 'redbull', 'VER');
  await page.goto('predict/2026/23');
  await expect(page.getByText('The times aren’t in yet')).toBeAttached();
  await expect(page.getByRole('combobox', { name: 'Race' })).toHaveValue('2026/23');
  await expect(page.getByRole('region', { name: 'Qualifying' }).getByRole('listitem').last()).toContainText('Norris'); // he can still be called
  await expect(page.getByText('No time')).toHaveCount(0);
  await press(page, 'With my heart');
  await press(page, 'Lock it in');
  await press(page, 'Start the race');
  await says(page, 'Verstappen wins'); // straight away
  await expect(page.getByText('Piastri is second and Antonelli third.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'The result' })).toContainText('Norris');
  await press(page, 'See the score');
  await expect(points(page)).toHaveText(['6 points', '9 points', '1 point']);
  await expect(page.getByText('How the race went, lap by lap, isn’t in yet.')).toBeVisible();
  await expect(page.getByText('crossed the line')).toHaveCount(0); // nobody lost a place afterwards
  await expect(page.getByRole('slider', { name: 'Lap' })).toHaveCount(0);
});

test('you against the model: every race, narrowed down or sorted, and how good the model is', async ({ page }) => {
  await choose(page, 'mercedes', 'ANT');
  await page.goto('predict');
  await expect(garage(page, 'You against the model')).toBeVisible();
  await expect(page).toHaveTitle(/^You against the model in 2026/);
  await says(page, 'Three cars on the grid');
  await expect(page.getByText('Not good enough yet.')).toBeVisible();
  await expect(page.getByRole('row', { name: /^Winners named/ }).getByRole('cell')).toHaveText(['6', '14', '11', '16']);
  await expectNoHorizontalOverflow(page);

  const rows = page.getByRole('region', { name: 'The races of 2026' }).locator('tbody tr');
  const matches = () => rows.evaluateAll((all) => all.map((row) => Number(row.querySelector('.number').textContent.replace('−', '-'))));
  await expect(rows).toHaveCount(23);
  const closest = [...await matches()].sort((a, b) => b - a);
  await press(page, 'Closest first');
  await expect.poll(matches).toEqual(closest);
  await press(page, 'It beat qualifying');
  await expect(rows).toHaveCount(6);
  await press(page, 'It beat qualifying');
  await expect(rows).toHaveCount(23);

  await page.getByRole('link', { name: '2025', exact: true }).click();
  await expect(page).toHaveURL(/predict\/2025$/);
  const monaco = page.getByRole('region', { name: 'The races of 2025' }).locator('tbody tr').filter({ hasText: 'Monaco' });
  await monaco.evaluate((row) => row.scrollIntoView({ block: 'center' }));
  const chart = await monaco.locator('.scale').boundingBox();
  await page.mouse.click(chart.x + chart.width / 2, chart.y + chart.height / 2); // the whole row leads there
  await expect(page).toHaveURL(/predict\/2025\/8$/);
  await press(page, 'With my heart');
  await press(page, 'Lock it in');
  await race(page);
  await page.getByRole('link', { name: 'All races' }).click();
  await says(page, /^The model leads you by \d$/);
  await expect(monaco).toContainText(/\d to 4/);
  await press(page, 'Your calls');
  await expect(page.getByRole('region', { name: 'The races of 2025' }).locator('tbody tr')).toHaveCount(1);
});

test('links to a race: old ones, another race, and one that isn’t there', async ({ page }) => {
  await page.goto('race/2025/3'); // where the page used to be
  await expect(page).toHaveURL(/predict\/2025\/3$/);
  await expect(garage(page, 'Call the podium: Japanese Grand Prix 2025')).toBeAttached();
  await expect(page.getByRole('button', { name: 'With my heart' })).toHaveCount(0); // no team, no favourites
  await page.getByRole('combobox', { name: 'Race' }).selectOption('2026/9');
  await expect(page).toHaveURL(/predict\/2026\/9$/);
  await expect(garage(page, 'Call the podium: British Grand Prix 2026')).toBeAttached();
  await page.goto('predict/2026/99');
  await expect(page.getByText('This race couldn’t be loaded')).toBeVisible();
  await page.getByRole('link', { name: 'Pick a race' }).click();
  await expect(garage(page, 'You against the model')).toBeVisible();
  await page.goto('predict/1999');
  await expect(page.getByText('There are no races to call from 1999')).toBeVisible();
  await page.goto('season/2025'); // where a whole season used to be
  await expect(page).toHaveURL(/predict\/2025$/);
});

const WINDOWS = [[1440, 900], [1366, 650], [1280, 720], [1280, 570], [1181, 800], [1024, 640], [820, 1180], [768, 1024], [700, 900], [390, 844], [360, 740], [320, 568], [844, 390], [740, 306], [667, 375], [640, 360]].map(([width, height]) => ({ width, height }));

/** Words the podium or its label is in front of, and drivers' names that are cut off on the board. */
const unreadable = (page) => settled(page).then(() => page.evaluate(() => {
  const shown = (selector) => [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility({ visibilityProperty: true }));
  const box = (e) => e.getBoundingClientRect();
  const podium = shown('.rostrum .figure, .rostrum .block, .whose').map(box);
  const behind = (a) => podium.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1);
  const words = shown('.say > *, .ahead, .boldest, .scene .ways > *, .sheet').filter((e) => behind(box(e)));
  const names = shown('.board li .name').filter((e) => box(e.querySelector('b')).right > box(e).right + 0.5);
  return [...words, ...names].map((e) => e.textContent);
}));
/** A step of the call page, in every window: everything on it can be pressed and read. */
const fits = (page) => inWindows(page, WINDOWS, async (message) => {
  await expect.poll(() => covered(page, '.predict'), { message }).toEqual([]);
  expect(await unreadable(page), message).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test('everything can be reached and read while calling a race, on every size of screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // everything stands where it ends up, without waiting for it to get there
  await choose(page, 'astonmartin', 'ALO');
  await page.goto('predict/2026/23'); // a long name, and a grid of 22
  await press(page, 'With my heart');
  await fits(page);
  await press(page, 'Lock it in');
  await says(page, 'The model’s call');
  await fits(page);
  await press(page, 'Start the race');
  await says(page, 'Verstappen wins');
  await fits(page);
  await press(page, 'See the score');
  await expect(page.getByRole('slider', { name: 'Lap' })).toBeAttached();
  await fits(page);
});

test('and before a race, when there’s more to say', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await choose(page, 'astonmartin', 'ALO');
  await beforeAbuDhabi(page);
  await page.goto('predict/2026/23');
  await says(page, 'Call the podium');
  await fits(page);
  await press(page, 'With my heart');
  await press(page, 'Lock it in');
  await says(page, 'The model’s call');
  await fits(page);
  await inWindows(page, WINDOWS, (message) => expect(page.getByRole('button', { name: 'Change my call' }), message).toBeVisible());
});

test('everything can be reached among the races, on every size of screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('podium-calls', JSON.stringify({ '2026/9': { pick: ['LEC', 'HAM', 'NOR'], step: 3 }, '2026/16': { pick: ['VER', 'ANT', 'HAM'], step: 1 } })));
  await choose(page, 'racingbulls', 'LAW');
  await page.goto('predict/2026');
  await says(page, /^You lead the model by/);
  await inWindows(page, WINDOWS, async (message) => {
    await expect.poll(() => covered(page, '.versus'), { message }).toEqual([]);
    await expectNoHorizontalOverflow(page);
    const table = await page.locator('.race-table').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(table, message).toBeLessThanOrEqual(0); // nothing is cut off on the right
  });
});
