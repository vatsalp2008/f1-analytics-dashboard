import { existsSync } from 'node:fs';
import { readData, readTable } from './testing/data';
import { GRID_SEASON, TEAMS, teamByData, teamById, teamOfDriver, themeVars } from './teams';

const rgb = (hex) => { const h = hex.length === 4 ? hex.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3') : hex; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const light = (c) => c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
/** WCAG contrast ratio between two colours. */
const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const over = (top, alpha, under) => top.map((v, i) => v * alpha + under[i] * (1 - alpha));
const WHITE = [255, 255, 255];

describe.each(TEAMS)('$name', (team) => {
  const [lit, unlit] = team.wall.map(rgb);
  const prim = rgb(team.prim);
  // The brightest a tile gets: its own dark glass over the lit wall
  const tile = over([14, 16, 21], 0.5, lit);

  it('has text you can read', () => {
    expect(contrast(rgb(team.ink), prim)).toBeGreaterThanOrEqual(4.5); // on buttons
    expect(contrast(WHITE, tile)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(over(WHITE, 0.8, tile), tile)).toBeGreaterThanOrEqual(4.5); // the softer text
    expect(contrast(rgb(team.acc), over([8, 9, 12], 0.74, unlit))).toBeGreaterThanOrEqual(4.5); // small coloured text
  });

  it('has highlights you can see', () => {
    expect(contrast(prim, tile)).toBeGreaterThanOrEqual(3);
    expect(contrast(rgb(team.word[0]), unlit)).toBeGreaterThanOrEqual(3);
  });

  it('has two drivers with photos who raced for it', () => {
    const { drivers } = readData(`${GRID_SEASON}/season.json`);
    expect(team.drivers).toHaveLength(2);
    for (const code of team.drivers) {
      expect(drivers[code].team, code).toBe(team.data);
      for (const file of [`teams/${code}.webp`, `teams/${code}-sm.webp`, `drivers/${code}-bust.webp`, `drivers/${code}-sm.webp`]) {
        expect(existsSync(new URL(`../public/img/${file}`, import.meta.url)), file).toBe(true);
      }
    }
  });
});

test('every team in the results has a garage, whatever it was called', () => {
  for (const { season } of readData('seasons.json').seasons) {
    const drivers = Object.values(readData(`${season}/season.json`).drivers);
    const names = [...drivers.flatMap((d) => [d.team, ...d.rounds.map((r) => r.team ?? d.team)]), ...(readTable(season)?.teams ?? []).map((t) => t.team)];
    for (const name of new Set(names)) expect(teamByData(name), name).not.toBeNull();
  }
  expect(teamByData('Sauber').id).toBe('audi');
});

test('lookups', () => {
  expect(teamById('ferrari').name).toBe('Ferrari');
  expect(teamById('toyota')).toBeNull();
  expect(teamOfDriver('VER').id).toBe('redbull');
  expect(themeVars(teamById('haas'))).toMatchObject({ '--prim': '#ff2e3e' });
  expect(themeVars(null)).toEqual({});
});
