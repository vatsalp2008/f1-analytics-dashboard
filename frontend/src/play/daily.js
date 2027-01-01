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

/** A number from 0 to 2³² that is always the same for a text, and looks like nothing in particular (FNV-1a, then mixed). */
function lot(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Which kinds are dealt from the same cards. An answer about a race says who was on its podium, so those two never come close together. */
const SHARING = { circuit: ['circuit'], driver: ['driver'], race: ['race', 'podium'], podium: ['race', 'podium'] };
const APART = 10; // turns before a card can come back

/**
 * The card for the puzzle with this number. Cards are [id, from], where `from` is the day they join in. They all come round
 * once before any comes back, and then not within ten turns. Since it plays through every turn up to then with the cards
 * there were on the day, what has come up never changes, whatever joins in later. Null if there are no cards.
 */
function dealt(number, cards) {
  const kinds = SHARING[KINDS[(number - 1) % KINDS.length]];
  const drawn = [];
  let [round, seen] = [0, new Set()];
  for (let turn = 0; ; turn += 1) {
    const at = Math.floor(turn / kinds.length) * KINDS.length + KINDS.indexOf(kinds[turn % kinds.length]) + 1; // the number of that turn's puzzle
    const there = cards.filter(([, from]) => from <= dayOfNumber(at)).map(([id]) => id);
    if (there.every((id) => seen.has(id))) [round, seen] = [round + 1, new Set()];
    const resting = drawn.slice(Math.max(0, turn - Math.min(APART, there.length - 1)));
    const open = there.filter((id) => !seen.has(id) && !resting.includes(id));
    const place = Object.fromEntries(open.map((id) => [id, lot(`${kinds[0]} ${round} ${id}`)]));
    const card = open.reduce((a, b) => (a !== null && place[a] <= place[b] ? a : b), null);
    if (at === number) return card;
    drawn.push(card);
    seen.add(card);
  }
}

// ── the puzzles ──

const SETTLED = 7; // days after the last race of a season, when its results are in and final
/** The day a season joins in, or null while it isn't over. */
export function joins({ races }) {
  if (!races.every((r) => r.status === 'completed')) return null;
  return dayOfNumber(numberOf(races.map((r) => r.date).sort().at(-1)) + SETTLED);
}

const tableOf = (season) => championship(racesOf(season)).drivers.map(({ id }) => id);
const driven = ({ rounds }) => rounds.filter((r) => r.finish !== 'DNS').length;
/** Those who drove most of a season, in the order of the championship. */
function regulars(season) {
  const most = Math.max(...Object.values(season.drivers).map(driven));
  return tableOf(season).filter((code) => driven(season.drivers[code]) > most * 0.6);
}
const fromSeasons = (idsOf) => ({ seasons }) => seasons.filter(joins).flatMap((season) => idsOf(season).map((id) => [`${season.season}/${id}`, joins(season)]));
const everyRace = fromSeasons(({ races }) => races.map(({ round }) => round));

const CARDS = {
  circuit: ({ circuits }) => Object.entries(circuits).map(([id, { since = '' }]) => [id, since]), // `since` comes with a circuit that wasn't there from the start
  driver: fromSeasons(regulars),
  race: everyRace,
  podium: everyRace,
};

/** Everyone who started a race with their place on the grid, from pole position to the back: [[code, place]]. It's null for the pit lane, and where somebody never took the start there's a gap. */
const gridOf = (season, round) => Object.entries(season.drivers)
  .flatMap(([code, d]) => d.rounds.filter((r) => r.round === round && r.finish !== 'DNS').map(({ grid }) => [code, grid]))
  .sort(([, a], [, b]) => (a ?? Infinity) - (b ?? Infinity) || 0);

const MAKE = {
  circuit: ({ id, circuits, day }) => ({
    answer: id,
    options: CARDS.circuit({ circuits }).filter(([, from]) => from <= day).map(([option]) => option).sort((a, b) => circuits[a].short.localeCompare(circuits[b].short, 'en')),
  }),
  driver: ({ season, rest }) => {
    const [options, table] = [regulars(season), tableOf(season)];
    return { answer: rest, options, places: Object.fromEntries(options.map((code) => [code, table.indexOf(code) + 1])) };
  },
  race: ({ season, rest }) => ({ answer: rest, options: season.races.map(({ round }) => String(round)), top: firstThree(season, Number(rest), 'finish') }),
  podium: ({ season, rest }) => {
    const [grid, top] = [gridOf(season, Number(rest)), firstThree(season, Number(rest), 'finish')];
    return { answer: top.join('.'), options: grid.map(([code]) => code), places: Object.fromEntries(grid), top };
  },
};

/**
 * The puzzle with this number: {number, kind, id, answer, options}, and what it's about: a `season`, the `race` and who
 * was on its podium (`top`). The `options` are in an order that means something: drivers as they were in the championship
 * or on the grid, with their `places` there by code, and races as they came. An `answer` is one of them, or three drivers
 * from first to third: "LEC.HAM.NOR". `circuits` is circuits.json, and `seasons` every season.json there is: a season
 * joins in once it's over. Null if there is nothing to ask about.
 */
export function puzzleOf(number, { circuits, seasons }) {
  const kind = KINDS[(number - 1) % KINDS.length];
  const id = dealt(number, CARDS[kind]({ circuits, seasons }));
  if (!id) return null;
  const [year, rest] = id.split('/');
  const season = seasons.find((s) => String(s.season) === year);
  return { number, kind, id, circuits, seasons, season, race: season?.races.find(({ round }) => String(round) === rest), ...MAKE[kind]({ id, circuits, season, rest, day: dayOfNumber(number) }) };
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

const startOf = ({ places }, code) => places[code] ?? Infinity; // the pit lane is behind everyone
/** The lowest place on the grid that someone on the podium started from. Infinity for the pit lane. */
export const lowestStart = (puzzle) => Math.max(...puzzle.answer.split('.').map((code) => startOf(puzzle, code)));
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
  if (lowest && lowest <= LOW) options.filter((code) => startOf(puzzle, code) > lowest).forEach((code) => gone.add(code));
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
