import { readData } from '../testing/data';
import { boldest, raceFacts, startOf, withEveryone } from './facts';

const seasons = [2025, 2026].map((year) => readData(`${year}/season.json`));
const race = (season, round) => readData(`${season}/races/R${String(round).padStart(2, '0')}.json`);
const everyRace = seasons.flatMap(({ season, races }) => races.map(({ round }) => race(season, round)));

test('everyone who qualified has a row with a name, and everyone who started a place to start from', () => {
  for (const r of everyRace) {
    const { rows, names, colors, laps, official } = raceFacts(r, seasons);
    expect(Object.keys(rows).sort()).toEqual([...r.grid].sort());
    for (const code of r.grid) {
      expect(names[code]).not.toBe(code);
      expect(colors[code]).toMatch(/^#/);
      if (rows[code].finish !== 'DNS') expect(rows[code].started).toMatch(/^(\d+(st|nd|rd|th)|Pit lane)$/);
    }
    expect(laps).toHaveLength(r.laps.total + 1);
    expect(official.order.slice(0, 3)).toEqual(r.result.slice(0, 3).map((x) => x.code));
  }
});

test('a race that hasn’t been run has a grid, and nothing after it', () => {
  const real = race(2026, 23);
  const entrants = real.result.map(({ code, number, name, team, color }) => ({ code, number, name, team, color }));
  const facts = raceFacts({ ...real, status: 'predicted', result: [], laps: undefined, entrants }, seasons);
  expect(facts).toMatchObject({ laps: null, official: null });
  expect(facts.rows.HAD).toMatchObject({ name: 'Isack Hadjar', place: 1, from: 1, gap: 0 });
});

test('right after qualifying or a race, what isn’t in yet is left out', () => {
  for (const r of everyRace) {
    const whole = raceFacts(r, seasons);
    for (const laps of [undefined, { total: 0, positions: {} }]) {
      const facts = raceFacts({ ...r, laps }, seasons);
      expect(facts.laps).toBeNull();
      expect(facts.official).toEqual(whole.official);
      expect(facts.rows).toEqual(whole.rows); // the grid comes from the result
    }
    expect(whole.clocked).toBe(true);
    expect(raceFacts({ ...r, quali: undefined }, seasons)).toMatchObject({ clocked: false, timed: false });
  }
});

test('someone who raced but is missing from the qualifying list goes to the back of it', () => {
  const real = race(2026, 1); // Verstappen set no time in Australia, and finished sixth
  expect(withEveryone(real)).toEqual(real);
  const without = (codes) => codes.filter((code) => code !== 'VER');
  const all = withEveryone({ ...real, grid: without(real.grid), modelOrder: without(real.modelOrder) });
  expect(all.grid).toEqual([...without(real.grid), 'VER']);
  const { rows, names, official, laps } = raceFacts(all, seasons);
  expect(rows.VER).toMatchObject({ name: 'Max Verstappen', place: 22, time: null, finish: '6' });
  for (const { order } of [official, ...laps]) expect(order.every((code) => rows[code] && names[code])).toBe(true);
});

describe('boldest', () => {
  test('moves near the front count for more than the same number of places at the back', () => {
    const grid = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    expect(boldest(grid, ['D', 'A', 'B', 'C', 'H', 'E', 'F', 'G'])).toEqual([{ code: 'D', from: 4, to: 1 }, { code: 'A', from: 1, to: 2 }, { code: 'H', from: 8, to: 5 }]);
    expect(boldest(grid, grid)).toEqual([]);
  });

  test('the model moves someone in every race', () => {
    for (const r of everyRace) expect(boldest(r.grid, r.modelOrder)).toHaveLength(3);
  });
});

test('startOf finds the race in its own season’s calendar', () => {
  const calendar = readData('calendar.json');
  expect(new Date(startOf(calendar, { season: calendar.season, round: 1 })).toISOString()).toBe(calendar.events[0].sessions.at(-1).start.replace('+00:00', '.000Z'));
  expect(startOf(calendar, { season: calendar.season - 1, round: 1 })).toBeNull();
  expect(startOf(null, { season: 2027, round: 1 })).toBeNull();
});
