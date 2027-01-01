/** Everything the page tells about one race, worked out once. No drawing here. */
import { lastName, ordinal } from '../utils/format';
import { evidence, gapScale } from './evidence';
import { lapOrders, officialOrder, startOrder } from './laps';

/** The race with everyone on its qualifying list: someone who set no time can be missing there, but race all the same. They go to the back. */
export const withEveryone = (race) => ({ ...race, grid: [...new Set([...race.grid, ...race.modelOrder, ...race.result.map((r) => r.code)])] });

/**
 * {rows, names, colors, clocked, timed, scale, laps, official}: a row a driver by code, as evidence() has it, with where
 * they really started and how they finished; whether there are qualifying times, and sectors; and who was where on every
 * lap and in the end. `official` is null for a race that hasn't been run, and `laps` also until its laps are known.
 */
export function raceFacts(race, seasons) {
  const list = evidence(race, seasons);
  const run = race.status === 'completed';
  const grid = run ? startOrder(race).order : race.grid;
  const rows = {};
  for (const row of list) {
    const finish = race.result.find((r) => r.code === row.code)?.finish ?? 'DNS';
    const from = grid.indexOf(row.code) + 1;
    rows[row.code] = { ...row, from, finish, started: finish === 'DNS' ? '–' : row.starts === 'pit' ? 'Pit lane' : ordinal(from) };
  }
  const by = (tell) => Object.fromEntries(list.map((row) => [row.code, tell(row)]));
  return {
    rows, names: by((r) => lastName(r.name)), colors: by((r) => r.color),
    clocked: list.some((r) => r.time), timed: list.some((r) => r.speed), scale: gapScale(list),
    laps: run ? lapOrders(race) : null, official: run ? officialOrder(race) : null,
  };
}

/**
 * Where the model departs most from the qualifying order: [{code, from, to}].
 * By how many times the place changes, because first to fourth says more than fifteenth to eighteenth.
 */
export function boldest(grid, model, most = 3) {
  return model.map((code, i) => ({ code, from: grid.indexOf(code) + 1, to: i + 1 }))
    .filter(({ from, to }) => from && from !== to)
    .sort((a, b) => Math.abs(Math.log(b.from / b.to)) - Math.abs(Math.log(a.from / a.to)))
    .slice(0, most);
}

/** When a race starts, in milliseconds, from the calendar. Null if that's about another season. */
export function startOf(calendar, { season, round }) {
  const event = calendar?.season === season ? calendar.events.find((e) => e.round === round) : null;
  const session = event?.sessions.find((s) => s.name === 'Race');
  return session ? Date.parse(session.start) : null;
}
