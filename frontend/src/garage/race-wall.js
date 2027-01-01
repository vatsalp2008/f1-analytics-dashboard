/** The wall of races: what your team did in each, and ways to choose between them. No drawing here. */
import { teamByData } from '../teams';

const CLOSE = 2; // seconds between the first two
const BUSY = 6; // how many races count as having the most passes

/** {round: [{code, finish}]}: the chosen driver first, whoever they drove for, then the rest of the team in the order they finished. */
export function resultsOf(season, team, driver) {
  const rounds = {};
  if (!team) return rounds;
  for (const [code, d] of Object.entries(season.drivers)) {
    for (const r of d.rounds) {
      if (code === driver || teamByData(r.team ?? d.team) === team) (rounds[r.round] ??= []).push({ code, finish: String(r.finish) });
    }
  }
  const rank = ({ code, finish }) => (code === driver ? 0 : Number(finish) || 99);
  for (const list of Object.values(rounds)) list.sort((a, b) => rank(a) - rank(b));
  return rounds;
}

export const onPodium = (finish) => Number(finish) <= 3; // false for DNF and the like

/**
 * Ways to narrow the wall down: [{id, label, keep(race), note(race)}], where a note says why the race is in.
 * Races are rows of data/replay/index.json. Ways that would leave nothing are left out.
 */
export function waysToChoose(races, results) {
  const busiest = new Set([...races].sort((a, b) => b.passes - a.passes).slice(0, BUSY));
  return [
    { id: 'podium', label: 'Your podiums', keep: (r) => Boolean(results[r.round]?.some(({ finish }) => onPodium(finish))) },
    { id: 'close', label: 'Close finishes', keep: (r) => r.margin < CLOSE, note: (r) => `Won by ${r.margin.toFixed(1)} s` },
    { id: 'passes', label: 'Most passes', keep: (r) => busiest.has(r), note: (r) => `${r.passes} passes` },
    { id: 'wet', label: 'Rain', keep: (r) => r.wet },
    { id: 'red', label: 'Red flags', keep: (r) => r.cautions.includes('RED') },
  ].filter(({ keep }) => races.some(keep));
}
