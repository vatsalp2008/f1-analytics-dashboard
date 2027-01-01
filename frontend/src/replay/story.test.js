import { readData } from '../testing/data';
import { lastName } from '../utils/format';
import { ReplayModel } from './model';
import { driverStory, leadUp, raceStory } from './story';
import { momentWords } from './words';

const raceOf = ({ season, round }) => `${season}/R${String(round).padStart(2, '0')}`;
const RACES = readData('replay/index.json').races;
const models = Object.fromEntries(RACES.map((r) => [raceOf(r), new ReplayModel(readData(`replay/${raceOf(r)}.json`), new Int32Array(0))])); // without where the cars are
const told = (race, code) => {
  const model = models[race];
  const list = code ? driverStory(model, model.index[code]) : raceStory(model);
  return list.map((m) => `${m.lap}: ${momentWords(m, (i) => lastName(model.cars[i].name), Boolean(code))}`);
};

test.each(RACES.map(raceOf))('%s can be told, as a whole and for every driver', (race) => {
  const model = models[race];
  const stories = [raceStory(model), ...model.cars.map((_, car) => driverStory(model, car))];
  for (const story of stories) {
    expect(story[0].t).toBe(0);
    expect(story.map((m) => m.t)).toEqual(story.map((m) => m.t).sort((a, b) => a - b));
    for (const m of story) {
      expect(m.t).toBeLessThanOrEqual(model.end);
      expect(m.lap).toBeGreaterThanOrEqual(1);
      expect(m.lap).toBeLessThanOrEqual(model.totalLaps);
      const words = momentWords(m, (i) => lastName(model.cars[i].name));
      expect(words).not.toMatch(/undefined|null|NaN|\b(\w+) \1\b/);
      expect(words.length).toBeLessThan(75);
    }
  }
  const [whole] = stories;
  expect(whole.length).toBeGreaterThanOrEqual(4);
  expect(whole.length).toBeLessThan(30); // short enough to read
  const win = whole.find((m) => m.kind === 'win');
  expect(model.cars[win.car].code).toBe(RACES.find((r) => raceOf(r) === race).podium[0]);
});

describe('a race as a whole', () => {
  it('tells who took the lead, and whether by passing or because the leader pitted', () => {
    expect(told('2025/R13')).toEqual([
      '1: Start behind the safety car',
      '5: Racing again',
      '5: Piastri passed Norris for the lead',
      '12: Norris led as Piastri pitted',
      '14: Piastri led as Norris pitted',
      '32: Antonelli set the fastest lap, 1:44.861',
      '44: Piastri won',
    ]);
  });

  it('says once that racing goes on, after the last of several flags in a row', () => {
    const flags = told('2026/R13').filter((m) => /car|flag|again/.test(m));
    expect(flags.slice(0, 3)).toEqual(['3: Safety car', '3: Red flag', '4: Racing again']);
  });
});

describe('a driver’s own race', () => {
  it('has the start, the stops and the finish', () => {
    expect(told('2026/R09', 'LEC')).toEqual([
      '1: Started 2nd, 1st after a lap',
      '25: Pitted for hard tyres, 2.4 s',
      '48: Pitted for soft tyres, 2.5 s',
      '52: Won the race',
    ]);
  });

  it('knows a start from the pit lane, and that the slot stayed empty', () => {
    expect(told('2026/R21', 'LAW')[0]).toBe('1: Started from the pit lane, 21st after a lap');
    expect(told('2026/R21', 'GAS')[0]).toMatch(/Started 8th/);
  });

  it('joins places lost one after another, and two cars swapping places', () => {
    const story = told('2026/R19', 'HAD');
    expect(story).toContain('1: Fell from 5th to 22nd');
    expect(story.filter((m) => m.endsWith('Albon for 15th'))).toEqual(['47: Fought Albon for 15th']);
  });

  it('knows a long repair from a stop, and the ways a race can end', () => {
    expect(told('2026/R01', 'STR')).toContain('34: Spent 18 minutes in the garage');
    expect(told('2026/R01', 'STR').at(-1)).toBe('43: Finished too far back to be classified');
    expect(told('2026/R01', 'PIA')).toEqual(['1: Didn’t start']);
    expect(told('2025/R02', 'LEC').at(-1)).toBe('56: Crossed the line 5th, then was disqualified');
    expect(told('2026/R19', 'HAD').at(-1)).toBe('71: Crossed the line 12th, 9th after penalties');
    expect(told('2026/R06', 'LEC').at(-1)).toMatch(/Retired$/);
  });
});

test('a jump lands a little before the moment, and at the start on the grid', () => {
  expect(leadUp({ t: 0, kind: 'grid' })).toBe(-5);
  for (const kind of ['pass', 'pit', 'out', 'win', 'fastest', 'green', 'SC']) {
    const before = 900 - leadUp({ t: 900, kind });
    expect(before).toBeGreaterThanOrEqual(1);
    expect(before).toBeLessThan(20);
  }
});
