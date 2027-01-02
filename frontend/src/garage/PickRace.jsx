import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Outline } from '../components/Icons';
import TopBar from '../dashboard/TopBar';
import { loadCircuits, loadReplayIndex, loadSeason, useLoaded } from '../utils/data-source';
import { lastName, ordinal } from '../utils/format';
import { gsap, useGSAP } from '../utils/motion';
import { onPodium, resultsOf, waysToChoose } from './race-wall';
import { useArrivalFocus } from './useArrivalFocus';

const locale = typeof navigator !== 'undefined' && navigator.language?.startsWith('en') ? undefined : 'en-GB';
const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Result({ code, finish }) {
  return <span className="result" data-top={onPodium(finish) || undefined}>{code} <b>{Number(finish) ? ordinal(Number(finish)) : finish}</b></span>;
}

function Card({ race, circuit, results, note }) {
  return (
    <li>
      <Link className="race-card" to={`/replay/${race.season}/${race.round}`} data-won={results.some(({ finish }) => finish === '1') || undefined}>
        {circuit && <Outline circuit={circuit} draw />}
        <small>{day.format(new Date(race.date))}</small>
        <span className="note">{note}</span>
        <b className="wide">{circuit?.short ?? race.name}</b>
        {results.length > 0 && <span className="results">{results.map((r) => <Result key={r.code} {...r} />)}</span>}
      </Link>
    </li>
  );
}

/** Choose a race to watch: a season as a wall of circuits, with what your team did at each. */
export default function PickRace({ team, driver, facts, year, reduced }) {
  const root = useRef(null);
  const title = useArrivalFocus();
  const [way, setWay] = useState(null); // how the wall is narrowed down
  const index = useLoaded(loadReplayIndex, 'races');
  const circuits = useLoaded(loadCircuits, 'circuits');
  const season = useLoaded(() => loadSeason(year), year);
  const seasons = useMemo(() => [...new Set(index?.map((r) => r.season))].sort((a, b) => b - a), [index]);
  const races = useMemo(() => index?.filter((r) => r.season === year) ?? [], [index, year]);
  const results = useMemo(() => (season ? resultsOf(season, team, driver) : {}), [season, team, driver]);
  const ways = useMemo(() => waysToChoose(races, results), [races, results]);
  const chosen = ways.find(({ id }) => id === way);
  const shown = chosen ? races.filter(chosen.keep) : races;
  const ready = races.length > 0 && circuits !== undefined && season !== undefined;
  const winner = (race) => `${lastName(season?.drivers[race.podium[0]]?.name ?? race.podium[0])} won`;

  useGSAP(() => {
    if (ready && !reduced) gsap.from('.circuits > li', { y: 34, autoAlpha: 0, duration: 0.6, stagger: 0.022, ease: 'power3.out', clearProps: 'transform,opacity,visibility' }); // not the card: its own transition would fight it
  }, { scope: root, dependencies: [ready, year, way], revertOnUpdate: true });

  return (
    <main className="dash races" ref={root}>
      <TopBar team={team} driver={driver} name={lastName(facts?.drivers[driver]?.name ?? driver)} home />
      <div className="ask">
        <h1 className="wide" tabIndex={-1} ref={title}>Which race?</h1>
        <div className="seasons" role="group" aria-label="Season">
          {seasons.map((s) => <Link key={s} className="wide" to={`/replay/${s}`} aria-current={s === year ? 'page' : undefined}>{s}</Link>)}
        </div>
        <div className="ways" role="group" aria-label="Only show">
          {ways.map(({ id, label }) => <button type="button" key={id} className="key" aria-pressed={way === id} onClick={() => setWay(way === id ? null : id)}>{label}</button>)}
        </div>
      </div>
      {ready && (
        <ol className="circuits" aria-label={chosen ? `${year} races: ${chosen.label.toLowerCase()}` : `${year} races`}>
          {shown.map((race) => (
            <Card key={`${race.season}/${race.round}`} race={race} circuit={circuits?.[race.circuitId]} results={results[race.round] ?? []} note={chosen?.note?.(race) ?? winner(race)} />
          ))}
        </ol>
      )}
      {index === null && <p className="soft ask">The races couldn’t be loaded. Try reloading the page.</p>}
      {index && races.length === 0 && <p className="soft ask">There are no races to watch from {year}. Pick another season.</p>}
      <p className="legal">
        Unofficial fan project, not connected with Formula 1, the FIA or any team. Race data from OpenF1 and Jolpica.
        {' '}<Link className="link" to="/credits">Photo and data credits</Link>
      </p>
    </main>
  );
}
