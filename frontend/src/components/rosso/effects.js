import { useEffect } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '../../utils/motion';

const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

/** Cursor spotlight + slight 3D tilt on every `.tilt` element inside `scopeRef`. */
export function useTilt(scopeRef, reduced, deps = []) {
  useEffect(() => {
    const root = scopeRef.current;
    if (!root || !finePointer()) return undefined;
    const cleanups = [...root.querySelectorAll('.tilt')].map((el) => {
      gsap.set(el, { transformPerspective: 900 });
      const rx = gsap.quickTo(el, 'rotationX', { duration: 0.6, ease: 'power3' });
      const ry = gsap.quickTo(el, 'rotationY', { duration: 0.6, ease: 'power3' });
      const move = (e) => {
        const b = el.getBoundingClientRect();
        const px = (e.clientX - b.left) / b.width;
        const py = (e.clientY - b.top) / b.height;
        el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
        if (!reduced) { rx((0.5 - py) * 5); ry((px - 0.5) * 7); }
      };
      const leave = () => { rx(0); ry(0); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerleave', leave);
      return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
    });
    return () => cleanups.forEach((fn) => fn());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeRef, reduced, ...deps]);
}

/** Fade/slide `.reveal` children in as they scroll into view. No-op for reduced motion. */
export function useReveal(scopeRef, reduced, deps = []) {
  useGSAP(() => {
    if (reduced) return;
    const els = gsap.utils.toArray('.reveal', scopeRef.current);
    if (!els.length) return;
    gsap.set(els, { y: 40, autoAlpha: 0 });
    ScrollTrigger.batch(els, {
      start: 'top 88%',
      once: true,
      onEnter: (batch) => gsap.to(batch, { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.08, ease: 'power3.out' }),
    });
  }, { scope: scopeRef, dependencies: [reduced, ...deps] });
}
