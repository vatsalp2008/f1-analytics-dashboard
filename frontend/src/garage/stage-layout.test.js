import { TEAMS } from '../teams';
import { fitWord, gutter, stageLayout, stageVars, STRETCHES } from './stage-layout';

const WINDOWS = [[1440, 900], [1920, 1080], [2560, 1440], [1280, 720], [1024, 768], [820, 1180], [390, 844], [320, 568], [844, 390]];
// About how wide Archivo Black capitals are at each stretch, per pixel of type size
const widths = (name) => STRETCHES.map((s) => name.length * 0.78 * (s / 100));

describe('stageLayout', () => {
  it.each(WINDOWS)('keeps the car in a %i by %i window', (vw, vh) => {
    const dash = stageLayout('dash', vw, vh);
    expect(dash.left + dash.car / 2).toBeLessThanOrEqual(vw + 0.5);
    expect(dash.left - dash.car / 2).toBeGreaterThanOrEqual(0);
    expect(dash.floor).toBeLessThan(vh * 0.45); // room for the tiles
    const pick = stageLayout('pick', vw, vh);
    expect(pick.floor).toBeLessThan(vh);
    expect(pick.left).toBe(vw / 2);
  });
});

test('choosing a driver on an upright phone: the question, the lettering, then the names', () => {
  for (const [vw, vh] of [[390, 844], [412, 915], [360, 740], [320, 568], [820, 1180], [768, 1024]]) {
    const { word, floor } = stageLayout('pick', vw, vh);
    expect(word.base - word.caps).toBeGreaterThan(20 + 26); // under the question
    expect(word.base).toBeLessThan(floor - vh * 0.47 - 46 * 0.92 - 24 - 14); // over the names
  }
});

test('a phone on its side has the garage of a big screen, only smaller', () => {
  for (const view of ['pick', 'dash']) {
    expect(stageLayout(view, 844, 390)).toEqual(stageLayout(view, 844, 390, false));
    expect(stageLayout(view, 844, 390).car).toBeLessThan(844 * 0.7);
  }
});

test('choosing a race: a smaller car on the right, and the season beside it', () => {
  for (const [vw, vh] of WINDOWS) {
    const { car, left, floor, word } = stageLayout('races', vw, vh);
    expect(left + car / 2).toBeLessThanOrEqual(vw);
    expect(gutter(vw) + word.width).toBeLessThanOrEqual(left - car / 2 + car * 0.01); // not behind the car
    expect(word.base - word.caps).toBeGreaterThan(50); // under the top bar
    expect(floor).toBeLessThan(vh * 0.45);
  }
});

test('the replay page: no car, and the circuit’s name high up between the panels', () => {
  for (const [vw, vh] of WINDOWS) {
    const { car, floor, word } = stageLayout('race', vw, vh);
    expect(car).toBe(0);
    expect(floor).toBeLessThan(vh / 3);
    expect(word.width).toBeLessThanOrEqual(vw);
    expect(word.base - word.caps).toBeGreaterThan(0);
  }
});

test('the title: the podium of a season clear of the champion’s name, whether beside it or under it', () => {
  for (const [vw, vh] of [...WINDOWS, [619, 900], [620, 900], [1366, 600]]) {
    const { car, left, floor, stand, word } = stageLayout('title', vw, vh);
    expect(car).toBe(0);
    expect(left - stand / 2).toBeGreaterThanOrEqual(gutter(vw) - 1e-9);
    expect(left + stand / 2).toBeLessThanOrEqual(vw - gutter(vw) + 1e-9);
    expect(floor - stand * 0.66).toBeGreaterThanOrEqual(74); // under the top bar
    expect(word.base - word.caps).toBeGreaterThanOrEqual(74);
    expect(stand).toBeGreaterThan(110);
    const beside = gutter(vw) + word.width <= left - stand / 2;
    const over = word.base <= floor - stand * 0.66 + 12.5; // only the top of somebody's hair reaches it
    expect(beside || over, `${vw}×${vh}`).toBe(true);
  }
});

