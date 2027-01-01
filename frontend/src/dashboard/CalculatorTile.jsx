import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { onlyWins, secondHalf } from '../play/questions';
import { championship, OFFICIAL, racesOf, toSearch } from '../play/title';

const ROWS = 5;
const PAUSE = 3800; // on each version, the first time round

/** The championship as it finished, and two ways it could have. Bars slide to their new places, and the tile leads to the calculator with what's on show. */
export default function CalculatorTile({ season, driver, reduced }) {
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const versions = useMemo(() => {
    const races = season ? racesOf(season) : [];
    if (!races.length) return null;
    return [['Official', OFFICIAL], ['Only wins', onlyWins], ['2nd half', secondHalf(races)]]
      .map(([label, version]) => ({ label, query: String(toSearch(version, races)), table: championship(races, version).drivers }));
  }, [season]);
  const turns = versions?.length ?? 0;

  // Show what it does once, then rest on the real table.
  useEffect(() => {
    if (reduced || touched || step >= turns) return undefined;
    const timer = setTimeout(() => setStep(step + 1), PAUSE);
    return () => clearTimeout(timer);
  }, [step, reduced, touched, turns]);

  const shown = versions?.[step % turns];
  const table = shown?.table ?? [];
  const places = Object.fromEntries(table.map((r, i) => [r.id, i]));
  const top = Math.max(1, table[0]?.points ?? 0);
  // The leaders of every version, so that bars can slide in and out; the chosen driver always has a row.
  const pool = versions ? [...new Set([...versions.flatMap((v) => v.table.slice(0, ROWS).map((r) => r.id)), driver])].filter((c) => c in places) : [];
  const row = (code) => (code === driver && places[code] >= ROWS ? ROWS - 1 : places[code]);
  const covered = places[driver] >= ROWS ? ROWS - 1 : ROWS; // rows left for the leaders

  return (
    <section className="glass tile calc-tile">
      <h2 className="wide"><Link to={`/play/title${season ? `/${season.season}` : ''}${shown?.query ? `?${shown.query}` : ''}`}>Title calculator</Link></h2>
      <div className="calc" style={{ '--rows': ROWS }}>
        <ol>
          {pool.map((code) => {
            const inView = code === driver || places[code] < covered;
            const { points } = table[places[code]];
            return (
              <li key={code} className={code === driver ? 'mine' : undefined} aria-hidden={!inView} style={{ '--c': season.drivers[code].color, '--at': inView ? row(code) : ROWS, opacity: inView ? 1 : 0 }}>
                <b>{code}</b><u style={{ transform: `scaleX(${Math.max(0.02, points / top)})` }} /><span>{points}</span>
              </li>
            );
          })}
        </ol>
        <div className="chips" role="group" aria-label="What counts">
          {versions?.map(({ label }, i) => (
            <button type="button" key={label} className="chip" aria-pressed={i === step % turns} onClick={() => { setTouched(true); setStep(i); }}>{label}</button>
          ))}
        </div>
      </div>
    </section>
  );
}
