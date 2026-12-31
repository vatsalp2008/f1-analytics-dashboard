import { useEffect, useState } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { loadSeasons } from './data-source';

const EMPTY = { seasons: [], default: null, next: null };

/** seasons.json: every exported season, the default one, and the next race with a published prediction. */
export function useSeasonIndex() {
  const [index, setIndex] = useState(null);
  useEffect(() => {
    let live = true;
    loadSeasons().then((d) => { if (live) setIndex(d); }).catch(() => { if (live) setIndex(EMPTY); });
    return () => { live = false; };
  }, []);
  return index;
}

/** The season the current page is about (from /season/:season or /race/:season/:round), else the default. */
export function useRouteSeason(index) {
  const { pathname } = useLocation();
  const m = matchPath('/season/:season', pathname) || matchPath('/race/:season/:round', pathname);
  return m ? Number(m.params.season) : index?.default ?? null;
}
