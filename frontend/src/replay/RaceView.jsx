import { useEffect, useRef } from 'react';
import FlatView from './engine/FlatView';

const SLOW = 1 / 22; // seconds a frame: slower than this, the flat map is the better picture
let flatOnly = false; // once found to be needed, for the rest of the visit

/** 3D if the browser can, else the flat map. three.js is only downloaded here. */
async function openView(box, model, options) {
  if (!flatOnly) {
    try {
      const [{ default: TrackView }] = await Promise.all([import('./engine/TrackView'), document.fonts.load('700 54px Archivo')]);
      return new TrackView(box, model, options);
    } catch {
      flatOnly = true;
      box.replaceChildren();
    }
  }
  return new FlatView(box, model, options);
}

/**
 * The picture of a race, driven by a RacePlayer. It rests while it's off screen
 * or in a background tab. `inset` keeps that many pixels clear on the left.
 */
export default function RaceView({ player, driver, accent, reduced, labels = 'leaders', inset = 0 }) {
  const box = useRef(null);
  const view = useRef(null);

  useEffect(() => {
    let live = true;
    let frame = 0;
    let onScreen = true;
    const node = box.current;
    const options = { accent, favourite: driver, reduced, labels, inset: Number(node.dataset.inset) };
    const watcher = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
    watcher.observe(node);

    const run = (opened) => {
      view.current = opened;
      opened.onFree = () => player.set({ mode: 'free' });
      let mode = 'track';
      let shown = null;
      let moving = 0; // when the picture last had a reason to change
      let before = performance.now();
      let settled = before + 1500; // the page is still busy just after opening
      const pace = [];
      const tick = (now) => {
        if (!live) return;
        frame = requestAnimationFrame(tick);
        const dt = (now - before) / 1000;
        before = now;
        if (!onScreen || document.hidden || dt > 0.5) { settled = now + 500; return; }
        player.tick(Math.min(0.05, dt), now);
        if (player.mode !== mode) {
          mode = player.mode;
          if (mode !== 'free') opened.setMode(mode);
          moving = now;
        }
        if (player.t !== shown || mode === 'free') moving = now;
        shown = player.t;
        if (reduced && now - moving > 2500) return; // paused, and the camera has arrived
        opened.render(player.t, Math.min(0.05, dt));
        if (opened instanceof FlatView || now < settled || pace.length === 90) return;
        pace.push(dt);
        if (pace.length === 90 && pace.sort((a, b) => a - b)[45] > SLOW) {
          flatOnly = true;
          cancelAnimationFrame(frame);
          opened.dispose();
          run(new FlatView(node, player.model, options));
        }
      };
      frame = requestAnimationFrame(tick);
    };
    openView(node, player.model, options).then((opened) => {
      if (live) run(opened);
      else opened.dispose();
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      watcher.disconnect();
      view.current?.dispose();
      view.current = null;
    };
  }, [player, driver, accent, reduced, labels]);

  useEffect(() => { view.current?.setInset(inset); }, [inset]);

  return <div className="race-view" ref={box} data-inset={inset} />;
}
