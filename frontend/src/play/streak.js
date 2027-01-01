/** The daily puzzles the visitor has played, kept on their device: {"32": {id, tries, won, late}}, by number. */
import { stored } from '../utils/stored';
import { TRIES } from './daily';

export const DAILY_KEY = 'garage-daily';

const sound = (go) => typeof go?.id === 'string' && Array.isArray(go.tries) && go.tries.length <= TRIES && go.tries.every((t) => typeof t === 'string');

export function parseDays(raw) {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(raw) ?? {}).filter(([number, go]) => Number(number) > 0 && sound(go)));
  } catch {
    return {};
  }
}

const days = stored(DAILY_KEY, parseDays);
export const useDays = days.use;

/**
 * Keep an answer. `won` is true or false once it's over, and undefined before. A puzzle begun after its own day is `late`:
 * it's only for fun.
 */
export function keep({ number, id }, tries, won, today) {
  const all = days.read();
  const late = all[number]?.id === id ? all[number].late : today !== number || undefined;
  days.write({ ...all, [number]: { id, tries, won, late } });
}

/** The answers given to a puzzle so far. None, if it isn't the one they were about: a new season's races can change what comes up. */
export const triesAt = (all, { number, id }) => (all[number]?.id === id ? all[number].tries : []);

const counts = (go) => Boolean(go?.won && !go.late);

/** How many days running, up to today's or, until that one is over, yesterday's. And the longest ever, and how many of them all were solved: {now, best, solved, played}. */
export function streakOf(all, today) {
  const run = (from) => {
    let n = 0;
    while (counts(all[from - n])) n += 1;
    return n;
  };
  const over = Object.entries(all).filter(([, go]) => go.won !== undefined);
  return {
    now: run(all[today]?.won === undefined ? today - 1 : today),
    best: Math.max(0, ...over.map(([number]) => run(Number(number)))),
    solved: over.filter(([, go]) => go.won).length,
    played: over.length,
  };
}
