import { loadSeason, loadSeasons, useLoaded } from '../utils/data-source';

/** Every season with results, the latest first: what each season.json holds. Undefined while they load or aren't `wanted`, null if they couldn't be. */
export const useSeasons = (wanted = true) => useLoaded(async () => {
  const { seasons } = await loadSeasons();
  return Promise.all(seasons.map(({ season }) => loadSeason(season)));
}, wanted ? 'seasons' : null);
