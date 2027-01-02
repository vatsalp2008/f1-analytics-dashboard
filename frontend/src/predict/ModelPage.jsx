import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Outline } from '../components/Icons';
import TopBar from '../dashboard/TopBar';
import { useArrivalFocus } from '../garage/useArrivalFocus';
import { carImage, loadCircuits, useLoaded } from '../utils/data-source';
import { count, lastName } from '../utils/format';
import { formatDay } from '../utils/race-format';
import { useSliding } from '../utils/useSliding';
import { callId, isLocked, nextToCall, tally, useCalls } from './calls';
import { better, closestFirst, figures, racesOf, sideBySide, WAYS } from './season';
import { useSeasons } from './useSeasons';
import { lead } from './words';
import '../styles/screen.css';
import '../styles/versus.css';

const LANES = [['you', 'You'], ['model', 'The model'], ['quali', 'Qualifying']];
const ANY_CAR = 'RUS'; // whose outline stands in where there's no team to show

/** The visitor, the model and qualifying as three cars: the more points, the further along. And what to call next. */
function Standings({ sum, next, team, driver }) {
  const most = Math.max(sum.you, sum.model, sum.quali, 1);
  const car = (who) => carImage(who !== 'you' || !team ? ANY_CAR : team.drivers.includes(driver) ? driver : team.drivers[0], true);
  return (
    <section className="panel standings">
      <h2 className="wide">{sum.races ? lead(sum) : 'Three cars on the grid'}</h2>
      <p>{sum.races ? `Podium points after ${count(sum.races, 'race')}, for your calls, the model’s and copying qualifying.` : 'Call a podium from qualifying, and so does the model. Each race is worth up to 9 points.'}</p>
      <ol>
        {LANES.map(([who, name]) => (
          <li key={who} data-who={who}>
            <span>{name}</span>
            <span className="lane-track" aria-hidden="true"><img src={car(who)} alt="" data-plain={who === 'you' && !team ? true : undefined} style={{ '--at': sum[who] / most }} /></span>
            <b className="wide">{sum[who]}</b>
          </li>
        ))}
      </ol>
      {sum.waiting.slice(0, 2).map((race) => <Link key={race.short} className="link" to={`/predict/${race.season}/${race.round}`}>The {race.short} has been run: see how you did</Link>)}
      {next && <Link className="next-call" to={`/predict/${next.season}/${next.round}`}>{sum.races ? 'Next' : 'Start with'}: {next.short}<ArrowRight /></Link>}
    </section>
  );
}

