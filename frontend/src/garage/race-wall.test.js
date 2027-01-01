import { readData } from '../testing/data';
import { teamById } from '../teams';
import { onPodium, resultsOf, waysToChoose } from './race-wall';

const seasonOf = (year) => readData(`${year}/season.json`);
const racesOf = (year) => readData('replay/index.json').races.filter((r) => r.season === year);
const say = (list) => list.map(({ code, finish }) => `${code} ${finish}`);

describe('resultsOf', () => {
  it('has both of the team’s cars in every race, the chosen driver’s first', () => {
    const results = resultsOf(seasonOf(2026), teamById('ferrari'), 'LEC');
    expect(Object.keys(results)).toHaveLength(23);
    for (const list of Object.values(results)) expect(list.map((r) => r.code)).toEqual(['LEC', 'HAM']);
    expect(say(results[9])).toEqual(['LEC 1', 'HAM 3']);
  });

  it('goes by who was in the car that day', () => {
    const results = resultsOf(seasonOf(2026), teamById('redbull'), 'VER');
    const mates = (round) => results[round].slice(1).map((r) => r.code);
    expect([11, 12, 13, 14, 15].map(mates)).toEqual([['HAD'], ['LAW'], ['LAW'], ['LAW'], ['HAD']]);
  });

  it('follows a driver who races for someone else', () => {
    const [first, ...team] = resultsOf(seasonOf(2026), teamById('williams'), 'HAM')[7];
    expect(first).toEqual({ code: 'HAM', finish: '1' });
    expect(team.map((r) => r.code).sort()).toEqual(['ALB', 'SAI']);
  });

  it('counts Sauber’s season as Audi’s, and has nothing where there is nothing', () => {
    expect(say(resultsOf(seasonOf(2025), teamById('audi'), 'HUL')[12])).toContain('HUL 3');
    expect(resultsOf(seasonOf(2025), teamById('cadillac'), 'COL')[24]).toHaveLength(1); // only the driver, at Alpine then
    expect(resultsOf(seasonOf(2026), null, undefined)).toEqual({});
  });
});

test('a podium is a place from 1 to 3', () => {
  expect(['1', '3', '4', '12', 'DNF', 'DSQ'].map(onPodium)).toEqual([true, true, false, false, false, false]);
});

describe('waysToChoose', () => {
  const wall = (year, team, driver) => {
    const races = racesOf(year);
    const ways = waysToChoose(races, resultsOf(seasonOf(year), teamById(team), driver));
    return Object.fromEntries(ways.map(({ id, keep, note }) => [id, races.filter(keep).map((r) => (note ? `${r.round}: ${note(r)}` : r.round))]));
  };

  it('finds the races worth choosing', () => {
    const ways = wall(2026, 'ferrari', 'LEC');
    expect(ways.podium).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 16, 17, 18, 19]);
    expect(ways.close).toEqual(['8: Won by 1.6 s', '9: Won by 0.4 s', '15: Won by 0.1 s', '19: Won by 0.8 s', '21: Won by 0.6 s', '23: Won by 1.7 s']);
    expect(ways.passes).toHaveLength(6);
    expect(ways.passes).toContain('21: 241 passes');
    expect(ways.wet).toEqual([16, 20]);
    expect(ways.red).toEqual([6, 12, 13, 19]);
  });

  it('leaves out a way that would show nothing', () => {
    expect(Object.keys(wall(2025, 'ferrari', 'LEC'))).toEqual(['podium', 'close', 'passes', 'wet']); // no red flags that year
    expect(Object.keys(wall(2026, undefined, undefined))).not.toContain('podium'); // no team
  });
});
