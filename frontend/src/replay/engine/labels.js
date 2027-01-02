/**
 * Where to write the drivers' names on the flat map: beside the road, on the outside
 * of the circuit, and never on top of one another.
 */
const ROWS = 3; // how far out a label may move to find room, in labels
const APART = 2; // pixels between two labels

/**
 * `cars` is a list of {x, y, nx, ny, r, w, h}, the most important first: a car's place in
 * pixels, the direction away from the road, how big its dot is, and the size of its label.
 * `clear` says whether a label would be in plain sight: one that has to move out must stay so.
 * Gives the middle of each label and how many rows out it had to go, or null where there's no room for it.
 */
export function placeLabels(cars, clear = () => true) {
  const taken = [];
  return cars.map(({ x, y, nx, ny, r, w, h }) => {
    const deep = Math.abs(nx) * w + Math.abs(ny) * h; // the label's size in that direction
    for (let row = 0; row < ROWS; row += 1) {
      const out = r + 5 + deep / 2 + row * (deep + APART + 1);
      const spot = { x: x + nx * out, y: y + ny * out, w, h, row };
      const free = taken.every((o) => Math.abs(o.x - spot.x) >= (o.w + w) / 2 + APART || Math.abs(o.y - spot.y) >= (o.h + h) / 2 + APART);
      if (!free || (row > 0 && !clear(spot))) continue;
      taken.push(spot);
      return spot;
    }
    return null;
  });
}