/** How the model measures up to copying qualifying, in this season beside the one before. */
function Figures({ seasons, year }) {
  const run = seasons.map((season) => ({ year: season.season, races: season.aggregate?.races, rows: figures(season) })).filter(({ rows }) => rows.length);
  const all = sideBySide(run, year);
  const shown = all.find((s) => s.year === year) ?? all[0];
  if (!shown) return null;
  const match = shown.rows.find(({ name }) => name.startsWith('Match'));
  return (
    <section className="panel figures">
      <h2 className="wide">How good is the model?</h2>
      <p>{better(match) === 'model'
        ? 'Better than just saying that everyone finishes where they qualified.'
        : 'Not good enough yet. Just say that everyone finishes where they qualified, and on average you’re closer to the result.'}</p>
      <table>
        <thead>
          <tr><td />{all.map((s) => <th key={s.year} scope="colgroup" colSpan={2} data-on={s === shown || undefined}><b className="wide">{s.year}</b> {count(s.races, 'race')}</th>)}</tr>
          <tr><td />{all.flatMap((s) => ['Model', 'Quali'].map((who) => <th key={`${s.year}${who}`} scope="col" data-on={s === shown || undefined}>{who}</th>))}</tr>
        </thead>
        <tbody>
          {shown.rows.map(({ name }, i) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {all.flatMap((s) => ['model', 'quali'].map((who) => (
                <td key={`${s.year}${who}`} data-on={s === shown || undefined} data-better={better(s.rows[i]) === who || undefined}>{s.rows[i][who].toFixed(s.rows[i].digits ?? 0)}</td>
              )))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** What there is to say about the visitor's call of a race, or to do about it. */
function Yours({ race }) {
  if (race.points) {
    const { you, model } = race.points;
    return <span className="against" data-won={you > model || undefined}><b>{you}</b> to {model}</span>;
  }
  if (race.status === 'scheduled') return null;
  if (!race.called) return <span className="key">Call it</span>;
  return race.status === 'completed' ? <span className="key" aria-pressed="true">See it</span> : <span className="soft">Locked in</span>;
}

const onScale = (n) => Math.min(1, Math.max(0, n));
const told = (n, digits) => n.toFixed(digits).replace('-', '−');

/** One race: how close each came to its finishing order, on a scale from a guess to exact. */
function Row({ race, circuit }) {
  const { match, out } = race;
  const [m, q] = match ? [onScale(match.model), onScale(match.quali)] : [0, 0];
  const ahead = match && better(match);
  return (
    <tr data-open={race.status !== 'scheduled' || undefined} style={{ '--n': race.round }}>
      <th scope="row">
        <div className="which">
          {circuit && <Outline circuit={circuit} />}
          <span>{race.status === 'scheduled' ? race.short : <Link to={`/predict/${race.id}`}>{race.short}</Link>}<small>{formatDay(race.date)}</small></span>
        </div>
      </th>
      {match ? (
        <>
          <td className="scale" aria-hidden="true">
            <span data-better={ahead}><i className="between" style={{ left: `${Math.min(m, q) * 100}%`, width: `${Math.abs(m - q) * 100}%` }} /><i className="quali" style={{ '--at': q }} /><i className="model-dot" style={{ '--at': m }} /></span>
          </td>
          <td className="number" data-better={ahead === 'model' || undefined}>{told(match.model, 2)}</td>
          <td className="number" data-better={ahead === 'quali' || undefined}>{told(match.quali, 2)}</td>
          <td className="number places" data-better={out.model < out.quali || undefined}>{told(out.model, 1)}</td>
          <td className="number places" data-better={out.quali < out.model || undefined}>{told(out.quali, 1)}</td>
        </>
      ) : (
        <>
          <td className="soft still">{race.status === 'predicted' ? 'The model has made its call' : 'Opens after qualifying'}</td>
          <td className="number" /><td className="number" /><td className="places" /><td className="places" />
        </>
      )}
      <td className="yours"><Yours race={race} /></td>
    </tr>
  );
}

/** Every race of a season: how close the model came, how close copying qualifying did, and the visitor's own calls. */
function Races({ season, calls, circuits, reduced }) {
  const list = useRef(null);
  const [way, setWay] = useState(null); // how the table is narrowed down
  const [sorted, setSorted] = useState(false);
  const all = useMemo(() => racesOf(season, calls), [season, calls]);
  const keep = WAYS.find(({ id }) => id === way)?.keep ?? (() => true);
  const kept = all.filter(keep);
  const shown = sorted ? closestFirst(kept) : kept;
  useSliding(list, shown.map(({ id }) => id), reduced);
  return (
    <section className="panel race-table" aria-label={`The races of ${season.season}`}>
      <header>
        <div>
          <h2 className="wide">Race by race</h2>
          <p className="legend"><i className="model-dot" />The model<i className="quali" />Copying qualifying</p>
        </div>
        <div className="ways" role="group" aria-label="Only show, and sort">
          {WAYS.filter((w) => w.id === way || all.some(w.keep)).map(({ id, label }) => <button type="button" key={id} className="key" aria-pressed={way === id} onClick={() => setWay(way === id ? null : id)}>{label}</button>)}
          <button type="button" className="key" aria-pressed={sorted} onClick={() => setSorted(!sorted)}>Closest first</button>
        </div>
      </header>
      <table>
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>Race</th>
            <th className="close">How close to the finishing order</th>
            <th scope="col" rowSpan={2} className="number">Model<span className="visually-hidden">’s match</span></th>
            <th scope="col" rowSpan={2} className="number">Quali<span className="visually-hidden">’s match</span></th>
            <th scope="colgroup" colSpan={2} className="places">Places out</th>
            <th scope="col" rowSpan={2} className="yours">You to model</th>
          </tr>
          <tr>
            <th className="ends" aria-hidden="true"><span><span><i>0 is </i>a guess</span><span><i>1 is </i>exact</span></span></th>
            <th scope="col" className="places">Model</th><th scope="col" className="places">Quali</th>
          </tr>
        </thead>
        <tbody ref={list}>
          {shown.map((race) => <Row key={race.id} race={race} circuit={circuits?.[race.circuitId]} />)}
        </tbody>
      </table>
      {!shown.length && <p className="soft">There are none this season.</p>}
    </section>
  );
}

/** The visitor against the model: their score so far, every race there is to call, and an honest answer to how good the model is. */
export default function ModelPage({ team, driver, facts, year, reduced }) {
  const title = useArrivalFocus();
  const calls = useCalls();
  const seasons = useSeasons();
  const circuits = useLoaded(loadCircuits, 'circuits');
  const sum = useMemo(() => seasons && tally(calls, seasons), [calls, seasons]);
  const season = seasons?.find((s) => s.season === year);
  const soon = seasons?.flatMap((s) => s.races.filter((r) => r.status === 'predicted' && !isLocked(calls[callId(s.season, r.round)])).map((r) => ({ season: s.season, round: r.round, short: r.short })))[0];
  return (
    <main className="dash races versus">
      <TopBar team={team} driver={driver} name={lastName(facts?.drivers[driver]?.name ?? driver)} home />
      <div className="ask">
        <h1 className="wide" tabIndex={-1} ref={title}>You against the model</h1>
        {seasons && (
          <div className="seasons" role="group" aria-label="Season">
            {seasons.map((s) => <Link key={s.season} className="wide" to={`/predict/${s.season}`} aria-current={s === season ? 'page' : undefined}>{s.season}</Link>)}
          </div>
        )}
      </div>
      {season && (
        <div className="boards">
          <Standings sum={sum} next={soon ?? nextToCall(seasons, calls, year, 0)} team={team} driver={driver} />
          <Figures seasons={seasons} year={year} />
          <Races key={year} season={season} calls={calls} circuits={circuits} reduced={reduced} />
          <section className="panel method">
            <h2 className="wide">How it works</h2>
            <p>For every race, a new model is trained on that weekend’s drivers. It learns how 16 things known before the start, such as qualifying, recent results, reliability and the track, go with each driver’s pace at the same circuit a year earlier. From that it puts everyone in order.</p>
            <p>It never sees the race. Those of 2025 and 2026 were predicted afterwards on the same terms, with the weather set to a dry day. During a season its call comes out after qualifying, with the real forecast.</p>
          </section>
        </div>
      )}
      {seasons === null && <p className="soft ask">The races couldn’t be loaded. Try reloading the page.</p>}
      {seasons && !season && <p className="soft ask">There are no races to call from {year}. Pick another season.</p>}
      <p className="legal">
        Unofficial fan project, not connected with Formula 1, the FIA or any team. Race data from OpenF1 and Jolpica.
        {' '}<Link className="link" to="/credits">Photo and data credits</Link>
      </p>
    </main>
  );
}
