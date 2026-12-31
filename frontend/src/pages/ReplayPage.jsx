import { useEffect, useState } from 'react';
import axios from 'axios';
import RaceMenu from '../components/RaceMenu';
import ReplayEngine from '../components/ReplayEngine';
import { validateEvents, validateTelemetry } from '../utils/api-validation';
import { API_BASE } from '../utils/data-source';

/**
 * The original telemetry replay, inside the new shell. It needs the local
 * FastAPI backend (npm run dev), and FastF1 can only download car telemetry
 * with an F1 TV login since Oct 2026, so uncached races may not load.
 */
export default function ReplayPage() {
  const [year, setYear] = useState(2025);
  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [sessionType, setSessionType] = useState('R');
  const [telemetry, setTelemetry] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { document.title = 'Telemetry replay · F1 Analytics'; }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    axios.get(`${API_BASE}/events/${year}`)
      .then((res) => { if (live) setEvents(validateEvents(res.data)); })
      .catch((err) => { if (live) setError(`Replay backend not reachable (${err.message}). Start it with npm run dev.`); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [year]);

  const launch = async (round) => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${API_BASE}/telemetry/${year}/${round}/${sessionType}`);
      setTelemetry(validateTelemetry(res.data));
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to fetch telemetry');
    } finally {
      setLoading(false);
    }
  };

  if (telemetry) return <ReplayEngine data={telemetry} onBack={() => setTelemetry(null)} />;

  return (
    <main className="replay-shell">
      <div className="wrap" style={{ padding: 0, width: '100%' }}>
        <p className="kicker">Telemetry replay</p>
        <div className="sec-head" style={{ marginBottom: 12 }}><h2>Watch a race back</h2></div>
        <p className="replay-note">
          Runs locally with the Python backend. <b>Heads-up:</b> since October 2026 F1&apos;s timing archive needs an F1 TV login,
          so car telemetry for races that aren&apos;t already cached may fail to load.
        </p>
      </div>
      <RaceMenu
        year={year} setYear={setYear} events={events} selectedEvent={selectedEvent} setSelectedEvent={setSelectedEvent}
        sessionType={sessionType} setSessionType={setSessionType} onLaunch={launch} loading={loading} error={error}
      />
    </main>
  );
}
