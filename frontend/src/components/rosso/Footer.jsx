import { useEffect, useState } from 'react';
import { loadCredits, loadDriverPhotos } from '../../utils/data-source';

export default function Footer() {
  const [credits, setCredits] = useState([]);
  const [portraits, setPortraits] = useState([]);
  useEffect(() => { loadCredits().then(setCredits).catch(() => setCredits([])); }, []);
  useEffect(() => { loadDriverPhotos().then((p) => setPortraits(Object.values(p))).catch(() => setPortraits([])); }, []);

  return (
    <footer className="foot">
      <span className="tricolore" />
      <div className="wrap">
        <div className="foot-grid">
          <div>
            <div className="brand">F1 ANALYTICS<span className="tricolore" /></div>
            <p>A machine-learning race predictor, replayed against every Grand Prix since 2025, compared with the starting grid, and published live after qualifying.</p>
          </div>
          <div>
            <h4>Data</h4>
            <ul>
              <li>Model results: this project&apos;s backtest, using only pre-race information</li>
              <li>Race results: <a href="https://github.com/theOehrly/Fast-F1">FastF1</a> via the <a href="https://api.jolpi.ca/ergast/">Jolpica F1 API</a></li>
              <li>Lap data and team colours: <a href="https://openf1.org">OpenF1</a></li>
              <li>Circuit outlines: <a href="https://github.com/bacinger/f1-circuits">bacinger/f1-circuits</a> (MIT)</li>
            </ul>
          </div>
          <div>
            <h4>Photos (Wikimedia Commons)</h4>
            <ul>
              {credits.map((c) => (
                <li key={c.key}>
                  {c.caption}: {c.author}, <a href={c.licenseUrl}>{c.license}</a> · <a href={c.source}>source</a>
                </li>
              ))}
            </ul>
            {portraits.length > 0 && (
              <details className="portraits">
                <summary>Driver portraits · {portraits.length} photos, cropped</summary>
                <ul>
                  {portraits.map((c) => (
                    <li key={c.code}>
                      {c.name}: {c.author}, {c.licenseUrl ? <a href={c.licenseUrl}>{c.license}</a> : c.license} · <a href={c.source}>source</a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
        <p className="disclaimer">
          Unofficial fan project. Not affiliated with, endorsed by or connected to Formula 1, the FIA or Scuderia Ferrari.
          Team and driver names are used only to describe real results. Photos are cropped, darkened and colour-tinted with overlays for legibility.
        </p>
      </div>
    </footer>
  );
}
