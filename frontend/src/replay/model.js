/**
 * A race replay as data: where every car is, and how the race stands, at any second.
 * No drawing here. The files are written by scripts/export_replay.py; utils/replay.py
 * and utils/positions.py explain them.
 *
 * Times are seconds from lights out. Places are metres: x east, y north, z up.
 */
import { unpackSteps } from './decode';

const LEVEL = 30; // metres: the order can take a moment to catch up with a pass
const PARKED = 120; // seconds a retired car stays where it stopped
export const GARAGE = 120; // seconds in the pits, outside a red flag, that mean repairs

/** Last index i with list[i] <= value (the list only rises), or -1. */
export function lastAtOrBefore(list, value, from = 0, to = list.length) {
  let lo = from;
  let hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

// A smooth curve through b and c, `u` of the way from one to the other, and how steep it is there.
const curve = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
const steepness = (a, b, c, d, u) => 0.5 * (c - a + 2 * (2 * a - 5 * b + 4 * c - d) * u + 3 * (3 * b - a - 3 * c + d) * u * u);

/** A line of evenly spaced points: the track (a loop) or the pit lane (not one). */
class Road {
  constructor({ x, y, z }, loop) {
    Object.assign(this, { x, y, z, loop, n: x.length });
  }

  /** The place `part` (0 to 1) of the way along, and the direction of travel, written into `out`. */
  at(part, out) {
    const { x, y, z, n, loop } = this;
    const f = loop ? part * n : Math.min(Math.max(part, 0), 1) * (n - 1);
    const i = Math.floor(f);
    const u = f - i;
    const k = (j) => (loop ? (j + n) % n : Math.min(Math.max(j, 0), n - 1));
    const [a, b, c, d] = [k(i - 1), k(i), k(i + 1), k(i + 2)];
    out.x = curve(x[a], x[b], x[c], x[d], u);
    out.y = curve(y[a], y[b], y[c], y[d], u);
    out.z = curve(z[a], z[b], z[c], z[d], u);
    const dx = steepness(x[a], x[b], x[c], x[d], u);
    const dy = steepness(y[a], y[b], y[c], y[d], u);
    const length = Math.hypot(dx, dy) || 1;
    out.dx = dx / length;
    out.dy = dy / length;
    return out;
  }
}

/**
 * Each car's pit stops: [{enters, leaves, lap, stopped, tyre}], with `stopped` in seconds and the
 * tyre it left on (null where that isn't known, or nothing changed). Visits during a red flag
 * aren't stops, and nor is driving through: behind some safety cars the whole field did (2025 Canada).
 */
function pitStops({ cars, pits, tyres, cautions }) {
  const stops = cars.map(() => []);
  for (const [enters, leaves, car, lap, stopped] of pits) {
    const sets = tyres[cars[car].code] ?? [];
    const next = sets.findIndex(([, first], i) => i > 0 && first === lap + 1);
    const [before, after] = [sets[next - 1], sets[next]];
    const same = next > 0 && before[0] === after[0] && after[2] === before[2] + after[1] - before[1];
    const red = cautions.some(([from, to, kind]) => kind === 'RED' && enters > from - 60 && enters < to);
    if (red || (stopped === null && (same || next < 0) && leaves - enters < GARAGE)) continue;
    stops[car].push({ enters, leaves, lap, stopped, tyre: next > 0 && !same && after[0] !== '?' ? after[0] : null });
  }
  return stops;
}

export class ReplayModel {
  constructor(story, steps) {
    this.story = story;
    this.steps = steps;
    this.cars = story.cars;
    this.index = Object.fromEntries(story.cars.map((c, i) => [c.code, i]));
    this.start = -story.leadIn;
    this.end = story.end;
    this.laps = story.cars.map((c) => story.laps[c.code] ?? []);
    this.totalLaps = Math.max(...this.laps.map((l) => l.length)) - 1;
    this.track = story.track;
    this.road = new Road(story.track, true);
    this.pitRoad = new Road(story.track.pitLane, false);
    this.pitLaps = story.cars.map((c) => new Set(c.pitLaps));
    this.stops = pitStops(story);
    // When each car took the flag, for those that did
    this.finished = story.cars.map((c, i) => (/^\d+$/.test(c.finish) && c.out === null ? { time: this.laps[i].at(-1), laps: this.laps[i].length - 1 } : null));
    this.standing = { t: Infinity, next: 0, place: null };
  }

  static async load(story, buffer) {
    return new ReplayModel(story, await unpackSteps(buffer, story.cars.length, story.samples));
  }

  /** Some races lost their position feed, so their cars are placed from lap times for much of the way. */
  get estimated() {
    const { timing = 0, points = 0 } = this.story.filled ?? {};
    return timing + points > 0.2;
  }

  /** The stored samples around a moment: index, how far to the next, and the four values to draw a curve through. */
  around(car, t) {
    const { hz, samples } = this.story;
    const until = Math.min(t, this.cars[car].out ?? Infinity); // a retired car may be craned away: leave it where it stopped
    const f = Math.min(Math.max((until - this.start) * hz, 0), samples - 1.001);
    const i = Math.floor(f);
    const at = (j) => this.steps[car * samples + Math.min(Math.max(j, 0), samples - 1)];
    return [at(i - 1), at(i), at(i + 1), at(i + 2), f - i];
  }

  /** How many laps a car has driven, from where it started. */
  driven(car, t) {
    return curve(...this.around(car, t)) / this.story.perLap;
  }

  /** Metres a second. */
  speedAt(car, t) {
    return (Math.max(0, steepness(...this.around(car, t))) * this.story.hz * this.track.length) / this.story.perLap;
  }

  /** Where a car is: {x, y, z, dx, dy (heading), pits (in the pit lane), driven}, written into `out`. */
  place(car, t, out = {}) {
    const laps = this.driven(car, t);
    const { start, end } = this.track.pitLane;
    const lap = Math.round(laps - (start + end) / 2);
    const part = (laps - lap - start) / (end - start);
    out.driven = laps;
    out.pits = part >= 0 && part <= 1 && this.pitLaps[car].has(lap);
    return out.pits ? this.pitRoad.at(part, out) : this.road.at(laps - Math.floor(laps), out);
  }

  /** When a car had driven this many laps, or null if it never did, or started further on. */
  timeAt(car, laps) {
    const { samples, perLap, hz } = this.story;
    const from = car * samples;
    const wanted = laps * perLap;
    const i = lastAtOrBefore(this.steps, wanted, from, from + samples);
    if (i < from) return null;
    if (i === from + samples - 1) return this.steps[i] === wanted ? this.end : null;
    return this.start + (i - from + (wanted - this.steps[i]) / (this.steps[i + 1] - this.steps[i])) / hz;
  }

  /** Still in the race. */
  running(car, t) {
    const { out } = this.cars[car];
    return out === null || t < out;
  }

  /** To be drawn: cars still running, and for a while the ones that have just stopped. */
  seen(car, t) {
    const { out } = this.cars[car];
    return out === null || (out > 0 && t < out + PARKED);
  }

  /** Running order: car indexes, first to last, with retired cars at the back. */
  orderAt(t) {
    const { grid, moves } = this.story;
    const s = this.standing;
    if (t < s.t || !s.place) {
      s.place = this.cars.map(() => 99);
      grid.forEach((car, i) => { s.place[car] = i + 1; });
      s.next = 0;
    }
    for (; s.next < moves.length && moves[s.next][0] <= t; s.next += 1) s.place[moves[s.next][1]] = moves[s.next][2];
    s.t = t;
    const out = this.cars.map((_, i) => !this.running(i, t));
    return this.cars.map((_, i) => i).sort((a, b) => out[a] - out[b] || s.place[a] - s.place[b]);
  }

  /** The lap a car is on, counting from 1. */
  lapAt(car, t) {
    const starts = this.laps[car];
    return Math.min(Math.max(lastAtOrBefore(starts, t) + 1, 1), Math.max(starts.length - 1, 1));
  }

  leaderLapAt(t) {
    return Math.max(...this.laps.map((_, i) => this.lapAt(i, t)));
  }

  /** When the first car began a lap, counting from 1. */
  lapStart(lap) {
    return Math.min(...this.laps.map((starts) => (starts.length > lap ? starts[lap - 1] : Infinity)));
  }

  /** The laps a car has finished so far: {last, best}, each {lap, time}, or null before the first. */
  lapTimesAt(car, t) {
    const starts = this.laps[car];
    let [last, best] = [null, null];
    for (let lap = 1; lap < starts.length && starts[lap] <= t; lap += 1) {
      const time = starts[lap] - starts[lap - 1];
      if (time <= 0) continue; // never finished
      last = { lap, time };
      if (!best || time < best.time) best = last;
    }
    return last && { last, best };
  }

  /**
   * How far a car is behind the leader: {seconds} since the leader was where it is now,
   * or {laps} once it's a lap down. Null for the leader, while the race is stopped, and
   * at the start, until the car has come as far as the leader's place on the grid (or
   * the leader has passed it, if it starts from the pit lane).
   */
  gapAt(car, leader, t) {
    if (car === leader || t <= 0 || this.cautionAt(t) === 'RED') return null;
    const [mine, first] = [this.finished[car], this.finished[leader]];
    if (mine && first && t >= mine.time && t >= first.time) {
      return mine.laps < first.laps ? { laps: first.laps - mine.laps } : { seconds: Math.max(0, mine.time - first.time) };
    }
    const here = this.driven(car, t);
    const ahead = this.driven(leader, t) - here;
    if (ahead >= 1) return { laps: Math.floor(ahead) };
    if (ahead <= 0) return ahead * this.track.length > -LEVEL ? { seconds: 0 } : null;
    const passed = this.timeAt(leader, here);
    if (passed === null) return null;
    if (this.speedAt(car, t) < 15 && this.speedAt(leader, t) < 15) return { seconds: ahead * this.story.fastest[2] }; // both waiting to start again
    return { seconds: t - passed };
  }

  /** {compound, age} of the tyres a car is on, or null. */
  tyreAt(car, t) {
    const lap = this.lapAt(car, t);
    const set = (this.story.tyres[this.cars[car].code] ?? []).findLast(([, first], i) => i === 0 || first <= lap);
    return set ? { compound: set[0], age: Math.max(0, lap - set[1]) + set[2] } : null;
  }

  /** In the pit lane, by the timing. */
  pittingAt(car, t) {
    return this.story.pits.some(([enters, leaves, who]) => who === car && t >= enters && t < leaves);
  }

  /** "SC", "VSC", "RED" or null. */
  cautionAt(t) {
    return this.story.cautions.find(([from, to]) => t >= from && t < to)?.[2] ?? null;
  }
}
