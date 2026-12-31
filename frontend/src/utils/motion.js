import { useEffect, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export { gsap, ScrollTrigger, useGSAP };

export const EASE = { out: 'power3.out', inOut: 'power2.inOut', snap: 'back.out(2.5)' };

const QUERY = '(prefers-reduced-motion: reduce)';

/** True when the visitor asked their OS for less motion; updates live. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia(QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const onChange = (e) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** Animate a number from 0 to its value inside a GSAP timeline. */
export function countUp(tl, el, to, { decimals = 0, duration = 1.3, at = 0 } = {}) {
  if (!el) return;
  const state = { v: 0 };
  el.textContent = (0).toFixed(decimals);
  tl.to(state, { v: to, duration, ease: 'power2.out', onUpdate: () => { el.textContent = state.v.toFixed(decimals); } }, at);
}

/** Safe localStorage helpers (private mode or blocked storage must not break the page). */
export function readStore(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
export function writeStore(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the pick simply isn't remembered */
  }
}
