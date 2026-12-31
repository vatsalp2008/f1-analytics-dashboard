export const FERRARI = ['LEC', 'HAM'];

export const pad2 = (n) => String(n).padStart(2, '0');

export const isClassified = (finish) => /^\d+$/.test(String(finish ?? ''));

/** "P4", "DNF", "DSQ"… */
export const finishLabel = (finish) => (isClassified(finish) ? `P${finish}` : finish || '—');

/** CSS class for a finishing position pill. */
export function finishClass(finish) {
  if (!isClassified(finish)) return 'nc';
  const p = Number(finish);
  return p <= 3 ? 'pod' : p <= 10 ? 'pts' : 'out';
}

export function formatDay(iso) {
  if (!iso) return '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Best Ferrari finish in a race, or 99 when neither car was classified. */
export function bestOf(rounds, round, codes = FERRARI) {
  const finishes = codes
    .map((c) => rounds[c]?.find((r) => r.round === round)?.finish)
    .filter(isClassified)
    .map(Number);
  return finishes.length ? Math.min(...finishes) : 99;
}

/** Landing page for a season: the default season lives at "/", others at /season/:year. */
export const seasonPath = (season, defaultSeason) => (season === defaultSeason ? '/' : `/season/${season}`);

/** Drivers for a race page: the classification once the race has run, else the entry list. */
export const raceDrivers = (race) => (race?.result?.length ? race.result : race?.entrants || []);

/** "P7", or "back of the grid" for a driver who didn't set a qualifying time. */
export function gridSlot(grid, code) {
  const i = grid.indexOf(code);
  return i === -1 ? 'not on the grid' : `P${i + 1}`;
}
