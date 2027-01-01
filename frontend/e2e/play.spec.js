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
