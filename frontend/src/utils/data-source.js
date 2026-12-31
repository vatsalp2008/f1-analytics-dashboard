/**
 * Data access for the site.
 *
 * Season and race pages read static JSON exported by scripts/export_site_data.py
 * (frontend/public/data/{season}/…), so they work with no backend and can be
 * hosted anywhere. Only the telemetry replay talks to the FastAPI backend,
 * at VITE_API_BASE (default http://localhost:8000/api).
 *
 * VITE_PUBLIC_BUILD=true marks the hosted (GitHub Pages) build, which has no
 * backend, so the replay page shows how to run it locally instead.
 */

const BASE = import.meta.env.BASE_URL || '/';
export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8000/api';
export const IS_PUBLIC_BUILD = import.meta.env.VITE_PUBLIC_BUILD === 'true';

const cache = new Map();

function getJSON(path) {
  const url = `${BASE}${path}`;
  if (!cache.has(url)) {
    const request = fetch(url).then((res) => {
      if (!res.ok) throw new Error(`${res.status} loading ${path}`);
      return res.json();
    });
    request.catch(() => cache.delete(url));
    cache.set(url, request);
  }
  return cache.get(url);
}

export const loadSeasons = () => getJSON('data/seasons.json');
export const loadSeason = (season) => getJSON(`data/${season}/season.json`);
export const loadRace = (season, round) => getJSON(`data/${season}/races/R${String(round).padStart(2, '0')}.json`);
export const loadCredits = () => getJSON('img/credits.json');
/** {CODE: {file, name, author, license, licenseUrl, source}} from scripts/fetch_driver_photos.py */
export const loadDriverPhotos = () => getJSON('img/drivers/credits.json');
export const imageUrl = (file) => `${BASE}${file}`;
