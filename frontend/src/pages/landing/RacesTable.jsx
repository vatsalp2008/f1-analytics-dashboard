import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import CircuitOutline from '../../components/rosso/CircuitOutline';
import { gsap, ScrollTrigger, useGSAP } from '../../utils/motion';
import { pad2, SEASON } from '../../utils/race-format';

const clamp01 = (v) => Math.max(0.02, Math.min(1, v));

export default function RacesTable({ season, reduced }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const a = season.aggregate;

  useGSAP(() => {
    if (reduced) return;
    const rows = gsap.utils.toArray('tbody tr', ref.current);
    const bars = gsap.utils.toArray('.bar i', ref.current);
    gsap.set(rows, { autoAlpha: 0, y: 14 });
    gsap.set(bars, { scaleX: 0 });
    ScrollTrigger.create({
      trigger: ref.current.querySelector('tbody'), start: 'top 85%', once: true,
      onEnter: () => {
        gsap.to(rows, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.035, ease: 'power2.out' });
        bars.forEach((b, i) => gsap.to(b, { scaleX: Number(b.dataset.w), duration: 1, delay: 0.2 + i * 0.035, ease: 'power3.out' }));
      },
    });
  }, { scope: ref, dependencies: [reduced] });

  return (
    <section className="block wrap" id="races" ref={ref}>
      <p className="kicker reveal">Every race, scored</p>
      <div className="sec-head reveal"><h2>All {a.races} races</h2><span className="sp" /><span className="view-all">Model vs finish-where-you-started</span></div>

      <div className="verdict reveal">
        <div className="glass">
          <small>Rank correlation with the real order</small>
          <b>{a.rho.toFixed(2)}<span className="vs">vs</span><span style={{ color: 'var(--muted)' }}>{a.gridRho.toFixed(2)}</span></b>
          <small style={{ marginTop: 8 }}>model · starting grid</small>
        </div>
        <div className="glass">
          <small>Podium finishers called, per race</small>
          <b>{a.top3.toFixed(1)}<span className="vs">vs</span><span style={{ color: 'var(--muted)' }}>{a.gridTop3.toFixed(1)}</span></b>
          <small style={{ marginTop: 8 }}>out of 3 · model · starting grid</small>
        </div>
        <div className="glass">
          <small>Races where the model beat the grid</small>
          <b>{a.modelBeatsGrid}<span className="vs">of</span>{a.races}</b>
          <small style={{ marginTop: 8 }}>on rank correlation</small>
        </div>
      </div>

      <div className="tbl-scroll reveal">
        <table className="tbl">
          <thead>
            <tr><th>Rd</th><th>Grand Prix</th><th className="mini">Circuit</th><th>Model rank correlation <span className="legend-tick" aria-hidden="true" /> grid</th><th>Podium called</th><th className="c-err">Avg error</th></tr>
          </thead>
          <tbody>
            {season.races.map((r) => (
              <tr key={r.round} onClick={() => navigate(`/race/${SEASON}/${r.round}`)}>
                <td className="rd">{pad2(r.round)}</td>
                <td className="gp"><a href={`${import.meta.env.BASE_URL}race/${SEASON}/${r.round}`} onClick={(e) => { e.preventDefault(); navigate(`/race/${SEASON}/${r.round}`); }}><b>{r.short}</b></a><span>{r.locality}</span></td>
                <td className="mini"><CircuitOutline circuit={r.circuit} soft /></td>
                <td>
                  <div className="barcell">
                    <span>{r.metrics.rho.toFixed(2)}</span>
                    <div className="bar" title={`Model ${r.metrics.rho.toFixed(2)} · grid ${r.metrics.gridRho.toFixed(2)}`}>
                      <i data-w={clamp01(r.metrics.rho)} style={{ transform: `scaleX(${clamp01(r.metrics.rho)})` }} />
                      <span className="tick" style={{ left: `${clamp01(r.metrics.gridRho) * 100}%` }} />
                    </div>
                  </div>
                </td>
                <td><div className="dots" aria-label={`${r.metrics.top3} of 3`}>{[0, 1, 2].map((i) => <i key={i} className={i < r.metrics.top3 ? 'on' : ''} />)}</div></td>
                <td className="mono c-err">{r.metrics.mae.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tbl-note reveal">
        Rank correlation compares a predicted order with the real one: 1.0 is perfect, 0 is no better than chance.
        The red bar is the model; the white tick <span className="legend-tick" aria-hidden="true" /> is simply the starting grid
        (&quot;everyone finishes where they started&quot;), the baseline any prediction has to beat. Average error is how many places
        a driver finished from where the model put them. Click a race to play it.
      </p>
    </section>
  );
}
