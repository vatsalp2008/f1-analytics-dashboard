/**
 * Data access for the site.
 *
 * Everything the pages show is static JSON under frontend/public/data, written by
 * scripts/export_site_data.py and scripts/export_replay.py, so the site works with
 * no backend and can be hosted anywhere. Two exceptions: the old telemetry replay
 * talks to the FastAPI backend at VITE_API_BASE, and news comes from worker/index.js.
 *
 * VITE_PUBLIC_BUILD=true marks the hosted (GitHub Pages) build, which has no
 * backend, so the old replay page shows how to run it locally instead.
 */
import { useEffect, useState } from 'react';

const BASE = import.meta.env.BASE_URL || '/';
export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8000/api';
export const IS_PUBLIC_BUILD = import.meta.env.VITE_PUBLIC_BUILD === 'true';

const cache = new Map();

/** Fetch once and share the answer. A failure isn't kept, so the next caller tries again. */
function get(path, read) {
  const url = `${BASE}${path}`;
  if (!cache.has(url)) {
    const request = fetch(url).then((res) => {
      if (!res.ok) throw new Error(`${res.status} loading ${path}`);
      return read(res);
    });
    request.catch(() => cache.delete(url));
    cache.set(url, request);
  }
  return cache.get(url);
}
const getJSON = (path) => get(path, (res) => res.json());
const file = (season, round) => `${season}/R${String(round).padStart(2, '0')}`;

export const loadSeasons = () => getJSON('data/seasons.json');
export const loadSeason = (season) => getJSON(`data/${season}/season.json`);
export const loadStandings = (season) => getJSON(`data/${season}/standings.json`);
export const loadRace = (season, round) => getJSON(`data/${season}/races/R${String(round).padStart(2, '0')}.json`);
/** {circuitId: {name, short, country, lat, lon, d}} */
export const loadCircuits = () => getJSON('data/circuits.json');
/** The season under way or next up, with every session's start time. */
export const loadCalendar = () => getJSON('data/calendar.json');
/** Every race that can be watched, oldest first. */
export const loadReplayIndex = () => getJSON('data/replay/index.json').then((d) => d.races);
/** {driver code: their best moments, each with the race and second to jump to} */
export const loadMoments = () => getJSON('data/replay/moments.json');
/** A race replay's story, and the packed positions that go with it (see replay/decode.js). */
export const loadReplayStory = (season, round) => getJSON(`data/replay/${file(season, round)}.json`);
export const loadReplayPositions = (season, round) => get(`data/replay/${file(season, round)}.bin.gz`, (res) => res.arrayBuffer());
/** {bbc, guardian}, each {stories: [{title, text, link, date}]} or null if it couldn't be fetched. See worker/index.js. */
export const loadNews = () => getJSON('api/news');

export const loadCredits = () => getJSON('img/credits.json');
/** {CODE: {file, name, author, license, licenseUrl, source}} from scripts/fetch_driver_photos.py */
export const loadDriverPhotos = () => getJSON('img/drivers/credits.json');
/** The same for the car photos, from scripts/fetch_team_photos.py */
export const loadCarPhotos = () => getJSON('img/teams/credits.json');
export const imageUrl = (path) => `${BASE}${path}`;
export const carImage = (code, small = false) => imageUrl(`img/teams/${code}${small ? '-sm' : ''}.webp`);
export const driverImage = (code) => imageUrl(`img/drivers/${code}-bust.webp`);

/**
 * What a loader answers: undefined while it's on its way, null if it failed.
 * `key` says when to load again; without one (or with null) nothing is loaded.
 */
export function useLoaded(load, key) {
  const [answer, setAnswer] = useState({ key: null, data: undefined });
  useEffect(() => {
    if (key == null) return undefined;
    let live = true;
    load().then((data) => { if (live) setAnswer({ key, data }); }, () => { if (live) setAnswer({ key, data: null }); });
    return () => { live = false; };
    // `load` is a new function on every render; `key` stands for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return answer.key === key ? answer.data : undefined;
}
