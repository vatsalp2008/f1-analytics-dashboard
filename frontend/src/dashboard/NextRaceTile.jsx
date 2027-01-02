import { Outline } from '../components/Icons';
import { useLoaded } from '../utils/data-source';
import { nextSession, timeLeft } from './facts';
import { useNow } from './useNow';
import { loadForecast } from './weather';

const WEEK = 7 * 86400000;
const locale = typeof navigator !== 'undefined' && navigator.language?.startsWith('en') ? undefined : 'en-GB';
const local = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const sessionName = (name) => (name === 'Practice 1' ? 'First practice' : name);

/** The next session, in the visitor's own time, with the forecast once it's close. */
export default function NextRaceTile({ calendar, circuits }) {
  const now = useNow(1000);
  const next = calendar ? nextSession(calendar, now) : null;
  const circuit = circuits?.[next?.event.circuitId];
  const start = next && Date.parse(next.session.start);
  const soon = next && circuit && start - now < WEEK;
  const forecast = useLoaded(() => loadForecast(circuit, start), soon ? `${next.event.circuitId}/${start}` : null);
  const left = next && timeLeft(start - now);
  return (
    <section className="glass tile next-tile">
      <h2 className="wide">Next race</h2>
      {next && (
        <>
          <div className="where">
            {circuit && <Outline circuit={circuit} />}
            <div>
              <b>{next.event.name}</b>
              <span className="soft">{next.live ? `${sessionName(next.session.name)} is on now` : <>{sessionName(next.session.name)}: <time dateTime={next.session.start}>{local.format(start)}</time>, your time</>}</span>
            </div>
          </div>
          {!next.live && (
            <div className="count" role="timer" aria-label={`${left.days} days, ${left.hours} hours and ${left.minutes} minutes to go`}>
              {[[left.days, 'days'], [left.hours, 'hours'], [left.minutes, 'min'], [left.seconds, 'sec']].map(([n, unit], i) => (
                <div key={unit}><b className="wide">{i ? String(n).padStart(2, '0') : n}</b><small>{unit}</small></div>
              ))}
            </div>
          )}
          {forecast && <p className="forecast soft">{forecast.temp}°C{forecast.rain !== null && `, ${forecast.rain}% chance of rain`} <small>(Open-Meteo)</small></p>}
        </>
      )}
      {!next && calendar !== undefined && <p className="soft">{calendar ? 'The season is over, and the next calendar isn’t out yet.' : 'The calendar couldn’t be loaded.'}</p>}
    </section>
  );
}
