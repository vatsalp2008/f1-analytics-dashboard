import { finishLabel, formatDay, gridSlot, isClassified, pad2, raceDrivers } from './race-format';

describe('race-format', () => {
  it('pads round numbers', () => {
    expect(pad2(3)).toBe('03');
    expect(pad2(24)).toBe('24');
  });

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

  it('describes a grid slot, including drivers who are not on it', () => {
    expect(gridSlot(['NOR', 'LEC'], 'LEC')).toBe('P2');
    expect(gridSlot(['NOR', 'LEC'], 'HAM')).toBe('not on the grid');
  });
});
