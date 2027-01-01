import { puzzleOf, ruledOut } from '../src/play/daily';
import { nameOf, reveal } from '../src/play/daily-words';
import { readData } from '../src/testing/data';
import { choose, covered, expect, expectNoHorizontalOverflow, garage, inWindows, onPhone, settled, test } from './site';

const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const WINDOWS = [[1920, 1080], [1440, 900], [1280, 720], [1181, 800], [1180, 800], [1024, 640], [820, 1180], [768, 1024], [700, 900], [620, 800], [390, 844], [360, 740], [320, 568], [844, 390], [667, 375]].map(([width, height]) => ({ width, height }));

// ── what if…? ──

const verdict = (page) => page.locator('.verdict');
const question = (page, name) => page.getByRole('group', { name: 'What if…' }).getByRole('button', { name, exact: true });
const race = (page) => page.getByRole('combobox', { name: 'Race to change' });
const card = (page, code) => page.locator(`.cards [data-code="${code}"]`);
const order = (page) => page.locator('.cards li:not([data-out])').evaluateAll((cards) => cards.map((c) => c.querySelector('button').dataset.code));
const table = (page, name) => page.getByRole('region', { name, exact: true }).getByRole('listitem');
const OFFICIALLY = 'Norris won the 2025 title by 2 points.';
const BEFORE = ['NOR', 'PIA', 'LEC', 'HAM', 'RUS', 'LAW', 'ALO', 'BOR', 'HUL', 'OCO', 'BEA', 'HAD', 'GAS', 'STR', 'COL', 'TSU'];

