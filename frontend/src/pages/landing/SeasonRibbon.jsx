import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import CircuitOutline from '../../components/rosso/CircuitOutline';
import { ChevronLeft, ChevronRight } from '../../components/rosso/Icons';
import { gsap, ScrollTrigger, useGSAP } from '../../utils/motion';
import { useFavorite } from '../../utils/favorite';
import { bestOf, FERRARI, finishClass, finishLabel, formatDay, pad2 } from '../../utils/race-format';

/** Mouse drag-to-scroll that doesn't turn a drag into a click on the card underneath. */
function useDragScroll(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let down = false; let moved = false; let sx = 0; let sl = 0;
    const onDown = (e) => { if (e.pointerType !== 'mouse') return; down = true; moved = false; sx = e.clientX; sl = el.scrollLeft; };
    const onMove = (e) => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 4) { moved = true; el.classList.add('drag'); }
      el.scrollLeft = sl - dx;
    };
    const onUp = () => { if (!down) return; down = false; el.classList.remove('drag'); };
    const onClick = (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    el.addEventListener('click', onClick, true);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      el.removeEventListener('click', onClick, true);
    };
  }, [ref]);
}

const STATUS_NOTE = {
  predicted: "Model's call is in",
  scheduled: 'Prediction after qualifying',
};

export default function SeasonRibbon({ season, reduced }) {
  const ref = useRef(null);
  const ribbon = useRef(null);
  useDragScroll(ribbon);
  const year = season.season;
  const fav = useFavorite();
  const showFav = fav && !FERRARI.includes(fav) && season.drivers[fav];
  const codes = [...FERRARI, ...(showFav ? [fav] : [])];
  const rounds = Object.fromEntries(codes.map((c) => [c, season.drivers[c]?.rounds || []]));
  const finishOf = (code, round) => rounds[code].find((r) => r.round === round)?.finish;

  useGSAP(() => {
    if (reduced) return;
    const cells = gsap.utils.toArray('.heat > *', ref.current);
    const cards = gsap.utils.toArray('.rib', ref.current);
    const outlines = gsap.utils.toArray('.rib .outline-path', ref.current);
    gsap.set(cells, { scaleY: 0 });
    gsap.set(cards, { x: 60, autoAlpha: 0 });
    gsap.set(outlines, { strokeDasharray: 1, strokeDashoffset: 1 });
    ScrollTrigger.create({
      trigger: ref.current.querySelector('.heat'), start: 'top 88%', once: true,
      onEnter: () => {
        gsap.to(cells, { scaleY: 1, duration: 0.6, stagger: 0.03, ease: 'power3.out' });
        gsap.to(cards, { x: 0, autoAlpha: 1, duration: 0.7, stagger: 0.05, ease: 'power3.out', delay: 0.2 });
        gsap.to(outlines, { strokeDashoffset: 0, duration: 1.4, stagger: 0.05, delay: 0.5, ease: 'power2.inOut' });
      },
    });
  }, { scope: ref, dependencies: [reduced] });

  const scrollBy = (dir) => ribbon.current?.scrollBy({ left: dir * 246 * 3, behavior: reduced ? 'auto' : 'smooth' });

  return (
    <section className="block wrap" id="season" ref={ref} style={{ paddingTop: 40 }}>
      <p className="kicker reveal">Race by race</p>
      <div className="sec-head reveal">
        <h2>Ferrari&apos;s {year}</h2><span className="sp" />
        <span className="view-all">Drag, or pick a race to play it</span>
        <button className="round" type="button" onClick={() => scrollBy(-1)} aria-label="Scroll back"><ChevronLeft /></button>
        <button className="round" type="button" onClick={() => scrollBy(1)} aria-label="Scroll forward"><ChevronRight /></button>
      </div>
      <div className="heat" aria-label="Best Ferrari finish in each race" style={{ '--n': season.races.length }}>
        {season.races.map((r) => {
          if (r.status === 'scheduled') return <span key={r.round} className="up" title={`${r.short}: ${formatDay(r.date)}`} />;
          if (r.status === 'predicted') {
            return <Link key={r.round} to={`/race/${year}/${r.round}`} className="up next" title={`${r.short}: model's call is in`} aria-label={`${r.short}, prediction published`} />;
          }
          const best = bestOf(rounds, r.round);
          const label = `${r.short}, best Ferrari finish ${best < 99 ? `P${best}` : 'not classified'}`;
          return <Link key={r.round} to={`/race/${year}/${r.round}`} className={best <= 3 ? 'pod' : best <= 10 ? 'pts' : ''} title={label} aria-label={label} />;
        })}
      </div>
      <div className="heat-cap"><span className="c-pod">Ferrari on the podium</span><span className="c-pts">Ferrari in the points</span><span>Outside the points</span></div>
      <div className="ribbon" ref={ribbon} tabIndex={0} aria-label={`Ferrari's ${year} races`}>
        {season.races.map((r) => {
          const head = (
            <>
              <div className="tags"><span className="chip">Rd {pad2(r.round)}</span><span className="chip">{r.locality}</span></div>
              <p className="gpname">{r.short}</p>
              <CircuitOutline circuit={r.circuit} />
            </>
          );
          if (r.status !== 'completed') {
            const body = (
              <>
                {head}
                <p className="when">{formatDay(r.date)}</p>
                <p className={`acc${r.status === 'predicted' ? ' live' : ''}`}>{STATUS_NOTE[r.status]}</p>
                {r.status === 'predicted' && <p className="cta-mini">Make your call →</p>}
              </>
            );
            return r.status === 'predicted'
              ? <Link key={r.round} to={`/race/${year}/${r.round}`} className="rib glass tilt upcoming live" draggable="false">{body}</Link>
              : <div key={r.round} className="rib glass upcoming">{body}</div>;
          }
          const best = bestOf(rounds, r.round);
          return (
            <Link key={r.round} to={`/race/${year}/${r.round}`} className={`rib glass tilt${best <= 3 ? ' best-pod' : ''}`} draggable="false">
              {head}
              <div className="res">
                {codes.map((c) => {
                  const f = finishOf(c, r.round);
                  return <div key={c} className={c === fav ? 'fav' : undefined}>{c}{c === fav && <i className="star" aria-label="your driver">★</i>} <span className={`pos ${finishClass(f)}`}>{finishLabel(f)}</span></div>;
                })}
              </div>
              <p className="acc">model corr {r.metrics.rho.toFixed(2)} · grid {r.metrics.gridRho.toFixed(2)}</p>
              <p className="cta-mini">Make your call →</p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
