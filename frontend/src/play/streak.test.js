import { keep, parseDays, streakOf, triesAt } from './streak';

const won = { id: 'x', tries: ['a'], won: true };
const lost = { id: 'x', tries: ['a', 'b', 'c', 'd', 'e'], won: false };
const open = { id: 'x', tries: ['a'] };
const late = { ...won, late: true };

describe('streakOf', () => {
  it('counts the days running, up to today', () => {
    expect(streakOf({ 7: won, 8: won, 9: won }, 9)).toEqual({ now: 3, best: 3, solved: 3, played: 3 });
    expect(streakOf({}, 9)).toEqual({ now: 0, best: 0, solved: 0, played: 0 });
  });

  it('is still on while today’s isn’t over, and off once a day was missed', () => {
    expect(streakOf({ 7: won, 8: won }, 9).now).toBe(2);
    expect(streakOf({ 7: won, 8: won, 9: open }, 9).now).toBe(2);
    expect(streakOf({ 6: won, 7: won }, 9).now).toBe(0);
  });

  it('ends with a puzzle that wasn’t solved, or not on its day, but remembers the best', () => {
    expect(streakOf({ 5: won, 6: won, 7: won, 8: lost, 9: won }, 9)).toEqual({ now: 1, best: 3, solved: 4, played: 5 });
    expect(streakOf({ 7: won, 8: late, 9: won }, 9)).toEqual({ now: 1, best: 1, solved: 3, played: 3 });
    expect(streakOf({ 8: won, 9: lost }, 9)).toMatchObject({ now: 0, best: 1 });
  });
});

describe('what’s kept on the device', () => {
  const kept = new Map();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal('window', { localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, dispatchEvent: () => true });
    vi.stubGlobal('Event', class {});
  });
  afterEach(() => vi.unstubAllGlobals());
  const all = () => parseDays(kept.get('garage-daily'));
  const puzzle = { number: 9, id: 'monza' };

  it('is the answers to each puzzle, and whether it was played on its own day', () => {
    keep(puzzle, ['suzuka'], undefined, 9);
    expect(triesAt(all(), puzzle)).toEqual(['suzuka']);
    keep(puzzle, ['suzuka', 'monza'], true, 10); // begun before midnight
    expect(all()).toEqual({ 9: { id: 'monza', tries: ['suzuka', 'monza'], won: true } });
    keep({ number: 8, id: 'spa' }, ['spa'], true, 10);
    expect(all()[8].late).toBe(true);
    expect(streakOf(all(), 9).now).toBe(1);
  });

  it('starts again if another puzzle has come up in its place', () => {
    keep(puzzle, ['suzuka'], undefined, 9);
    expect(triesAt(all(), { number: 9, id: 'spa' })).toEqual([]);
  });

  it.each([null, '', 'x', '[]', '3', '{"day":"2026-12-30","guess":"monza"}', '{"9":{"id":"x"}}', '{"9":{"id":"x","tries":[1]}}', '{"9":null}', '{"9":{"id":"x","tries":["a","b","c","d","e","f"]}}'])('can be anything: %s', (raw) => {
    expect(parseDays(raw)).toEqual({});
  });
});
