/** What the daily challenge asks and says, in plain words. */
import { teamLabel } from '../teams';
import { lastName, ordinal } from '../utils/format';
import { isClassified } from '../utils/race-format';
import { compare, joins, LOW, lowestStart, PODIUM_CLUES, TRIES } from './daily';

export const QUESTIONS = { circuit: 'Where is this?', driver: 'Whose season is this?', race: 'Which race is this?', podium: 'Who made the podium?' };

/** What's on show. */
export const SHOWN = {
  circuit: () => 'A circuit from above, with north at the top.',
  driver: ({ season }) => `One driver’s ${season.season}, race by race.`,
  race: ({ season }) => `A race of ${season.season}, with a line for each car.`,
  podium: ({ season, race }) => `This is the grid of the ${race.short}, ${season.season}.`,
};
/** What to do, which is worth saying until there has been a miss. */
export const HOW = {
  circuit: 'A miss tells you how far away it is, and which way to look.',
  driver: 'A miss tells you whether they ended it higher or lower.',
  race: 'A miss tells you whether it came earlier or later.',
  podium: 'Pick three, in order. A miss tells you who was there.',
};

const list = (items, and = 'and') => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${and} ${items.at(-1)}`);
const surname = (season, code) => lastName(season.drivers[code].name);
const the = (country) => (/^(United|Netherlands)/.test(country) ? `the ${country}` : country);

/** A distance as people say it: "90 km", "1,250 km", "9,400 km". */
export const distance = (km) => `${Math.round(km / (km < 100 ? 5 : km < 2000 ? 10 : 100)) * (km < 100 ? 5 : km < 2000 ? 10 : 100)}`.replace(/\B(?=(\d{3})+$)/g, ',').concat(' km');

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const direction = (bearing) => POINTS[Math.round(bearing / 45) % 8];

/** An option by name: a driver's surname, or where a race was. */
export function nameOf({ kind, circuits, season }, option) {
  if (kind === 'circuit') return circuits[option].short;
  if (kind !== 'race') return surname(season, option);
  const race = season.races.find(({ round }) => String(round) === option);
  return circuits[race.circuitId]?.short ?? race.short;
}

/** What a miss told, in a few words to go beside what was guessed: "9,400 km", "Later". Not for a podium, which has its marks. */
export function hint(puzzle, guess) {
  const told = compare(puzzle, guess);
  if (puzzle.kind === 'circuit') return distance(told.km);
  if (puzzle.kind === 'race') return told.way > 0 ? 'Later' : 'Earlier';
  return told.way > 0 ? 'Lower' : 'Higher';
}

/** And in full, to be read out. */
export function missed(puzzle, guess) {
  const told = compare(puzzle, guess);
  if (puzzle.kind === 'podium') {
    const by = (mark) => guess.split('.').filter((_, i) => told.marks[i] === mark).map((code) => nameOf(puzzle, code));
    const [right, other, no] = ['right', 'other', 'no'].map(by);
    return [right.length && `${list(right)}: right.`, other.length && `${list(other)}: on another step.`, no.length && `${list(no)}: not on the podium.`].filter(Boolean).join(' ');
  }
  const name = nameOf(puzzle, guess);
  if (puzzle.kind === 'circuit') return `Not ${name}: ${distance(told.km)} to the ${direction(told.bearing)} of it.`;
  if (puzzle.kind === 'race') return `Not ${name}: ${told.way > 0 ? 'later' : 'earlier'} in the year.`;
  return `Not ${name}: ${told.way > 0 ? 'lower' : 'higher'} in the championship${told.mates ? ', and from the same team' : ''}.`;
}

/** The latest time anyone raced at a circuit, this season included: {season, round, winner}, or null. */
export function lastRaceAt(circuit, seasons) {
  for (const season of [...seasons].sort((a, b) => b.season - a.season)) {
    const race = season.races.findLast((r) => r.circuitId === circuit && r.status === 'completed');
    const winner = race && Object.keys(season.drivers).find((code) => season.drivers[code].rounds.some((r) => r.round === race.round && r.finish === '1'));
    if (winner) return { season: season.season, round: race.round, winner: surname(season, winner) };
  }
  return null;
}

/** What comes after each miss, from the first: null where there's nothing more to say. */
const CLUES = {
  circuit: ({ circuits, answer, seasons }) => {
    const last = lastRaceAt(answer, seasons);
    const years = seasons.filter(joins).map(({ season }) => season).sort();
    return [null, last ? `${last.winner} won the last race here, in ${last.season}.` : `Nobody raced here in ${list(years, 'or')}.`, `It’s in ${the(circuits[answer].country)}.`, `It starts with ${circuits[answer].short[0]}.`];
  },
  driver: ({ season, answer }) => [null, 'That’s their silhouette.', `They ended the year at ${teamLabel(season.drivers[answer].team)}.`, `Their number was ${season.drivers[answer].number}.`],
  race: ({ season, race, top }) => [`${surname(season, top[0])} won it.`, `${surname(season, top[1])} was second and ${surname(season, top[2])} third.`, 'Now you can see who was who.', `It was in ${new Date(`${race.date}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}.`],
  podium: (puzzle) => {
    const [first, second] = puzzle.answer.split('.').map((code) => surname(puzzle.season, code));
    const lowest = lowestStart(puzzle);
    const clues = [null, null, null, null];
    clues[PODIUM_CLUES.start - 1] = lowest <= LOW ? `Nobody on it started lower than ${ordinal(lowest)}.` : `One of them started ${lowest === Infinity ? 'from the pit lane' : ordinal(lowest)}.`;
    clues[PODIUM_CLUES.winner - 1] = `${first} won.`;
    clues[PODIUM_CLUES.second - 1] = `${second} was second.`;
    return clues;
  },
};
/** The clues so far, after so many misses. */
export const clues = (puzzle, misses) => CLUES[puzzle.kind](puzzle).slice(0, misses).filter(Boolean);

