import { useEffect, useMemo, useState } from 'react';
import { championship, SCENARIOS } from '../play/title';

const ROWS = 5;
const PAUSE = 3800; // on each scenario, the first time round

/** The championship as it finished, and as it would have with other rules. Bars slide to their new places. */
export default function CalculatorTile({ season, driver, reduced }) {
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const tables = useMemo(() => (season ? SCENARIOS.map((s) => championship(season, s.id)) : null), [season]);

  // Show what it does once, then rest on the real table.
  useEffect(() => {
    if (reduced || touched || !tables || step >= SCENARIOS.length) return undefined;
    const timer = setTimeout(() => setStep(step + 1), PAUSE);
    return () => clearTimeout(timer);
  }, [step, reduced, touched, tables]);

  const current = step % SCENARIOS.length;
  const table = tables?.[current] ?? [];
  const places = Object.fromEntries(table.map((r, i) => [r.code, i]));
  const top = Math.max(1, table[0]?.points ?? 0);
  // The leaders of every scenario, so that bars can slide in and out; the chosen driver always has a row.
  const pool = tables ? [...new Set([...tables.flatMap((t) => t.slice(0, ROWS).map((r) => r.code)), driver])].filter((c) => c in places) : [];
  const row = (code) => (code === driver && places[code] >= ROWS ? ROWS - 1 : places[code]);
  const covered = places[driver] >= ROWS ? ROWS - 1 : ROWS; // rows left for the leaders

  return (
    <section className="glass tile calc-tile">
      <h2 className="wide">Title calculator</h2>
      <div className="calc" style={{ '--rows': ROWS }}>
        <ol>
          {pool.map((code) => {
            const shown = code === driver || places[code] < covered;
            const { points } = table[places[code]];
            return (
              <li key={code} className={code === driver ? 'mine' : undefined} aria-hidden={!shown} style={{ '--c': season.drivers[code].color, '--at': shown ? row(code) : ROWS, opacity: shown ? 1 : 0 }}>
                <b>{code}</b><u style={{ transform: `scaleX(${Math.max(0.02, points / top)})` }} /><span>{points}</span>
              </li>
            );
          })}
        </ol>
        <div className="chips" role="group" aria-label="What counts">
          {SCENARIOS.map((s, i) => (
            <button type="button" key={s.id} className="chip" aria-pressed={i === current} onClick={() => { setTouched(true); setStep(i); }}>{s.label}</button>
          ))}
        </div>
      </div>
    </section>
  );
}
