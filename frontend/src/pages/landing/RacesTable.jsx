import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CircuitOutline from '../../components/rosso/CircuitOutline';
import { gsap, ScrollTrigger, useGSAP } from '../../utils/motion';
import { formatDay, pad2, seasonPath } from '../../utils/race-format';

const clamp01 = (v) => Math.max(0.02, Math.min(1, v));

/** Model vs grid for every exported season: did the model survive the 2026 rule reset? */
function SeasonCompare({ index, current }) {
  const rows = index.seasons.filter((s) => s.aggregate);
  if (rows.length < 2) return null;
  return (
    <div className="season-compare reveal">
      <h3>Season by season</h3>
      <div className="tbl-scroll">
      <table className="tbl compact">
        <thead><tr><th>Season</th><th className="c-n">Races</th><th>Rank correlation</th><th>Podium called /3</th><th>Model beat the grid</th></tr></thead>
        <tbody>
          {rows.map(({ season, aggregate: a }) => (
            <tr key={season} className={season === current ? 'on' : ''}>
              <td><Link to={seasonPath(season, index.default)} aria-current={season === current ? 'page' : undefined}>{season}</Link></td>
              <td className="mono c-n">{a.races}</td>
              <td className="mono"><b>{a.rho.toFixed(2)}</b> <span className="vs">vs grid</span> {a.gridRho.toFixed(2)}</td>
              <td className="mono"><b>{a.top3.toFixed(1)}</b> <span className="vs">vs grid</span> {a.gridTop3.toFixed(1)}</td>
              <td className="mono">{a.modelBeatsGrid} of {a.races}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}

const UPCOMING = { predicted: "Model's call is in: make yours", scheduled: 'Prediction published after qualifying' };

export default function RacesTable({ season, index, reduced }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const a = season.aggregate;
  const year = season.season;

  useGSAP(() => {
    if (reduced) return;
    const rows = gsap.utils.toArray('.tbl-scroll tbody tr', ref.current);
    const bars = gsap.utils.toArray('.bar i', ref.current);
    gsap.set(rows, { autoAlpha: 0, y: 14 });
    gsap.set(bars, { scaleX: 0 });
    ScrollTrigger.create({
      trigger: ref.current.querySelector('.tbl-scroll tbody'), start: 'top 85%', once: true,
      onEnter: () => {
        gsap.to(rows, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.035, ease: 'power2.out' });
        bars.forEach((b, i) => gsap.to(b, { scaleX: Number(b.dataset.w), duration: 1, delay: 0.2 + i * 0.035, ease: 'power3.out' }));
      },
    });
  }, { scope: ref, dependencies: [reduced] });

  return (
    <section className="block wrap" id="races" ref={ref}>
      <p className="kicker reveal">Every race, scored</p>
      <div className="sec-head reveal"><h2>{a.races === season.races.length ? `All ${a.races} races` : `${a.races} races scored`}</h2><span className="sp" /><span className="view-all">Model vs finish-where-you-started</span></div>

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
            {season.races.map((r) => (r.status !== 'completed' ? (
              <tr key={r.round} className={`upcoming${r.status === 'predicted' ? ' live' : ''}`}
                onClick={r.status === 'predicted' ? () => navigate(`/race/${year}/${r.round}`) : undefined}>
                <td className="rd">{pad2(r.round)}</td>
                <td className="gp">
                  {r.status === 'predicted'
                    ? <Link to={`/race/${year}/${r.round}`}><b>{r.short}</b></Link>
                    : <b>{r.short}</b>}
                  <span>{r.locality} · {formatDay(r.date)}</span>
                </td>
                <td className="mini"><CircuitOutline circuit={r.circuit} soft /></td>
                <td colSpan={3} className="note-cell">{UPCOMING[r.status]}</td>
              </tr>
            ) : (
              <tr key={r.round} onClick={() => navigate(`/race/${year}/${r.round}`)}>
                <td className="rd">{pad2(r.round)}</td>
                <td className="gp"><Link to={`/race/${year}/${r.round}`}><b>{r.short}</b></Link><span>{r.locality}</span></td>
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
            )))}
          </tbody>
        </table>
      </div>
      <p className="tbl-note reveal">
        Rank correlation compares a predicted order with the real one: 1.0 is perfect, 0 is no better than chance.
        The red bar is the model; the white tick <span className="legend-tick" aria-hidden="true" /> is simply the starting grid
        (&quot;everyone finishes where they started&quot;), the baseline any prediction has to beat. Average error is how many places
        a driver finished from where the model put them. Click a race to play it.
      </p>
      {index && <SeasonCompare index={index} current={year} />}
    </section>
  );
}
