/**
 * What happened in a race, as moments to jump to: one list for the whole race and
 * one for each driver. Only facts here; words.js turns them into sentences.
 */
import { GARAGE } from './model';

const FIGHT = 45; // seconds: two cars passing each other again within this is one fight
const RUN = 30; // seconds between places all won or all lost that make them one climb or fall
const HELD = 5; // seconds a car must lead to have taken the lead
const NEAR = 4; // seconds between a pass and the running order showing it, at most
const TO_GO = 20; // seconds of racing left for a restart to count as one

/** A car's place at a moment, as the running order shows it. */
const placeAt = (model, car, t) => model.orderAt(t).indexOf(car) + 1;

const samePair = (a, b) => (a.car === b.car && a.other === b.other) || (a.car === b.other && a.other === b.car);

/** Two cars passing each other again and again become one fight, at the first pass and for the best place at stake. */
function joinFights(moments) {
  const out = [];
  for (const m of moments) {
    const passing = ['pass', 'passed'].includes(m.kind);
    const fight = passing && out.findLast((o) => m.t - o.until < FIGHT && ['pass', 'passed', 'fight'].includes(o.kind) && samePair(o, m));
    if (fight) Object.assign(fight, { kind: 'fight', until: m.t, pos: Math.min(fight.pos, m.pos) });
    else out.push({ ...m, until: m.t });
  }
  return out.map(({ until: _until, ...m }) => m);
}

/** Three or more places won or lost one after another become one climb or fall: {from, pos}. */
function joinRuns(model, moments) {
  const runs = [];
  for (const m of moments) {
    const run = runs.at(-1);
    if (run && m.kind === run[0].kind && m.kind !== 'fight' && m.t - run.at(-1).t < RUN) run.push(m);
    else runs.push([m]);
  }
  return runs.flatMap((run) => {
    const [{ t, kind, car }] = run;
    const [from, pos] = [placeAt(model, car, t - 0.5), run.at(-1).pos];
    return Math.abs(pos - from) < 3 || run.length < 2 ? run : { t, kind: kind === 'pass' ? 'climb' : 'fall', car, from, pos };
  });
}

/** Who took the lead from whom, and how: by passing, or because the leader pitted or stopped. */
function leadChanges(model) {
  const { passes, pits, grid, moves, flag } = model.story;
  const reigns = [{ t: 0, car: grid[0] }]; // who led, from when
  for (const [t, , place] of moves) {
    if (place !== 1 || t > flag) continue;
    const [car] = model.orderAt(t);
    if (t - reigns.at(-1).t < HELD && reigns.length > 1) reigns.pop();
    if (car !== reigns.at(-1).car) reigns.push({ t, car });
  }
  return reigns.slice(1).map(({ t, car }, i) => {
    const other = reigns[i].car;
    const pass = passes.find(([at, a, b]) => a === car && b === other && Math.abs(at - t) < NEAR);
    const pitted = pits.some(([enters, leaves, who]) => who === other && t > enters - 8 && t < leaves + 8);
    const { out } = model.cars[other];
    const kind = pass ? 'pass' : pitted ? 'handed' : out !== null && out < t + 40 ? 'inherited' : 'lead';
    return { t: pass ? pass[0] : t, kind, car, other, pos: 1 };
  });
}

/** In order of time, each with the lap it happened on, which `lapAt` counts. */
const inOrder = (list, lapAt) => list.sort((a, b) => a.t - b.t).map((m) => ({ ...m, lap: lapAt(Math.max(0, m.t)) }));

/** [{t, kind, lap, car, other, pos, time}] for the race as a whole. */
export function raceStory(model) {
  const { cautions, green, flag, fastest } = model.story;
  const list = [{ t: 0, kind: 'start', rolling: green > 0 }, ...joinFights(leadChanges(model))];
  cautions.forEach(([from, to, kind], i) => {
    if (from > 0) list.push({ t: from, kind });
    if (to < flag - TO_GO && !(cautions[i + 1]?.[0] < to + 2)) list.push({ t: to, kind: 'green' });
  });
  model.cars.forEach((c, car) => { if (c.out > 0) list.push({ t: c.out, kind: 'out', car }); });
  const [quickest, lap, time] = fastest;
  if (model.laps[quickest][lap - 1] !== undefined) list.push({ t: model.laps[quickest][lap - 1], kind: 'fastest', car: quickest, time });
  const winner = model.cars.findIndex((c) => c.finish === '1');
  list.push({ t: model.finished[winner].time, kind: 'win', car: winner });
  return inOrder(list, (t) => model.leaderLapAt(t));
}

/** The same for one car: its start (from no place if that was the pit lane), passes either way, pit stops and how it ended. */
export function driverStory(model, car) {
  const { passes, grid, fastest, flag } = model.story;
  const { out, pitStart } = model.cars[car];
  if (out === 0) return [{ t: 0, kind: 'absent', car, lap: 1 }]; // it never left the pits
  const firstLap = model.laps[car][1];
  const list = [{ t: 0, kind: 'grid', car, pos: pitStart ? null : grid.indexOf(car) + 1, after: firstLap && (out === null || out > firstLap) ? placeAt(model, car, firstLap + 2) : null }];
  list.push(...joinRuns(model, joinFights(passes.filter(([, a, b]) => a === car || b === car).map(([t, a, b]) => (
    { t, kind: a === car ? 'pass' : 'passed', car, other: a === car ? b : a, pos: placeAt(model, car, t + 0.05) }
  )))));
  for (const { enters, leaves, tyre, stopped } of model.stops[car]) {
    if (enters > flag || (out !== null && enters > out)) continue;
    const minutes = Math.round((leaves - enters) / 60);
    list.push({ t: enters, car, ...(leaves - enters > GARAGE ? { kind: 'garage', minutes } : { kind: 'pit', tyre, stopped }) });
  }
  const [quickest, lap, time] = fastest;
  if (quickest === car) list.push({ t: model.laps[car][lap - 1], kind: 'fastest', car, time });
  const home = model.laps[car].at(-1);
  const { finish } = model.cars[car]; // the official one: a penalty can have changed the order since
  if (out !== null) list.push({ t: out, kind: 'out', car });
  else if (home > flag - 1) list.push({ t: home, kind: 'finish', car, pos: placeAt(model, car, model.end), official: Number(finish) || finish });
  return inOrder(list, (t) => model.lapAt(car, t));
}

/** The second to start from to see a moment coming. */
export function leadUp({ t, kind }) {
  if (t <= 0) return -5; // the grid, and the lights
  return t - ({ fastest: 1, green: 4, finish: 14, win: 14, out: 12 }[kind] ?? 7);
}