test('what if: a question is answered on the wall, in both tables, and in the address', async ({ page, context }) => {
  if (!onPhone()) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await choose(page, 'redbull', 'VER');
  await page.goto('play/title/2025');
  await expect(garage(page, 'What if…')).toBeVisible();
  await expect(page).toHaveTitle(/^What if… the 2025 title/);
  await expect(verdict(page)).toHaveText(OFFICIALLY);
  await expect(table(page, 'Drivers').first()).toHaveText(/^1Norris.*423$/);
  await expect(table(page, 'Teams').first()).toHaveText(/^1McLaren.*833$/);

  await question(page, 'Verstappen had finished every race').click();
  await expect(verdict(page)).toHaveText('Verstappen would have won the 2025 title by 4 points. In fact it was Norris, by 2.');
  await expect(page.locator('.stage .word')).toHaveText('Verstappen');
  await expect(table(page, 'Drivers').first()).toHaveText(/^1Verstappen.*427$/);
  await expect(page.getByRole('list', { name: 'The first three in the championship' }).getByRole('listitem')).toHaveText([/Verstappen/, /Norris/, /Piastri/]);
  await expect(race(page)).toHaveValue('11'); // the race he stopped in, where he has his place back
  await page.reload();
  await expect(question(page, 'Verstappen had finished every race')).toHaveAttribute('aria-pressed', 'true');

  await question(page, 'only wins counted').click(); // one instead of the other
  await expect(verdict(page)).toHaveText('Verstappen would have won the 2025 title with 8 wins to 7. In fact it was Norris, by 2.');
  await expect(page).toHaveURL(/play\/title\/2025\?count=wins$/);
  if (!onPhone()) {
    await press(page, 'Copy link');
    await expect(page.getByText('Link to this season copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  }
  await question(page, 'only wins counted').click(); // pressed again, it's over
  await expect(verdict(page)).toHaveText(OFFICIALLY);
  await expect(page).toHaveURL(/play\/title\/2025$/);
  await page.getByRole('link', { name: '2026', exact: true }).click();
  await expect(verdict(page)).toHaveText('Antonelli won the 2026 title by 101 points.');
});

test('what if: a race is changed by pressing a driver, and then a place', async ({ page }) => {
  await choose(page, 'redbull', 'VER');
  await page.goto('play/title/2025');
  await expect(race(page)).toHaveValue('11');
  expect(await order(page)).toEqual(BEFORE);
  await card(page, 'VER').click(); // he's out, so he goes back to where he was
  await expect(card(page, 'VER')).toHaveAccessibleName('7th: Verstappen, 6 points');
  await expect(verdict(page)).toHaveText('Verstappen would have won the 2025 title by 4 points. In fact it was Norris, by 2.');

  await card(page, 'VER').click();
  await expect(page.getByText('Which place for Verstappen?')).toBeVisible();
  await page.getByRole('button', { name: 'Put Verstappen 2nd, where Piastri is' }).click();
  await expect.poll(() => order(page)).toEqual(['NOR', 'VER', ...BEFORE.slice(1)]);
  await expect(page).toHaveURL(/\?11=VER2$/);
  await expect(verdict(page)).toHaveText('Verstappen would have won the 2025 title by 16 points. In fact it was Norris, by 2.');
  await card(page, 'NOR').click();
  await press(page, 'Out of the race');
  await expect(card(page, 'NOR')).toHaveAccessibleName(/^Norris, out of the race\. Put them back in 1st$/);
  await press(page, 'As it was');
  await expect(verdict(page)).toHaveText(OFFICIALLY);

  await race(page).selectOption({ label: 'Chinese GP' });
  await page.getByRole('group', { name: 'Which race' }).getByRole('button', { name: 'Sprint' }).click();
  await expect(page.getByRole('list', { name: /^The Chinese GP sprint finishing order/ }).getByRole('button').first()).toHaveAccessibleName('1st: Hamilton, 8 points');
  await press(page, 'Leave it out');
  await expect(page.getByText('This race doesn’t count.')).toBeVisible();
  await expect(card(page, 'HAM')).toBeDisabled();
  await expect(page).toHaveURL(/\?2s=off$/);
  await expect(race(page).locator('option:checked')).toHaveText('Chinese GP');
  await press(page, 'Put it back in');
  await expect(verdict(page)).toHaveText(OFFICIALLY);
  await expect(page.getByRole('button', { name: 'Start again' })).toHaveCount(0); // there's nothing to undo
});

test('what if: a driver can be dragged, and everything shows what that would do', async ({ page }) => {
  test.skip(onPhone(), 'a finger scrolls, so it presses instead');
  await choose(page, 'redbull', 'VER');
  await page.goto('play/title/2025');
  await expect(race(page)).toHaveValue('11');
  await page.locator('.cards').scrollIntoViewIfNeeded();
  await settled(page);
  const middle = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    return [x + width / 2, y + height / 2];
  };
  const lift = async (code, ...to) => {
    await page.mouse.move(...await middle(card(page, code)));
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 8 });
  };
  const second = await middle(card(page, 'PIA'));
  await lift('VER', ...second);
  await expect(page.locator('.carried img')).toBeVisible();
  await expect(verdict(page)).toHaveText(/^Verstappen would have won the 2025 title by 16 points/); // before he's let go
  await expect(page).toHaveURL(/play\/title\/2025$/);
  await page.keyboard.press('Escape'); // and it was nothing
  await expect(verdict(page)).toHaveText(OFFICIALLY);
  await page.mouse.up();

  await settled(page);
  await lift('VER', ...second);
  await page.mouse.up();
  await expect(page).toHaveURL(/\?11=VER2$/);
  await expect.poll(() => order(page)).toEqual(['NOR', 'VER', ...BEFORE.slice(1)]);
  await settled(page);
  await lift('NOR', ...await middle(page.getByRole('region', { name: 'The season, race by race' }))); // let go of somewhere else
  await page.mouse.up();
  await expect(page).toHaveURL(/\?11=VER2$/);
  await expect(race(page)).toHaveValue('11');
  const [x, y] = await middle(card(page, 'NOR'));
  await lift('NOR', x + 20, y - 10);
  await page.mouse.move(...await middle(page.getByRole('button', { name: 'Out of the race' })), { steps: 8 });
  await expect(page.getByText('Let go to leave Norris out of the race.')).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => order(page)).toEqual(['VER', ...BEFORE.slice(1)]);
});

