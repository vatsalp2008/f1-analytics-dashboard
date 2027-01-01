import { readData } from '../testing/data';
import { between, compare, dayOf, dayOfNumber, KINDS, known, lowestStart, numberOf, progress, puzzleOf, ruledOut, TRIES } from './daily';

const circuits = readData('circuits.json');
const seasons = [2025, 2026].map((season) => readData(`${season}/season.json`)); // both over, so nothing in them changes
const data = { circuits, seasons };
const puzzles = Array.from({ length: 400 }, (_, i) => puzzleOf(i + 1, data));
const of = (kind) => puzzles.filter((p) => p.kind === kind);

describe('the calendar', () => {
  it('goes by the visitor’s own date', () => {
    expect(dayOf(new Date(2027, 2, 4, 23, 59))).toBe('2027-03-04');
  });

  it('numbers the days from 1 December 2026', () => {
    expect(numberOf('2026-12-01')).toBe(1);
    expect(numberOf('2027-01-01')).toBe(32);
    expect(numberOf('2028-03-01')).toBe(457); // after a leap day
    expect(dayOfNumber(32)).toBe('2027-01-01');
  });
});

describe('puzzleOf', () => {
  it('takes the four kinds in turn', () => {
    expect(puzzles.slice(0, 5).map((p) => p.kind)).toEqual([...KINDS, 'circuit']);
  });

  it('is the same for everyone, whatever order the files come in', () => {
    const backwards = { circuits: Object.fromEntries(Object.entries(circuits).reverse()), seasons: [...seasons].reverse() };
    for (const number of [32, 33, 34, 35]) expect(puzzleOf(number, backwards)).toEqual({ ...puzzleOf(number, data), seasons: backwards.seasons });
  });

  it.each([['circuit', Object.keys(circuits).length], ['race', 47], ['podium', 47]])('has every %s once before any comes back', (kind, all) => {
    const ids = of(kind).map((p) => p.id);
    expect(new Set(ids.slice(0, all)).size).toBe(all);
    expect(new Set(ids.slice(all, all * 2)).size).toBe(Math.min(all, ids.length - all));
  });

  it('never asks the same thing twice running', () => {
    for (const kind of KINDS) of(kind).forEach((p, i, all) => { if (i) expect(p.id).not.toBe(all[i - 1].id); });
  });

  it('asks about drivers who did most of a season, and offers them as they finished it', () => {
    const asked = new Set(of('driver').map((p) => p.id));
    for (const part of ['2025/DOO', '2026/CAM', '2026/HIR', '2026/TSU']) expect(asked).not.toContain(part);
    const { options } = of('driver').find((p) => p.season.season === 2025);
    expect(options.slice(0, 4)).toEqual(['NOR', 'VER', 'PIA', 'RUS']);
    expect(options).toHaveLength(20);
  });

  it('can be answered: the answer is among the options, and not worked out before it’s found', () => {
    for (const puzzle of puzzles) {
      const parts = puzzle.kind === 'podium' ? puzzle.answer.split('.') : [puzzle.answer];
      expect(parts).toHaveLength(puzzle.kind === 'podium' ? 3 : 1);
      expect(puzzle.options).toEqual(expect.arrayContaining(parts));
      expect(new Set(puzzle.options).size).toBe(puzzle.options.length);
      expect(ruledOut(puzzle, []).size).toBe(0);
    }
  });

  it('has the podium of the race it’s about', () => {
    const british = of('podium').find((p) => p.id === '2026/9');
    const race = readData('2026/races/R09.json');
    expect(british.race.short).toBe('British GP');
    expect(british.answer).toBe(race.result.slice(0, 3).map((r) => r.code).join('.'));
    expect(british.options.slice(0, 3)).toEqual(['ANT', 'LEC', 'HAM']);
  });
});

describe('between', () => {
  const way = (a, b) => between(circuits[a], circuits[b]);
  it('measures how far one circuit is from another, and which way on a map', () => {
    expect(way('monza', 'imola').km).toBeCloseTo(238.2, 0);
    expect(way('monza', 'imola').bearing).toBeGreaterThan(100); // south-east
    expect(way('monza', 'imola').bearing).toBeLessThan(135);
    expect(way('silverstone', 'suzuka').km).toBeGreaterThan(9000);
    expect(way('spa', 'zandvoort').bearing).toBeGreaterThan(315); // a little west of north
  });

  it('goes the short way round the world', () => {
    const { bearing, km } = way('suzuka', 'vegas');
    expect(bearing).toBeGreaterThan(45); // east, over the Pacific
    expect(bearing).toBeLessThan(135);
    expect(km).toBeLessThan(10000);
  });
});

