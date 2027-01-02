import { RacePlayer } from './player';

// 55 laps of 90 seconds, with a safety car early on
const model = {
  end: 5001, totalLaps: 55, lapStart: (lap) => (lap - 1) * 90,
  leaderLapAt: (t) => Math.min(55, 1 + Math.floor(t / 90)), cautionAt: (t) => (t >= 100 && t < 200 ? 'SC' : null),
};
const run = (player, seconds, from = 0) => { for (let k = 1; k <= seconds * 50; k += 1) player.tick(0.02, from + k * 20); };

describe('RacePlayer', () => {
  it('starts on the grid, and shows the start at close to real speed', () => {
    const player = new RacePlayer(model);
    expect(player.t).toBe(-5);
    run(player, 5);
    expect(player.t).toBeGreaterThan(0);
    expect(player.t).toBeLessThan(5);
    player.seek(300);
    run(player, 5);
    expect(player.t).toBeCloseTo(300 + 5 * 8, 3);
  });

  it('stops at the end, and starts again from the grid', () => {
    const player = new RacePlayer(model, { speed: 30 });
    player.seek(4990);
    run(player, 3);
    expect(player.t).toBe(5000);
    expect(player.getSnapshot()).toMatchObject({ playing: false, t: 5000 });
    player.play();
    expect(player.getSnapshot()).toMatchObject({ playing: true, t: -5 });
  });

  it('only moves while playing, and stays inside the race', () => {
    const player = new RacePlayer(model, { playing: false });
    run(player, 2);
    expect(player.t).toBe(-5);
    player.seek(99999);
    expect(player.t).toBe(5000);
    player.seek(-99);
    expect(player.t).toBe(-5);
  });

  it('follows a car at real speed, and speeds up again for the whole track', () => {
    const player = new RacePlayer(model);
    player.setMode('follow');
    expect(player.getSnapshot()).toMatchObject({ mode: 'follow', speed: 1 });
    player.setMode('track');
    expect(player.getSnapshot()).toMatchObject({ mode: 'track', speed: 8 });
    player.setSpeed(30);
    player.setMode('track');
    expect(player.getSnapshot().speed).toBe(30);
  });

  it('tells the page about five times a second, with the same snapshot in between', () => {
    const player = new RacePlayer(model);
    player.seek(120);
    const told = vi.fn();
    const stop = player.subscribe(told);
    run(player, 2, performance.now());
    expect(told.mock.calls.length).toBeGreaterThanOrEqual(8);
    expect(told.mock.calls.length).toBeLessThanOrEqual(11);
    expect(player.getSnapshot()).toBe(player.getSnapshot());
    expect(player.getSnapshot()).toMatchObject({ caution: 'SC', lap: 2 });
    stop();
    told.mockClear();
    player.pause();
    expect(told).not.toHaveBeenCalled();
  });

  it('opens where a link says: the second, and the car the camera is behind', () => {
    const shown = (options) => new RacePlayer(model, options).getSnapshot();
    expect(shown({ t: 400, follow: 3 })).toMatchObject({ t: 400, mode: 'follow', base: 'follow', target: 3, speed: 1 });
    expect(shown({ t: 99999, follow: true })).toMatchObject({ t: 5000, mode: 'follow', target: null }); // the visitor's own driver
    expect(shown({ t: 400 })).toMatchObject({ mode: 'track', speed: 8 });
  });

  it('goes back to the start of a lap, then to the one before, and on to the next', () => {
    const player = new RacePlayer(model, { t: 500 });
    const after = (by) => { player.skipLap(by); return player.t; };
    expect([-1, -1, 1, 1].map(after)).toEqual([450, 360, 450, 540]);
    player.seek(40);
    expect([-1, -1].map(after)).toEqual([0, -5]);
    player.seek(4900);
    expect(after(1)).toBe(5000);
    player.skip(-10);
    expect(player.t).toBe(4990);
  });

  it('goes one speed up or down, and no further than they go', () => {
    const player = new RacePlayer(model, { speed: 16 });
    const after = (by) => { player.changeSpeed(by); return player.speed; };
    expect([1, 1, -1, -1].map(after)).toEqual([30, 30, 16, 8]);
    player.setSpeed(1);
    expect(after(-1)).toBe(1);
  });

  it('can look around without losing the speed or the car, and follow another', () => {
    const player = new RacePlayer(model);
    player.follow(4);
    player.setMode('free');
    expect(player.getSnapshot()).toMatchObject({ mode: 'free', base: 'follow', target: 4, speed: 1 });
    player.follow(7);
    player.setSpeed(2);
    player.follow(9); // already following, so the speed stays
    expect(player.getSnapshot()).toMatchObject({ mode: 'follow', target: 9, speed: 2 });
    player.setMode('track');
    expect(player.getSnapshot()).toMatchObject({ base: 'track', speed: 8 });
  });

  it('keeps to the flat map or 3D once someone has chosen', () => {
    const player = new RacePlayer(model);
    expect(player.getSnapshot().flat).toBeNull(); // not decided yet
    player.setFlat(false);
    expect(player.insisted).toBe(true);
    expect(player.getSnapshot().flat).toBe(false);
  });
});
