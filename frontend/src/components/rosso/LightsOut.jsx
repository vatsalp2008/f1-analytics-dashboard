import { useRef, useState } from 'react';
import { gsap, useGSAP } from '../../utils/motion';

const SEEN_KEY = 'rosso-intro-seen';

function seenThisSession() {
  try { return window.sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}
function markSeen() {
  try { window.sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ }
}

/**
 * Five red lights come on one by one, then go out and reveal the page.
 * Plays once per browser session; skipped entirely for reduced motion.
 * `onReveal` fires as the overlay starts to fade so the hero can animate in under it.
 */
export default function LightsOut({ reduced, onReveal }) {
  const ref = useRef(null);
  const [show, setShow] = useState(() => !reduced && !seenThisSession());
  const revealed = useRef(false);

  const reveal = () => {
    if (!revealed.current) { revealed.current = true; onReveal?.(); }
  };
  const finish = () => { markSeen(); reveal(); setShow(false); };

  useGSAP(() => {
    if (!show) { reveal(); return; }
    const lamps = gsap.utils.toArray('.lamp', ref.current);
    const cap = ref.current.querySelector('p');
    const tl = gsap.timeline({ onComplete: finish });
    tl.from('.gantry', { y: 18, autoAlpha: 0, duration: 0.5, ease: 'power3.out' });
    lamps.forEach((lamp, i) => tl.to(lamp, { '--on': 1, duration: 0.12 }, i ? '+=0.3' : '+=0.25'));
    tl.to({}, { duration: 0.75 });
    tl.to(lamps, { '--on': 0, duration: 0.06 });
    tl.call(() => { cap.textContent = 'Lights out'; });
    tl.call(reveal, null, '+=0.25');
    tl.to(ref.current, { autoAlpha: 0, duration: 0.6, ease: 'power2.inOut' });
  }, { scope: ref, dependencies: [show] });

  if (!show) return null;
  return (
    <div className="intro" ref={ref}>
      <div className="gantry" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i className="lamp" key={i} />)}</div>
      <p aria-hidden="true">Starting sequence</p>
      <button className="skip" type="button" onClick={finish}>Skip intro</button>
    </div>
  );
}
