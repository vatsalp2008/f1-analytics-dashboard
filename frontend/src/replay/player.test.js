import { RacePlayer } from './player';

const model = { end: 5001, leaderLapAt: (t) => 1 + Math.floor(t / 90), cautionAt: (t) => (t >= 100 && t < 200 ? 'SC' : null) };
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
});
