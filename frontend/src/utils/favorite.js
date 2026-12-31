/**
 * The visitor's favourite driver (a three-letter code), kept in localStorage and
 * shared live between every component that shows it, and across tabs.
 */
import { useSyncExternalStore } from 'react';

export const FAVORITE_KEY = 'rosso-fav-driver';
const CHANGE = 'rosso-fav-change';

export function readFavorite() {
  try {
    return window.localStorage.getItem(FAVORITE_KEY) || null;
  } catch {
    return null;
  }
}

export function setFavorite(code) {
  try {
    if (code) window.localStorage.setItem(FAVORITE_KEY, code);
    else window.localStorage.removeItem(FAVORITE_KEY);
  } catch {
    /* storage unavailable: the choice lasts until the page closes */
  }
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(onChange) {
  window.addEventListener(CHANGE, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function useFavorite() {
  return useSyncExternalStore(subscribe, readFavorite, () => null);
}
