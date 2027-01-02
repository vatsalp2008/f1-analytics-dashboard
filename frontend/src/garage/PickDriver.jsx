import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TEAMS } from '../teams';
import { driverImage } from '../utils/data-source';
import { count, lastName, ordinal } from '../utils/format';
import { useArrivalFocus } from './useArrivalFocus';

/** Both of the team's drivers, standing behind their car. Goes inside the Stage. */
export function DriverPair({ team, facts, onPoint, onChoose }) {
  return (
    <div className="pair" role="group" aria-labelledby="pick-title">
      {team.drivers.map((code) => (
        <button
          key={code} type="button" className="who" aria-label={facts.drivers[code]?.name ?? code}
          onMouseEnter={() => onPoint(code)} onFocus={() => onPoint(code)} onMouseLeave={() => onPoint(null)} onBlur={() => onPoint(null)}
          onClick={() => onChoose(code)}
        >
          <span className="rise"><img src={driverImage(code)} alt="" /></span>
        </button>
      ))}
    </div>
  );
}

function Tag({ driver, year, side, dim }) {
  if (!driver) return null;
  return (
    <div className={`tag ${side}${dim ? ' dim' : ''}`} aria-hidden="true">
      <i className="wide">{driver.number}</i>
      <b className="wide">{lastName(driver.name)}</b>
      {driver.pos && <span>{ordinal(driver.pos)} in {year}, {count(driver.points, 'point')}</span>}
    </div>
  );
}

/** Everything around the pair: the question, their names and numbers, and the way to anyone else. */
export default function PickDriver({ team, facts, pointed, onChoose }) {
  const [asked, setAsked] = useState(false);
  const title = useArrivalFocus();
  return (
    <main className="pick">
      <h1 className="wide" id="pick-title" tabIndex={-1} ref={title}>Who are you following?</h1>
      {team.drivers.map((code, i) => (
        <Tag key={code} driver={facts.drivers[code]} year={facts.year} side={i ? 'right' : 'left'} dim={pointed !== null && pointed !== code} />
      ))}
      <div className="foot">
        <Link className="pill" to="/start">Other teams</Link>
        <button type="button" className="pill" onClick={() => setAsked(true)}>Someone else</button>
      </div>
      {asked && <Everyone facts={facts} onChoose={onChoose} onClose={() => setAsked(false)} />}
    </main>
  );
}

/** A tray with the whole grid, for a fan of one team and somebody else's driver. */
function Everyone({ facts, onChoose, onClose }) {
  const ref = useRef(null);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog className="everyone" ref={ref} aria-labelledby="everyone-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="inside">
        <h2 className="wide" id="everyone-title">Everyone on the {facts.year} grid</h2>
        <ul className="faces">
          {TEAMS.flatMap((t) => t.drivers).map((code) => (
            <li key={code}>
              <button type="button" style={{ '--c': facts.drivers[code]?.color }} onClick={() => { ref.current.close(); onChoose(code); }}>
                <img src={driverImage(code)} alt="" loading="lazy" />
                <span>{lastName(facts.drivers[code]?.name ?? code)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
