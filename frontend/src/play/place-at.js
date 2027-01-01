/**
 * Which cell of the grid `list` the pointer is at, counted from 0: past them all over the `bin`, and null if it's over
 * neither. It goes by where cells belong, because they may still be sliding there.
 */
export function placeAt(list, bin, { clientX, clientY }) {
  const within = (el) => {
    const box = el?.getBoundingClientRect();
    return box && clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
  };
  if (within(bin)) return Infinity;
  if (!within(list)) return null;
  const { left, top } = list.getBoundingClientRect();
  const [first, second] = list.children;
  const across = second.offsetLeft - first.offsetLeft;
  const row = [...list.children].find((cell) => cell.offsetTop > first.offsetTop);
  const columns = row ? [...list.children].indexOf(row) : list.children.length;
  const down = row ? row.offsetTop - first.offsetTop : first.offsetHeight;
  return Math.min(columns - 1, Math.floor((clientX - left) / across)) + columns * Math.floor((clientY - top) / down);
}