test('what if: from the keyboard', async ({ page }) => {
  test.skip(onPhone(), 'no keyboard');
  await page.goto('play/title/2025?11=NOR0'); // a link opens for anyone, without choosing a team
  await expect(race(page)).toHaveValue('11');
  await expect(verdict(page)).toHaveText('Verstappen would have won the 2025 title by 4 points. In fact it was Norris, by 2.');
  await card(page, 'NOR').focus();
  await page.keyboard.press('Enter'); // back where he was, which is how it was
  await expect(verdict(page)).toHaveText(OFFICIALLY);
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft']) await page.keyboard.press(key);
  const ahead = (n) => expect.poll(async () => (await order(page)).slice(0, n));
  await ahead(3).toEqual(['PIA', 'NOR', 'LEC']);
  await expect(card(page, 'NOR')).toBeFocused();
  await expect(page.getByText('Norris is 2nd')).toBeAttached(); // read out
  const press = (...keys) => card(page, 'NOR').evaluate((el, all) => all.forEach((key) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))), keys);
  await press('ArrowRight', 'ArrowRight', 'ArrowLeft'); // faster than the page is drawn: they all count
  await ahead(3).toEqual(['PIA', 'LEC', 'NOR']);
  await expect(page.getByText('Norris is 3rd')).toBeAttached();
  await page.keyboard.press('Delete');
  await ahead(2).toEqual(['PIA', 'LEC']);

  const chart = page.getByRole('slider', { name: 'Race' });
  await chart.focus();
  await page.keyboard.press('Home');
  await expect(race(page).locator('option:checked')).toHaveText('Australian GP');
  await expect(chart).toHaveAttribute('aria-valuetext', 'After the Australian GP: Norris leads, Verstappen 7 behind, Russell 10 behind');
});

test('what if: the chart shows where everyone was, and pressing it asks for that race', async ({ page }) => {
  await choose(page, 'ferrari', 'LEC');
  await page.goto('play/title/2025');
  const plot = page.locator('.plot');
  await plot.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await settled(page);
  const at = (name) => plot.locator('.rounds li').filter({ hasText: name }).evaluate((li) => { const { left, width } = li.getBoundingClientRect(); return left + width / 2; });
  const { y, height } = await plot.boundingBox();
  const header = page.getByRole('region', { name: 'The season, race by race' }).getByRole('paragraph').first();
  if (!onPhone()) {
    await page.mouse.move(await at('MON'), y + height / 2);
    await expect(header).toHaveText(/^Monaco GP.*leads.*LEC −\d+$/);
  }
  const press_ = onPhone() ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
  await press_(await at('SIN'), y + height / 2);
  await expect(race(page).locator('option:checked')).toHaveText('Singapore GP');
  await expect(header).toHaveText(/^Singapore GP/);
});

test('what if: links that make little sense', async ({ page }) => {
  await choose(page, 'racingbulls', 'LIN'); // who wasn't in Formula 1 yet
  await page.goto('play/title/2025?11=ZZZ1&12=nonsense&99=off&count=laps');
  await expect(verdict(page)).toHaveText(OFFICIALLY);
  await expect(question(page, 'Verstappen had won it')).toBeVisible(); // so it asks about whoever came second
  await page.goto('play/title/1999');
  await expect(page.getByText('There are no results from 1999 to change.')).toBeVisible();
  await page.getByRole('link', { name: 'Try the latest season' }).click();
  await expect(verdict(page)).toHaveText(/^Antonelli won the 2026 title/);
});

