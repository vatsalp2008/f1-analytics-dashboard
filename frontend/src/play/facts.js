/** What the title calculator shows, worked out from a season and the version of it on show. No drawing here. */
import { lastName } from '../utils/format';
import { championship, isChanged, orderIn, racesOf } from './title';

/** Each circuit's Grand Prix in three letters, as on television. */
export const CODES = {
  albert_park: 'AUS', americas: 'USA', bahrain: 'BRN', baku: 'AZE', catalunya: 'BAR', hungaroring: 'HUN', imola: 'EMI', interlagos: 'SAO', istanbul: 'TUR', jeddah: 'KSA',
  losail: 'QAT', madring: 'MAD', marina_bay: 'SIN', miami: 'MIA', monaco: 'MON', monza: 'ITA', portimao: 'POR', red_bull_ring: 'AUT', rodriguez: 'MEX', sepang: 'MAS',
  shanghai: 'CHN', silverstone: 'GBR', spa: 'BEL', suzuka: 'JPN', vegas: 'LVG', villeneuve: 'CAN', yas_marina: 'ABU', zandvoort: 'NED',
};

/** A weekend's races together: [{round, short, circuitId, code, races}] */
function weekendsOf(races) {
  const rounds = new Map();
  for (const race of races) {
    const { round, short, circuitId } = race;
    if (!rounds.has(round)) rounds.set(round, { round, short, circuitId, code: CODES[circuitId] ?? short.slice(0, 3).toUpperCase(), races: [] });
    rounds.get(round).races.push(race);
  }
  return [...rounds.values()];
}

/** {team: [codes]}: the two who drove the most races for each. */
function crewsOf(races) {
  const starts = {};
  for (const { teams } of races) for (const [code, team] of Object.entries(teams)) (starts[team] ??= {})[code] = (starts[team][code] ?? 0) + 1;
  return Object.fromEntries(Object.entries(starts).map(([team, by]) => [team, Object.keys(by).sort((a, b) => by[b] - by[a]).slice(0, 2)]));
}

/** What doesn't change with the visitor's version: the races, who everyone is, and the official tables. `over` is whether it has all been run. */
export function seasonBook(season) {
  const races = racesOf(season);
  const each = (read) => Object.fromEntries(Object.entries(season.drivers).map(([code, d]) => [code, read(d)]));
  return {
    year: season.season, races, weekends: weekendsOf(races), crews: crewsOf(races), official: championship(races),
    over: season.races.every((r) => r.status === 'completed'), names: each((d) => lastName(d.name)), colors: each((d) => d.color),
  };
}

/** What has become of a weekend: 'off' if none of it counts, 'changed' if something's different, or undefined. */
export function stateOf(version, { races }) {
  if (races.every((race) => orderIn(version, race) === null)) return 'off';
  return races.some((race) => isChanged(version, race)) ? 'changed' : undefined;
}

/** The race to start with: the first that was changed, or that the visitor's driver didn't finish, or else the last. */
export const firstToShow = (races, version, driver) => (races.find((race) => isChanged(version, race) && orderIn(version, race))
  ?? races.find((race) => race.out.some(({ code }) => code === driver)) ?? races.at(-1)).id;

/** How many points everyone was behind the leader after each weekend: {code: [0, 7, …]} */
export function gapsOf(rows) {
  const most = rows[0].after.map((_, n) => Math.max(...rows.map(({ after }) => after[n])));
  return Object.fromEntries(rows.map(({ id, after }) => [id, after.map((points, n) => most[n] - points)]));
}

const LINES = 5;
/** Whose lines to draw: the first few, and the visitor's driver. */
export const drawn = (rows, driver) => [...new Set([...rows.slice(0, LINES).map(({ id }) => id), ...rows.filter(({ id }) => id === driver).map(({ id }) => id)])];

/** Round numbers from 0 to `most`, for the side of a chart: five at the most. */
export function marks(most) {
  const step = [1, 2, 5, 10, 25, 50, 100, 250].find((n) => most / n < 5) ?? 500;
  return Array.from({ length: Math.floor(most / step) + 1 }, (_, i) => i * step);
}
