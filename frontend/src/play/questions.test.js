import { readData } from '../testing/data';
import { lastName } from '../utils/format';
import { enoughRetirements, enoughWins, questionsFor } from './questions';
import { championship, orderIn, racesOf } from './title';

const load = (year) => {
  const season = readData(`${year}/season.json`);
  return { races: racesOf(season), names: Object.fromEntries(Object.entries(season.drivers).map(([code, d]) => [code, lastName(d.name)])) };
};
const ask = (year, driver) => {
  const { races, names } = load(year);
  return Object.fromEntries(questionsFor(races, { driver, names }).map((q) => {
    const [first, second] = championship(races, q.version).drivers;
    return [q.id, { ask: q.ask, count: q.count, champion: first.id, by: first.points - second.points }];
  }));
};

describe('the questions about 2025', () => {
  const answers = ask(2025, 'VER');

  it('goes on from “What if…”', () => {
    expect(answers.finished.ask).toBe('Verstappen had finished every race');
    expect(answers.won.ask).toBe('Verstappen had won it');
    expect(Object.keys(answers)).toEqual(['finished', 'won', 'nobody-out', 'wins', 'half', 'sprints', 'disqualified']);
  });

  it('would have had another champion if Verstappen had finished in Austria, or if only wins counted', () => {
    expect(answers.finished).toMatchObject({ champion: 'VER', by: 4 });
    expect(answers.won).toMatchObject({ champion: 'VER', count: 1 });
    expect(answers.wins).toMatchObject({ champion: 'VER', by: 1 });
    expect(answers.half).toMatchObject({ champion: 'VER', by: 59 });
  });

  it('would still have been Norris’s if nobody had retired or been disqualified', () => {
    expect(answers['nobody-out']).toMatchObject({ champion: 'NOR', by: 16 });
    expect(answers.disqualified).toMatchObject({ champion: 'NOR', by: 19 });
    expect(answers.sprints).toMatchObject({ champion: 'NOR', by: 5 });
  });

  it('asks how the champion could have lost it', () => {
    expect(ask(2025, 'NOR').lost).toMatchObject({ ask: 'Norris had lost it', champion: 'VER', count: 1 });
    expect(ask(2026, 'ANT').lost).toMatchObject({ count: 4 });
  });
});

it('leaves out what would change nothing', () => {
  const ids = Object.keys(ask(2026, 'HIR')); // never retired, and too few races to win it
  expect(ids).not.toContain('finished');
  expect(ids).not.toContain('won');
  expect(ids).not.toContain('disqualified'); // only from a sprint that year, and not from a place with points
  expect(ids).toContain('nobody-out');
  expect(questionsFor([], { driver: 'VER', names: {} })).toEqual([]);
});

describe('enoughWins and enoughRetirements', () => {
  const { races } = load(2026);
  it('change as few races as it takes, and only Grands Prix', () => {
    const { version, count } = enoughWins(races, 'VER');
    expect(count).toBe(4);
    const different = races.filter((race) => race.id in version.races);
    expect(different).toHaveLength(4);
    for (const race of different) {
      expect(race.sprint).toBe(false);
      expect(orderIn(version, race)).toEqual(['VER', ...race.order.filter((code) => code !== 'VER')]);
    }
    expect(championship(races, version).drivers[0].id).toBe('VER');
  });
  it('take the champion out of as few races as it takes', () => {
    const { version, count } = enoughRetirements(races, 'ANT');
    expect(count).toBe(4);
    for (const order of Object.values(version.races)) expect(order).not.toContain('ANT');
    expect(championship(races, version).drivers[0].id).not.toBe('ANT');
  });
  it('know when it can’t be done', () => {
    expect(enoughWins(races, 'CAM')).toBeNull();
  });
});
