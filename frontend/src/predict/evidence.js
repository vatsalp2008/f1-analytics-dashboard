/** What anyone could know before the start: qualifying, where penalties moved people, and the last few results. */
import { raceDrivers } from '../utils/race-format';

const RECENT = 3;

/** {code: place} by a number where less is quicker, leaving out those without one. */
function placesBy(quali, value) {
  const timed = Object.keys(quali).filter((code) => value(quali[code])).sort((a, b) => value(quali[a]) - value(quali[b]));
  return Object.fromEntries(timed.map((code, i) => [code, i + 1]));
}

/**
 * Where a driver really starts, if a penalty puts them further back than they qualified:
 * a place, 'pit' for the pit lane, or null. Places past the last car also mean the pit lane.
 */
function movedTo(race, code, place) {
  const row = race.result.find((r) => r.code === code);
  if (!row) return null;
  if (row.grid === null || row.grid > race.result.length) return 'pit';
  return row.grid > place ? row.grid : null;
}

/** Someone's last results before a race, oldest first, from the season before too if there haven't been enough since. */
export const resultsBefore = (seasons, code, { season, round }) => seasons
  .filter((s) => s.season <= season).sort((a, b) => a.season - b.season)
  .flatMap((s) => (s.drivers[code]?.rounds ?? []).filter((r) => s.season < season || r.round < round))
  .slice(-RECENT).map((r) => String(r.finish));

/**
 * One row a driver, in the order they qualified: {code, name, team, color, place, time, gap, sectors, speed, starts, recent}.
 * `time` is from the last part of qualifying they reached, `sectors` the place their best time in each would take.
 */
export function evidence(race, seasons) {
  const about = { ...seasons.find((s) => s.season === race.season)?.drivers, ...Object.fromEntries(raceDrivers(race).map((d) => [d.code, d])) }; // the season knows those who withdrew
  const quali = race.quali ?? {};
  const sectors = [0, 1, 2].map((i) => placesBy(quali, (q) => q.sectors?.[i]));
  return race.grid.map((code, i) => {
    const { name = code, team = '', color = '#8b8f98' } = about[code] ?? {};
    const q = quali[code];
    return {
      code, name, team, color, place: i + 1,
      time: q?.q?.findLast(Boolean) ?? null, gap: q?.gap ?? null, speed: q?.speed ?? null,
      sectors: sectors.map((places) => places[code] ?? null),
      starts: movedTo(race, code, i + 1), recent: resultsBefore(seasons, code, race),
    };
  });
}

/** The gap that fills the whole scale, in round half seconds: the biggest, unless a few drivers are far behind everyone else. */
export function gapScale(rows) {
  const gaps = rows.map((r) => r.gap).filter((g) => g !== null).sort((a, b) => a - b);
  const most = gaps.at(-1) ?? 1;
  const usual = gaps[Math.floor(gaps.length * 0.85)] ?? most;
  return Math.max(0.5, Math.ceil(Math.min(most, usual * 1.6) * 2) / 2);
}
