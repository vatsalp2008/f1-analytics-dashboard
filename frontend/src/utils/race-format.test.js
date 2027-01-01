import { finishLabel, formatDay, isClassified, raceDrivers } from './race-format';

describe('race-format', () => {
  it('tells classified finishes from DNF/DSQ codes', () => {
    expect(isClassified('7')).toBe(true);
    expect(isClassified(12)).toBe(true);
    expect(isClassified('DNF')).toBe(false);
    expect(isClassified(null)).toBe(false);
    expect(finishLabel('4')).toBe('P4');
    expect(finishLabel('DSQ')).toBe('DSQ');
    expect(finishLabel(undefined)).toBe('—');
  });

  it('formats race days without shifting the date across time zones', () => {
    expect(formatDay('2025-05-25')).toBe('25 May');
    expect(formatDay('')).toBe('');
  });

  it('uses the entry list for races that have not run yet', () => {
    expect(raceDrivers({ result: [{ code: 'LEC' }], entrants: [] })).toEqual([{ code: 'LEC' }]);
    expect(raceDrivers({ result: [], entrants: [{ code: 'HAM' }] })).toEqual([{ code: 'HAM' }]);
    expect(raceDrivers(null)).toEqual([]);
  });
});
