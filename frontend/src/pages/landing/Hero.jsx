import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { countUp, gsap, useGSAP } from '../../utils/motion';
import { imageUrl } from '../../utils/data-source';
import { FEATURED_ROUND, SEASON } from '../../utils/race-format';
import { ArrowRight, ArrowUpRight } from '../../components/rosso/Icons';

export default function Hero({ season, ready, reduced }) {
  const ref = useRef(null);
  const lec = season.drivers.LEC;
  const ham = season.drivers.HAM;

  useGSAP(() => {
    if (!ready || reduced) return;
    const tl = gsap.timeline();
    tl.fromTo('.hero-media img', { scale: 1.16, filter: 'brightness(0.3) saturate(0.7)' },
      { scale: 1, filter: 'brightness(1) saturate(1)', duration: 2.6, ease: 'power3.out' }, 0);
    tl.from('.hero-copy .tags .chip', { y: 12, autoAlpha: 0, stagger: 0.06, duration: 0.5 }, 0.3);
    tl.from('h1 .line > span', { yPercent: 115, duration: 1.05, stagger: 0.11, ease: 'power4.out' }, 0.4);
    tl.from('.lead', { y: 16, autoAlpha: 0, duration: 0.7 }, 0.95);
    // fromTo (not from): buttons have CSS transitions on opacity/transform, which would
    // otherwise be captured mid-flight as the end state when React re-runs effects.
    tl.fromTo('.cta-row > *', { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.08, duration: 0.5 }, 1.1);
    tl.from('.stat', { y: 22, autoAlpha: 0, stagger: 0.1, duration: 0.6, ease: 'power3.out' }, 1.2);
    gsap.utils.toArray('[data-count]', ref.current).forEach((el) =>
      countUp(tl, el, Number(el.dataset.count), { decimals: Number(el.dataset.dec || 0), at: 1.25 }));
    gsap.to('.hero-media', { yPercent: 10, ease: 'none', scrollTrigger: { trigger: ref.current, start: 'top top', end: 'bottom top', scrub: true } });
  }, { scope: ref, dependencies: [ready, reduced] });

  return (
    <section className="hero" ref={ref} id="top">
      <div className="hero-media"><img src={imageUrl('img/hero-suzuka.webp')} alt="Lewis Hamilton's Ferrari at Suzuka, 2025" fetchPriority="high" /></div>
      <div className="hero-shade" />
      <div className="hero-copy wrap">
        <div className="tags"><span className="chip red">Fan edition</span><span className="chip">#16 · #44</span><span className="chip">{SEASON}</span></div>
        <h1>
          <span className="line"><span>Can a model call</span></span>
          <span className="line"><span><em>Ferrari&apos;s</em> Sunday?</span></span>
        </h1>
        <p className="lead">
          Follow Leclerc and Hamilton through all {season.aggregate.races} races of {SEASON}, then try to call the podium
          before the model, and before the starting grid, does.
        </p>
        <div className="cta-row">
          <Link className="btn btn-red" to={`/race/${SEASON}/${FEATURED_ROUND}`}>Make your Ferrari call <ArrowRight /></Link>
          <a className="btn btn-glass" href="#season">See the season <ArrowUpRight /></a>
        </div>
        <div className="stats">
          <div className="stat glass"><b><span data-count={lec.podiums}>{lec.podiums}</span></b><small>Leclerc podiums</small></div>
          <div className="stat glass"><b><span className="u">P</span><span data-count={lec.avgFinish} data-dec="2">{lec.avgFinish.toFixed(2)}</span></b><small>Leclerc avg finish</small></div>
          <div className="stat glass"><b><span className="u">P</span><span data-count={ham.avgFinish} data-dec="2">{ham.avgFinish.toFixed(2)}</span></b><small>Hamilton avg finish</small></div>
        </div>
      </div>
    </section>
  );
}
