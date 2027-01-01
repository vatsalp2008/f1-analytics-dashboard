import { readData } from '../testing/data';
import { lapOrders, lostPodium, officialOrder, raceAfter, raceLength } from './laps';

const race = (season, round) => readData(`${season}/races/R${String(round).padStart(2, '0')}.json`);
const ALL = [2025, 2026].flatMap((year) => readData(`${year}/season.json`).races.map(({ round }) => [year, round]));

test('every lap of every race has each driver once, and only the stewards change the podium after the flag', () => {
  const changed = [];
  for (const [year, round] of ALL) {
    const data = race(year, round);
    const drivers = [...new Set([...data.grid, ...data.result.map((r) => r.code)])].sort();
    const finished = data.result.filter((r) => /^\d+$/.test(r.finish)).map((r) => r.code);
    const orders = lapOrders(data);
    const official = officialOrder(data);
    expect(orders).toHaveLength(data.laps.total + 1);
    for (const { order, out } of [...orders, official]) {
      expect([...order].sort()).toEqual(drivers);
      expect(order.slice(order.length - out.size).every((code) => out.has(code))).toBe(true); // nobody stopped is ahead of anyone running
    }
    expect(orders.every(({ out }) => finished.every((code) => !out.has(code)))).toBe(true); // being lapped isn't being out
    const lost = lostPodium(data, orders.at(-1).order, official.order);
    if (lost.length) changed.push([year, round, lost]);
  }
  expect(changed).toEqual([
    [2025, 22, [{ code: 'NOR', disqualified: true }]],
    [2026, 6, [{ code: 'GAS', disqualified: false }]],
  ]);
});

test('lap 0 is the grid after penalties, and those who stop go to the back in turn', () => {
  const orders = lapOrders(race(2026, 10));
  expect(orders[0].order.indexOf('NOR')).toBe(12); // qualified third
  const small = { grid: ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'], result: ['AAA', 'BBB', 'CCC', 'DDD'].map((code, i) => ({ code, grid: [2, 1, null, 3][i], order: i + 1, finish: ['1', 'DNF', '2', 'DNS'][i] })), laps: { total: 3, positions: { AAA: [1, 1, 1], BBB: [2, null, null], CCC: [3, 2, null] } } };
  expect(lapOrders(small).map((l) => l.order.join(' '))).toEqual(['BBB AAA CCC DDD EEE', 'AAA BBB CCC DDD EEE', 'AAA CCC BBB DDD EEE', 'AAA CCC BBB DDD EEE']);
  expect([...lapOrders(small)[0].out]).toEqual(['DDD', 'EEE']); // one didn't start, the other had withdrawn
  expect([...lapOrders(small)[3].out]).toEqual(['BBB', 'DDD', 'EEE']); // CCC was a lap down
  expect(officialOrder({ ...small, result: small.result.map((r) => ({ ...r, order: 5 - r.order })) }).order).toEqual(['DDD', 'CCC', 'BBB', 'AAA', 'EEE']);
});

test('someone without a finishing position comes last, and not first', () => {
  const data = race(2026, 1);
  const last = data.result.at(-1).code;
  const result = [{ ...data.result.at(-1), order: null }, ...data.result.slice(0, -1)];
  expect(officialOrder({ ...data, result }).order).toEqual(data.result.map((r) => r.code));
  expect(officialOrder({ ...data, result }).order.at(-1)).toBe(last);
});

test('ten seconds or so go through a whole race: lights, every lap in turn, the flag', () => {
  for (const laps of [44, 58, 78]) {
    const end = raceLength(laps);
    expect(end).toBeGreaterThan(10);
    expect(end).toBeLessThan(16.5);
    const seen = Array.from({ length: Math.ceil(end * 120) + 1 }, (_, i) => raceAfter(i / 120, laps));
    expect(seen[0]).toEqual({ phase: 'lights', lit: 1, lap: 0 });
    expect([...new Set(seen.map((s) => s.phase))]).toEqual(['lights', 'laps', 'flag']);
    expect([...new Set(seen.map((s) => s.lit))]).toEqual([1, 2, 3, 4, 5, 0]);
    expect([...new Set(seen.map((s) => s.lap))]).toEqual(Array.from({ length: laps + 1 }, (_, i) => i)); // none is skipped
    expect(raceAfter(999, laps)).toEqual({ phase: 'flag', lit: 0, lap: laps });
  }
});
