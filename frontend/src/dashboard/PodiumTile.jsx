import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { callId, isLocked, tally, useCalls } from '../predict/calls';
import { useSeasons } from '../predict/useSeasons';
import { lead } from '../predict/words';
import { driverImage, loadRace, useLoaded } from '../utils/data-source';
import { lapTime } from '../utils/format';
import { raceDrivers } from '../utils/race-format';
import { raceToCall } from './facts';

const STEPS = [[1, '36%'], [0, '49%'], [2, '25%']]; // second, first, third, and how high each stands
const WORDS = {
  open: ['Call the podium', (race) => `${race.short}, ${race.season}`],
  next: ['Call the podium', (race) => `${race.short}: the model has made its call`],
  called: ['Your call is in', (race) => `${race.short} is still to come`],
  run: ['How did you do?', (race) => `${race.short}: see the score`],
};
const NO_SCORE = { races: 0, waiting: [] };

/** The five quickest in qualifying: who would you put on the podium? Or else who you did, and how you're doing against the model. */
export default function PodiumTile({ facts, day }) {
  const calls = useCalls();
  const played = Object.values(calls).some(isLocked);
  const seasons = useSeasons(played); // only the score needs them
  const sum = useMemo(() => (seasons ? tally(calls, seasons) : NO_SCORE), [calls, seasons]);
  const waiting = facts === undefined || (played && seasons === undefined);
  const call = waiting ? undefined : facts?.season ? raceToCall(facts.season, facts.next, calls, sum.waiting, day) : null;
  const id = call && callId(call.season, call.round);
  const race = useLoaded(() => loadRace(call.season, call.round), id);
  const [title, about] = WORDS[call?.state ?? 'open'];
  if (!race) {
    return <section className="glass tile podium-tile"><h2 className="wide">{title}</h2>{(race === null || call === null) && <p className="soft">This race couldn’t be loaded.</p>}</section>;
  }
  const color = Object.fromEntries(raceDrivers(race).map((d) => [d.code, d.color]));
  const quick = race.grid.slice(0, 5).map((code) => ({ code, ...race.quali?.[code] })); // the times can come in a little later
  const best = quick[0]?.q?.findLast(Boolean);
  const own = ['called', 'run'].includes(call.state);
  const standing = own ? calls[id].pick : race.grid;
  return (
    <section className="glass tile podium-tile">
      <h2 className="wide"><Link to={`/predict/${id}`}>{title}</Link></h2>
      <p className="soft">{about(race)}</p>
      <ol className="times" aria-label="Qualifying times">
        {quick.map(({ code, gap }, i) => (
          <li key={code} style={{ '--c': color[code] }}>
            <span>{i + 1}</span><i /><b>{code}</b>
            <span className="gap">{!best ? '' : !i ? lapTime(best) : gap == null ? 'No time' : `+${gap.toFixed(3)}`}</span>
          </li>
        ))}
      </ol>
      <div className="podium" aria-hidden="true" data-own={own || undefined}>
        {STEPS.map(([i, height]) => (
          <div key={i} className="step" style={{ '--h': height }}>
            {standing[i] && <span className="shape"><img src={driverImage(standing[i])} alt="" onError={(e) => { e.currentTarget.hidden = true; }} /></span>}
            <b className="wide">{i + 1}</b>
          </div>
        ))}
      </div>
      <p><Link className="link" to="/predict">{sum.races ? lead(sum) : 'Pick another race'}</Link></p>
    </section>
  );
}