test('what if: in the middle of a season, between a sprint and its Grand Prix', async ({ page }) => {
  await page.route('**/data/2025/season.json', async (route) => { // as it was on the Saturday of Belgium
    const season = await (await route.fetch()).json();
    const before = (round) => round < 13;
    await route.fulfill({
      json: {
        ...season,
        races: season.races.map((r) => ({ ...r, status: before(r.round) ? r.status : r.round === 13 ? 'predicted' : 'scheduled' })),
        drivers: Object.fromEntries(Object.entries(season.drivers).map(([code, d]) => [code, { ...d, rounds: d.rounds.filter((r) => before(r.round)) }])),
        sprints: Object.fromEntries(Object.entries(season.sprints).filter(([round]) => round <= 13)),
      },
    });
  });
  await page.goto('play/title/2025');
  await expect(verdict(page)).toHaveText('Piastri leads the 2025 championship by 9 points.');
  await race(page).selectOption('13');
  await expect(page.getByRole('group', { name: 'Which race' }).getByRole('button')).toHaveText('Sprint');
  await expect(page.getByRole('slider', { name: 'Race' })).toHaveAttribute('aria-valuetext', /^After the Belgian GP sprint: Piastri leads, Norris 9 behind/);
  await page.getByRole('button', { name: 'Leave it out' }).click();
  await expect(verdict(page)).toHaveText('Piastri would still lead the 2025 championship by 8 points instead of 9.');
});

test('what if: everything can be reached, on every size of screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // everything stands where it ends up, without waiting for it to get there
  await choose(page, 'astonmartin', 'HUL');
  await page.goto('play/title/2025?2s=off&11=VER2'); // a weekend with a sprint, and something to start again from
  await race(page).selectOption('2');
  await expect(page.getByRole('group', { name: 'Which race' })).toBeVisible();
  await inWindows(page, WINDOWS, async (message) => {
    await expect.poll(() => covered(page, '.title-page', { except: '.questions' }), { message }).toEqual([]);
    await expectNoHorizontalOverflow(page);
    const cut = await page.locator('.standing .name').evaluateAll((names) => names.filter((n) => n.scrollWidth > n.clientWidth).map((n) => n.textContent));
    expect(cut, message).toEqual([]);
  });
});

// ── the daily challenge ──
// A new season changes what comes up, so what's asked is worked out from the same files as the site's.

const over = readData('seasons.json').seasons.map(({ season }) => readData(`${season}/season.json`)).filter(({ races }) => races.every((r) => r.status === 'completed'));
const data = { circuits: readData('circuits.json'), seasons: over };
const [CIRCUIT, DRIVER, RACE, PODIUM] = [29, 30, 31, 32].map((number) => puzzleOf(number, data));
const at = (page, day, time = '12:00') => page.clock.setFixedTime(new Date(`${day}T${time}:00`));
const TODAY = '2027-01-02'; // No. 33, another circuit

/** Wrong answers that can all be given one after the other. */
function wrong(puzzle, n) {
  const tries = [];
  while (tries.length < n) {
    const gone = (guess) => ruledOut(puzzle, [...tries, guess]).size;
    const left = puzzle.options.filter((o) => o !== puzzle.answer && !ruledOut(puzzle, tries).has(o));
    tries.push(left.reduce((a, b) => (gone(b) < gone(a) ? b : a)));
  }
  return tries;
}
const played = (...days) => JSON.stringify(Object.fromEntries(days.map(([{ number, id, answer }, tries = [answer]]) => [number, { id, tries, won: tries.at(-1) === answer || (tries.length === 5 ? false : undefined) }])));
/** Arrive as someone who has played before. */
const keep = (page, kept) => page.addInitScript((days) => { if (!window.localStorage.getItem('garage-daily')) window.localStorage.setItem('garage-daily', days); }, kept);
const option = (page, puzzle, o) => page.locator('.answers').getByRole('button', { name: new RegExp(`^(\\d+\\w\\w: )?${nameOf(puzzle, o)}(,|$)`) });
const lights = (page, name) => page.locator('.lit').getByRole('img', { name, exact: true });
const ended = (page, name) => page.getByRole('heading', { level: 2, name, exact: true });
const misses = (page) => page.getByRole('list', { name: 'Not it' }).getByRole('listitem');

