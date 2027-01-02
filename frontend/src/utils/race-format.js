export const isClassified = (finish) => /^\d+$/.test(String(finish ?? ''));

/** "P4", "DNF", "DSQ"… */
export const finishLabel = (finish) => (isClassified(finish) ? `P${finish}` : finish || '—');

export function formatDay(iso) {
  if (!iso) return '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Drivers for a race page: the classification once the race has run, else the entry list. */
export const raceDrivers = (race) => (race?.result?.length ? race.result : race?.entrants || []);
