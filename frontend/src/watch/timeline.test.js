import { along, foremost, lapMarks, pins } from './timeline';

const player = { start: -5, end: 5195, model: { totalLaps: 52, lapStart: (lap) => (lap - 1) * 100 } };

test('places along the race run from the grid to the flag, and no further', () => {
  expect([-99, -5, 1295, 2595, 5195, 9999].map((t) => along(player, t))).toEqual([0, 0, 0.25, 0.5, 1, 1]);
});

test('as many lap numbers as there is room for', () => {
  const laps = (width, totalLaps = 52) => lapMarks({ ...player, model: { ...player.model, totalLaps } }, width).map((m) => m.lap);
  expect(laps(1200)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  expect(laps(330)).toEqual([10, 20, 30, 40, 50]);
  expect(laps(330, 78)).toEqual([20, 40, 60]);
  expect(lapMarks(player, 1200)[1].at).toBeCloseTo((900 + 5) / 5200);
});

test('moments that would land on each other share a pin, which shows the most important', () => {
  const moments = [{ t: 100, kind: 'pit' }, { t: 110, kind: 'passed' }, { t: 900, kind: 'passed' }, { t: 905, kind: 'pass' }, { t: 912, kind: 'fastest' }, { t: 5190, kind: 'finish' }];
  const shared = (width) => pins(player, moments, width).map((p) => p.moments.length);
  expect(shared(1000)).toEqual([2, 3, 1]);
  expect(shared(20000)).toEqual([1, 1, 1, 1, 1, 1]);
  expect(pins(player, moments, 1000).map((p) => foremost(p.moments).kind)).toEqual(['pit', 'pass', 'finish']);
  expect(pins(player, [], 1000)).toEqual([]);
});
