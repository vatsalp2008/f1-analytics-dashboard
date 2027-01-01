import { useEffect, useRef } from 'react';
import { leadUp } from '../replay/story';

/** What each key does, for the help panel too. */
export const KEYS = [
  ['Space', 'Play or pause'],
  ['← →', 'Back or forward 10 seconds'],
  ['Shift ← →', 'Previous or next lap'],
  ['↑ ↓', 'Faster or slower'],
  ['N P', 'Next or previous moment'],
  ['C', 'Change camera'],
  ['M', 'Flat map or 3D'],
  ['?', 'This list'],
];
const CAMERAS = ['track', 'follow', 'free'];

/** The moment to jump to from `t`: the next one still to come, or the last one that has been. */
export function nextMoment(moments, t, by) {
  return by > 0 ? moments.find((m) => leadUp(m) > t + 1) : moments.findLast((m) => leadUp(m) < t - 3);
}

/** Keyboard controls for the whole page. They stay out of the way of text fields, menus and focused buttons. */
export function useKeys(player, { moments, onJump, onHelp }) {
  const latest = useRef(null);
  useEffect(() => { latest.current = { moments, onJump, onHelp }; });
  useEffect(() => {
    const press = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      const { target: at } = e;
      if (at.closest('select, textarea, input:not([type="range"])')) return;
      if (e.key === ' ' && at.closest('button, a')) return; // that presses the button
      const { moments: list, onJump: jump, onHelp: help } = latest.current;
      const key = e.key.toLowerCase();
      const sideways = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const upright = { ArrowDown: -1, ArrowUp: 1 }[e.key];
      const moment = { n: 1, p: -1 }[key];
      if (key === ' ' || key === 'k') player.toggle();
      else if (sideways) e.shiftKey ? player.skipLap(sideways) : player.skip(sideways * 10);
      else if (upright && !at.closest('.scroller')) player.changeSpeed(upright);
      else if (moment) { const m = nextMoment(list, player.t, moment); if (m) jump(m); }
      else if (key === 'c') {
        const cameras = player.flat ? CAMERAS.slice(0, 2) : CAMERAS;
        player.setMode(cameras[(cameras.indexOf(player.mode) + 1) % cameras.length]);
      }
      else if (key === 'm' && !player.no3d) player.setFlat(!player.flat);
      else if (key === '?') help();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [player]);
}
