import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { countUp, gsap, ScrollTrigger, useGSAP } from '../../utils/motion';
import { actualTop3, pickOutcome, podiumScore } from '../../utils/podium-score';
import { FERRARI, gridSlot, pad2 } from '../../utils/race-format';
import { ArrowRight, Replay } from '../../components/rosso/Icons';

const ROW = 54; // row height 46 + gap 8 (see .tboard)
const lastName = (race, code) => (race.result.find((r) => r.code === code)?.name || code).split(' ').slice(-1)[0];

/** Real grid / model / result for one race, plus a Ferrari fan's "heart" pick. */
function buildTeaser(race) {
  const finishOrder = [...race.result].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map((r) => r.code);
  const top3 = actualTop3(race.result);
  const heart = [...FERRARI, race.grid.find((c) => !FERRARI.includes(c))];
  const orders = {
    grid: race.grid,
    heart: [...heart, ...race.grid.filter((c) => !heart.includes(c))],
    model: race.modelOrder,
    result: finishOrder,
  };
  const codes = [...new Set([...FERRARI, ...top3, ...race.modelOrder.slice(0, 3), ...race.grid.slice(0, 3)])].slice(0, 7);
  const info = Object.fromEntries(race.result.map((r) => [r.code, r]));
  const name = (c) => lastName(race, c);
  const phases = [
    { key: 'grid', label: 'Starting grid', cap: `Leclerc starts ${gridSlot(race.grid, 'LEC')}, Hamilton ${gridSlot(race.grid, 'HAM')}.` },
    { key: 'heart', label: "A fan's call", cap: `The heart says Leclerc and Hamilton, one-two, with ${name(heart[2])} third.` },
    { key: 'model', label: "Model's call", cap: `The model calls ${race.modelOrder.slice(0, 3).map(name).join(', ')}.` },
    { key: 'result', label: 'What happened', cap: `The real podium: ${top3.map(name).join(', ')}.` },
    { key: 'result', label: 'Score', cap: '3 points for the exact place, 1 for the right driver in the wrong place.' },
  ];
  const scores = { heart: podiumScore(heart, top3), model: podiumScore(race.modelOrder, top3), grid: podiumScore(race.grid, top3) };
  return { orders, codes, info, phases, top3, heart, scores };
}

