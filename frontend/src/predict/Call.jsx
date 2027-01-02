import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from '../components/Icons';
import StartLights from '../components/StartLights';
import { howLong } from '../dashboard/facts';
import { useNow } from '../dashboard/useNow';
import { teamByData } from '../teams';
import { driverImage, loadCalendar, loadReplayIndex, useLoaded } from '../utils/data-source';
import { ordinal } from '../utils/format';
import { pickOutcome, podiumScore } from '../utils/podium-score';
import { formatDay } from '../utils/race-format';
import Board from './Board';
import { callId, heartCall, nextToCall, NO_CALL, putOn, saveCall, takeOff, useCalls } from './calls';
import { boldest, raceFacts, startOf } from './facts';
import LapChart from './LapChart';
import Name from '../components/Name';
import Podium from '../components/Podium';
import Scores from './Scores';
import { useCarry } from '../utils/useCarry';
import { useRaceClock } from './useRaceClock';
import { afterwards, agreement, verdict } from './words';

const STEPS = ['Your call', 'The model', 'The race', 'The score'];
const [CALL, MODEL, RACE, SCORE] = [0, 1, 2, 3];

/** How long until an upcoming race, and the weather it's expected in. */
function Ahead({ race }) {
  const start = startOf(useLoaded(loadCalendar, 'calendar'), race);
  const now = useNow(60000);
  return (
    <p className="ahead">
      {start > now ? <span>Lights out in <b>{howLong(start - now)}</b></span> : <span>The race is on {formatDay(race.date)}</span>}
      {race.forecast && <span><b>{Math.round(race.forecast.temp)}°C</b>, {Math.round(race.forecast.rain * 100)}% chance of rain</span>}
    </p>
  );
}

/** Where the model goes its own way, and how it gets to an order. */
function Boldest({ race, names }) {
  return (
    <div className="boldest">
      <h3>Its boldest calls</h3>
      <ol>
        {boldest(race.grid, race.modelOrder).map(({ code, from, to }) => (
          <li key={code} className="panel"><img src={driverImage(code)} alt="" /><b><Name code={code} names={names} /></b><span>{ordinal(from)} to {ordinal(to)}</span></li>
        ))}
      </ol>
      <p>It ranks everyone from qualifying{race.forecast ? ', recent form and the forecast' : ' and recent form, without having seen the race'}. <Link className="link" to={`/predict/${race.season}`}>How good is it?</Link></p>
    </div>
  );
}

/**
 * One race to call: qualifying on the board and a podium to fill, then the model's, the race itself and the score.
 * `step` is the one on show, of STEPS. The page keeps it, because the wall changes with it.
 */
