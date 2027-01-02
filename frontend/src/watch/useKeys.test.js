import { leadUp } from '../replay/story';
import { nextMoment } from './useKeys';

const moments = [0, 60, 62, 400, 900].map((t) => ({ t, kind: t ? 'pass' : 'grid' }));

/** Press N or P over and over, as the page would: each jump lands just before the moment. */
function walk(from, by) {
  const seen = [];
  let t = from;
  for (let m = nextMoment(moments, t, by); m && seen.length < 20; m = nextMoment(moments, t, by)) {
    seen.push(m.t);
    t = leadUp(m);
  }
  return seen;
}

test('N goes through what is still to come, and P back through what has been', () => {
  expect(walk(-5, 1)).toEqual([60, 62, 400, 900]);
  expect(walk(1000, -1)).toEqual([900, 400, 62, 0]); // the two at 60 seconds are one look back
  expect(nextMoment(moments, 1000, 1)).toBeUndefined();
  expect(nextMoment(moments, -5, -1)).toBeUndefined();
});

test('P soon after a moment goes to the one before, and later to the same one again', () => {
  expect(nextMoment(moments, leadUp(moments[3]) + 1, -1)).toBe(moments[2]);
  expect(nextMoment(moments, leadUp(moments[3]) + 10, -1)).toBe(moments[3]);
});