test('the daily challenge: the picture beside what’s asked or under it, and the answer’s name clear of it', () => {
  for (const [vw, vh] of [...WINDOWS, [1366, 650], [1360, 900], [1359, 900], [901, 700]]) {
    const { car, floor, word } = stageLayout('daily', vw, vh);
    expect(car).toBe(0);
    expect(word.base - word.caps).toBeGreaterThanOrEqual(74); // under the top bar
    expect(word.base).toBeLessThan(floor);
    const upright = vw <= 900 && vw / vh <= 5 / 4;
    if (upright) { // the picture starts 130 pixels below the bar
      expect(word.base).toBeLessThan(74 + 130);
      expect(floor - 74 - 130).toBeGreaterThan(200);
    } else { // it starts after two fifths of the page
      expect(gutter(vw) + word.width).toBeLessThanOrEqual(gutter(vw) + (vw - gutter(vw) * 2 - 34) * 0.41 + 1e-9);
      expect(floor).toBeGreaterThanOrEqual(420); // everything beside it fits, and a low window scrolls
    }
  }
});

test('the daily challenge: the answers show under the picture, unless the window is low', () => {
  for (const [vw, vh] of [[1440, 900], [1920, 1080], [1280, 720], [1366, 768], [390, 844], [412, 915], [820, 1180]]) expect(vh - stageLayout('daily', vw, vh).floor).toBeGreaterThan(200);
});

describe('calling a race', () => {
  it.each([...WINDOWS, [1366, 650], [1366, 600], [1280, 570]])('in a %i by %i window, podiums stand under the words and inside the page', (vw, vh) => {
    for (const view of ['podium', 'podium-ahead', 'podiums', 'podiums-ahead', 'finish']) {
      const { car, left, floor, stand, word } = stageLayout(view, vw, vh);
      expect(car).toBe(0);
      expect(floor).toBeLessThan(vh);
      expect(stand).toBeGreaterThan(120);
      expect(floor - stand * 0.66).toBeGreaterThanOrEqual(92 - 1e-9); // under the top bar and the heading
      const reach = view.startsWith('podiums') ? stand * 1.05 : stand / 2; // from the middle to the far edge of one, or of two side by side
      expect(left - reach).toBeGreaterThanOrEqual(0);
      expect(left + reach).toBeLessThanOrEqual(vw);
      expect(word.base - word.caps).toBeGreaterThan(56); // the lettering clears the top bar
      expect(word.base - word.caps / 2).toBeLessThan(floor - stand * 0.4); // and most of it shows over everyone's shoulders
      expect(word.base).toBeLessThanOrEqual(floor);
    }
  });

  test('before a race there’s more to say, and the podium makes room for it', () => {
    for (const view of ['podium', 'podiums']) {
      const [before, after] = [`${view}-ahead`, view].map((v) => stageLayout(v, 1366, 650));
      expect(before.stand).toBeLessThan(after.stand);
      expect(before.floor).toBe(after.floor);
    }
  });

  test('the wall stays as it is for the score, and the floor in every step', () => {
    for (const [vw, vh] of WINDOWS) {
      expect(stageLayout('score', vw, vh)).toEqual(stageLayout('finish', vw, vh));
      for (const view of ['podiums', 'finish']) expect(stageLayout(view, vw, vh).floor).toBe(stageLayout('podium', vw, vh).floor);
    }
  });
});

describe('fitWord', () => {
  it.each(TEAMS.map((t) => t.name))('fits %s into every window', (name) => {
    for (const [vw, vh] of WINDOWS) {
      for (const view of ['dash', 'pick']) {
        const { word } = stageLayout(view, vw, vh);
        const { stretch, size, gap } = fitWord(widths(name), name.length, word.width, word.caps);
        expect(size * widths(name)[STRETCHES.indexOf(stretch)] + gap * name.length).toBeLessThanOrEqual(word.width + 0.5);
        expect(size * 0.69).toBeLessThanOrEqual(word.caps + 0.5);
      }
    }
  });

  it('stretches short names before spacing them, and squeezes long ones', () => {
    expect(fitWord(widths('Audi'), 4, 900, 100)).toMatchObject({ stretch: 125 });
    expect(fitWord(widths('Aston Martin'), 12, 900, 100).stretch).toBeLessThan(100);
  });
});

test('stageVars turns it all into style values', () => {
  const layout = stageLayout('dash', 1440, 900);
  const vars = stageVars(layout, { stretch: 100, size: 80, gap: 2 }, 1440);
  expect(vars['--floor']).toBe(`${layout.floor}px`);
  expect(vars['--word-left']).toBe('37.44px'); // the page's gutter
  expect(Object.values(vars).join()).not.toMatch(/NaN|undefined/);
});
