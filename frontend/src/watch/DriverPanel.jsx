import { driverImage } from '../utils/data-source';
import { lastName, ordinal } from '../utils/format';
import { lapText, TYRES } from '../replay/words';

/** The tyres a car has used, along the length of the race, up to now. */
function Stints({ model, car, t }) {
  const sets = model.story.tyres[model.cars[car].code] ?? [];
  const lap = model.lapAt(car, t);
  const shown = sets.filter(([, first], i) => i === 0 || first <= lap);
  return (
    <div className="stints" role="img" aria-label={`Tyres so far: ${shown.map(([c, first]) => `${TYRES[c] ?? 'unknown'} from lap ${first}`).join(', ')}`}>
      {shown.map(([compound, first], i) => {
        const until = shown[i + 1]?.[1] ?? lap + 1;
        return <i key={first} data-compound={compound} style={{ width: `${((until - first) / model.totalLaps) * 100}%` }}>{compound}</i>;
      })}
    </div>
  );
}

const seconds = (gap) => (gap?.laps ? `${gap.laps} lap${gap.laps > 1 ? 's' : ''}` : gap ? `${gap.seconds.toFixed(1)} s` : '');

/** How the followed car's race stands: place, neighbours, lap times and tyres. */
export default function DriverPanel({ model, car, t }) {
  const { code, name, number, color, finish, out, pitStart } = model.cars[car];
  const order = model.orderAt(t);
  const place = order.indexOf(car);
  const started = pitStart ? order.length - 1 : model.story.grid.indexOf(car); // from the pit lane, behind everyone
  const [ahead, behind] = [order[place - 1], order[place + 1]];
  const racing = model.running(car, t);
  const times = model.lapTimesAt(car, t);
  const beside = (other) => other !== undefined && model.running(other, t);
  const won = started - place;
  return (
    <section className="panel driver" style={{ '--c': color }} aria-label={name}>
      <div className="head">
        <img className="bust" key={code} src={driverImage(code)} alt="" />
        <p className="number wide" aria-hidden="true">{number}</p>
        <h2 className="wide">{lastName(name)}</h2>
        <p className="stand">
          <b className="wide">{racing ? ordinal(place + 1) : out === 0 ? 'Didn’t start' : 'Out'}</b>
          {racing && t > 0 && won !== 0 && <span data-up={won > 0 || undefined}>{won > 0 ? '▲' : '▼'} {Math.abs(won)}<span className="visually-hidden"> {Math.abs(won) === 1 ? 'place' : 'places'} {won > 0 ? 'up' : 'down'} since the start</span></span>}
        </p>
      </div>
      {racing && (
        <dl>
          {beside(ahead) && <><dt>Behind {lastName(model.cars[ahead].name)}</dt><dd>{seconds(model.gapAt(car, ahead, t))}</dd></>}
          {beside(behind) && <><dt>Ahead of {lastName(model.cars[behind].name)}</dt><dd>{seconds(model.gapAt(behind, car, t))}</dd></>}
          {times && <><dt>Last lap</dt><dd>{lapText(times.last.time)}</dd><dt>Best lap</dt><dd>{lapText(times.best.time)}</dd></>}
        </dl>
      )}
      {out !== 0 && <Stints model={model} car={car} t={t} />}
      {t >= model.end - 2 && /^\d+$/.test(finish) && Number(finish) !== place + 1 && <p className="note">Officially {ordinal(Number(finish))}, after penalties.</p>}
    </section>
  );
}
