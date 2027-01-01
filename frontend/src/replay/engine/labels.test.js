import { placeLabels } from './labels';

const car = (x, y, nx, ny) => ({ x, y, nx, ny, r: 5, w: 44, h: 19 });
const overlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
const apart = (spots) => spots.every((a, i) => spots.every((b, j) => i >= j || !overlap(a, b)));

test('a label sits beside its car, away from the road', () => {
  const [above] = placeLabels([car(100, 100, 0, -1)]);
  expect(above.x).toBe(100);
  expect(above.y + 19 / 2).toBeLessThan(100 - 5);
  const [right] = placeLabels([car(100, 100, 1, 0)]);
  expect(right.y).toBe(100);
  expect(right.x - 44 / 2).toBeGreaterThan(100 + 5);
});

test('cars nose to tail: no label covers another, and the first in the list always has one', () => {
  for (const [stepX, stepY, nx, ny] of [[16, 0, 0, -1], [0, 16, 1, 0], [11, 11, Math.SQRT1_2, -Math.SQRT1_2], [0, 0, 0, -1]]) {
    const spots = placeLabels(Array.from({ length: 22 }, (_, i) => car(i * stepX, i * stepY, nx, ny)));
    expect(spots[0].row).toBe(0); // right beside it
    const shown = spots.filter(Boolean);
    expect(shown.length).toBeGreaterThan(2);
    expect(apart(shown)).toBe(true);
  }
});

test('a label that would have to move out of sight isn’t written', () => {
  const pair = [car(100, 100, 1, 0), car(100, 104, 1, 0)];
  const [first, second] = placeLabels(pair);
  expect(second.x).toBeGreaterThan(first.x + 44);
  expect(placeLabels(pair, ({ x, w }) => x + w / 2 < 170)).toEqual([first, null]);
});
