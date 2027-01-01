/**
 * What the title calculator counts with: a season's races, what somebody changed about them, and the two
 * championships that makes. No drawing here.
 *
 * A version of a season is {races: {id: [codes] or null}, wins}: for each race that is different, who finished it, from
 * first to last, or null if it doesn't count. With `wins`, only wins count: the points are how many, and a sprint is
 * worth nothing. What isn't mentioned is as it was, so OFFICIAL is the season itself.
 */
import { isClassified } from '../utils/race-format';

export const OFFICIAL = { races: {} };

/**
 * Every race that has been run, in the order they were, a weekend's sprint before its Grand Prix, which may be still to come:
 * [{id, round, sprint, short, circuitId, order, out, points, teams}]. `order` is who finished, from first to last, `out`
 * who didn't: [{code, finish, was}], where `was` is the place they had before it went wrong. `points` is what each place
 * scored, and `teams` who drove for whom: {code: team}.
 */
export function racesOf(season) {
  return season.races.flatMap(({ round, short, circuitId, status }) => {
    const there = Object.entries(season.drivers).flatMap(([code, d]) => d.rounds.filter((r) => r.round === round).map((r) => ({ ...r, code, team: r.team ?? d.team })));
    const finished = there.filter((r) => isClassified(r.finish)).sort((a, b) => a.finish - b.finish);
    const out = there.filter((r) => !isClassified(r.finish)).map(({ code, finish, was }) => ({ code, finish, was })).sort((a, b) => a.was - b.was);
    const sprint = season.sprints?.[round];
    const codes = new Set([...there, ...(sprint?.order ?? []).map((code) => ({ code })), ...(sprint?.out ?? [])].map((r) => r.code));
    const teamOf = (code) => (there.find((r) => r.code === code) ?? season.drivers[code])?.team ?? code; // someone can drive the sprint and miss the race
    const teams = Object.fromEntries([...codes].map((code) => [code, teamOf(code)]));
    const race = { round, short, circuitId, teams };
    return [
      ...(sprint ? [{ ...race, id: `${round}s`, sprint: true, order: sprint.order, out: sprint.out, points: sprint.points }] : []),
      ...(status === 'completed' ? [{ ...race, id: String(round), sprint: false, order: finished.map((r) => r.code), out, points: finished.map((r) => r.points).filter(Boolean) }] : []),
    ];
  });
}

/** Who finished a race in this version, or null if it doesn't count. */
export const orderIn = (version, race) => (race.id in version.races ? version.races[race.id] : race.order);

/** What each place in a race scores in this version. */
export const pointsIn = (version, race) => (!version.wins ? race.points : race.sprint ? [] : [1]);

/** More points come first; level on points, more wins, then more seconds, and so on. Sprints don't help there. */
function byResult(a, b) {
  if (a.points !== b.points) return b.points - a.points;
  for (let i = 0; i < Math.max(a.places.length, b.places.length); i += 1) {
    const more = (b.places[i] ?? 0) - (a.places[i] ?? 0);
    if (more) return more;
  }
  return 0;
}

/**
 * Both championships in this version: {drivers: [{id, points, wins, after}], teams: the same}, from first to last. The
 * id is a driver's code or a team's name in the results, and `after` the points they had after each weekend. Those who
 * are level on everything are in the order they have in `like`, another pair of tables.
 */
export function championship(races, version = OFFICIAL, like = { drivers: [], teams: [] }) {
  const everyone = (rows, ids) => new Map([...rows.map(({ id }) => id), ...ids].map((id) => [id, { id, points: 0, places: [], after: [] }]));
  const drivers = everyone(like.drivers, races.flatMap(({ teams }) => Object.keys(teams))); // and those who never score
  const teams = everyone(like.teams, races.flatMap((race) => Object.values(race.teams)));
  const all = [...drivers.values(), ...teams.values()];
  races.forEach((race, n) => {
    const given = pointsIn(version, race);
    (orderIn(version, race) ?? []).forEach((code, i) => {
      for (const row of [drivers.get(code), teams.get(race.teams[code])]) {
        row.points += given[i] ?? 0;
        if (!race.sprint) row.places[i] = (row.places[i] ?? 0) + 1;
      }
    });
    if (races[n + 1]?.round !== race.round) for (const row of all) row.after.push(row.points);
  });
  const table = (rows) => [...rows.values()].sort(byResult).map(({ id, points, places, after }) => ({ id, points, wins: places[0] ?? 0, after }));
  return { drivers: table(drivers), teams: table(teams) };
}

/**
 * The weekend, counted from 0, after which nobody could catch the champion any more, in a season that's over. Whoever
 * won everything that was left would still have been behind, or level but with fewer wins.
 */
