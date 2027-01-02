import { useRef, useState } from 'react';

const STILL = 6; // pixels: a press that moves less than this is a click
const under = ({ clientX, clientY }) => {
  const drop = document.elementFromPoint(clientX, clientY)?.closest('[data-drop]')?.dataset.drop;
  return drop === undefined ? null : Number(drop);
};

/**
 * Pick a driver up with the mouse or a pen, from anything with data-driver, and set them down on anything
 * with data-drop, which is a number. Fingers press instead, because they also have to scroll.
 *
 * Put `hold` on an element around both, and `figure` on whatever should follow the pointer.
 * `carried` is {code, over}, `over` being the data-drop they're above, or null. `onDrop(code, over)` is told where they
 * were let go. Where things move out of the way of who is being carried, `spot(event)` says which place the pointer is at instead.
 */
export function useCarry(onDrop, spot = under) {
  const [carried, setCarried] = useState(null);
  const press = useRef(null);
  const node = useRef(null);
  const place = () => { if (node.current && press.current) node.current.style.transform = `translate(${press.current.x}px, ${press.current.y}px)`; };
  const figure = (el) => {
    node.current = el;
    place();
  };

  const onPointerDown = (e) => {
    press.current = null;
    const from = e.target.closest('[data-driver]');
    if (!from || e.button !== 0 || e.pointerType === 'touch') return;
    const held = { code: from.dataset.driver, x: e.clientX, y: e.clientY, moved: false };
    press.current = held;
    const move = (ev) => {
      if (!held.moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < STILL) return;
      Object.assign(held, { x: ev.clientX, y: ev.clientY, moved: true });
      const over = spot(ev);
      setCarried((was) => (was && was.over === over ? was : { code: held.code, over }));
      place();
    };
    const stop = () => {
      for (const [type, listener] of Object.entries(listeners)) window.removeEventListener(type, listener);
      setCarried(null);
      setTimeout(() => { if (press.current === held) press.current = null; }); // once the click that ends a drag has gone by
    };
    const listeners = {
      pointermove: move,
      pointerup: (ev) => {
        stop();
        if (held.moved) onDrop(held.code, spot(ev));
      },
      pointercancel: stop,
      keydown: (ev) => { if (ev.key === 'Escape') stop(); },
    };
    for (const [type, listener] of Object.entries(listeners)) window.addEventListener(type, listener);
  };
  const onClickCapture = (e) => {
    if (!press.current?.moved) return;
    e.preventDefault();
    e.stopPropagation();
  };
  return { carried, figure, hold: { onPointerDown, onClickCapture } };
}
