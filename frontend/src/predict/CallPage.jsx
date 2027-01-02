import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronDown, Grid, Outline } from '../components/Icons';
import Stage from '../garage/Stage';
import { useArrivalFocus } from '../garage/useArrivalFocus';
import { teamById, themeVars } from '../teams';
import { useChoice } from '../utils/choice';
import { loadCircuits, loadRace, useLoaded } from '../utils/data-source';
import { useReducedMotion } from '../utils/motion';
import Call from './Call';
import { callable, callId, isLocked, resumeAt, useCalls } from './calls';
import { withEveryone } from './facts';
import { useSeasons } from './useSeasons';
import '../styles/screen.css';
import '../styles/podium.css';
import '../styles/predict.css';

const WALLS = ['podium', 'podiums', 'finish', 'score']; // what the stage makes room for, step by step
const AHEAD = ['podium-ahead', 'podiums-ahead']; // and before a race, when there are two steps and more to say
const NONE = [];

/** Any race of any season, and always the one on show. Those already called have a tick. */
function RacePicker({ seasons, race, id, onPick }) {
  const calls = useCalls();
  const listed = seasons.some((s) => s.season === race.season && callable(s).some((r) => r.round === race.round));
  return (
    <span className="race-picker">
      <select aria-label="Race" value={id} onChange={(e) => onPick(e.target.value)}>
        {!listed && <option value={id}>{race.short} {race.season}</option>}
        {seasons.map((s) => (
          <optgroup key={s.season} label={String(s.season)}>
            {callable(s).map((r) => {
              const its = callId(s.season, r.round);
              return <option key={its} value={its}>{r.short}{its === id ? ` ${s.season}` : ''}{isLocked(calls[its]) ? ' ✓' : ''}</option>;
            })}
          </optgroup>
        ))}
      </select>
      <ChevronDown />
    </span>
  );
}

/** Call a race's podium from qualifying, against the model. Opens without having chosen a team, so that a link works for anyone. */
export default function CallPage() {
  const { season, round } = useParams();
  const navigate = useNavigate();
  const choice = useChoice();
  const team = teamById(choice?.team);
  const reduced = useReducedMotion();
  const title = useArrivalFocus();
  const calls = useCalls();
  const loaded = useSeasons();
  const seasons = loaded ?? NONE; // without them a race can still be called, only not compared with the races before it
  const circuits = useLoaded(loadCircuits, 'circuits');
  const id = callId(season, Number(round));
  const race = useLoaded(() => loadRace(season, round).then(withEveryone), id);
  const circuit = circuits?.[race?.circuitId];
  const [at, setAt] = useState({}); // the step last gone to, and in which race
  const walls = race?.status === 'predicted' ? AHEAD : WALLS;
  // Never past the call itself, should another tab start it again, nor past what there is to see
  const step = Math.min(at.id === id ? Math.min(at.step, calls[id]?.step ?? 0) : resumeAt(calls[id]), walls.length - 1);

  useEffect(() => { document.title = race ? `Call the ${race.short} ${race.season} · F1 Analytics` : 'Call the podium · F1 Analytics'; }, [race]);
  useEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', team?.wall[1] ?? '#08090b'); }, [team]);
  const ready = race && loaded !== undefined;
  const failed = race === null;
  return (
    <div className="predict" style={themeVars(team)}>
      <Stage team={team} name={circuit?.short ?? ''} view={walls[step]} />
      <header className="bar">
        <Link className="brand wide" to="/" aria-label="F1 Analytics, home">F1<span> Analytics</span></Link>
        <h1 className="visually-hidden" tabIndex={-1} ref={title}>{race ? `Call the podium: ${race.name} ${race.season}` : 'Call the podium'}</h1>
        {ready && <RacePicker seasons={seasons} race={race} id={id} onPick={(to) => navigate(`/predict/${to}`)} />}
        <span className="sp" />
        <Link className="pill" to={`/predict/${season}`} aria-label="All races"><Grid /><span>All races</span></Link>
      </header>
      {ready && <Call key={id} race={race} seasons={seasons} team={team} driver={choice?.driver} step={step} onStep={(to) => setAt({ id, step: to })} reduced={reduced} />}
      {!ready && !failed && <p className="waiting" role="status">{circuit && <Outline circuit={circuit} draw />}Loading the race…</p>}
      {failed && (
        <main className="waiting">
          <p>This race couldn’t be loaded. It may not have been run yet, or the connection dropped.</p>
          <p className="ways"><Link className="pill" to="/predict">Pick a race</Link></p>
        </main>
      )}
    </div>
  );
}
