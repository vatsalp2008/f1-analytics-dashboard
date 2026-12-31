import { Link } from 'react-router-dom';
import { driverImage, loadRace, useLoaded } from '../utils/data-source';
import { lapTime } from '../utils/format';
import { raceDrivers } from '../utils/race-format';

const STEPS = [[1, '36%'], [0, '49%'], [2, '25%']]; // second, first, third, and how high each stands

/** The five quickest in qualifying: who would you put on the podium? */
export default function PodiumTile({ call }) {
  const race = useLoaded(() => loadRace(call.season, call.round), call && `${call.season}/${call.round}`);
  const color = Object.fromEntries(raceDrivers(race).map((d) => [d.code, d.color]));
  const quick = Object.entries(race?.quali ?? {}).sort(([, a], [, b]) => a.pos - b.pos).slice(0, 5);
  const best = quick[0]?.[1].q.findLast(Boolean);
  const heading = <h2 className="wide">Call the podium</h2>;
  if (!race) {
    return <section className="glass tile podium-tile">{heading}{(race === null || call === null) && <p className="soft">This race couldn’t be loaded.</p>}</section>;
  }
  return (
    <Link className="glass tile podium-tile" to={`/race/${call.season}/${call.round}`}>
      {heading}
      <p className="soft">{race.short}{call.upcoming ? ': the model has made its call' : `, ${call.season}`}</p>
      <ol className="times" aria-label="Qualifying times">
        {quick.map(([code, q]) => (
          <li key={code} style={{ '--c': color[code] }}>
            <span>{q.pos}</span><i /><b>{code}</b>
            <span className="gap">{q.pos === 1 && best ? lapTime(best) : q.gap == null ? 'No time' : `+${q.gap.toFixed(3)}`}</span>
          </li>
        ))}
      </ol>
      <div className="podium" aria-hidden="true">
        {STEPS.map(([i, height]) => (
          <div key={i} className="step" style={{ '--h': height }}>
            {quick[i] && <span className="shape"><img src={driverImage(quick[i][0])} alt="" onError={(e) => { e.currentTarget.hidden = true; }} /></span>}
            <b className="wide">{i + 1}</b>
          </div>
        ))}
      </div>
    </Link>
  );
}
