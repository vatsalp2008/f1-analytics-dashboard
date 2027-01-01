/**
 * The podiums the visitor has called, kept on their device, and how they did against the model:
 * {"2026/23": {pick: ["VER", null, "HAD"], step: 0}}, first to third, null for a step nobody stands on yet.
 * `step` is how far they've come: 0 choosing, 1 locked in and shown the model's call, 2 the race, 3 the score.
 */
import { teamByData } from '../teams';
import { podiumScore } from '../utils/podium-score';
import { raceDrivers } from '../utils/race-format';
import { stored } from '../utils/stored';

export const CALLS_KEY = 'podium-calls';
export const NO_CALL = { pick: [null, null, null], step: 0 };
export const SCORED = 3;

const sound = ({ pick, step } = {}) => Array.isArray(pick) && pick.length === 3 && pick.every((c) => c === null || /^[A-Z]{3}$/.test(c))
  && [0, 1, 2, 3].includes(step) && (step === 0 || pick.every(Boolean));

export function parseCalls(raw) {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(raw) ?? {}).filter(([id, call]) => /^\d{4}\/\d+$/.test(id) && sound(call ?? undefined)));
  } catch {
    return {};
  }
}

const calls = stored(CALLS_KEY, parseCalls);
export const useCalls = calls.use;
export const callId = (season, round) => `${season}/${round}`;
export const saveCall = (id, call) => calls.write({ ...calls.read(), [id]: call });
export const isLocked = (call) => Boolean(call?.step);
/** Where to go on with a call: at the score, or else no further than the model's, because a race starts from the lights. */
export const resumeAt = (call) => (call?.step === SCORED ? SCORED : Math.min(call?.step ?? 0, 1));

/** A podium with `code` on step `at` (0 is the top). Someone who was up there already swaps with whoever stood on it. */
export function putOn(pick, code, at) {
  const from = pick.indexOf(code);
  return pick.map((c, i) => (i === at ? code : i === from ? pick[at] : c));
}
export const takeOff = (pick, code) => pick.map((c) => (c === code ? null : c));

/** What a fan calls: their driver, a team-mate, and the quickest of the rest. Null if neither is in the race. */
export function heartCall(race, team, driver) {
  const side = raceDrivers(race).filter((d) => team && teamByData(d.team) === team).map((d) => d.code);
  const mine = [...new Set([driver, ...side])].filter((code) => race.grid.includes(code)).slice(0, 2);
  return mine.length ? [...new Set([...mine, ...race.grid])].slice(0, 3) : null;
}

/** The first three of a round by 'finish', by 'predicted' (the model) or by 'quali', from the season's file. */
export function firstThree(season, round, by) {
  return Object.entries(season.drivers)
    .map(([code, d]) => [code, Number(d.rounds.find((r) => r.round === round)?.[by]) || Infinity])
    .filter(([, place]) => place <= 3).sort(([, a], [, b]) => a - b).map(([code]) => code);
}

/** What a podium scored in a finished round, beside the model's and simply copying qualifying: {you, model, quali}. */
export function pointsFor(season, round, pick = []) {
  const real = firstThree(season, round, 'finish');
  return { you: podiumScore(pick, real), model: podiumScore(firstThree(season, round, 'predicted'), real), quali: podiumScore(firstThree(season, round, 'quali'), real) };
}

/**
 * All the visitor's calls added up: {races, you, model, quali}, and the races that have
 * been run since they locked in a call but whose score they haven't seen: `waiting`.
 */
export function tally(all, seasons) {
  const sum = { races: 0, you: 0, model: 0, quali: 0, waiting: [] };
  for (const season of seasons) {
    for (const race of season.races) {
      const call = all[callId(season.season, race.round)];
      if (!isLocked(call) || race.status !== 'completed') continue;
      if (call.step < SCORED) {
        sum.waiting.push({ season: season.season, round: race.round, short: race.short });
        continue;
      }
      const points = pointsFor(season, race.round, call.pick);
      sum.races += 1;
      for (const who of ['you', 'model', 'quali']) sum[who] += points[who];
    }
  }
  return sum;
}

/** Every race that can be called: those that have been run, and the next once the model has made its call. */
export const callable = (season) => season.races.filter((r) => r.status !== 'scheduled');

/** The next race to call after this one: later the same season, then from its start, then any other season. Null once they've all been called. */
export function nextToCall(seasons, all, year, round) {
  const open = (season, keep) => callable(season).filter((r) => keep(r) && !isLocked(all[callId(season.season, r.round)])).map((r) => ({ season: season.season, round: r.round, short: r.short }));
  const mine = seasons.filter((s) => s.season === year);
  const others = seasons.filter((s) => s.season !== year);
  return [...mine.flatMap((s) => [...open(s, (r) => r.round > round), ...open(s, (r) => r.round < round)]), ...others.flatMap((s) => open(s, () => true))][0] ?? null;
}
