import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { loadCarPhotos, loadCredits, loadDriverPhotos, useLoaded } from '../utils/data-source';
import '../styles/credits.css';

const Out = ({ href, children }) => <a className="link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

const DATA = [
  ['Car positions, laps, tyres, pit stops and safety cars', <Out key="a" href="https://openf1.org">OpenF1</Out>, <>, <Out href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</Out>. The replay files made from it carry the same licence.</>],
  ['Results, qualifying and standings', <Out key="b" href="https://api.jolpi.ca/ergast/">Jolpica F1</Out>, <> and <Out href="https://github.com/theOehrly/Fast-F1">FastF1</Out></>],
  ['Circuit outlines', <Out key="c" href="https://github.com/bacinger/f1-circuits">bacinger/f1-circuits</Out>, ', MIT licence'],
  ['Weather', <Out key="d" href="https://open-meteo.com/">Open-Meteo</Out>, <>, <Out href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out></>],
  ['News', <Out key="e" href="https://www.bbc.co.uk/sport/formula1">BBC Sport</Out>, ''],
  ['Typeface', <Out key="f" href="https://github.com/Omnibus-Type/Archivo">Archivo</Out>, <>, <Out href="https://openfontlicense.org/">SIL Open Font License</Out></>],
];

/** One line per photo, as its licence asks: who took it, the licence, and where it came from. */
function Photos({ title, note, photos }) {
  if (photos === null) return <section><h2 className="wide">{title}</h2><p className="soft">This list couldn’t be loaded. Reload the page to try again.</p></section>;
  return (
    <section>
      <h2 className="wide">{title}</h2>
      <p className="soft">{note}</p>
      <ul>
        {photos?.map((p) => (
          <li key={p.file}><b>{p.name ?? p.caption}</b> by {p.author}, {p.licenseUrl ? <Out href={p.licenseUrl}>{p.license}</Out> : p.license}, <Out href={p.source}>original<span className="visually-hidden"> photo of {p.name ?? p.caption}</span></Out></li>
        ))}
      </ul>
    </section>
  );
}

export default function Credits() {
  const cars = useLoaded(loadCarPhotos, 'cars');
  const drivers = useLoaded(loadDriverPhotos, 'drivers');
  const others = useLoaded(loadCredits, 'others');
  useEffect(() => { document.title = 'Credits · F1 Analytics'; }, []);
  return (
    <main className="credits">
      <Link className="pill" to="/">Back to the garage</Link>
      <h1 className="wide">Credits</h1>
      <p className="lead">
        This is an unofficial fan project. It isn’t connected with or endorsed by Formula 1, the FIA or any team, and team and driver
        names are used only to describe real results. It’s free, has no ads, and is built on other people’s generous work.
      </p>
      <section>
        <h2 className="wide">Data and type</h2>
        <ul>{DATA.map(([what, who, more]) => <li key={what}><b>{what}</b>: {who}{more}</li>)}</ul>
      </section>
      <Photos title="Car photos" note="From the 2026 Austrian Grand Prix, on Wikimedia Commons. Cut out, levelled and resized; the cut-outs are shared under the same licence." photos={cars && Object.values(cars)} />
      <Photos title="Driver photos" note="From Wikimedia Commons. Cropped and cut out; the results are shared under the same licences." photos={drivers && Object.values(drivers)} />
      <Photos title="Other photos" note="From Wikimedia Commons. Cropped, darkened and tinted." photos={others} />
    </main>
  );
}
