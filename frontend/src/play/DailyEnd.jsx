import { Link } from 'react-router-dom';
import StartLights from '../components/StartLights';
import { howLong } from '../dashboard/facts';
import { useNow } from '../dashboard/useNow';
import { dayOf, dayOfNumber, KINDS, numberOf } from './daily';
import { ending, QUESTIONS, running } from './daily-words';
import { streakOf } from './streak';

const WEEK = 7;
const weekday = (number, length) => new Date(`${dayOfNumber(number)}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: length, timeZone: 'UTC' });
const midnight = (now) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
const missesOf = ({ tries, won }) => tries.length - (won ? 1 : 0);

/** Once a puzzle is over: how many days running that is, the last seven to look back at or catch up on, and when the next one comes. `today` is today's number, and `number` the one on show. */
export default function DailyEnd({ all, today, number }) {
  const now = new Date(useNow(30000));
  const { now: streak, best, solved, played } = streakOf(all, today);
  const newer = numberOf(dayOf(now)) > today; // midnight has gone by
  const open = all[today]?.won === undefined;
  return (
    <div className="afterwards">
      <section className="panel streak">
        <h2 className="wide">Your streak</h2>
        <p className="days wide" aria-hidden="true">{streak}</p>
        <p><b className="visually-hidden">{running(streak)}</b><span aria-hidden="true">{streak === 1 ? 'day' : 'days running'}</span></p>
        <p className="soft">Best {best}. Solved {solved} of {played}.{all[number]?.late && ' An earlier day’s doesn’t count towards it.'}</p>
      </section>
      <section className="panel week">
        <h2 className="wide">The last seven days</h2>
        <ol>
          {Array.from({ length: WEEK }, (_, i) => today - WEEK + 1 + i).filter((n) => n > 0).map((n) => {
            const go = all[n];
            const over = go?.won !== undefined;
            return (
              <li key={n}>
                <Link to={n === today ? '/play/daily' : `/play/daily/${n}`} aria-current={n === number ? 'page' : undefined} aria-label={`${weekday(n, 'long')}, No. ${n}: ${over ? ending({ misses: missesOf(go), won: go.won }).toLowerCase() : 'play it'}`}>
                  <b>{weekday(n, 'short')}</b>
                  {over ? <StartLights lit={missesOf(go)} green={go.won} small /> : <span className="play">Play</span>}
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
      <section className="panel next-up">
        {newer || (open && number !== today) ? (
          <>
            <h2 className="wide">{newer ? 'The next one is here' : 'Today’s challenge'}</h2>
            <p>{newer ? 'It came at midnight.' : QUESTIONS[KINDS[(today - 1) % KINDS.length]]}</p>
            <p className="ways"><Link className="pill" to="/play/daily" reloadDocument={newer}>Play it</Link></p>
          </>
        ) : (
          <>
            <h2 className="wide">The next one</h2>
            <p>In <b>{howLong(midnight(now) - now)}</b>: {QUESTIONS[KINDS[today % KINDS.length]].toLowerCase()}</p>
            <p className="ways"><Link className="key" to="/play/title">What if…?</Link><Link className="key" to="/predict">Call a podium</Link></p>
          </>
        )}
      </section>
    </div>
  );
}
