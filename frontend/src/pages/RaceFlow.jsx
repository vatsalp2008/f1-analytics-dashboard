import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, MotionConfig, Reorder } from 'motion/react';
import CircuitOutline from '../components/rosso/CircuitOutline';
import { ArrowRight, ChevronLeft, ChevronRight, Close } from '../components/rosso/Icons';
import { imageUrl, loadRace, loadSeason } from '../utils/data-source';
import { countUp, gsap, readStore, useGSAP, useReducedMotion, writeStore } from '../utils/motion';
import { actualTop3, pickOutcome, podiumBreakdown, podiumScore } from '../utils/podium-score';
import { useChoice } from '../utils/choice';
import { FERRARI, finishLabel, formatDay, gridSlot, isClassified, pad2, raceDrivers } from '../utils/race-format';
import OldPage from './OldPage';

const MotionLi = motion.li;
const MotionDiv = motion.div;
const STEPS = ['Starting grid', 'Your call', "Model's call", 'What happened', 'Score'];
const SUFFIX = ['ST', 'ND', 'RD'];
const lastName = (name, code) => (name || code).split(' ').slice(-1)[0];

/* ── step 1: grid ─────────────────────────────────────────── */
function GridStep({ race, info, fav, reduced }) {
  const ref = useRef(null);
  useGSAP(() => {
    if (reduced) return;
    gsap.from('.gslot', { y: 30, autoAlpha: 0, duration: 0.5, stagger: 0.035, ease: 'power3.out' });
  }, { scope: ref });
  return (
    <div className="grid-formation" ref={ref} role="list" aria-label="Qualifying order">
      {race.grid.map((code, i) => (
        <div role="listitem" key={code} className={`gslot${FERRARI.includes(code) ? ' fer' : ''}${code === fav ? ' fav' : ''}`} style={{ '--team': info[code]?.color }}>
          <span className="p">P{i + 1}</span><span className="tb" /><span className="cd">{code}</span>
          <span className="nm">{lastName(info[code]?.name, code)}</span>
        </div>
      ))}
    </div>
  );
}

