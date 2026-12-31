import { useRef } from 'react';
import { gsap, ScrollTrigger, countUp, useGSAP } from '../../utils/motion';
import { imageUrl } from '../../utils/data-source';
import { isClassified, SEASON } from '../../utils/race-format';

const PHOTOS = {
  LEC: ['img/lec-monza.webp', "Charles Leclerc's Ferrari in Monza qualifying, 2025"],
  HAM: ['img/ham-monza.webp', "Lewis Hamilton's Ferrari in Monza qualifying, 2025"],
};

/** Real finishing position (solid red) and the model's predicted position (dashed) for every round. */
function Sparkline({ rounds, total }) {
  const W = 520; const H = 100; const px = 8; const top = 8; const bot = 18; const MAXP = 20;
  const x = (rd) => px + ((rd - 1) / Math.max(1, total - 1)) * (W - 2 * px);
  const y = (p) => top + ((Math.min(p, MAXP) - 1) / (MAXP - 1)) * (H - top - bot);
  let real = ''; let pen = false; let model = ''; let mpen = false;
  const dots = []; const marks = [];
  rounds.forEach((r) => {
    if (isClassified(r.finish)) {
      real += `${pen ? 'L' : 'M'}${x(r.round).toFixed(1)},${y(Number(r.finish)).toFixed(1)} `; pen = true;
      if (Number(r.finish) <= 3) dots.push(<circle key={`d${r.round}`} className="pd" cx={x(r.round)} cy={y(Number(r.finish))} r="3.5" />);
    } else {
      pen = false;
      marks.push(<text key={`m${r.round}`} className="nc" x={x(r.round)} y={H - 2} textAnchor="middle">{r.finish === 'DSQ' ? 'DSQ' : '×'}</text>);
    }
    if (r.predicted) { model += `${mpen ? 'L' : 'M'}${x(r.round).toFixed(1)},${y(r.predicted).toFixed(1)} `; mpen = true; } else mpen = false;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Real finishing position and the model's predicted position in each race">
      <rect className="pz" x="0" y={top - 4} width={W} height={(y(3) - top + 8).toFixed(1)} rx="3" />
      <line className="grid" x1="0" x2={W} y1={y(10)} y2={y(10)} />
      <text x={W} y={top + 3} textAnchor="end">P1</text>
      <text x={W} y={y(10) - 3} textAnchor="end">P10</text>
      <path className="model" d={model} />
      <path className="real sl" pathLength="1" d={real} />
      {dots}{marks}
    </svg>
  );
}

function DriverCard({ code, d, total }) {
  const [src, alt] = PHOTOS[code];
  const offBy = d.avgModelError;
  return (
    <article className="dcard tilt">
      <div className="ph"><img src={imageUrl(src)} alt={alt} loading="lazy" /><div className="tags"><span className="chip red">{d.team}</span><span className="chip">{SEASON}</span></div><span className="num">{d.number}</span></div>
      <div className="who"><h3>{d.name}</h3><p className="team">{d.races} races · best finish P{d.bestFinish} · {d.notClassified} not classified</p></div>
      <div className="dstats">
        <div><b data-count={d.podiums}>{d.podiums}</b><small>Podiums</small></div>
        <div><b>P<span data-count={d.avgFinish} data-dec="2">{d.avgFinish.toFixed(2)}</span></b><small>Avg finish</small></div>
        <div><b>P<span data-count={d.avgPredicted} data-dec="2">{d.avgPredicted.toFixed(2)}</span></b><small>Model expected</small></div>
        <div><b data-count={offBy} data-dec="1">{offBy.toFixed(1)}</b><small>Model off by (places)</small></div>
      </div>
      <div className="spark"><Sparkline rounds={d.rounds} total={total} /></div>
      <div className="spark-cap"><span className="k-real">Real finish</span><span className="k-model">Model&apos;s call</span><span>Round 1 → {total}</span></div>
      <p className="note">
        The model expected {d.name.split(' ').slice(-1)[0]} around <b>P{Math.round(d.avgPredicted)}</b> and the real average was <b>P{d.avgFinish.toFixed(1)}</b>;
        race by race it was off by <b>{offBy.toFixed(1)} places</b> on average.
      </p>
    </article>
  );
}

export default function DriverCards({ season, reduced }) {
  const ref = useRef(null);
  // Scale by round number, not race count, so a missing round can't push the line off the card.
  const total = Math.max(...season.races.map((r) => r.round));

  useGSAP(() => {
    if (reduced) return;
    gsap.utils.toArray('.dcard', ref.current).forEach((card, i) => {
      gsap.set(card, { y: 60, autoAlpha: 0 });
      gsap.set(card.querySelector('.sl'), { strokeDasharray: 1, strokeDashoffset: 1 });
      gsap.set(card.querySelectorAll('.pd'), { scale: 0, transformOrigin: 'center' });
      ScrollTrigger.create({
        trigger: card, start: 'top 85%', once: true,
        onEnter: () => {
          const t = gsap.timeline({ delay: i * 0.12 });
          t.to(card, { y: 0, autoAlpha: 1, duration: 0.9, ease: 'power3.out' });
          t.to(card.querySelector('.sl'), { strokeDashoffset: 0, duration: 2, ease: 'power2.inOut' }, '-=0.4');
          t.to(card.querySelectorAll('.pd'), { scale: 1, duration: 0.4, stagger: 0.08, ease: 'back.out(3)' }, '-=1.2');
          card.querySelectorAll('[data-count]').forEach((el) => countUp(t, el, Number(el.dataset.count), { decimals: Number(el.dataset.dec || 0), at: 0.4 }));
        },
      });
    });
  }, { scope: ref, dependencies: [reduced] });

  return (
    <section className="block wrap" id="drivers" ref={ref} style={{ paddingTop: 10 }}>
      <p className="kicker reveal">The drivers</p>
      <div className="sec-head reveal"><h2>#16 &amp; #44</h2><span className="sp" /><span className="chip yellow">Real results · real model calls</span></div>
      <div className="lens">
        {['LEC', 'HAM'].map((code) => season.drivers[code] && <DriverCard key={code} code={code} d={season.drivers[code]} total={total} />)}
      </div>
    </section>
  );
}
