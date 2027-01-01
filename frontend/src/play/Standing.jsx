import { useRef } from 'react';
import Moved from '../components/Moved';
import { driverImage } from '../utils/data-source';
import { useSliding } from '../utils/useSliding';

/**
 * One championship, from first to last. Rows slide when it changes, and say how many places they've moved from `official`.
 * `look(id)` gives each row's faces, name and colour, and `mine` is the visitor's own.
 */
export default function Standing({ title, unit, rows, official, look, mine, still }) {
  const list = useRef(null);
  useSliding(list, rows.map(({ id }) => id), still);
  const was = new Map(official.map(({ id }, place) => [id, place]));
  return (
    <section className="panel standing" aria-label={title} style={{ '--count': rows.length }}>
      <header><h2 className="wide">{title}</h2><p>{unit}</p></header>
      <ol ref={list} className="scroller">
        {rows.map(({ id, points }, place) => {
          const { faces, name, color } = look(id);
          return (
            <li key={id} data-mine={id === mine || undefined} style={{ '--c': color }}>
              <span className="place">{place + 1}</span>
              <span className="faces">{faces.map((code) => <span key={code} className="dot"><img src={driverImage(code, true)} alt="" loading="lazy" /></span>)}</span>
              <span className="name">{name}</span>
              <Moved by={was.get(id) - place} quiet />
              <b>{points}</b>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
