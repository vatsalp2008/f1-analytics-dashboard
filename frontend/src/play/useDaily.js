import { loadCircuits, loadSeason, loadSeasons, useLoaded } from '../utils/data-source';

/** What the puzzles are made from: {circuits, seasons}, of seasons that are over. Undefined while it loads, null if it couldn't be. */
export const usePuzzleData = () => useLoaded(async () => {
  const [index, circuits] = await Promise.all([loadSeasons(), loadCircuits()]);
  const seasons = await Promise.all(index.seasons.map(({ season }) => loadSeason(season)));
  return { circuits, seasons: seasons.filter(({ races }) => races.every((r) => r.status === 'completed')) };
}, 'daily');
