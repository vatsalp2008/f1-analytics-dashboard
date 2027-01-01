import { readBytes, readData } from '../testing/data';
import { lastAtOrBefore, ReplayModel } from './model';

const load = (race) => ReplayModel.load(readData(`replay/${race}.json`), readBytes(`replay/${race}.bin.gz`));
const storyOnly = (race) => new ReplayModel(readData(`replay/${race}.json`), new Int32Array(0)); // everything but where the cars are

test('lastAtOrBefore finds the last value that isn’t later', () => {
  const list = [1, 3, 3, 7];
  expect([0, 1, 2, 3, 6, 7, 99].map((v) => lastAtOrBefore(list, v))).toEqual([-1, 0, 0, 2, 2, 3, 3]);
});

describe('a race with full positions (2026 British GP)', () => {
  let model;
  let race;
  beforeAll(async () => {
    model = await load('2026/R09');
    race = readData('2026/races/R09.json');
  });

  it('starts in grid order and ends in the official one, bar a later penalty', () => {
    const codes = (t) => model.orderAt(t).map((i) => model.cars[i].code);
    expect(codes(-5)).toEqual(model.story.grid.map((i) => model.cars[i].code));
    // The timing still had Sainz 12th at the end; a penalty made him 17th
    const home = race.result.filter((r) => /^\d+$/.test(r.finish) && r.code !== 'SAI').map((r) => r.code);
    expect(codes(model.end).filter((c) => c !== 'SAI').slice(0, home.length)).toEqual(home);
    expect(codes(model.end).indexOf('SAI')).toBe(11);
    expect(codes(-5)[0]).toBe(model.cars[model.story.grid[0]].code); // and back again after going forwards
  });

  it('knows when a car reached any point it passed', () => {
    for (const car of [0, 7, 15]) {
      for (const t of [40, 900, 2500, 4000]) {
        if (!model.running(car, t) || model.speedAt(car, t) < 5) continue;
        expect(Math.abs(model.timeAt(car, model.driven(car, t)) - t)).toBeLessThan(0.5);
      }
    }
    expect(model.timeAt(0, 500)).toBeNull();
  });

  it('puts every car somewhere sensible, pointing the way it is going', () => {
    const { x, y } = model.track;
    for (let t = -5; t < model.end; t += 97) {
      model.cars.forEach((_, i) => {
        const p = model.place(i, t);
        expect(Math.hypot(p.dx, p.dy)).toBeCloseTo(1, 5);
        expect(p.x).toBeGreaterThan(Math.min(...x) - 80);
        expect(p.x).toBeLessThan(Math.max(...x) + 80);
        expect(p.y).toBeGreaterThan(Math.min(...y) - 80);
        expect(p.y).toBeLessThan(Math.max(...y) + 80);
        expect(model.speedAt(i, t)).toBeLessThan(125);
      });
    }
  });

  it('puts cars in the pit lane when they stop, and only then', () => {
    const [enters, leaves, car] = model.story.pits.find((p) => p[1] - p[0] > 15 && p[1] - p[0] < 60);
    expect(model.place(car, (enters + leaves) / 2).pits).toBe(true);
    expect(model.place(car, enters - 20).pits).toBe(false);
    expect(model.place(car, leaves + 20).pits).toBe(false);
  });

  it('measures gaps to the leader', () => {
    const t = 1500;
    const order = model.orderAt(t);
    expect(model.gapAt(order[0], order[0], t)).toBeNull();
    const second = model.gapAt(order[1], order[0], t).seconds;
    expect(second).toBeGreaterThan(0);
    expect(second).toBeLessThan(60);
    // At the flag they are the gaps in the results: the race time between the first two home
    const [first, next] = [model.index[race.result[0].code], model.index[race.result[1].code]];
    expect(model.gapAt(next, first, model.end).seconds).toBeCloseTo(model.laps[next].at(-1) - model.laps[first].at(-1), 3);
  });

  it('gives no gap at the start until there is one to measure', () => {
    const gaps = (t) => {
      const [leader, ...rest] = model.orderAt(t);
      return rest.map((car) => model.gapAt(car, leader, t));
    };
    expect(gaps(1).filter(Boolean)).toEqual([]);
    const seconds = gaps(25).map((g) => g.seconds);
    expect(Math.min(...seconds)).toBeGreaterThan(0);
    expect(Math.max(...seconds)).toBeLessThan(15);
  });

  it('counts laps and tyre ages', () => {
    expect(model.totalLaps).toBe(race.laps.total);
    expect(model.leaderLapAt(0)).toBe(1);
    expect(model.leaderLapAt(model.end)).toBe(model.totalLaps);
    const [before, after] = [model.tyreAt(0, 100), model.tyreAt(0, 400)];
    expect(before.compound).toBeTruthy();
    if (before.compound === after.compound) expect(after.age).toBeGreaterThan(before.age);
  });

  it('takes a retired car out of the picture', () => {
    const car = model.cars.findIndex((c) => c.out !== null);
    if (car < 0) return;
    expect(model.running(car, model.cars[car].out - 1)).toBe(true);
    expect(model.running(car, model.cars[car].out + 1)).toBe(false);
    expect(model.orderAt(model.end).indexOf(car)).toBeGreaterThan(model.orderAt(model.end).findIndex((i) => model.running(i, model.end)));
  });

  it('says it was measured, not worked out', () => {
    expect(model.estimated).toBe(false);
    expect(storyOnly('2026/R06').estimated).toBe(true); // Monaco 2026 lost its feed
  });
});

