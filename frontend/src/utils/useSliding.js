import { useLayoutEffect, useRef } from 'react';

const TIME = 480; // milliseconds

/**
 * Slide a list's rows to their new places whenever their order changes. `order` is
 * what each child of `list` stands for, in turn. A row that is overtaken on its way
 * goes on from where it is.
 */
export function useSliding(list, order, still) {
  const rows = useRef(new Map()); // {place, slide, by}: where each was, and how it is still moving there
  useLayoutEffect(() => {
    const height = list.current.children[0]?.offsetHeight ?? 0;
    order.forEach((id, place) => {
      const was = rows.current.get(id);
      if (still || !was || was.place === place) {
        if (!was || was.place !== place) rows.current.set(id, { place });
        return;
      }
      const left = was.slide?.playState === 'running' ? was.by * (1 - was.slide.effect.getComputedTiming().progress) : 0;
      const by = (was.place - place) * height + left;
      was.slide?.cancel();
      const slide = list.current.children[place].animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: TIME, easing: 'cubic-bezier(.2, .8, .2, 1)' });
      rows.current.set(id, { place, slide, by });
    });
  });
}
