import { actualTop3, pickOutcome, podiumBreakdown, podiumScore } from './podium-score';

const TOP3 = ['NOR', 'LEC', 'PIA'];

describe('podium scoring', () => {
  test('exact place scores 3, right driver wrong place scores 1, miss scores 0', () => {
    expect(pickOutcome('NOR', 0, TOP3)).toBe('exact');
    expect(pickOutcome('LEC', 0, TOP3)).toBe('podium');
    expect(pickOutcome('HAM', 1, TOP3)).toBeNull();
  });

  test('perfect podium is 9 points', () => {
    expect(podiumScore(['NOR', 'LEC', 'PIA'], TOP3)).toBe(9);
  });

  test('a Ferrari-heart pick at Monaco 2025 scores 2', () => {
    expect(podiumScore(['LEC', 'HAM', 'NOR'], TOP3)).toBe(2);
    expect(podiumBreakdown(['LEC', 'HAM', 'NOR'], TOP3).map((b) => b.points)).toEqual([1, 0, 1]);
  });

  test('only the first three picks count', () => {
    expect(podiumScore(['VER', 'RUS', 'HAM', 'NOR'], TOP3)).toBe(0);
  });

  test('actual top three ignores retirements and disqualifications', () => {
    const result = [
      { code: 'NOR', finish: 'DSQ' }, { code: 'PIA', finish: 'DSQ' },
      { code: 'VER', finish: '1' }, { code: 'RUS', finish: '2' }, { code: 'ANT', finish: '3' }, { code: 'LEC', finish: 'DNF' },
    ];
    expect(actualTop3(result)).toEqual(['VER', 'RUS', 'ANT']);
  });
});
