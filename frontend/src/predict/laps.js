/** Who was where on every lap, and how ten seconds run through a whole race. No drawing here. */
import { isClassified } from '../utils/race-format';

/** Drivers who qualified but never took part, and aren't in the result at all. */
const withdrawn = ({ grid, result }) => grid.filter((code) => !result.some((r) => r.code === code));

/** The grid they really started from: {order: [codes], out: Set}, with those who never did at the back. */
export function startOrder(race) {
  const absent = [...race.result.filter((r) => r.finish === 'DNS').map((r) => r.code), ...withdrawn(race)];
  const start = [...race.result].sort((a, b) => (a.grid ?? 99) - (b.grid ?? 99)).map((r) => r.code);
  return { order: [...start.filter((code) => !absent.includes(code)), ...absent], out: new Set(absent) };
}

/**
 * The order at the end of every lap, in the same form: lap 0 is the grid. Those who have stopped are at the back,
 * the first to stop last of all. Null if the laps aren't known, as in the first hours after a race.
 */
export function lapOrders(race) {
  const { result, laps } = race;
  if (!laps?.total) return null;
  const grid = startOrder(race);
  const absent = [...grid.out];
  const start = grid.order.filter((code) => !grid.out.has(code));
  const finished = new Set(result.filter((r) => isClassified(r.finish)).map((r) => r.code));
  const on = (code, lap) => laps.positions[code]?.[lap - 1] ?? null;
  const last = Object.fromEntries(start.map((code) => [code, (laps.positions[code]?.findLastIndex(Boolean) ?? -1) + 1])); // laps driven
  const orders = [grid];
  for (let lap = 1; lap <= laps.total; lap += 1) {
    const running = start.filter((code) => on(code, lap)).sort((a, b) => on(a, lap) - on(b, lap));
    // A lapped car's race is over before the winner's last lap is: it has no place on that lap, but it hasn't stopped
    const rest = start.filter((code) => !on(code, lap)).sort((a, b) => last[b] - last[a] || on(a, last[a]) - on(b, last[b]));
    orders.push({ order: [...running, ...rest, ...absent], out: new Set([...rest.filter((code) => !finished.has(code)), ...absent]) });
  }
  return orders;
}

/** The result as the stewards left it, in the same form. Someone without a position, such as a non-starter, comes last. */
export function officialOrder(race) {
  const { result } = race;
  const absent = withdrawn(race);
  return {
    order: [...[...result].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map((r) => r.code), ...absent],
    out: new Set([...result.filter((r) => !isClassified(r.finish)).map((r) => r.code), ...absent]),
  };
}

/** Who was on the podium at the flag but not in the result, and why: [{code, disqualified}]. */
export function lostPodium({ result }, atFlag, official) {
  return atFlag.slice(0, 3).filter((code) => !official.slice(0, 3).includes(code))
    .map((code) => ({ code, disqualified: result.find((r) => r.code === code)?.finish === 'DSQ' }));
}

const LIGHT = 0.42; // seconds between the red lights
const HOLD = 0.7; // with all five on
const FLAG = 1.1; // at the line, before the result
const length = (laps) => Math.min(12, Math.max(8, laps * 0.17));

/** When a race of so many laps, run like this, is over: seconds. */
export const raceLength = (laps) => LIGHT * 5 + HOLD + length(laps) + FLAG;

/**
 * Where such a race is after `s` seconds: {phase: 'lights' | 'laps' | 'flag', lit, lap}.
 * It starts and ends slowly, where most is going on.
 */
export function raceAfter(s, laps) {
  const green = LIGHT * 5 + HOLD;
  if (s < green) return { phase: 'lights', lit: Math.min(5, Math.floor(s / LIGHT) + 1), lap: 0 };
  const done = Math.min(1, (s - green) / length(laps));
  return { phase: s >= raceLength(laps) ? 'flag' : 'laps', lit: 0, lap: Math.floor(((1 - Math.cos(Math.PI * done)) / 2) * laps + 1e-9) };
}
