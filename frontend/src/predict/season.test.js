import { readData } from '../testing/data';
import { better, closestFirst, figures, racesOf, sideBySide, WAYS } from './season';

const seasons = Object.fromEntries([2025, 2026].map((year) => [year, readData(`${year}/season.json`)]));
const calls = {
  '2026/23': { pick: ['VER', 'PIA', 'RUS'], step: 3 },
  '2026/22': { pick: ['VER', 'PIA', 'RUS'], step: 1 }, // locked in, but the score not seen
  '2026/21': { pick: ['VER', null, null], step: 0 },
};

test('a row a race, with points only for a call whose score has been seen', () => {
  const rows = racesOf(seasons[2026], calls);
  expect(rows).toHaveLength(23);
  expect(rows[22]).toMatchObject({ id: '2026/23', short: 'Abu Dhabi GP', match: { model: 0.874, quali: 0.817 }, called: true, points: { you: 6, model: 9, quali: 1 } });
  expect(rows[21]).toMatchObject({ called: true, points: null });
  expect(rows[20]).toMatchObject({ called: false, points: null });
});

test('a race that hasn’t been run has nothing to compare, and stays at the end', () => {
  const upcoming = { ...seasons[2026], races: [{ ...seasons[2026].races[0], metrics: null, status: 'predicted' }, ...seasons[2026].races.slice(1)] };
  const rows = racesOf(upcoming, {});
  expect(rows[0]).toMatchObject({ match: null, out: null, points: null });
  const sorted = closestFirst(rows);
  expect(sorted.at(-1).round).toBe(1);
  expect(sorted[0].match.model).toBe(Math.max(...rows.slice(1).map((r) => r.match.model)));
});

test('ways to narrow the table down', () => {
  const rows = racesOf(seasons[2026], calls);
  const kept = Object.fromEntries(WAYS.map(({ id, keep }) => [id, rows.filter(keep).length]));
  expect(kept).toEqual({ beat: 6, mine: 2 });
});

test('two seasons go side by side: this one and the one before', () => {
  const years = (year, all = [2028, 2027, 2026, 2025]) => sideBySide(all.map((y) => ({ year: y })), year).map((s) => s.year);
  expect(years(2028)).toEqual([2028, 2027]);
  expect(years(2026)).toEqual([2026, 2025]);
  expect(years(2025)).toEqual([2026, 2025]); // the oldest, beside the one after
  expect(years(2029)).toEqual([2028, 2027]); // before its first race
  expect(years(2025, [2025])).toEqual([2025]);
});

describe('figures', () => {
  test('are those in the README', () => {
    const told = (year) => Object.fromEntries(figures(seasons[year]).map(({ name, model, quali, of }) => [name, [model, quali, of]]));
    expect(told(2026)).toEqual({
      'Winners named': [6, 14, 23], 'Podium drivers named': [37, 39, 69], 'Places out, on average': [4.06, 3.35, undefined],
      'Match with the result': [0.607, 0.698, undefined], 'Races it was closer in': [6, 17, 23],
    });
    expect(told(2025)).toMatchObject({ 'Winners named': [11, 16, 24], 'Podium drivers named': [43, 54, 72], 'Races it was closer in': [9, 15, 24] });
  });

  test('copying qualifying does better by every one of them, and the page has to say so', () => {
    for (const season of Object.values(seasons)) expect(figures(season).map(better)).toEqual(Array(5).fill('quali'));
  });

  test('better knows when less is more', () => {
    expect([{ model: 2, quali: 1 }, { model: 2, quali: 1, low: true }, { model: 1, quali: 1, low: true }].map(better)).toEqual(['model', 'quali', null]);
  });

  test('there are none before the first race', () => expect(figures({ races: [], drivers: {}, aggregate: null })).toEqual([]));
});
