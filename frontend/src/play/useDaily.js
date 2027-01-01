import { loadCircuits, loadSeason, loadSeasons, useLoaded } from '../utils/data-source';

/** What the puzzles are made from: {circuits, seasons}. Undefined while it loads, null if it couldn't be. */
export const usePuzzleData = () => useLoaded(async () => {
  const [index, circuits] = await Promise.all([loadSeasons(), loadCircuits()]);
  return { circuits, seasons: await Promise.all(index.seasons.map(({ season }) => loadSeason(season))) };
}, 'daily');
