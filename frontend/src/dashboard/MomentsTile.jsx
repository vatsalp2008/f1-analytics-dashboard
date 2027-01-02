import { Play } from '../components/Icons';
import { lastName } from '../utils/format';
import { momentText } from './facts';

/** The driver's best moments. Each one plays on the big screen. */
export default function MomentsTile({ moments, facts, onPlay }) {
  const name = (code) => lastName(facts?.drivers[code]?.name ?? code);
  return (
    <section className="glass tile grow moments-tile">
      <h2 className="wide">Best moments</h2>
      <ul className="list scroller" tabIndex={moments?.length ? 0 : undefined} aria-label="Best moments">
        {moments?.map((m) => (
          <li key={`${m.season}/${m.round}`}>
            <button type="button" onClick={() => onPlay(m)}>
              <span><b>{momentText(m, name)}</b><small>{m.race} {m.season}, lap {m.lap}</small></span>
              <span className="jump"><Play /></span>
            </button>
          </li>
        ))}
        {moments === null && <li className="soft">The moments couldn’t be loaded.</li>}
        {moments?.length === 0 && <li className="soft">Nothing yet. They’ll appear after a race or two.</li>}
      </ul>
    </section>
  );
}
