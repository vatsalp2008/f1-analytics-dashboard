import { useLayoutEffect, useState } from 'react';

const GAP = 10; // pixels between the track and a panel

/**
 * How much of the picture lies behind the page's panels: at its sides, and along the bottom.
 * Everything here is a box as {left, right, top, bottom}, in pixels.
 */
export function covered(picture, panels) {
  const pad = { left: 0, right: 0, bottom: 0 };
  for (const p of panels) {
    const hidden = p.right <= p.left;
    const elsewhere = p.right <= picture.left || p.left >= picture.right || p.bottom <= picture.top || p.top >= picture.bottom;
    if (hidden || elsewhere) continue;
    const side = p.right - p.left > (picture.right - picture.left) * 0.7 ? 'bottom' : p.left + p.right < picture.left + picture.right ? 'left' : 'right';
    const depth = { left: p.right - picture.left, right: picture.right - p.left, bottom: picture.bottom - p.top }[side];
    pad[side] = Math.max(pad[side], Math.round(depth) + GAP);
  }
  return pad;
}

/** The pixels to keep clear of the track on each side. The style sheet says how many at the top, in --clear-top. */
export function usePad(screen, panels) {
  const [pad, setPad] = useState(null);
  useLayoutEffect(() => { // so that it stops before the page is taken away
    const measure = () => {
      const top = parseFloat(getComputedStyle(screen.current).getPropertyValue('--clear-top')) || 0;
      const next = { top, ...covered(screen.current.getBoundingClientRect(), panels.map((ref) => ref.current.getBoundingClientRect())) };
      setPad((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    const watcher = new ResizeObserver(measure);
    for (const ref of [screen, ...panels]) watcher.observe(ref.current);
    return () => watcher.disconnect();
    // the refs never change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return pad;
}
