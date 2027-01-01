/** One puzzle a day, the same for everyone: which circuit is this? */
import { readStore, writeStore } from '../utils/motion';

const KEY = 'garage-daily';

/** Small repeatable random numbers from 0 to 1 (mulberry32). */
function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, roll) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The visitor's own date, as 2027-03-14. */
export const dayOf = (now) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

/**
 * {answer, options} for a day, as circuit ids. Every circuit comes round once before
 * any comes back.
 */
export function circuitOfTheDay(ids, day) {
  const all = [...ids].sort();
  const number = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
  const lap = Math.floor(number / all.length);
  const answer = shuffled(all, dice(lap))[number % all.length];
  const roll = dice(number * 7919);
  const others = shuffled(all.filter((id) => id !== answer), roll).slice(0, 2);
  return { answer, options: shuffled([answer, ...others], roll) };
}

/** What the visitor answered today, or null. */
export function readGuess(day) {
  const kept = readStore(KEY);
  return kept?.day === day ? kept.guess : null;
}
export const saveGuess = (day, guess) => writeStore(KEY, { day, guess });
