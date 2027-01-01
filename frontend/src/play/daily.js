/** One puzzle a day, the same for everyone: what it is, and how near an answer comes. No drawing here. */
import { firstThree } from '../predict/calls';
import { championship, racesOf } from './title';

/** As many as there are red lights over a grid. */
export const TRIES = 5;
/** What a puzzle can be about, in turn. */
export const KINDS = ['circuit', 'driver', 'race', 'podium'];

// ── days ──

const FIRST = Date.UTC(2026, 11, 1); // the day of No. 1
const DAY = 86400000;

/** The visitor's own date, as 2027-03-14. */
export const dayOf = (now) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
/** The number of a day's puzzle, and the day of a number: No. 1 was on 1 December 2026. */
export const numberOf = (day) => Math.round((Date.parse(`${day}T00:00:00Z`) - FIRST) / DAY) + 1;
export const dayOfNumber = (number) => new Date(FIRST + (number - 1) * DAY).toISOString().slice(0, 10);

// ── dealing ──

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

function shuffled(list, seed) {
  const roll = dice(seed);
  const out = [...list].sort(); // whatever order they came in
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The card that comes up the `turn`th time, counted from 0. They all come round once before any comes back, and none comes twice running. */
function dealt(pool, turn, start) {
  const lap = Math.floor(turn / pool.length);
  const deck = shuffled(pool, start + lap);
  if (lap && deck[0] === shuffled(pool, start + lap - 1).at(-1)) [deck[0], deck[1]] = [deck[1], deck[0]];
  return deck[turn % pool.length];
}

// ── the puzzles ──

const driven = ({ rounds }) => rounds.filter((r) => r.finish !== 'DNS').length;
/** Those who drove most of a season, in the order of the championship. */
function regulars(season) {
  const most = Math.max(...Object.values(season.drivers).map(driven));
  return championship(racesOf(season)).drivers.map(({ id }) => id).filter((code) => driven(season.drivers[code]) > most * 0.6);
}
const racesIn = (season) => season.races.map(({ round }) => `${season.season}/${round}`);

const POOLS = {
  circuit: ({ circuits }) => Object.keys(circuits),
  driver: ({ seasons }) => seasons.flatMap((season) => regulars(season).map((code) => `${season.season}/${code}`)),
  race: ({ seasons }) => seasons.flatMap(racesIn),
  podium: ({ seasons }) => seasons.flatMap(racesIn),
};

/** Everyone who started a race, from pole position to the back. */
const gridOf = (season, round) => Object.entries(season.drivers)
  .flatMap(([code, d]) => d.rounds.filter((r) => r.round === round && r.finish !== 'DNS').map(({ grid }) => [code, grid ?? 99]))
  .sort(([, a], [, b]) => a - b).map(([code]) => code);

const MAKE = {
  circuit: ({ id, circuits }) => ({ answer: id, options: Object.keys(circuits).sort((a, b) => circuits[a].short.localeCompare(circuits[b].short, 'en')) }),
  driver: ({ season, rest }) => ({ answer: rest, options: regulars(season), place: championship(racesOf(season)).drivers.findIndex(({ id }) => id === rest) + 1 }),
  race: ({ season, rest }) => ({ answer: rest, options: season.races.map(({ round }) => String(round)), top: firstThree(season, Number(rest), 'finish') }),
  podium: ({ season, rest }) => {
    const top = firstThree(season, Number(rest), 'finish');
    return { answer: top.join('.'), options: gridOf(season, Number(rest)), top };
  },
};

/**
 * The puzzle with this number: {number, kind, id, answer, options}, and what it's about: a `season`, the `race` and who
 * was on its podium (`top`), or a driver's `place` in the championship. The `options` are in an order that means something:
 * drivers as they were in the championship or on the grid, races as they came. An `answer` is one of them, or three drivers
 * from first to third: "LEC.HAM.NOR". `circuits` is circuits.json, and `seasons` the season.json of every season that's over.
 */
export function puzzleOf(number, { circuits, seasons }) {
  const at = (number - 1) % KINDS.length;
  const kind = KINDS[at];
  const id = dealt(POOLS[kind]({ circuits, seasons }), Math.floor((number - 1) / KINDS.length), at * 1000);
  const [year, rest] = id.split('/');
  const season = seasons.find((s) => String(s.season) === year);
  return { number, kind, id, circuits, seasons, season, race: season?.races.find(({ round }) => String(round) === rest), ...MAKE[kind]({ id, circuits, season, rest }) };
}

// ── answers ──

const rad = (degrees) => (degrees * Math.PI) / 180;

/** How far it is from one place to another in kilometres, and which way on a map, in degrees from north: {km, bearing}. */
export function between(from, to) {
  const [a, b] = [rad(from.lat), rad(to.lat)];
  const round = rad(((to.lon - from.lon + 540) % 360) - 180); // the shorter way round
  const half = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(round / 2) ** 2;
  const up = Math.log(Math.tan(Math.PI / 4 + b / 2) / Math.tan(Math.PI / 4 + a / 2));
  return { km: 2 * 6371 * Math.asin(Math.sqrt(half)), bearing: ((Math.atan2(round, up) * 180) / Math.PI + 360) % 360 };
}

/**
 * What a wrong guess tells the visitor. For a circuit {km, bearing}: where the answer is from there. For a podium
 * {marks}: 'right', 'other' (on it, but on another step) or 'no' for each step. Otherwise {way}: 1 if the answer is
 * further down the options, -1 if it's further up, and for a driver whether they're team-`mates`.
 */
export function compare({ kind, answer, options, circuits, season }, guess) {
  if (kind === 'circuit') return between(circuits[guess], circuits[answer]);
  if (kind === 'podium') {
    const real = answer.split('.');
    return { marks: guess.split('.').map((code, i) => (code === real[i] ? 'right' : real.includes(code) ? 'other' : 'no')) };
  }
  const way = Math.sign(options.indexOf(answer) - options.indexOf(guess));
  return kind === 'driver' ? { way, mates: season.drivers[guess].team === season.drivers[answer].team } : { way };
}

/** How low on the grid a podium started, counted from 1. */
export const lowestStart = ({ answer, options }) => Math.max(...answer.split('.').map((code) => options.indexOf(code))) + 1;
/** After this many misses on a podium, the visitor hears that; then who won; then who was second. */
export const PODIUM_CLUES = { start: 2, winner: 3, second: 4 };
export const LOW = 10; // a podium that started further down than this is told apart by who did

/** The options that can't be right any more, after these guesses. */
export function ruledOut(puzzle, tries) {
  const { kind, options, season, answer } = puzzle;
  const gone = new Set();
  for (const guess of tries) {
    if (guess === answer) continue;
    const told = compare(puzzle, guess);
    if (kind === 'podium') {
      guess.split('.').forEach((code, i) => { if (told.marks[i] === 'no') gone.add(code); });
      continue;
    }
    gone.add(guess);
    options.forEach((option, i) => {
      if (told.way && (i - options.indexOf(guess)) * told.way <= 0) gone.add(option);
      if (kind === 'driver' && (season.drivers[option].team === season.drivers[guess].team) !== told.mates) gone.add(option);
    });
  }
  const lowest = kind === 'podium' && tries.length >= PODIUM_CLUES.start && lowestStart(puzzle);
  if (lowest && lowest <= LOW) options.slice(lowest).forEach((code) => gone.add(code));
  return gone;
}

/** The steps of a podium the visitor knows by now: [code or null] from first to third. */
export function known({ answer }, tries) {
  const real = answer.split('.');
  return real.map((code, i) => (tries.some((guess) => guess.split('.')[i] === code)
    || (i === 0 && tries.length >= PODIUM_CLUES.winner) || (i === 1 && tries.length >= PODIUM_CLUES.second) ? code : null));
}

/** Where the visitor stands: {misses, won, over}. */
export function progress({ answer }, tries) {
  const won = tries.at(-1) === answer;
  const misses = tries.length - (won ? 1 : 0);
  return { misses, won, over: won || misses >= TRIES };
}
