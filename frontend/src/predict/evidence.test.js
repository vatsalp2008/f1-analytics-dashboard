import { readData } from '../testing/data';
import { evidence, gapScale, resultsBefore } from './evidence';

const seasons = [2026, 2025].map((year) => readData(`${year}/season.json`));
const everyRace = seasons.flatMap(({ season, races }) => races.map(({ round }) => [season, round]));
const race = (season, round) => readData(`${season}/races/R${String(round).padStart(2, '0')}.json`);
const rowsOf = (season, round) => evidence(race(season, round), seasons);

test('a row says what a driver did in qualifying and in the three races before', () => {
  const [pole, second] = rowsOf(2026, 23);
  expect(pole).toMatchObject({ code: 'HAD', name: 'Isack Hadjar', team: 'Red Bull', place: 1, time: 83.956, gap: 0, speed: 312, starts: null });
  expect(pole.recent).toEqual(seasons[0].drivers.HAD.rounds.slice(-4, -1).map((r) => r.finish));
  expect(second).toMatchObject({ code: 'ANT', time: 84.073, gap: 0.117 });
});

test('it says nothing about the race itself', () => {
  for (const [year, round] of everyRace) {
    const real = race(year, round);
    // the same rows, whatever happened then and afterwards
    const other = { ...real, result: real.result.map((r) => ({ ...r, finish: 'X', order: 1, points: 99 })), laps: undefined, modelOrder: [] };
    const past = (season, r) => season < year || (season === year && r.round < round);
    const later = seasons.map((s) => ({ ...s, drivers: Object.fromEntries(Object.entries(s.drivers).map(([code, d]) => [code, { ...d, rounds: d.rounds.map((r) => (past(s.season, r) ? r : { ...r, finish: 'X' })) }])) }));
    expect(evidence(other, later)).toEqual(evidence(real, seasons));
  }
});

test('in every race there’s one row a driver, and each sector has one quickest', () => {
  const untimed = [];
  for (const [year, round] of everyRace) {
    const rows = rowsOf(year, round);
    expect(rows.map((r) => r.code)).toEqual(race(year, round).grid);
    expect(rows.every((r) => r.name !== r.code && r.team)).toBe(true);
    if (!rows.some((r) => r.speed)) untimed.push([year, round]);
    for (const i of [0, 1, 2]) expect(rows.filter((r) => r.sectors[i] === 1)).toHaveLength(rows.some((r) => r.speed) ? 1 : 0);
  }
  expect(untimed).toEqual([[2025, 17]]); // nothing but lap times was published for Baku
});

test('penalties: who starts further back than they qualified, and who from the pit lane', () => {
  const moved = (year, round) => Object.fromEntries(rowsOf(year, round).filter((r) => r.starts).map((r) => [r.code, r.starts]));
  expect(moved(2026, 10)).toEqual({ NOR: 13, HAD: 21, SAI: 19, ALO: 22 });
  expect(moved(2026, 6)).toEqual({ BOR: 'pit' });
  expect(moved(2026, 23)).toEqual({});
});

test('a race still to come has its drivers from the entry list, and no starting places yet', () => {
  const { result, ...rest } = race(2026, 23);
  const entrants = result.map(({ code, number, name, team, color }) => ({ code, number, name, team, color }));
  const rows = evidence({ ...rest, status: 'predicted', result: [], entrants }, seasons);
  expect(rows[0]).toMatchObject({ code: 'HAD', name: 'Isack Hadjar', starts: null });
});

test('resultsBefore goes back into the season before, and finds none for someone new', () => {
  const before = (code, season, round) => resultsBefore(seasons, code, { season, round });
  const last = seasons[1].drivers.LEC.rounds.slice(-3).map((r) => r.finish);
  expect(before('LEC', 2026, 1)).toEqual(last);
  expect(before('LEC', 2026, 3)).toEqual([last[2], '3', '4']);
  expect(before('LEC', 2025, 1)).toEqual([]);
  expect(before('ZZZ', 2026, 9)).toEqual([]);
});

test('gapScale leaves room for nearly everyone, and doesn’t let one slow lap flatten the rest', () => {
  for (const [year, round] of everyRace) {
    const rows = rowsOf(year, round).filter((r) => r.gap !== null);
    const scale = gapScale(rows);
    expect(scale).toBeLessThanOrEqual(10); // in the rain
    expect(rows.filter((r) => r.gap > scale).length).toBeLessThanOrEqual(3);
  }
  expect(gapScale([])).toBe(1);
});