/* ── step 2: podium picker ────────────────────────────────── */
function PickStep({ race, info, pick, setPick, fav }) {
  const add = (code) => setPick((p) => (p.includes(code) || p.length >= 3 ? p : [...p, code]));
  const remove = (code) => setPick((p) => p.filter((c) => c !== code));
  const heart = () => setPick([...FERRARI, race.grid.find((c) => !FERRARI.includes(c))]);
  return (
    <div className="picker">
      <div className="my-podium glass">
        <h3>Your podium · drag to reorder</h3>
        <Reorder.Group axis="y" values={pick} onReorder={setPick} className="slots" as="ol">
          {pick.map((code, i) => (
            <Reorder.Item key={code} value={code} className="slot filled" style={{ '--team': info[code]?.color }}
              whileDrag={{ scale: 1.03, boxShadow: '0 18px 40px rgba(0,0,0,.45)' }}>
              <span className="rank">{i + 1}<sup>{SUFFIX[i]}</sup></span><span className="tb" />
              <span><span className="cd">{code}</span><span className="nm">{info[code]?.name}</span></span>
              <button type="button" className="x" onClick={() => remove(code)} aria-label={`Remove ${code}`}><Close /></button>
            </Reorder.Item>
          ))}
        </Reorder.Group>
        <ol className="slots" start={pick.length + 1} style={{ marginTop: pick.length ? 10 : 0 }}>
          {[...Array(3 - pick.length)].map((_, i) => (
            <li key={`empty${i}`} className="slot">
              <span className="rank">{pick.length + i + 1}<sup>{SUFFIX[pick.length + i]}</sup></span><span className="tb" />
              <span className="empty">Tap a driver</span><span />
            </li>
          ))}
        </ol>
        <div className="picker-actions">
          <button type="button" className="btn btn-glass btn-sm" onClick={heart}>Ferrari heart</button>
          <button type="button" className="btn btn-glass btn-sm" onClick={() => setPick([])} disabled={!pick.length}>Clear</button>
        </div>
      </div>
      <div className="pool">
        <h3>The grid · tap to add</h3>
        <div className="pool-list">
          {race.grid.map((code, i) => (
            <button key={code} type="button" className={`dchip${FERRARI.includes(code) ? ' fer' : ''}${code === fav ? ' fav' : ''}`} style={{ '--team': info[code]?.color }}
              disabled={pick.includes(code) || pick.length >= 3} onClick={() => add(code)} aria-label={`Add ${info[code]?.name || code}, starting P${i + 1}`}>
              <span className="p">P{i + 1}</span><span className="tb" /><span className="cd">{code}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── steps 3–4: animated order board ──────────────────────── */
function OrderBoard({ from, to, info, pick, mode, race, fav, reduced }) {
  // Start in the previous order, then re-sort so Motion animates every row to its new place.
  const [order, setOrder] = useState(reduced ? to : from);
  useEffect(() => {
    const t = setTimeout(() => setOrder(to), reduced ? 0 : 450);
    return () => clearTimeout(t);
  }, [to, reduced]);
  const top3 = actualTop3(race.result);
  const finishOf = Object.fromEntries(race.result.map((r) => [r.code, r.finish]));
  return (
    <ol className="order-board" style={{ '--rows': order.length }}>
      {order.map((code, i) => {
        const base = mode === 'model' ? race.grid : race.modelOrder;
        const delta = base.indexOf(code) === -1 ? null : base.indexOf(code) - i;
        const finish = finishOf[code];
        const youOutcome = mode === 'result' && pick.includes(code) ? pickOutcome(code, pick.indexOf(code), top3) : null;
        const modelOutcome = mode === 'result' ? pickOutcome(code, race.modelOrder.indexOf(code), top3) : null;
        return (
          <MotionLi layout transition={{ type: 'spring', stiffness: 260, damping: 32, delay: Math.min(i, 19) * 0.012 }} key={code}
            className={`orow${FERRARI.includes(code) ? ' fer' : ''}${pick.includes(code) ? ' mine' : ''}${code === fav ? ' fav' : ''}${i < 3 ? ' podium-row' : ''}${mode === 'result' && !isClassified(finish) ? ' nc' : ''}`}
            style={{ '--team': info[code]?.color }}>
            <span className="pn">{mode === 'result' && !isClassified(finish) ? finishLabel(finish) : `P${i + 1}`}</span>
            <span className="tb" /><span className="cd">{code}{code === fav && <i className="star" aria-label="your driver">★</i>}</span><span className="nm">{info[code]?.name}</span>
            <span className="flags">
              {pick.includes(code) && mode === 'model' && <i className="tg show podium">YOUR PICK</i>}
              {youOutcome && <i className={`tg show ${youOutcome}`}>YOU</i>}
              {modelOutcome && <i className={`tg show ${modelOutcome}`}>MODEL</i>}
            </span>
            <span className={`delta${delta > 0 ? ' up' : delta < 0 ? ' down' : ''}`} aria-hidden="true">{delta ? `${delta > 0 ? '▲' : '▼'}${Math.abs(delta)}` : delta === 0 ? '–' : ''}</span>
          </MotionLi>
        );
      })}
    </ol>
  );
}

/* ── step 5: lap-by-lap chart ─────────────────────────────── */
function PositionChart({ laps, pick, fav, reduced }) {
  const ref = useRef(null);
  const n = laps?.total || 0;
  const drivers = Object.keys(laps?.positions || {});
  const maxPos = Math.max(20, drivers.length);
  const W = 900; const H = 330; const L = 34; const R = 56; const T = 10; const B = 26;
  const x = (lap) => L + ((lap - 1) / Math.max(1, n - 1)) * (W - L - R);
  const y = (p) => T + ((p - 1) / (maxPos - 1)) * (H - T - B);
  const pathOf = (arr) => arr.reduce((d, p, i) => (p ? `${d}${d && arr[i - 1] ? 'L' : 'M'}${x(i + 1).toFixed(1)},${y(p).toFixed(1)}` : d), '');
  const lastOf = (arr) => { for (let i = arr.length - 1; i >= 0; i -= 1) if (arr[i]) return [i + 1, arr[i]]; return null; };
  const rank = (c) => (c === fav ? 3 : FERRARI.includes(c) ? 2 : pick.includes(c) ? 1 : 0);
  const tone = (c) => (c === fav ? ' fav' : FERRARI.includes(c) ? ' fer' : pick.includes(c) ? ' mine' : '');
  const ordered = [...drivers].sort((a, b) => rank(a) - rank(b));

  useGSAP(() => {
    if (reduced || !n) return;
    gsap.fromTo('.ln', { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 2.2, ease: 'power2.inOut', stagger: 0.02 });
    gsap.from('.lbl', { autoAlpha: 0, duration: 0.4, delay: 1.8, stagger: 0.05 });
  }, { scope: ref, dependencies: [n, reduced] });

  if (!n) return <p className="fine">Lap-by-lap positions aren&apos;t available for this race.</p>;
  return (
    <div className="pchart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Running order on every lap">
        {[...new Set([1, 5, 10, 15, 20, maxPos])].filter((p) => p <= maxPos).map((p) => (
          <g key={p}><line className="axis" x1={L} x2={W - R} y1={y(p)} y2={y(p)} /><text x={L - 8} y={y(p) + 3} textAnchor="end">P{p}</text></g>
        ))}
        <text x={L} y={H - 6}>Lap 1</text><text x={W - R} y={H - 6} textAnchor="end">Lap {n}</text>
        {ordered.map((c) => (
          <path key={c} pathLength="1" d={pathOf(laps.positions[c])} className={`ln${tone(c)}`} />
        ))}
        {ordered.filter((c) => rank(c) > 0).map((c) => {
          const end = lastOf(laps.positions[c]);
          return end && <text key={`l${c}`} className={`lbl${tone(c)}`} x={x(end[0]) + 6} y={y(end[1]) + 3}>{c}</text>;
        })}
      </svg>
      <div className="pchart-key"><span className="k-fer">Ferrari</span><span className="k-mine">Your picks</span>{fav && <span className="k-fav">Your driver</span>}<span>Everyone else</span></div>
      <p className="fine">Running order at the end of each lap, from OpenF1 lap timing.</p>
    </div>
  );
}

function ScoreStep({ race, info, pick, fav, reduced }) {
  const ref = useRef(null);
  const top3 = actualTop3(race.result);
  const scores = { you: podiumScore(pick, top3), model: podiumScore(race.modelOrder, top3), grid: podiumScore(race.grid, top3) };
  const best = Math.max(...Object.values(scores));
  const finishOf = Object.fromEntries(race.result.map((r) => [r.code, r.finish]));
  useGSAP(() => {
    if (reduced) return;
    const t = gsap.timeline();
    t.from('.score', { y: 16, autoAlpha: 0, stagger: 0.1, duration: 0.5, ease: 'back.out(2)' });
    gsap.utils.toArray('.score b', ref.current).forEach((el) => countUp(t, el, Number(el.dataset.v), { duration: 1, at: 0.2 }));
  }, { scope: ref });
  const verdict = scores.grid > scores.you && scores.grid > scores.model
    ? 'Copying the starting grid beat you both.'
    : scores.you > scores.model ? 'You beat the model.' : scores.you === scores.model ? 'Dead heat with the model.' : 'The model got you this time.';
  return (
    <div className="final" ref={ref}>
      <div className="panel glass">
        <h3>Podium points · {verdict}</h3>
        <div className="scores" style={{ marginTop: 0 }}>
          {[['you', 'You'], ['model', 'Model'], ['grid', 'Grid']].map(([k, label]) => (
            <div key={k} className={`score${scores[k] === best ? ' win' : ''}`}><small>{label}</small><b data-v={scores[k]}>{scores[k]}</b></div>
          ))}
        </div>
        <ul className="breakdown">
          {podiumBreakdown(pick, top3).map((b) => (
            <li key={b.driver}><span>{b.place}{SUFFIX[b.place - 1].toLowerCase()}: {info[b.driver]?.name || b.driver} → finished {finishLabel(finishOf[b.driver])}</span><b>+{b.points}</b></li>
          ))}
          <li><span>Real podium</span><b>{top3.join(' · ')}</b></li>
        </ul>
        <ul className="breakdown" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
          <li><span>Model rank correlation (whole field)</span><b>{race.metrics.rho.toFixed(2)}</b></li>
          <li><span>Starting grid rank correlation</span><b>{race.metrics.gridRho.toFixed(2)}</b></li>
          <li><span>Model average error</span><b>{race.metrics.mae.toFixed(1)} places</b></li>
        </ul>
      </div>
      <div className="panel glass">
        <h3>How the race unfolded</h3>
        <PositionChart laps={race.laps} pick={pick} fav={fav} reduced={reduced} />
      </div>
    </div>
  );
}

/* ── page ─────────────────────────────────────────────────── */
/** Remount per race so every piece of page state starts fresh. */
export default function RaceFlowRoute() {
  const { season, round } = useParams();
  return <OldPage><main><RaceFlow key={`${season}-${round}`} season={Number(season)} round={Number(round)} /></main></OldPage>;
}

function RaceFlow({ season, round }) {
  const reduced = useReducedMotion();
  const [race, setRace] = useState(null);
  const [seasonData, setSeasonData] = useState(null);
  const [error, setError] = useState(null);
  const [step, setStep] = useState(0);
  const storeKey = `rosso-pick-${season}-${round}`;
  const [pick, setPickState] = useState(() => readStore(storeKey, []));
  const headRef = useRef(null);
  const fav = useChoice()?.driver;
  const navigate = useNavigate();

  useEffect(() => {
    loadRace(season, round).then(setRace).catch((e) => setError(e.message));
    loadSeason(season).then(setSeasonData).catch(() => {});
  }, [season, round]);

  useEffect(() => { if (race) document.title = `${race.short} · Make your call · F1 Analytics`; }, [race]);

  const setPick = useCallback((next) => {
    setPickState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      writeStore(storeKey, value);
      return value;
    });
  }, [storeKey]);

  const info = useMemo(() => Object.fromEntries(raceDrivers(race).map((r) => [r.code, r])), [race]);
  const upcoming = race?.status === 'predicted';
  const canAdvance = (s) => s <= 1 || (pick.length === 3 && (s <= 2 || !upcoming));
  const go = (s) => { if (s >= 0 && s < STEPS.length && (s <= step || canAdvance(s))) setStep(s); };

  const onKey = useEffectEvent((e) => {
    if (e.target.closest?.('input, textarea, [role="slider"]')) return;
    if (e.key === 'ArrowRight') go(step + 1);
    if (e.key === 'ArrowLeft') go(step - 1);
  });
  useEffect(() => {
    const handler = (e) => onKey(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useGSAP(() => {
    if (!race || reduced) return;
    const t = gsap.timeline();
    t.from('.race-head .tags .chip', { y: 10, autoAlpha: 0, stagger: 0.05, duration: 0.4 });
    t.from('.race-head h1', { y: 24, autoAlpha: 0, duration: 0.7, ease: 'power3.out' }, 0.1);
    t.fromTo('.race-head .outline-path', { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.8, ease: 'power2.inOut' }, 0.2);
  }, { scope: headRef, dependencies: [race, reduced] });

  if (error) return <p className="status-msg">This race couldn’t be loaded. It may not exist, or the connection dropped.</p>;
  if (!race) return <p className="status-msg" aria-live="polite">Loading round {round}…</p>;

  // Races with a page: completed or with a published prediction.
  const rounds = seasonData?.races?.filter((r) => r.status !== 'scheduled').map((r) => r.round) || [];
  const prev = rounds.filter((r) => r < round).pop();
  const next = rounds.find((r) => r > round);
  const top3 = actualTop3(race.result);
  const finishOrder = [...race.result].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map((r) => r.code);
  const stepCopy = [
    ['The starting grid', `Qualifying order for the ${race.name}. Leclerc starts ${gridSlot(race.grid, 'LEC')}, Hamilton ${gridSlot(race.grid, 'HAM')}.`],
    ['Call the podium', 'Pick three drivers for P1, P2 and P3. Exact place scores 3, right driver in the wrong place scores 1.'],
    ["The model's call", `${upcoming ? 'Published after qualifying, before the race.' : 'Trained only on what was known before the start.'} It calls ${race.modelOrder.slice(0, 3).map((c) => lastName(info[c]?.name, c)).join(', ')}.`],
    ['What happened', upcoming ? 'Not raced yet.' : `The real podium: ${top3.map((c) => lastName(info[c]?.name, c)).join(', ')}. Tags show whose podium picks landed.`],
    ['The score', 'You against the model, and both against simply copying the starting grid.'],
  ];

  return (
    <MotionConfig reducedMotion="user">
      <header className="race-head" ref={headRef}>
        <div className="bg"><img src={imageUrl('img/hero-imola.webp')} alt="" /></div>
        <div className="shade" />
        <div className="wrap race-head-in">
          <div>
            <div className="tags">
              <span className="chip red">Round {pad2(race.round)}</span><span className="chip">{race.locality}</span>
              <span className="chip">{formatDay(race.date)} {race.season}</span>{race.hasSprint && <span className="chip yellow">Sprint weekend</span>}
              {upcoming && <span className="chip yellow">Model&apos;s call is in</span>}
              {upcoming && race.forecast && <span className="chip">Forecast {Math.round(race.forecast.temp)}°C · rain {Math.round(race.forecast.rain * 100)}%</span>}
            </div>
            <h1>{race.name}</h1>
            <p className="meta">{upcoming
              ? `Make your call now. The result and your score arrive after the race on ${formatDay(race.date)}.`
              : 'Make your call, then see what the model said and what really happened.'}</p>
            <div className="race-switch">
              {prev ? <Link className="round" to={`/race/${season}/${prev}`} aria-label="Previous race"><ChevronLeft /></Link> : <span className="round" aria-hidden="true" style={{ opacity: 0.3 }}><ChevronLeft /></span>}
              {next ? <Link className="round" to={`/race/${season}/${next}`} aria-label="Next race"><ChevronRight /></Link> : <span className="round" aria-hidden="true" style={{ opacity: 0.3 }}><ChevronRight /></span>}
              {seasonData && (
                <select className="race-list" aria-label={`Race in ${season}`} value={round} onChange={(e) => navigate(`/race/${season}/${e.target.value}`)}>
                  {seasonData.races.filter((r) => rounds.includes(r.round)).map((r) => <option key={r.round} value={r.round}>{r.round}. {r.name}</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="circ"><CircuitOutline circuit={race.circuit} label={`${race.circuit?.name || race.locality} layout`} /></div>
        </div>
      </header>

      <nav className="steps-bar" aria-label="Race steps">
        <ol className="wrap">
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? 'on' : i < step ? 'done' : ''}>
              <button type="button" onClick={() => go(i)} disabled={!(i <= step || canAdvance(i))} aria-current={i === step ? 'step' : undefined}>
                <span>{pad2(i + 1)}</span><b>{label}</b>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className="act wrap">
        <div className="act-head">
          <div><p className="kicker">Step {step + 1} of {STEPS.length}</p><h2>{stepCopy[step][0]}</h2><p>{stepCopy[step][1]}</p></div>
          <div className="act-nav">
            <button type="button" className="btn btn-glass btn-sm" onClick={() => go(step - 1)} disabled={step === 0}><ChevronLeft /> Back</button>
            {step < STEPS.length - 1 && !(upcoming && step === 2) ? (
              <button type="button" className="btn btn-red btn-sm" onClick={() => go(step + 1)} disabled={!canAdvance(step + 1)}>
                {step === 1 ? 'Lock it in' : 'Next'} <ArrowRight />
              </button>
            ) : next ? <Link className="btn btn-red btn-sm" to={`/race/${season}/${next}`}>Next race <ArrowRight /></Link> : null}
          </div>
        </div>
        <AnimatePresence mode="wait">
          <MotionDiv key={step} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35 }}>
            {step === 0 && <GridStep race={race} info={info} fav={fav} reduced={reduced} />}
            {step === 1 && <PickStep race={race} info={info} pick={pick} setPick={setPick} fav={fav} />}
            {step === 2 && <OrderBoard from={race.grid} to={race.modelOrder} info={info} pick={pick} mode="model" race={race} fav={fav} reduced={reduced} />}
            {step === 2 && upcoming && (
              <p className="locked glass">Your pick is saved on this device. Come back after the race on {formatDay(race.date)} to see what happened and how you, the model and the grid scored.</p>
            )}
            {step === 3 && <OrderBoard from={race.modelOrder} to={finishOrder} info={info} pick={pick} mode="result" race={race} fav={fav} reduced={reduced} />}
            {step === 4 && <ScoreStep race={race} info={info} pick={pick} fav={fav} reduced={reduced} />}
          </MotionDiv>
        </AnimatePresence>
      </section>
    </MotionConfig>
  );
}
