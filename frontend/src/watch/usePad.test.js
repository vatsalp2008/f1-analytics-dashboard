import { covered } from './usePad';

const box = (left, top, right, bottom) => ({ left, top, right, bottom });
const WINDOW = box(0, 0, 1440, 900);

test('panels at the sides and controls along the bottom are kept clear of the track', () => {
  const pad = covered(WINDOW, [box(20, 90, 270, 780), box(1130, 90, 1420, 700), box(20, 800, 1420, 880)]);
  expect(pad).toEqual({ left: 280, right: 320, bottom: 110 });
});

test('a panel that isn’t over the picture, or isn’t shown, takes nothing', () => {
  const picture = box(0, 60, 390, 420);
  expect(covered(picture, [box(0, 420, 390, 560), box(0, 600, 390, 1400), box(0, 0, 0, 0)])).toEqual({ left: 0, right: 0, bottom: 0 });
});

test('the widest panel on a side counts', () => {
  expect(covered(WINDOW, [box(20, 90, 270, 300), box(20, 320, 330, 700)]).left).toBe(340);
});
