import { Link } from 'react-router-dom';
import { driverImage } from '../utils/data-source';
import { count } from '../utils/format';
import { timeLeft } from './facts';

/** How far off the next race weekend is, in a few words. */
function wait({ session, live }, now) {
  if (live) return 'on now';
  const { days, hours, minutes } = timeLeft(Date.parse(session.start) - now);
  if (days) return `in ${count(days, 'day')}`;
  return hours ? `in ${count(hours, 'hour')}` : `in ${count(minutes, 'minute')}`;
}

/** The brand, the next race, a way `home` to the dashboard from elsewhere, and whose garage this is. */
export default function TopBar({ team, driver, name, next, place, now, home = false }) {
  return (
    <header className="bar">
      <Link className="brand wide" to="/" aria-label="F1 Analytics, home">F1<span> Analytics</span></Link>
      <span className="sp" />
      {next && <span className="next">{place} <b>{wait(next, now)}</b></span>}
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
