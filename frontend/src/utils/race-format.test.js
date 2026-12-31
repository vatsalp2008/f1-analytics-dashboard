import { bestOf, finishClass, finishLabel, formatDay, gridSlot, isClassified, pad2, raceDrivers, seasonPath } from './race-format';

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

  it('classes finishes as podium, points, outside the points or not classified', () => {
    expect(finishClass('3')).toBe('pod');
    expect(finishClass('10')).toBe('pts');
    expect(finishClass('11')).toBe('out');
    expect(finishClass('DNF')).toBe('nc');
  });

  it('formats race days without shifting the date across time zones', () => {
    expect(formatDay('2025-05-25')).toBe('25 May');
    expect(formatDay('')).toBe('');
  });

  it('finds the best Ferrari finish in a round, 99 when neither car was classified', () => {
    const rounds = {
      LEC: [{ round: 1, finish: '8' }, { round: 2, finish: 'DSQ' }],
      HAM: [{ round: 1, finish: '10' }, { round: 2, finish: 'DSQ' }],
    };
    expect(bestOf(rounds, 1)).toBe(8);
    expect(bestOf(rounds, 2)).toBe(99);
    expect(bestOf(rounds, 3)).toBe(99);
  });

  it('links the default season to the home page and others to /season/:year', () => {
    expect(seasonPath(2026, 2026)).toBe('/');
    expect(seasonPath(2025, 2026)).toBe('/season/2025');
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
