import { useMemo } from 'react';
import { TEAMS } from '../teams';
import { loadSeason, loadSeasons, loadStandings, useLoaded } from '../utils/data-source';

/** {year, season, drivers, teams} for the season on show, from its season.json and standings.json. */
export function seasonFacts(year, season, standings) {
  const drivers = {};
  for (const [code, d] of Object.entries(season?.drivers ?? {})) drivers[code] = { code, name: d.name, number: d.number, color: d.color };
  for (const { code, name, pos, points, wins } of standings?.drivers ?? []) drivers[code] = { code, name, ...drivers[code], pos, points, wins };
  const teams = {};
  for (const t of TEAMS) {
    const row = standings?.teams.find((x) => x.team === t.data);
    if (row) teams[t.id] = { pos: row.pos, points: row.points, wins: row.wins };
  }
  return { year, season, standings, drivers, teams };
}

/** The latest season with results. Undefined while it loads; parts that couldn't be loaded are null. */
export function useSeason() {
  const index = useLoaded(loadSeasons, 'seasons');
  const year = index?.default ?? null;
  const season = useLoaded(() => loadSeason(year), year);
  const standings = useLoaded(() => loadStandings(year), year);
  const failed = index === null;
  const waiting = !failed && (season === undefined || standings === undefined);
  return useMemo(
    () => (waiting ? undefined : { ...seasonFacts(year, season ?? null, standings ?? null), next: index?.next ?? null }),
    [waiting, year, season, standings, index],
  );
}
