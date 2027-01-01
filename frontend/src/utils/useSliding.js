import { useLayoutEffect, useRef } from 'react';

const TIME = 480; // milliseconds

/**
 * Slide a list's or a grid's children to their new places whenever their order changes. `order` is
 * what each child of `list` stands for, in turn, and they're all the same size. One that is overtaken on
 * its way goes on from where it is.
 */
export function useSliding(list, order, still) {
  const rows = useRef(new Map()); // {place, slide, by}: where each was, and how it is still moving there
  useLayoutEffect(() => {
    const cells = list.current.children;
    const spot = (place) => {
      const cell = cells[Math.min(place, cells.length - 1)];
      return [cell.offsetLeft, cell.offsetTop];
    };
    order.forEach((id, place) => {
      const was = rows.current.get(id);
      if (still || !was || was.place === place) {
        if (!was || was.place !== place) rows.current.set(id, { place });
        return;
      }
      const left = was.slide?.playState === 'running' ? 1 - was.slide.effect.getComputedTiming().progress : 0;
      const [from, to] = [spot(was.place), spot(place)];
      const by = [0, 1].map((axis) => from[axis] - to[axis] + (left && was.by[axis] * left));
      was.slide?.cancel();
      const slide = cells[place].animate([{ transform: `translate(${by[0]}px, ${by[1]}px)` }, { transform: 'none' }], { duration: TIME, easing: 'cubic-bezier(.2, .8, .2, 1)' });
      rows.current.set(id, { place, slide, by });
    });
  });
}
