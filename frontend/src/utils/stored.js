import { useSyncExternalStore } from 'react';

/**
 * Something kept on the visitor's device, and shared live between every part of the page and their other tabs.
 * `parse` makes the value out of the text that was stored, or null, and has to cope with anything.
 */
export function stored(key, parse) {
  const change = `${key}-change`;
  let unsaved = null; // where storage is blocked, it lasts until the page closes
  let last = {};

  const read = () => {
    let raw = unsaved;
    try {
      raw = window.localStorage.getItem(key) ?? unsaved;
    } catch {
      /* storage is blocked */
    }
    if (raw !== last.raw) last = { raw, value: parse(raw) }; // the same object until it changes
    return last.value;
  };

  const write = (value) => {
    const raw = JSON.stringify(value);
    try {
      window.localStorage.setItem(key, raw);
      unsaved = null;
    } catch {
      unsaved = raw;
    }
    window.dispatchEvent(new Event(change));
  };

  const subscribe = (onChange) => {
    window.addEventListener(change, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(change, onChange);
      window.removeEventListener('storage', onChange);
    };
  };

  return { read, write, use: () => useSyncExternalStore(subscribe, read, () => parse(null)) };
}