export default function HeartVsModel({ race, reduced }) {
  const ref = useRef(null);
  const tl = useRef(null);
  const data = useMemo(() => buildTeaser(race), [race]);
  const [phase, setPhase] = useState(reduced ? 4 : 0);
  const key = data.phases[phase].key;
  const rankIn = (order, code) => { const i = order.indexOf(code); return i === -1 ? 99 : i; };
  const boardOrder = (k) => [...data.codes].sort((a, b) => rankIn(data.orders[k], a) - rankIn(data.orders[k], b));

  const place = (k) => {
    const order = boardOrder(k);
    gsap.utils.toArray('.trow', ref.current).forEach((row) => gsap.set(row, { y: order.indexOf(row.dataset.code) * ROW }));
  };

  // Initial row positions (the component is remounted when reduced-motion changes).
  useLayoutEffect(() => { place(reduced ? 'result' : 'grid'); }, [data, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const { contextSafe } = useGSAP({ scope: ref });
  // Built on demand (never during render) so GSAP can clean the timeline up with the component.
  const play = () => contextSafe(runPlay)();
  function runPlay() {
    tl.current?.kill();
    setPhase(0);
    place('grid');
    const t = gsap.timeline();
    ['heart', 'model', 'result'].forEach((k, i) => {
      t.to({}, { duration: 1.3 });
      t.call(() => setPhase(i + 1));
      const order = boardOrder(k);
      t.to(gsap.utils.toArray('.trow', ref.current), { y: (_, row) => order.indexOf(row.dataset.code) * ROW, duration: 0.9, ease: 'power3.inOut', stagger: 0.035 });
    });
    t.to({}, { duration: 1.4 });
    t.call(() => setPhase(4));
    tl.current = t;
  }

  useGSAP(() => {
    if (reduced) return;
    ScrollTrigger.create({ trigger: ref.current.querySelector('.tboard'), start: 'top 75%', once: true, onEnter: () => play() });
  }, { scope: ref, dependencies: [reduced, data] });

  useEffect(() => {
    if (phase !== 4 || reduced) return;
    const t = gsap.timeline();
    gsap.utils.toArray('.score b', ref.current).forEach((el) => countUp(t, el, Number(el.dataset.v), { duration: 1, at: 0 }));
  }, [phase, reduced]);

  const order = boardOrder(key);
  const showTags = phase >= 3;
  const winner = Object.entries(data.scores).sort((a, b) => b[1] - a[1])[0][0];

  return (
    <section className="wrap" id="flow" ref={ref} style={{ paddingBottom: 90 }}>
      <div className="flow glass reveal">
        <div>
          <p className="kicker">Round {pad2(race.round)} · {race.locality}</p>
          <h2>Heart vs model</h2>
          <ol className="rail">
            {data.phases.map((p, i) => (
              <li key={p.label} className={i === phase ? 'on' : i < phase ? 'done' : ''}><span>{pad2(i + 1)}</span>{p.label}</li>
            ))}
          </ol>
          <p className="phase-cap" aria-live="polite">{data.phases[phase].cap}</p>
          <div className="cta-row" style={{ marginTop: 16 }}>
            <Link className="btn btn-red btn-sm" to={`/race/${race.season}/${race.round}`}>Make your own call <ArrowRight /></Link>
            <button className="btn btn-glass btn-sm" type="button" onClick={() => (reduced ? setPhase(4) : play())}><Replay /> Replay</button>
          </div>
          <p className="fine">Real {race.short} grid, model prediction and result. The &quot;fan&apos;s call&quot; is an example pick.</p>
        </div>
        <div>
          <div className="board-head"><b>{data.phases[phase].label}</b><span>Podium zone</span></div>
          <div className="tboard" style={{ height: data.codes.length * ROW - 8 }}>
            <div className="zone" aria-hidden="true" />
            {data.codes.map((code) => {
              const d = data.info[code] || {};
              const pickList = key === 'heart' ? data.heart : key === 'model' ? data.orders.model : [];
              const heartOutcome = showTags ? pickOutcome(code, data.heart.indexOf(code), data.top3) : null;
              const modelOutcome = showTags ? pickOutcome(code, data.orders.model.indexOf(code), data.top3) : null;
              const fullPos = rankIn(data.orders[key], code) + 1;
              const finish = key === 'result' ? d.finish : null;
              return (
                <div key={code} data-code={code} style={{ '--team': d.color }}
                  className={`trow${FERRARI.includes(code) ? ' fer' : showTags && data.top3.includes(code) ? '' : ' muted'}${pickList.slice(0, 3).includes(code) ? ' pick' : ''}`}>
                  <span className="pn">{finish && !/^\d+$/.test(finish) ? finish : `P${fullPos}`}</span>
                  <span className="tb" />
                  <span className="cd">{code}</span>
                  <span className="nm">{d.name}</span>
                  <span>
                    <i className={`tg${heartOutcome ? ` show ${heartOutcome}` : ''}`}>FAN</i>
                    <i className={`tg${modelOutcome ? ` show ${modelOutcome}` : ''}`}>MODEL</i>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="scores">
            {[['heart', "Fan's call"], ['model', 'Model'], ['grid', 'Grid']].map(([k, label]) => (
              <div key={k} className={`score${phase === 4 && winner === k ? ' win' : ''}`}>
                <small>{label}</small><b data-v={data.scores[k]}>{phase === 4 ? data.scores[k] : 0}</b>
              </div>
            ))}
          </div>
          <span className="visually-hidden">Board order: {order.join(', ')}</span>
        </div>
      </div>
    </section>
  );
}
