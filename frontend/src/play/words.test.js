import { margin, tookFor, verdict } from './words';

const names = { NOR: 'Norris', VER: 'Verstappen', PIA: 'Piastri' };
const row = (id, points, wins = 0) => ({ id, points, wins });
const official = [row('NOR', 423, 7), row('VER', 421, 8), row('PIA', 410, 7)];
const say = (now, more = {}) => verdict({ year: 2025, over: true, version: {}, now, official, names, ...more });

describe('verdict', () => {
  it('says what happened', () => {
    expect(say(official)).toEqual({ who: 'NOR', text: 'won the 2025 title by 2 points.', brief: 'Champion, by 2 points' });
    expect(say(official, { over: false })).toEqual({ who: 'NOR', text: 'leads the 2025 championship by 2 points.', brief: 'Leads, by 2 points' });
  });

  it('says who would have won instead, and who really did', () => {
    const now = [row('VER', 439, 8), official[0]];
    expect(say(now)).toEqual({ who: 'VER', text: 'would have won the 2025 title by 16 points. In fact it was Norris, by 2.', brief: 'Champion, by 16 points' });
    expect(say(now, { over: false }).text).toBe('would lead the 2025 championship by 16 points. In fact it is Norris, by 2.');
    expect(say(now, { took: 'with 1 more win' }).text).toBe('would have won the 2025 title by 16 points, with 1 more win. In fact it was Norris, by 2.');
  });

  it('says what difference it makes to the same champion', () => {
    expect(say([row('NOR', 448), row('PIA', 421)]).text).toBe('would still have won the 2025 title by 27 points instead of 2.');
    expect(say([row('NOR', 448), row('PIA', 446)]).text).toBe('would still have won the 2025 title by 2 points.');
  });

  it('counts wins where nothing else counts', () => {
    expect(say([row('VER', 8, 8), row('NOR', 7, 7)], { version: { wins: true } }).text).toBe('would have won the 2025 title with 8 wins to 7. In fact it was Norris, by 2.');
    expect(say([row('NOR', 9, 9), row('VER', 8, 8)], { version: { wins: true } }).text).toBe('would still have won the 2025 title with 9 wins to 8.');
  });

  it('has nobody to name when no race counts', () => {
    expect(say([row('NOR', 0), row('VER', 0)])).toEqual({ who: null, text: 'would be champion: no race counts any more. In fact it was Norris.', brief: 'No race counts' });
  });
});

test('margin tells apart those who are level', () => {
  expect(margin([row('VER', 1, 1), row('NOR', 0)], {}, names)).toBe('by 1 point');
  expect(margin([row('VER', 400, 9), row('NOR', 400, 8)], {}, names)).toBe('level with Norris on points but with more wins');
  expect(margin([row('VER', 400, 8), row('NOR', 400, 8)], {}, names)).toBe('level with Norris on points but with better results');
  expect(margin([row('VER', 8, 8), row('NOR', 8, 8)], { wins: true }, names)).toBe('level with Norris on 8 wins but with better results elsewhere');
});

test('tookFor explains what a question took', () => {
  expect(tookFor({ id: 'won', count: 1 }, 'Verstappen')).toBe('with 1 more win');
  expect(tookFor({ id: 'won', count: 4 }, 'Verstappen')).toBe('with 4 more wins');
  expect(tookFor({ id: 'lost', count: 1 }, 'Norris')).toBe('had Norris retired from 1 more race');
  expect(tookFor({ id: 'finished' }, 'Norris')).toBeUndefined();
  expect(tookFor(undefined, 'Norris')).toBeUndefined();
});