export default function Call({ race, seasons, team, driver, step, onStep, reduced }) {
  const id = callId(race.season, race.round);
  const calls = useCalls();
  const { pick, step: reached } = calls[id] ?? NO_CALL;
  const navigate = useNavigate();
  const { rows, names, colors, clocked, timed, scale, laps, official } = useMemo(() => raceFacts(race, seasons), [race, seasons]);
  const mine = useMemo(() => Object.fromEntries(race.grid.flatMap((code) => {
    if (code === driver) return [[code, 'driver']];
    return team && teamByData(rows[code].team) === team ? [[code, 'team']] : [];
  })), [race, rows, team, driver]);
  const upcoming = !official;
  const replay = useLoaded(loadReplayIndex, 'replays')?.some((r) => r.season === race.season && r.round === race.round);
  const locked = reached > CALL;
  const choosing = step === CALL && !locked;
  const missing = pick.filter((code) => !code).length;

  // ── choosing
  const [aimed, setAimed] = useState(null); // the step the visitor wants to fill next, if they've said
  const [maybe, setMaybe] = useState(null); // the driver being pointed at
  const armed = !choosing || !missing ? null : aimed !== null && !pick[aimed] ? aimed : pick.indexOf(null);
  const save = (next) => { if (!locked) saveCall(id, { pick: next, step: CALL }); };
  const put = (code, at) => {
    save(putOn(pick, code, at));
    setAimed(null);
  };
  const pressDriver = (code) => {
    if (pick.includes(code)) save(takeOff(pick, code));
    else if (armed !== null) put(code, armed);
  };
  const pressStep = (at) => {
    if (pick[at]) save(takeOff(pick, pick[at]));
    setAimed(at);
  };
  const { carried, figure, hold } = useCarry((code, at) => {
    if (at !== null) put(code, at);
    else if (pick.includes(code)) save(takeOff(pick, code));
  });
  const heart = useMemo(() => heartCall(race, team, driver), [race, team, driver]);

  // ── the race, and looking back at it
  const clock = useRaceClock(step === RACE, race.laps?.total ?? 0, reduced);
  const [lap, setLap] = useState(null); // the one the visitor is looking back at
  const over = step === SCORE || !laps || clock.phase === 'flag'; // without the laps there's only a result
  const on = step === SCORE ? lap : over ? null : clock.lap; // the lap on the board, null for the result
  const now = step < RACE ? null : on === null ? official : laps[on];
  const order = step === CALL ? race.grid : step === MODEL ? race.modelOrder : now.order;
  const podiums = { you: pick, model: race.modelOrder.slice(0, 3), quali: race.grid.slice(0, 3) };
  const standing = now?.order.slice(0, 3) ?? [];
  const real = official?.order.slice(0, 3) ?? [];
  const end = verdict(Object.fromEntries(Object.entries(podiums).map(([who, called]) => [who, podiumScore(called, real)])));
  const after = laps && afterwards(race, laps.at(-1).order, official.order, names);

  // ── moving on
  const show = (to) => {
    onStep(to);
    setLap(null);
    setMaybe(null);
    window.scrollTo({ top: 0 });
  };
  const go = (to) => {
    if (to > reached) saveCall(id, { pick, step: to });
    show(to);
  };
  const again = (kept) => {
    saveCall(id, { pick: kept, step: CALL });
    show(CALL);
  };
  const next = nextToCall(seasons, calls, race.season, race.round);
  const onward = next && [`Next: ${next.short}${next.season === race.season ? '' : ` ${next.season}`}`, () => navigate(`/predict/${next.season}/${next.round}`)];
  const main = {
    [CALL]: locked ? ['See the model’s call', () => go(MODEL)] : missing ? [['Pick one more', 'Pick two more', 'Pick three drivers'][missing - 1], null] : ['Lock it in', () => go(MODEL)],
    [MODEL]: upcoming ? onward : ['Start the race', () => go(RACE)],
    [RACE]: over ? ['See the score', () => go(SCORE)] : ['Skip to the flag', clock.skip],
    [SCORE]: onward,
  }[step];
  const onKey = useEffectEvent((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, select')) return;
    const to = step + ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? 0);
    if (to !== step && to >= CALL && to <= reached) go(to);
  });
  useEffect(() => {
    const listen = (e) => onKey(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const board = {
    [CALL]: ['quali', 'Qualifying', timed ? 'Purple is the quickest of everyone' : clocked ? 'No sector times were published' : 'The times aren’t in yet'],
    [MODEL]: ['model', 'The model’s order', 'And how far it moves each from qualifying'],
    [RACE]: ['race', on === null ? 'The result' : on ? `Lap ${on} of ${race.laps?.total}` : 'On the grid', 'Who called whom, and for which step'],
  }[Math.min(step, RACE)];
  const [title, more] = {
    [CALL]: [
      upcoming ? 'Call the podium' : 'Who made the podium?',
      locked ? 'Your call is locked in.' : missing ? <>Press <span className="drag">or drag </span>three drivers onto it. The right step scores 3 points, another step 1.</> : 'Happy with that? Lock it in, and see what the model says.',
    ],
    [MODEL]: ['The model’s call', agreement(pick, podiums.model, names)],
    [RACE]: over ? [`${names[real[0]]} wins`, after || `${names[real[1]]} is second and ${names[real[2]]} third.`] : [clock.phase === 'lights' ? 'Here we go' : `${names[standing[0]]} leads`, 'The points change as the order does.'],
    [SCORE]: [end.title, `${end.more} ${after ?? ''}`],
  }[step];

  return (
    <main className="call" data-step={step} data-ahead={upcoming || undefined} data-carrying={carried ? true : undefined} {...(choosing ? hold : {})}>
      <section className="scene" aria-label="The podium">
        <div className="say" aria-live={step === RACE && !over ? 'off' : 'polite'}>
          <h2 className="wide">{title}</h2>
          <p>{more}</p>
        </div>
        {step < SCORE && (
          <div className="podiums">
            {step <= MODEL && (
              <div className="place mine">
                <Podium label="Your podium" tone="mine" places={pick} names={names} armed={carried?.over ?? armed} maybe={carried?.code ?? (pick.includes(maybe) ? null : maybe)} onPress={choosing ? pressStep : undefined} />
                {step === MODEL && <p className="whose">You</p>}
              </div>
            )}
            {step === MODEL && <div className="place model"><Podium label="The model’s podium" tone="model" places={podiums.model} names={names} /><p className="whose">The model</p></div>}
            {step === RACE && <div className="place"><Podium label={over ? 'The podium' : 'The first three now'} tone="race" places={standing} names={names} colors={colors} /></div>}
          </div>
        )}
        {upcoming && <Ahead race={race} />}
        {choosing && (
          <p className="ways">
            {heart && <button type="button" className="key" onClick={() => save(heart)}>With my heart</button>}
            <button type="button" className="key" disabled={missing === 3} onClick={() => save(NO_CALL.pick)}>Clear</button>
          </p>
        )}
        {step === MODEL && <Boldest race={race} names={names} />}
        {step === MODEL && upcoming && (
          <p className="ways">
            <button type="button" className="key" onClick={() => again(pick)}>Change my call</button>
            <span>Saved on this device. Come back after the race for the score.</span>
          </p>
        )}
        {step >= RACE && <Scores calls={podiums} real={over ? real : standing} names={names} settled={over} />}
        {step === RACE && !over && clock.lap < 4 && <StartLights lit={clock.lit} out={clock.phase !== 'lights'} />}
        {step === SCORE && (
          <>
            {laps ? <LapChart orders={laps} picks={pick} names={names} lap={lap} onLap={setLap} /> : <p className="soft">How the race went, lap by lap, isn’t in yet.</p>}
            <p className="ways">
              {replay && <Link className="pill" to={`/replay/${race.season}/${race.round}`}>Watch this race</Link>}
              <Link className="pill" to={`/predict/${race.season}`}>How good is the model?</Link>
              <button type="button" className="text-key" onClick={() => again(NO_CALL.pick)}>Call it again</button>
            </p>
          </>
        )}
      </section>
      <Board
        kind={board[0]} title={board[1]} note={board[2]} rows={rows} order={order} out={now?.out} scale={scale} clocked={clocked} timed={timed} mine={mine} calls={podiums} full={!missing} still={reduced}
        outcome={now ? (code, i) => pickOutcome(code, i, standing) : undefined}
        onPress={choosing ? pressDriver : undefined} onPoint={setMaybe} onStep={put}
      />
      <ol className="steps" aria-label="Steps">
        {STEPS.map((name, i) => (
          <li key={name}>
            <button type="button" aria-current={i === step ? 'step' : undefined} disabled={i > Math.max(reached, step)} onClick={() => go(i)}><small>{i + 1}</small>{name}</button>
          </li>
        ))}
      </ol>
      <footer className="foot">
        {step === CALL && <ol className="faces" aria-hidden="true">{pick.map((code, i) => <li key={i} data-armed={armed === i || undefined}>{code ? <img src={driverImage(code)} alt="" /> : i + 1}</li>)}</ol>}
        {main && <button type="button" className="go" disabled={!main[1]} onClick={main[1] ?? undefined}>{main[0]}{main[1] && <ArrowRight />}</button>}
      </footer>
      {carried && <div className="carried" ref={figure} aria-hidden="true"><img src={driverImage(carried.code)} alt="" /></div>}
    </main>
  );
}
