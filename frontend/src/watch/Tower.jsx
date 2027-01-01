import { useLayoutEffect, useRef, useState } from 'react';
import { ordinal } from '../utils/format';
import { FLAGS, gapText, TYRES } from '../replay/words';

/** A tyre the way fans know it: the compound's letter in its colour. */
export function Tyre({ compound, title }) {
  return <i className="tyre" data-compound={compound} title={title}>{compound}</i>;
}

/** Slide rows to their new places when cars change position. */
function useSliding(list, order, still) {
  const places = useRef(new Map());
  useLayoutEffect(() => {
    const rows = [...list.current.children];
    const height = rows[0]?.offsetHeight ?? 0;
    order.forEach((car, place) => {
      const was = places.current.get(car);
      places.current.set(car, place);
      if (still || was === undefined || was === place) return;
      rows[place].animate([{ transform: `translateY(${(was - place) * height}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    });
  });
}

/** What the last column says about a car. */
function status(model, order, place, t, toLeader) {
  const car = order[place];
  if (!model.running(car, t)) return 'Out';
  if (model.pittingAt(car, t)) return 'In pit';
  if (place === 0) return 'Leader';
  return gapText(model.gapAt(car, order[toLeader ? 0 : place - 1], t));
}

/** The whole running order, as on a pit wall's timing screen. Pressing a driver puts the camera behind them. */
export default function Tower({ model, t, lap, caution, mine, followed, reduced, onFollow }) {
  const [toLeader, setToLeader] = useState(true);
  const list = useRef(null);
  const order = model.orderAt(t);
  useSliding(list, order, reduced);
  return (
    <section className="panel tower" aria-label="Running order" style={{ '--cars': model.cars.length }}>
      <header data-flag={caution ?? undefined}>
        <p className="laps wide"><small>Lap</small> {lap}<small>/{model.totalLaps}</small></p>
        <p className="state" role="status">{FLAGS[caution] ?? ''}</p>
        {!caution && <button type="button" className="text-key" onClick={() => setToLeader(!toLeader)}>{toLeader ? 'Gap to leader' : 'Gap to car ahead'}</button>}
      </header>
      <ol ref={list} className="scroller">
        {order.map((car, place) => {
          const { code, name, color } = model.cars[car];
          const tyre = model.running(car, t) ? model.tyreAt(car, t) : null;
          const says = status(model, order, place, t, toLeader);
          return (
            <li key={code} className={car === mine ? 'mine' : undefined} data-out={says === 'Out' || undefined}>
              <button type="button" aria-pressed={car === followed} style={{ '--c': color }} onClick={() => onFollow(car)} aria-label={`${ordinal(place + 1)}, ${name}${says ? `, ${says}` : ''}${tyre ? `, ${TYRES[tyre.compound] ?? 'unknown'} tyres, ${tyre.age} laps old` : ''}`}>
                <span className="place">{place + 1}</span><i className="team" /><b>{code}</b>
                <span className="gap">{says}</span>
                {tyre ? <Tyre compound={tyre.compound} /> : <i />}
                <small>{tyre?.age}</small>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
