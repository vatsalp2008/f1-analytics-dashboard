import { useEffect, useRef, useSyncExternalStore } from 'react';
import { readStore, writeStore } from '../utils/motion';
import FlatView from './engine/FlatView';

const CHOSEN = 'race-picture'; // '3d' or 'flat', once the visitor has said which they want
const SMOOTH = 1 / 40; // seconds a frame: slower than this, draw fewer pixels
const SLOW = 1 / 22; // and if it's still slower than this, the flat map is the better picture
const WATCHED = 70; // frames timed before deciding
const PATIENCE = 2; // or seconds, where that many would take longer
const FEWEST = 6; // frames, even then
const CATCH_UP = 0.25; // seconds a frame may move the race on: it keeps its speed down to four frames a second
const STILL = 6; // pixels: a press that moves less than this is a click, not a drag
let flatOnly = false; // once found to be needed, for the rest of the visit
let no3d = false; // the browser can't do it at all

/** 3D if the browser can, else the flat map. three.js is only downloaded here. */
async function openView(box, model, options, flat) {
  if (!flat && !no3d) {
    try {
      const [{ default: TrackView }] = await Promise.all([import('./engine/TrackView'), document.fonts.load('700 54px Archivo')]);
      return new TrackView(box, model, options);
    } catch {
      no3d = true;
      box.replaceChildren();
    }
  }
  return new FlatView(box, model, options);
}

/**
 * The picture of a race, driven by a RacePlayer. It rests while it's off screen
 * or in a background tab. `pad` keeps {left, right, top, bottom} pixels clear of
 * the track, `explore` lets the wheel zoom, and `onPick` is told which car was clicked.
 */
export default function RaceView({ player, driver, accent, reduced, labels = 'leaders', pad, explore = false, onPick }) {
  const box = useRef(null);
  const view = useRef(null);
  const room = useRef(pad);
  const pressed = useRef(null);
  const flat = useSyncExternalStore(player.subscribe, () => player.flat);

  useEffect(() => {
    if (flat === null) {
      const chosen = readStore(CHOSEN);
      player.set({ flat: no3d || (chosen ? chosen === 'flat' : flatOnly), no3d, insisted: Boolean(chosen) });
      return undefined;
    }
    if (player.insisted && !no3d) writeStore(CHOSEN, flat ? 'flat' : '3d');
    let live = true;
    let frame = 0;
    let onScreen = true;
    const node = box.current;
    const watcher = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
    watcher.observe(node);
    const giveUp = () => { flatOnly = true; player.set({ flat: true }); };

    const run = (opened) => {
      view.current = opened;
      opened.onFree = () => player.setMode('free');
      opened.onLost = giveUp;
      let mode = 'track';
      let target = null;
      let shown = null;
      let moving = 0; // when the picture last had a reason to change
      opened.onResize = () => { moving = performance.now(); };
      let before = performance.now();
      let settled = before + 1500; // the page is still busy just after opening
      let timing = !(opened instanceof FlatView); // until it's clear how fast this device is
      let pace = [];
      const tick = (now) => {
        if (!live) return;
        frame = requestAnimationFrame(tick);
        const dt = (now - before) / 1000;
        before = now;
        if (!onScreen || document.hidden) { settled = now + 500; return; }
        player.tick(Math.min(CATCH_UP, dt), now);
        if (player.target !== target) {
          target = player.target;
          opened.follow(target);
          moving = now;
        }
        if (player.mode !== mode) {
          mode = player.mode;
          opened.setMode(mode);
          moving = now;
        }
        if (player.t !== shown || mode === 'free') moving = now;
        shown = player.t;
        if (reduced && now - moving > 2500) return; // paused, and the camera has arrived
        opened.render(player.t, Math.min(0.05, dt));
        if (!timing || now < settled) return;
        pace.push(dt);
        const enough = pace.length === WATCHED || (pace.length >= FEWEST && pace.reduce((a, b) => a + b) > PATIENCE);
        if (!enough) return;
        const usual = [...pace].sort((a, b) => a - b)[Math.floor(pace.length / 2)];
        if (usual > SMOOTH && opened.coarser()) {
          pace = [];
          settled = now + 300;
          return;
        }
        timing = false;
        if (usual > SLOW && !player.insisted) giveUp();
      };
      frame = requestAnimationFrame(tick);
    };
    openView(node, player.model, { accent, favourite: driver, reduced, labels, explore, pad: room.current }, flat).then((opened) => {
      if (live && (flat || !no3d)) { run(opened); return; }
      opened.dispose();
      if (live) player.set({ flat: true, no3d }); // and so this opens again, as the flat map
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      watcher.disconnect();
      view.current?.dispose();
      view.current = null;
    };
  }, [player, flat, driver, accent, reduced, labels, explore]);

  useEffect(() => {
    room.current = pad;
    view.current?.setPad(pad);
  }, [pad]);

  const carUnder = (e) => {
    const edge = box.current.getBoundingClientRect();
    return view.current?.carAt(e.clientX - edge.left, e.clientY - edge.top) ?? null;
  };
  const picking = onPick && {
    onPointerDown: (e) => { pressed.current = [e.clientX, e.clientY]; },
    onPointerMove: (e) => { if (!e.buttons) box.current.style.cursor = carUnder(e) !== null ? 'pointer' : ''; },
    onPointerUp: (e) => {
      const [x, y] = pressed.current ?? [Infinity, 0];
      const car = Math.hypot(e.clientX - x, e.clientY - y) < STILL ? carUnder(e) : null;
      if (car !== null) onPick(car);
    },
  };
  return <div className="race-view" ref={box} role="img" aria-label="The race, on a map of the circuit" {...picking} />;
}
