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

export default function TopBar({ team, driver, name, next, place, now }) {
  return (
    <header className="bar">
      <Link className="brand wide" to="/">F1 Analytics</Link>
      <span className="sp" />
      {next && <span className="next">{place} <b>{wait(next, now)}</b></span>}
      <Link className="me" to="/start" aria-label={`${name}, ${team.name}. Change team or driver`}>
        <span className="face"><img src={driverImage(driver)} alt="" /></span>
        <span><b>{name}</b><small>{team.name}</small></span>
      </Link>
    </header>
  );
}
