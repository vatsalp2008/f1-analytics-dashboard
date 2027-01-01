import { readData } from '../testing/data';
import { CODES, drawn, firstToShow, gapsOf, marks, seasonBook, stateOf } from './facts';
import { changed, OFFICIAL } from './title';

const book = seasonBook(readData('2025/season.json'));

test('every circuit there is has three letters, and no two the same', () => {
  const ids = Object.keys(readData('circuits.json'));
  expect(Object.keys(CODES).sort()).toEqual(ids.sort());
  expect(new Set(Object.values(CODES)).size).toBe(ids.length);
});

test('seasonBook knows the weekends, the names and who drove for whom', () => {
  expect(book).toMatchObject({ year: 2025, over: true });
  expect(book.weekends).toHaveLength(24);
  expect(book.weekends[1]).toMatchObject({ round: 2, short: 'Chinese GP', code: 'CHN' });
  expect(book.weekends[1].races.map((r) => r.id)).toEqual(['2s', '2']);
  expect(book.names.ANT).toBe('Antonelli');
  expect(book.crews['Red Bull']).toEqual(['VER', 'TSU']); // Lawson only did two races for them
  expect(book.crews.Ferrari.sort()).toEqual(['HAM', 'LEC']);
});

describe('stateOf', () => {
  const [sprint, race] = book.weekends[1].races;
  const china = book.weekends[1];
  it('tells a changed weekend from one that doesn’t count', () => {
    expect(stateOf(OFFICIAL, china)).toBeUndefined();
    const without = changed(OFFICIAL, sprint, null);
    expect(stateOf(without, china)).toBe('changed');
    expect(stateOf(changed(without, race, null), china)).toBe('off');
  });
});

describe('firstToShow', () => {
  const { races } = book;
  it('is where the visitor’s driver retired, or the last race', () => {
    expect(firstToShow(races, OFFICIAL, 'VER')).toBe('11'); // Austria
    expect(firstToShow(races, OFFICIAL, null)).toBe('24');
  });
  it('is the first race that is different in a link, if it still counts', () => {
    const version = changed(changed(OFFICIAL, races[0], null), races[4], [...races[4].order].reverse());
    expect(firstToShow(races, version, 'VER')).toBe(races[4].id);
  });
});

test('gapsOf measures from whoever was leading at the time', () => {
  const rows = [{ id: 'AAA', after: [18, 43] }, { id: 'BBB', after: [25, 25] }, { id: 'CCC', after: [0, 0] }];
  expect(gapsOf(rows)).toEqual({ AAA: [7, 0], BBB: [0, 18], CCC: [25, 43] });
});

test('drawn has the first five, and the visitor’s driver wherever they are', () => {
  const rows = 'ABCDEFGH'.split('').map((id) => ({ id }));
  expect(drawn(rows, 'B')).toEqual(['A', 'B', 'C', 'D', 'E']);
  expect(drawn(rows, 'G')).toEqual(['A', 'B', 'C', 'D', 'E', 'G']);
  expect(drawn(rows, null)).toHaveLength(5);
  expect(drawn(rows, 'Z')).toHaveLength(5);
});

test('marks are round numbers, and few', () => {
  expect(marks(181)).toEqual([0, 50, 100, 150]);
  expect(marks(7)).toEqual([0, 2, 4, 6]);
  expect(marks(1)).toEqual([0, 1]);
  for (const most of [3, 12, 40, 99, 250, 423, 700]) expect(marks(most).length, String(most)).toBeLessThanOrEqual(5);
});
