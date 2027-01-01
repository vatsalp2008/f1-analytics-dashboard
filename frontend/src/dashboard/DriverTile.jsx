import { useMemo } from 'react';
import { driverImage } from '../utils/data-source';
import { count, lastName, ordinal } from '../utils/format';
import { finishLabel } from '../utils/race-format';
import { againstMate, lastResults } from './facts';

function Duel({ label, score: [mine, theirs] }) {
  return (
    <div>
      <div className="row" aria-hidden="true"><span>{mine}</span><span className="track"><i style={{ width: `${(mine / Math.max(1, mine + theirs)) * 100}%` }} /></span><span>{theirs}</span></div>
      <small className="soft"><span className="visually-hidden">{mine} to {theirs}: </span>{label}</small>
    </div>
  );
}

/** How the chosen driver and team are doing: places, points, the last five races and the team-mate. */
export default function DriverTile({ facts, team, driver }) {
  const me = facts?.drivers[driver];
  const { season } = facts ?? {};
  const last = useMemo(() => (season ? lastResults(season, driver) : []), [season, driver]);
  const duel = useMemo(() => (season ? againstMate(season, driver) : null), [season, driver]);
  const side = facts?.teams[team.id];
  const mate = duel && lastName(facts.drivers[duel.mate]?.name ?? duel.mate);
  return (
    <section className="glass tile driver-tile">
      <img className="bust" src={driverImage(driver)} alt="" />
      <div className="number wide" aria-hidden="true">{me?.number}</div>
      <h2 className="wide">{me?.name}</h2>
      {me?.pos && <p className="soft">{ordinal(me.pos)} in {facts.year}<br />{count(me.points, 'point')}</p>}
      {side && <p className="soft">{team.name}: {ordinal(side.pos)}, {count(side.points, 'point')}</p>}
      {last.length > 0 && (
        <ol className="last" aria-label="Last five results">
          {last.map((r) => <li key={r.round} className={/^[123]$/.test(r.finish) ? 'pod' : undefined} title={r.race}><span className="visually-hidden">{r.race}: </span>{finishLabel(r.finish)}</li>)}
        </ol>
      )}
      {duel && (
        <div className="duel">
          <Duel label={`Qualified ahead of ${mate}`} score={duel.quali} />
          <Duel label={`Finished ahead of ${mate}`} score={duel.race} />
        </div>
      )}
    </section>
  );
}
