/**
 * The visitor's team and driver, kept on their device and shared live between
 * every part of the page and their other tabs. Null until they've chosen both.
 */
import { useSyncExternalStore } from 'react';
import { TEAMS, teamById } from '../teams';

export const CHOICE_KEY = 'garage-choice';
const CHANGE = 'garage-choice-change';
let unsaved = null; // where storage is blocked, the choice lasts until the page closes
let last = { raw: null, choice: null };

/** {team, driver} from what was stored, or null if it isn't a choice that can be made any more. */
export function parseChoice(raw) {
  try {
    const { team, driver } = JSON.parse(raw) ?? {};
    return teamById(team) && TEAMS.some((t) => t.drivers.includes(driver)) ? { team, driver } : null;
  } catch {
    return null;
  }
}

export function readChoice() {
  let raw = unsaved;
  try {
    raw = window.localStorage.getItem(CHOICE_KEY) ?? unsaved;
  } catch {
    /* storage is blocked */
  }
  if (raw !== last.raw) last = { raw, choice: parseChoice(raw) }; // the same object until it changes
  return last.choice;
}

export function setChoice(choice) {
  const raw = JSON.stringify(choice);
  try {
    window.localStorage.setItem(CHOICE_KEY, raw);
    unsaved = null;
  } catch {
    unsaved = raw;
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

export const useChoice = () => useSyncExternalStore(subscribe, readChoice, () => null);
