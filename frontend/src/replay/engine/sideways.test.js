import { Sideways } from './sideways';

const car = (driven, pits = false) => ({ driven, pits });

describe('Sideways', () => {
  it('lines the grid up two abreast, then lets it close up', () => {
    const side = new Sideways(4, [2, 0, 3, 1], 5000);
    const grid = [car(-0.01), car(-0.02), car(-0.005), car(-0.015)].map((c, i) => ({ ...c, driven: [-0.004, -0.012, 0, -0.008][i] }));
    const at = [...side.update(-3, grid)];
    expect(Math.sign(at[2])).toBe(-Math.sign(at[0]));
    expect(Math.sign(at[3])).toBe(Math.sign(at[2]));
    expect(Math.abs(at[2])).toBeGreaterThan(3);
    for (let t = -3; t < 12; t += 0.05) side.update(t, [car(0.1), car(0.2), car(0.3), car(0.4)]);
    expect(Math.max(...side.offset.map(Math.abs))).toBeLessThan(0.1);
  });

  it('moves two cars apart when they are side by side, even across the line', () => {
    const side = new Sideways(2, [0, 1], 5000);
    for (let t = 60; t < 63; t += 0.05) side.update(t, [car(3.9999), car(4.0001)]);
    expect(Math.abs(side.offset[0] - side.offset[1])).toBeGreaterThan(4);
    for (let t = 63; t < 70; t += 0.05) side.update(t, [car(3.98), car(4.01)]);
    expect(Math.abs(side.offset[0] - side.offset[1])).toBeLessThan(0.1);
  });

  it('never pushes a car off the road, and leaves the pit lane and cars that have gone alone', () => {
    const side = new Sideways(6, [0, 1, 2, 3, 4, 5], 5000);
    for (let t = 60; t < 66; t += 0.05) side.update(t, [car(5), car(5), car(5), car(5), car(5, true), null]);
    expect(Math.max(...side.offset.slice(0, 4).map(Math.abs))).toBeLessThanOrEqual(9);
    expect(Math.abs(side.offset[4])).toBeLessThan(0.1);
  });
});