/** How many tries are left, after so many misses: "Five tries", "2 tries left". */
export const left = (misses) => (misses ? `${TRIES - misses} ${TRIES - misses === 1 ? 'try' : 'tries'} left` : 'Five tries');

/** How it ended: "Right on the second try". */
export const ending = ({ misses, won }) => (!won ? 'Not this time' : ['Right first time', 'Right on the second try', 'Right on the third try', 'Right on the fourth try', 'Right on the last try'][misses]);

/**
 * The answer, once it's over: {name} for the wall, {text} with the rest of it, and {watch}, a race to go and see:
 * {season, round, label}, or null.
 */
export function reveal(puzzle) {
  const { kind, answer, circuits, season, race, seasons, top } = puzzle;
  if (kind === 'circuit') {
    const last = lastRaceAt(answer, seasons);
    const { name, short, country } = circuits[answer];
    return { name: short, text: name.includes(country) ? `${name}.` : `${name}, ${country}.`, watch: last && { ...last, label: `Watch the ${last.season} race` } };
  }
  const year = season.season;
  if (kind === 'driver') {
    const { name, team, rounds } = season.drivers[answer];
    const best = rounds.filter((r) => isClassified(r.finish)).reduce((a, b) => (Number(b.finish) < Number(a.finish) ? b : a));
    const { short } = season.races.find(({ round }) => round === best.round);
    return { name: lastName(name), text: `${name}, ${ordinal(puzzle.places[answer])} in ${year} with ${teamLabel(team)}. Best result: ${ordinal(best.finish)}, at the ${short}.`, watch: { season: year, round: best.round, label: 'Watch their best race' } };
  }
  const three = top.map((code) => surname(season, code));
  const watch = { season: year, round: race.round, label: 'Watch this race' };
  if (kind === 'race') return { name: nameOf(puzzle, answer), text: `The ${race.name} of ${year}: ${three[0]} ahead of ${three[1]} and ${three[2]}.`, watch };
  return { name: three[0], text: `${list(three)} at the ${race.name} of ${year}.`, watch };
}

/** The result to send to someone: no answer, only the lights. */
export const shareText = (number, { misses, won }, link) => `F1 daily challenge No. ${number}\n${'🔴'.repeat(misses)}${won ? '🟢' : ''}${'⚪'.repeat(TRIES - misses - (won ? 1 : 0))}\n${link}`;

/** "3 days running" */
export const running = (n) => (n === 1 ? '1 day' : `${n} days running`);