describe('what the timing says about a car', () => {
  it('counts stops, not the whole field driving through the pits', () => {
    const canada = storyOnly('2025/R10'); // did so behind the safety car at the end
    expect(canada.story.pits).toHaveLength(82);
    expect(canada.stops.flat()).toHaveLength(33);
    const flagged = storyOnly('2026/R13'); // and here everyone waited in the pit lane for half an hour
    expect(flagged.story.pits).toHaveLength(30);
    expect(flagged.stops.flat()).toHaveLength(9);
  });

  it('knows each stop’s lap, length and new tyres, and repairs too', () => {
    const { stops, index } = storyOnly('2026/R01');
    const list = stops[index.STR].map(({ lap, stopped, tyre }) => [lap, stopped, tyre]);
    expect(list).toEqual([[11, 16.9, 'H'], [26, 16.4, 'S'], [34, null, 'S'], [39, 5.6, 'S']]);
    const [, , repairs] = stops[index.STR];
    expect(repairs.leaves - repairs.enters).toBeGreaterThan(17 * 60);
  });

  it('times laps as they are finished', () => {
    const model = storyOnly('2026/R09');
    const [car, lap, time] = model.story.fastest;
    const at = (n) => model.laps[car][n];
    expect(model.lapTimesAt(car, at(1) - 1)).toBeNull();
    expect(model.lapTimesAt(car, at(1) + 1).last.lap).toBe(1);
    expect(model.lapTimesAt(car, at(lap) - 1).best.lap).not.toBe(lap);
    const { last, best } = model.lapTimesAt(car, model.end);
    expect(last.lap).toBe(52);
    expect(best.lap).toBe(lap);
    expect(best.time).toBeCloseTo(time, 1);
  });

  it('says when the leader began each lap', () => {
    const model = storyOnly('2026/R09');
    const starts = Array.from({ length: model.totalLaps }, (_, i) => model.lapStart(i + 1));
    expect(starts[0]).toBeCloseTo(0, 0);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    starts.slice(1).forEach((t, i) => expect(model.leaderLapAt(t + 0.01)).toBe(i + 2));
  });

  it('knows who is in the pit lane', () => {
    const model = storyOnly('2026/R09');
    const car = model.index.LEC;
    const [{ enters, leaves }] = model.stops[car];
    expect([enters - 1, enters + 1, leaves - 1, leaves + 1].map((t) => model.pittingAt(car, t))).toEqual([false, true, true, false]);
  });

  it('leaves a stopped car in the picture for two minutes, and one that never started out of it', () => {
    const model = storyOnly('2026/R09');
    const car = model.index.HUL;
    const { out } = model.cars[car];
    expect([out - 1, out + 60, out + 121].map((t) => model.seen(car, t))).toEqual([true, true, false]);
    const melbourne = storyOnly('2026/R01');
    expect(melbourne.seen(melbourne.index.PIA, 1)).toBe(false);
  });
});

test('every best moment happens in its replay, to that driver', () => {
  const moments = Object.entries(readData('replay/moments.json')).flatMap(([code, list]) => list.map((m) => ({ code, ...m })));
  expect(moments.length).toBeGreaterThan(100);
  const models = {};
  for (const m of moments) {
    const race = `${m.season}/R${String(m.round).padStart(2, '0')}`;
    models[race] ??= storyOnly(race);
    const model = models[race];
    const car = model.index[m.code];
    const at = `${m.code} ${m.kind} ${race}`;
    expect(car, at).toBeDefined();
    expect(m.t, at).toBeGreaterThanOrEqual(0);
    expect(m.t, at).toBeLessThanOrEqual(model.end);
    if (m.kind === 'pass') {
      expect(model.orderAt(m.t + 0.01).indexOf(car) + 1, at).toBe(m.pos);
      expect(model.index[m.other], at).toBeDefined();
    }
    if (m.kind === 'win') expect(model.orderAt(model.end)[0], at).toBe(car);
  }
});
