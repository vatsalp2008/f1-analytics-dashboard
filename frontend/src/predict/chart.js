/** Shapes for the lap chart. No drawing here. */

/** One line a driver, from the grid to the flag or to the lap they stopped on: {code: 'M…'} */
export function linesOf(orders, x, y) {
  const lines = {};
  orders.forEach(({ order, out }, lap) => order.forEach((code, i) => {
    if (!out.has(code)) lines[code] = `${lines[code] ? `${lines[code]}L` : 'M'}${x(lap).toFixed(1)},${y(i + 1).toFixed(1)}`;
  }));
  return lines;
}

/** Where labels go that want to be at these heights, from the top down, if none may be closer than `gap` or lower than `lowest`. */
export function apart(heights, gap, lowest) {
  const placed = [];
  for (const h of heights) placed.push(Math.max(h, placed.length ? placed.at(-1) + gap : h));
  let most = lowest;
  for (let i = placed.length - 1; i >= 0; i -= 1) {
    placed[i] = Math.min(placed[i], most);
    most = placed[i] - gap;
  }
  return placed;
}
