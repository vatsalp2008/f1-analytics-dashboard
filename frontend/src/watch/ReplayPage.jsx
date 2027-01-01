import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Close, Grid, Outline } from '../components/Icons';
import Stage from '../garage/Stage';
import { useArrivalFocus } from '../garage/useArrivalFocus';
import { loadReplay } from '../replay/load';
import { RacePlayer } from '../replay/player';
import RaceView from '../replay/RaceView';
import { driverStory, leadUp, raceStory } from '../replay/story';
import { FLAGS } from '../replay/words';
import { teamById, themeVars } from '../teams';
import { useChoice } from '../utils/choice';
import { imageUrl, loadCircuits, loadReplayIndex, useLoaded } from '../utils/data-source';
import { lastName } from '../utils/format';
import { gsap, useGSAP, useReducedMotion } from '../utils/motion';
import Deck from './Deck';
import DriverPanel from './DriverPanel';
import FinishCard from './FinishCard';
import MiniMap from './MiniMap';
import Moments from './Moments';
import Tower from './Tower';
import { KEYS, useKeys } from './useKeys';
import { usePad } from './usePad';
import '../styles/screen.css';
import '../styles/replay.css';

/** Five red lights, one a second, and out. */
function StartLights({ t }) {
  if (t >= 1.5) return null;
  const lit = t >= 0 ? 0 : Math.min(5, Math.floor(t + 5) + 1);
  return <div className="lights" role="img" aria-label={t < 0 ? 'The start lights' : 'Lights out'} data-out={t >= 0 || undefined}>{[1, 2, 3, 4, 5].map((n) => <i key={n} data-lit={n <= lit || undefined} />)}</div>;
}

function Help({ onClose }) {
  const ref = useRef(null);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog className="keys" ref={ref} aria-labelledby="help-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div>
        <h2 className="wide" id="help-title">Keyboard controls</h2>
        <button type="button" className="key icon" aria-label="Close" onClick={() => ref.current.close()}><Close /></button>
        <dl>{KEYS.map(([key, does]) => <div key={key}><dt>{key.split(' ').map((k) => <kbd key={k}>{k}</kbd>)}</dt><dd>{does}</dd></div>)}</dl>
        <p className="soft">Drag the picture to look around, scroll to zoom, and press a car or a name to follow it.</p>
      </div>
    </dialog>
  );
}

const TABS = [['order', 'Order'], ['driver', 'Driver'], ['moments', 'Moments']];

/**
 * One race, filling the window: the picture, and around it the order, a driver, what
 * happened and the controls. Where there isn't room for them all, tabs show one at a time.
 */