describe('a wrong answer', () => {
  const driver = { kind: 'driver', answer: 'CCC', options: ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'], season: { drivers: { AAA: { team: 'X' }, BBB: { team: 'Y' }, CCC: { team: 'X' }, DDD: { team: 'Y' }, EEE: { team: 'Z' } } } };
  const podium = { kind: 'podium', answer: 'AAA.BBB.CCC', options: ['BBB', 'AAA', 'DDD', 'CCC', 'EEE', 'FFF'] };

  it('says which way to look, and who can’t be right any more', () => {
    expect(compare(driver, 'EEE')).toEqual({ way: -1, mates: false });
    expect([...ruledOut(driver, ['EEE'])]).toEqual(['EEE']);
    expect(compare(driver, 'BBB')).toEqual({ way: 1, mates: false });
    expect([...ruledOut(driver, ['BBB'])].sort()).toEqual(['AAA', 'BBB', 'DDD']); // DDD drove for the same team as BBB
    expect(compare(driver, 'AAA')).toEqual({ way: 1, mates: true });
    expect([...ruledOut(driver, ['AAA'])].sort()).toEqual(['AAA', 'BBB', 'DDD', 'EEE']);
  });

  it('marks each step of a podium', () => {
    expect(compare(podium, 'AAA.DDD.BBB')).toEqual({ marks: ['right', 'no', 'other'] });
    expect([...ruledOut(podium, ['AAA.DDD.BBB'])]).toEqual(['DDD']);
    expect(known(podium, ['AAA.DDD.BBB'])).toEqual(['AAA', null, null]);
  });

  it('comes with more help on a podium each time', () => {
    const wrong = ['DDD.EEE.FFF', 'EEE.DDD.FFF', 'FFF.EEE.DDD', 'FFF.DDD.EEE'];
    expect(lowestStart(podium)).toBe(4);
    expect([...ruledOut({ ...podium, options: [...podium.options, 'GGG'] }, wrong.slice(0, 2))]).toContain('GGG'); // nobody from that far back
    expect(known(podium, wrong.slice(0, 2))).toEqual([null, null, null]);
    expect(known(podium, wrong.slice(0, 3))).toEqual(['AAA', null, null]);
    expect(known(podium, wrong)).toEqual(['AAA', 'BBB', null]);
  });

  it('never rules out the right one', () => {
    for (const puzzle of puzzles) {
      const wrong = puzzle.kind === 'podium' ? [puzzle.options.slice(0, 3), puzzle.options.slice(3, 6), puzzle.options.slice(-3)].map((three) => three.join('.')) : puzzle.options;
      const gone = ruledOut(puzzle, wrong.filter((guess) => guess !== puzzle.answer));
      for (const part of puzzle.answer.split('.')) expect(gone).not.toContain(part);
    }
  });

  it('and five are enough to find a driver or a race by halving what’s left', () => {
    for (const puzzle of [...of('driver'), ...of('race')]) {
      const tries = [];
      while (tries.at(-1) !== puzzle.answer) {
        const gone = ruledOut(puzzle, tries);
        const left = puzzle.options.filter((o) => !gone.has(o));
        tries.push(left[Math.floor(left.length / 2)]);
      }
      expect(tries.length).toBeLessThanOrEqual(TRIES);
    }
  });
});

test('progress: five misses and it’s over, or one right answer', () => {
  const puzzle = { answer: 'a' };
  expect(progress(puzzle, [])).toEqual({ misses: 0, won: false, over: false });
  expect(progress(puzzle, ['b', 'c'])).toEqual({ misses: 2, won: false, over: false });
  expect(progress(puzzle, ['b', 'a'])).toEqual({ misses: 1, won: true, over: true });
  expect(progress(puzzle, ['b', 'c', 'd', 'e', 'f'])).toEqual({ misses: 5, won: false, over: true });
  expect(progress(puzzle, ['b', 'c', 'd', 'e', 'a'])).toEqual({ misses: 4, won: true, over: true });
});
