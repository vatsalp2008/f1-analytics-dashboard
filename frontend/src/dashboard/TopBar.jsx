import { Link } from 'react-router-dom';
import { driverImage } from '../utils/data-source';
import { howLong } from './facts';

/** The brand, the next race, a way `home` to the dashboard from elsewhere, and whose garage this is. */
export default function TopBar({ team, driver, name, next, place, now, home = false }) {
  return (
    <header className="bar" data-home={home || undefined}>
      <Link className="brand wide" to="/" aria-label="F1 Analytics, home">F1<span> Analytics</span></Link>
      <span className="sp" />
      {next && <span className="next">{place} <b>{next.live ? 'on now' : `in ${howLong(Date.parse(next.session.start) - now)}`}</b></span>}
      {home && team && <Link className="pill" to="/">Dashboard</Link>}
      {team ? (
        <Link className="me" to="/start" aria-label={`${name}, ${team.name}. Change team or driver`}>
          <span className="face"><img src={driverImage(driver)} alt="" /></span>
          <span><b>{name}</b><small>{team.name}</small></span>
        </Link>
      ) : <Link className="pill" to="/start">Pick your team</Link>}
    </header>
  );
}