test('daily: a circuit from its outline, and how far off a guess was', async ({ page, context }) => {
  if (!onPhone()) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const puzzle = puzzleOf(33, data);
  const [miss] = wrong(puzzle, 1);
  const answer = nameOf(puzzle, puzzle.answer);
  await at(page, TODAY);
  await choose(page, 'ferrari', 'LEC');
  await page.goto('play/daily');
  await expect(garage(page, 'Where is this?')).toBeVisible();
  await expect(page).toHaveTitle(/^Daily challenge No\. 33/);
  await expect(page.getByRole('img', { name: 'The outline of a circuit' })).toBeVisible();
  await expect(lights(page, 'Five tries')).toBeVisible();

  await option(page, puzzle, miss).focus();
  await page.keyboard.press('Enter');
  await expect(misses(page)).toHaveText(new RegExp(`^Not ${nameOf(puzzle, miss)}: [\\d,]+ km to the (north|south|east|west)[-a-z]* of it\\.`));
  await expect(lights(page, '4 tries left')).toBeVisible();
  await expect(option(page, puzzle, miss)).toHaveAccessibleName(`${nameOf(puzzle, miss)}, not it`);
  await expect(option(page, puzzle, miss)).toBeFocused();
  await page.keyboard.press('Enter'); // it can't be guessed twice
  await expect(misses(page)).toHaveCount(1);

  await option(page, puzzle, puzzle.answer).click();
  await expect(ended(page, 'Right on the second try')).toBeVisible();
  await expect(garage(page, answer)).toBeFocused();
  await expect(page.locator('.stage .word')).toHaveText(answer);
  if (!onPhone()) {
    await press(page, 'Copy your result');
    await expect(page.getByText('Your result is copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`F1 daily challenge No. 33\n🔴🟢⚪⚪⚪\n${page.url()}/33`);
  }
  await page.reload();
  await expect(ended(page, 'Right on the second try')).toBeVisible();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.locator('.daily-tile')).toContainText(`Right on the second try: ${answer}`);
  await expect(page.locator('.daily-tile')).toContainText('Streak: 1 day');
});

test('daily: a driver from their season, with more help after each miss, until there are no tries left', async ({ page }) => {
  await at(page, TODAY);
  await page.goto(`play/daily/${DRIVER.number}`); // anyone can open one, without choosing a team
  await expect(garage(page, 'Whose season is this?')).toBeVisible();
  await expect(page.locator('.which')).toHaveText('Challenge No. 30, from 30 Dec. Play today’s');
  await expect(page.getByRole('list', { name: /^Their results in / }).getByRole('listitem')).toHaveCount(DRIVER.season.races.length);
  const clue = page.locator('.clue');
  const silhouette = page.getByRole('img', { name: 'The silhouette of a driver' });
  const [first, second, ...others] = wrong(DRIVER, 5);
  await option(page, DRIVER, first).click();
  await expect(misses(page)).toHaveCount(1);
  await expect(silhouette).toHaveCount(0);
  await option(page, DRIVER, second).click();
  await expect(silhouette).toBeVisible();
  await expect(clue).toHaveText('That’s their silhouette.');
  for (const miss of others.slice(0, 2)) await option(page, DRIVER, miss).click();
  await expect(clue).toHaveText(/They ended the year at .+\. Their number was \d+\.$/);
  await expect(lights(page, '1 try left')).toBeVisible();
  await option(page, DRIVER, others[2]).click();

  await expect(ended(page, 'Not this time')).toBeVisible();
  await expect(garage(page, nameOf(DRIVER, DRIVER.answer))).toBeFocused();
  await expect(page.locator('.stage .word')).toHaveText(nameOf(DRIVER, DRIVER.answer));
  await expect(page.locator('.streak')).toContainText('Best 0. Solved 0 of 1. An earlier day’s doesn’t count towards it.');
  await page.getByRole('link', { name: 'Watch their best race' }).click();
  const { season, round } = reveal(DRIVER).watch;
  await expect(page).toHaveURL(new RegExp(`/replay/${season}/${round}$`));
});

test('daily: a race from its lap chart, which says more and more', async ({ page }) => {
  await at(page, TODAY);
  await choose(page, 'mercedes', 'ANT');
  await page.goto(`play/daily/${RACE.number}`);
  await expect(garage(page, 'Which race is this?')).toBeVisible();
  const chart = page.getByRole('img', { name: /^The places of \d+ cars over \d+ laps\. / });
  await expect(chart.locator('path').first()).toBeVisible();
  const named = chart.locator('.who');
  await expect(named).toHaveCount(0);
  const [first, second, third] = wrong(RACE, 3);
  await option(page, RACE, first).click();
  await expect(named).toHaveCount(1); // the winner
  await expect(page.locator('.clue')).toHaveText(/^.+ won it\.$/);
  await option(page, RACE, second).click();
  await expect(named).toHaveCount(3);
  await option(page, RACE, third).click();
  await expect.poll(() => named.count()).toBeGreaterThan(8);
  await option(page, RACE, RACE.answer).click();
  await expect(ended(page, 'Right on the fourth try')).toBeVisible();
  await page.getByRole('link', { name: 'Watch this race' }).click();
  await expect(page).toHaveURL(new RegExp(`/replay/${RACE.id}$`));
});

test('daily: a podium from the grid, where what is right stays put', async ({ page }) => {
  const [first, second, third] = PODIUM.top;
  const nobody = PODIUM.options.find((o) => !PODIUM.top.includes(o));
  const name = (code) => nameOf(PODIUM, code);
  await at(page, TODAY);
  await choose(page, 'cadillac', 'PER');
  await page.goto(`play/daily/${PODIUM.number}`);
  await expect(garage(page, 'Who made the podium?')).toBeVisible();
  const step = (n) => page.getByRole('list', { name: 'Your podium' }).getByRole('button').nth(n - 1);
  await expect(page.getByRole('button', { name: 'Pick three' })).toBeDisabled();
  await option(page, PODIUM, first).click();
  await expect(step(1)).toHaveAccessibleName(`1st: ${name(first)}. Take them off`);
  await option(page, PODIUM, first).click(); // pressed again, they step down
  await expect(step(1)).toHaveAccessibleName('1st: nobody yet');
  await step(3).click(); // this one first
  await option(page, PODIUM, nobody).click();
  await expect(step(3)).toHaveAccessibleName(`3rd: ${name(nobody)}. Take them off`);
  for (const code of [first, third]) await option(page, PODIUM, code).click();
  await press(page, 'Check it');
  await expect(misses(page)).toHaveText(`${name(first)}: right. ${name(third)}: on another step. ${name(nobody)}: not on the podium.✓↔✕`);
  await expect(option(page, PODIUM, nobody)).toHaveAccessibleName(/, ruled out$/);
  await expect(page.getByRole('button', { name: /^Pick (one|two) more$/ })).toBeFocused(); // the same button, with more to do first

  await expect(step(2)).toHaveAccessibleName('2nd: nobody yet');
  await step(1).click(); // certain by now, so they stay
  await expect(step(1)).toHaveAccessibleName(`1st: ${name(first)}. Take them off`);
  if (onPhone()) { // a finger scrolls, so it presses instead
    await option(page, PODIUM, second).click();
  } else {
    const middle = async (locator) => { const { x, y, width, height } = await locator.boundingBox(); return [x + width / 2, y + height / 2]; };
    await settled(page);
    await page.mouse.move(...await middle(option(page, PODIUM, second)));
    await page.mouse.down();
    await page.mouse.move(...await middle(step(2)), { steps: 8 });
    await expect(page.locator('.carried img')).toBeVisible();
    await page.mouse.up();
  }
  await expect(step(2)).toHaveAccessibleName(`2nd: ${name(second)}. Take them off`);
  await option(page, PODIUM, third).click();
  await press(page, 'Check it');
  await expect(ended(page, 'Right on the second try')).toBeVisible();
  await expect(page.getByRole('list', { name: 'The podium' }).getByRole('listitem')).toHaveText([first, second, third].map((code) => new RegExp(name(code))));
});

test('daily: a streak counts days in a row, and midnight brings the next one', async ({ page }) => {
  const puzzle = puzzleOf(33, data);
  await page.clock.install({ time: new Date(`${TODAY}T23:50:00`) });
  await choose(page, 'redbull', 'VER');
  await keep(page, played([RACE], [PODIUM]));
  await page.goto('./');
  await expect(page.locator('.daily-tile')).toContainText('Streak: 2 days');
  await page.goto('play/daily');
  await option(page, puzzle, puzzle.answer).click();
  await expect(ended(page, 'Right first time')).toBeVisible();
  await expect(page.locator('.streak')).toContainText('3 days running');
  await expect(page.locator('.week').getByRole('link', { name: 'Saturday, No. 33: right first time' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.week').getByRole('link', { name: 'Wednesday, No. 30: play it' })).toBeVisible();
  await expect(page.locator('.next-up')).toContainText(/In (10|9) minutes: whose season is this\?/);
  await page.clock.fastForward('15:00');
  await expect(ended(page, 'The next one is here')).toBeVisible();
  await page.getByRole('link', { name: 'Play it', exact: true }).click();
  await expect(page.locator('.which')).toHaveText('Daily challenge No. 34');
  await at(page, '2027-01-05'); // two days missed
  await page.goto('./');
  await expect(page.locator('.daily-tile')).toContainText('Five tries');
});

test('daily: numbers there’s no puzzle for lead to today’s', async ({ page }) => {
  await at(page, TODAY);
  for (const number of ['34', '0', '1.5', 'tomorrow']) {
    await page.goto(`play/daily/${number}`);
    await expect(page).toHaveURL(/play\/daily$/);
    await expect(page.locator('.which')).toHaveText('Daily challenge No. 33');
  }
});

for (const puzzle of [CIRCUIT, DRIVER, RACE, PODIUM]) {
  const four = puzzle.kind === 'podium' ? Array(4).fill([puzzle.top[1], puzzle.top[0], puzzle.top[2]].join('.')) : wrong(puzzle, 4);
  test(`daily: a ${puzzle.kind} fits with everything there is to say, on every size of screen`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await at(page, TODAY);
    await choose(page, 'astonmartin', 'HUL');
    for (const tries of [four, [...four, puzzle.answer]]) {
      await page.goto('play/daily/1'); // somewhere else, so that it starts afresh
      await page.evaluate((days) => window.localStorage.setItem('garage-daily', days), played([puzzle, tries]));
      await page.goto(`play/daily/${puzzle.number}`);
      await expect(page.locator('.answers button, .week a').first()).toBeVisible();
      await inWindows(page, WINDOWS, async (size) => {
        const message = `${size}, ${tries.length} tries`;
        await expect.poll(() => covered(page, '.daily-page'), { message }).toEqual([]);
        await expectNoHorizontalOverflow(page);
        await expect.poll(() => page.evaluate(() => { // what's beside the picture ends above what's below it
          const end = Math.max(...[...document.querySelectorAll('.so-far > *')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect().bottom));
          return end - document.querySelector('.answers, .afterwards').getBoundingClientRect().top;
        }), { message }).toBeLessThanOrEqual(0);
      });
    }
  });
}
