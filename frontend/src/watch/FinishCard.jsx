import { Link } from 'react-router-dom';
import { driverImage } from '../utils/data-source';
import { lastName } from '../utils/format';

/** When the race is over: who won it, and where to next. The podium is the official one. */
export default function FinishCard({ model, race, next, mine, onAgain }) {
  const podium = ['2', '1', '3'].map((finish) => model.cars.find((c) => c.finish === finish)).filter(Boolean);
  const winner = model.cars.find((c) => c.finish === '1');
  const me = mine === null ? null : model.cars[mine];
  return (
    <section className="finish" aria-label="The result">
      <h2 className="wide">{lastName(winner.name)} wins</h2>
      <ol>
        {podium.map((c) => (
          <li key={c.code} style={{ '--c': c.color, '--h': { 1: '74px', 2: '52px', 3: '38px' }[c.finish] }} value={c.finish} className={c === me ? 'mine' : undefined}>
            <img src={driverImage(c.code)} alt="" /><b className="wide">{c.finish}</b><span>{lastName(c.name)}</span>
          </li>
        ))}
      </ol>
      <p className="ways">
        <button type="button" className="pill" onClick={onAgain}>Watch again</button>
        {next && <Link className="pill" to={`/replay/${next.season}/${next.round}`}>Next: {next.name.replace('Grand Prix', 'GP')}{next.season === race.season ? '' : ` ${next.season}`}</Link>}
      </p>
    </section>
  );
}
