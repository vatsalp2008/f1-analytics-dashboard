import { readData } from '../testing/data';
import { championship, SCENARIOS } from './title';

const table = (rows) => rows.map((r) => [r.code, r.points]);

describe.each(readData('seasons.json').seasons.map((s) => s.season))('the %i championship', (year) => {
  const season = readData(`${year}/season.json`);
  const official = readData(`${year}/standings.json`).drivers;

  it('starts from the official table, in the official order', () => {
    // Level on nothing at all, the official order depends on places the calculator doesn't count
    const scored = official.filter((d) => d.points > 0);
    expect(table(championship(season, 'official')).slice(0, scored.length)).toEqual(table(scored));
  });

  it('only ever takes points away in the other versions', () => {
    const before = Object.fromEntries(table(championship(season, 'official')));
    for (const { id } of SCENARIOS) {
      const after = championship(season, id);
      expect(after).toHaveLength(Object.keys(season.drivers).length);
      for (const { code, points } of after) expect(points).toBeLessThanOrEqual(before[code]);
    }
  });
});

test('level on points, the better results win', () => {
  const rounds = (...list) => ({ rounds: list.map(([finish, points], i) => ({ round: i + 1, finish, points })) });
  const season = {
    races: [1, 2].map((round) => ({ round, status: 'completed' })),
    drivers: { AAA: rounds(['2', 18], ['3', 15]), BBB: rounds(['1', 25], ['6', 8]), CCC: rounds(['DNF', 0], ['4', 12]) },
    sprints: { 2: { CCC: 8 } },
  };
  expect(table(championship(season))).toEqual([['BBB', 33], ['AAA', 33], ['CCC', 20]]);
  expect(table(championship(season, 'nosprints')).at(-1)).toEqual(['CCC', 12]);
  expect(table(championship(season, 'secondhalf'))).toEqual([['CCC', 20], ['AAA', 15], ['BBB', 8]]);
});
