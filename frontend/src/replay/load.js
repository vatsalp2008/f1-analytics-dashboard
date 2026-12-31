import { loadReplayPositions, loadReplayStory } from '../utils/data-source';
import { ReplayModel } from './model';

const models = new Map();
const KEEP = 4; // races held in memory, unpacked

/** The replay of one race, ready to show. */
export function loadReplay(season, round) {
  const key = `${season}/${round}`;
  if (!models.has(key)) {
    const loading = Promise.all([loadReplayStory(season, round), loadReplayPositions(season, round)]).then(([story, packed]) => ReplayModel.load(story, packed));
    loading.catch(() => models.delete(key));
    models.set(key, loading);
    if (models.size > KEEP) models.delete(models.keys().next().value);
  }
  return models.get(key);
}