function Race({ model, race, next, driver, accent, reduced, params }) {
  const mine = model.index[driver] ?? null;
  const [player] = useState(() => {
    const asked = Number(params.get('t'));
    const car = model.index[params.get('driver')];
    return new RacePlayer(model, { playing: !reduced, ...(params.has('t') && Number.isFinite(asked) ? { t: asked } : {}), follow: car === undefined ? null : car === mine ? true : car });
  });
  const snapshot = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const { t, playing, base, target, flat, lap, caution } = snapshot;
  const order = model.orderAt(t);
  const subject = target ?? mine ?? order[0];
  const near = base === 'follow' && !flat && model.seen(subject, t); // the camera is down among the cars
  const [lens, setLens] = useState(mine === null ? 'race' : 'driver');
  const [helping, setHelping] = useState(false);
  const [tab, setTab] = useState('order');
  const names = useMemo(() => (car) => lastName(model.cars[car].name), [model]);
  const moments = useMemo(() => (lens === 'race' ? raceStory(model) : driverStory(model, subject)), [model, lens, subject]);
  const root = useRef(null);
  const [screen, tower, side, deck] = [useRef(null), useRef(null), useRef(null), useRef(null)];
  const pad = usePad(screen, [tower, side, deck]);
  const follow = (car) => player.follow(car === mine ? null : car);

  const jump = (m) => {
    if (m.car === undefined) player.setMode('track');
    else {
      follow(m.car);
      player.setSpeed(1);
    }
    player.seek(leadUp(m));
    player.play();
  };
  useKeys(player, { moments, onJump: jump, onHelp: () => setHelping(true) });

  useGSAP(() => {
    if (reduced) return;
    const opts = { autoAlpha: 0, duration: 0.7, ease: 'power3.out', clearProps: 'transform,opacity,visibility' };
    gsap.from('.tower', { ...opts, x: -60 });
    gsap.from('.right > *', { ...opts, x: 60, stagger: 0.08 });
    gsap.from('.deck > *', { ...opts, y: 60, delay: 0.1 }); // what's inside: the deck itself is being measured
    gsap.from('.screen', { opacity: 0, duration: 1.1, ease: 'power1.inOut', clearProps: 'opacity' });
  }, { scope: root });

  const link = () => {
    const query = new URLSearchParams({ t: Math.round(player.t) });
    if (base === 'follow') query.set('driver', model.cars[subject].code);
    return `${window.location.origin}${imageUrl(`replay/${race.season}/${race.round}`)}?${query}`;
  };
  const show = (next) => {
    setTab(next);
    const top = root.current.offsetTop;
    if (window.scrollY > top) window.scrollTo({ top }); // on phones the page may be scrolled some way down the last list
  };
  return (
    <main className="race" ref={root} data-near={near || undefined} data-flat={flat || undefined}>
      <div className="top">
        <div className="screen" ref={screen}>
          {pad && <RaceView player={player} driver={driver} accent={accent} reduced={reduced} pad={pad} explore onPick={follow} />}
          {pad && (
            <div className="clear" style={{ inset: `${pad.top}px ${pad.right}px ${pad.bottom}px ${pad.left}px` }}>
              {!model.story.green && <StartLights t={t} />}
              {caution && <p className="banner" data-flag={caution} aria-hidden="true">{FLAGS[caution]}</p>}
              {near && <MiniMap player={player} driver={driver} target={target} accent={accent} />}
              {model.estimated && <p className="filled">Positions worked out from lap times for much of this race</p>}
              {t >= player.end && !playing && <FinishCard model={model} race={race} next={next} mine={mine} onAgain={() => player.play()} />}
            </div>
          )}
        </div>
        <Deck
          ref={deck} player={player} snapshot={snapshot} moments={moments} names={names} lens={lens} link={link}
          followName={names(subject)} onJump={jump} onHelp={() => setHelping(true)}
        />
        <div className="tabs switch" role="group" aria-label="What to show">
          {TABS.map(([id, label]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => show(id)}>{label}</button>)}
        </div>
      </div>
      <div className="panels" data-tab={tab}>
        <div className="left" ref={tower}>
          <Tower model={model} t={t} lap={lap} caution={caution} mine={mine} followed={base === 'follow' ? subject : null} reduced={reduced} onFollow={follow} />
        </div>
        <div className="right" ref={side}>
          <DriverPanel model={model} car={subject} t={t} />
          <Moments moments={moments} names={names} own={names(subject)} lens={lens} onLens={setLens} t={t} onJump={jump} opened={tab === 'moments'} />
        </div>
      </div>
      {helping && <Help onClose={() => setHelping(false)} />}
    </main>
  );
}

/** Any race of 2025 and 2026, in 3D. Opens without having chosen a team, so that a link to a moment works for anyone. */
export default function ReplayPage() {
  const { season, round } = useParams();
  const { search } = useLocation();
  const [params] = useSearchParams();
  const choice = useChoice();
  const team = teamById(choice?.team);
  const reduced = useReducedMotion();
  const title = useArrivalFocus();
  const races = useLoaded(loadReplayIndex, 'races');
  const circuits = useLoaded(loadCircuits, 'circuits');
  const at = races?.findIndex((r) => r.season === Number(season) && r.round === Number(round));
  const race = races?.[at];
  const key = race ? `${race.season}/${race.round}` : null;
  const model = useLoaded(() => loadReplay(race.season, race.round), key);
  const circuit = circuits?.[race?.circuitId];

  useEffect(() => { document.title = race ? `${race.name} ${race.season} replay · F1 Analytics` : 'Race replay · F1 Analytics'; }, [race]);
  const failed = races === null || model === null;
  const missing = Boolean(races) && !race;
  return (
    <div className="replay" style={themeVars(team)}>
      <Stage team={team} name={circuit?.short ?? ''} view="race" />
      <header className="bar">
        <Link className="brand wide" to="/" aria-label="F1 Analytics, home">F1<span> Analytics</span></Link>
        <h1 tabIndex={-1} ref={title}>{race ? <><b>{race.name}</b> {race.season}</> : 'Race replay'}</h1>
        <span className="sp" />
        <Link className="pill" to="/replay" aria-label="All races"><Grid /><span>All races</span></Link>
      </header>
      {model && <Race key={`${key}${search}`} model={model} race={race} next={races[at + 1]} driver={choice?.driver} accent={team?.word[0] ?? '#dfe3ea'} reduced={reduced} params={params} />}
      {!model && !failed && !missing && <p className="waiting" role="status">{circuit && <Outline circuit={circuit} draw />}Loading the race…</p>}
      {(failed || missing) && (
        <main className="waiting">
          <p>{missing ? 'There’s no replay of that race. Every race of 2025 and 2026 has one.' : 'This race couldn’t be loaded. The connection may have dropped.'}</p>
          <p className="ways">
            {failed && <button type="button" className="pill" onClick={() => window.location.reload()}>Try again</button>}
            <Link className="pill" to="/replay">Pick a race</Link>
          </p>
        </main>
      )}
    </div>
  );
}