export function settledAfter(races, version, { drivers: [champion, ...others] }) {
  const counting = races.filter((race) => orderIn(version, race));
  const weekends = [...new Set(races.map((r) => r.round))];
  return weekends.findIndex((round, n) => {
    const left = counting.filter((r) => r.round > round);
    const most = left.reduce((sum, r) => sum + (pointsIn(version, r)[0] ?? 0), 0);
    const winsBy = (id) => counting.filter((r) => r.round <= round && !r.sprint && orderIn(version, r)[0] === id).length;
    return others.every(({ id, after }) => {
      const ahead = champion.after[n] - after[n];
      return ahead > most || (ahead === most && winsBy(champion.id) > winsBy(id) + left.filter((r) => !r.sprint).length) || !left.length;
    });
  });
}

// ── changing a race ──

/** `order` with someone at index `to` instead of where they were, if they were in it at all. Null takes them out. */
export function moved(order, code, to) {
  const rest = order.filter((c) => c !== code);
  return to === null ? rest : [...rest.slice(0, to), code, ...rest.slice(to)];
}

/** `order` with people who stopped back in the places they had: [{code, was}]. Whoever had the better one goes in first, so everyone gets theirs. */
export const putBack = (order, people) => [...people].sort((a, b) => a.was - b.was).reduce((list, { code, was }) => moved(list, code, was - 1), order);

/** Everyone who took part: those who finished, then those who didn't. */
export const entered = (race) => [...race.order, ...race.out.map(({ code }) => code)];

/** The place someone goes back to, counted from 1: the one they finished in, or had before it went wrong. */
export const homeOf = (race, code) => race.out.find((o) => o.code === code)?.was ?? race.order.indexOf(code) + 1;

/** `order` once `code` has been let go over place `at`, counted from 0. Past the last place they're out, and with null nothing happened. */
export function letGo(order, code, at) {
  if (at === null) return order;
  return moved(order, code, at > order.filter((c) => c !== code).length ? null : at);
}

const same = (a, b) => a === b || (a !== null && b !== null && a.length === b.length && a.every((c, i) => c === b[i]));

/** The version with one race changed, or as it was again if that's what it comes to. */
export function changed(version, race, order) {
  const races = { ...version.races };
  delete races[race.id];
  return { ...version, races: same(order, race.order) ? races : { ...races, [race.id]: order } };
}

export const isChanged = (version, race) => race.id in version.races;
export const isOfficial = (version) => !version.wins && !Object.keys(version.races).length;
export const sameVersion = (a, b) => Boolean(a.wins) === Boolean(b.wins)
  && Object.keys(a.races).length === Object.keys(b.races).length && Object.entries(a.races).every(([id, order]) => id in b.races && same(order, b.races[id]));

// ── a version as the end of a link: ?22=NOR2.PIA4&7=off&count=wins ──

/** The longest run of `order` that keeps its turn in `next`: those who don't have to be moved. */
function stayed(order, next) {
  const at = new Map(order.map((code, i) => [code, i]));
  const known = next.filter((code) => at.has(code));
  const best = known.map(() => 1);
  const from = known.map(() => -1);
  known.forEach((code, i) => {
    for (let j = 0; j < i; j += 1) if (at.get(known[j]) < at.get(code) && best[j] + 1 > best[i]) [best[i], from[i]] = [best[j] + 1, j];
  });
  const kept = new Set();
  for (let i = best.indexOf(Math.max(...best)); i >= 0; i = from[i]) kept.add(known[i]);
  return kept;
}

/** What turns one order into another, as the fewest moves: [[code, place]], the place counted from 1, and 0 for out. */
export function movesTo(order, next) {
  const kept = stayed(order, next);
  return [...order.filter((code) => !next.includes(code)).map((code) => [code, 0]), ...next.flatMap((code, i) => (kept.has(code) ? [] : [[code, i + 1]]))];
}

/** And back again. */
export function withMoves(order, moves) {
  const away = new Set(moves.map(([code]) => code));
  return moves.filter(([, place]) => place > 0).sort((a, b) => a[1] - b[1]).reduce((list, [code, place]) => moved(list, code, place - 1), order.filter((code) => !away.has(code)));
}

const OFF = 'off';
const [COUNT, WINS] = ['count', 'wins'];

export function toSearch(version, races) {
  const query = new URLSearchParams();
  for (const race of races) {
    if (!isChanged(version, race)) continue;
    const order = version.races[race.id];
    query.set(race.id, order === null ? OFF : movesTo(race.order, order).map(([code, place]) => `${code}${place}`).join('.'));
  }
  if (version.wins) query.set(COUNT, WINS);
  return query;
}

/** The version in a link. Anything in it that makes no sense for this season is left out. */
export function fromSearch(query, races) {
  let version = OFFICIAL;
  for (const race of races) {
    const text = query.get(race.id);
    if (text === OFF) version = changed(version, race, null);
    else if (text) {
      const entered = new Set([...race.order, ...race.out.map((o) => o.code)]);
      const moves = new Map(text.split('.').map((move) => move.match(/^([A-Z]{3})(\d{1,2})$/)).filter((m) => m && entered.has(m[1])).map(([, code, place]) => [code, Number(place)]));
      version = changed(version, race, withMoves(race.order, [...moves]));
    }
  }
  return query.get(COUNT) === WINS ? { ...version, wins: true } : version;
}
