import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Outline } from '../components/Icons';
import { driverImage } from '../utils/data-source';
import { count, ordinal } from '../utils/format';
import { useSliding } from '../utils/useSliding';
import { stateOf } from './facts';
import { entered, homeOf, isChanged, moved, movesTo, orderIn, pointsIn, putBack } from './title';

const WHY = { DNF: 'retired', DSQ: 'disqualified', DNS: 'didn’t start' };
const STATES = { changed: ' (changed)', off: ' (left out)' };

/**
 * One race as it finished in this version, to change: carry someone to another place with the mouse, or press them and
 * then the place, or use the arrow keys. Whoever is out goes back with one press. `carrying` is the code of who is being
 * carried, `hold` what that needs here, and `list` and `bin` are refs to where they can be let go. `onChange` takes a
 * function that makes the race's new order from what it is by now (null: it doesn't count), and returns the new one.
 */
export default function RaceEditor({ book, version, race, circuits, mine, carrying, hold, list, bin, onPick, onChange, still }) {
  const { weekends, names, colors } = book;
  const [held, setHeld] = useState({}); // {race, code}: who was pressed, and waits for a place
  const [said, setSaid] = useState('');
  const changedLast = useRef(null); // who has just been moved: React may have taken the focus off them
  const order = orderIn(version, race);
  const weekend = weekends.find(({ round }) => round === race.round);
  const finished = order ?? race.order;
  const people = [...finished, ...entered(race).filter((code) => !finished.includes(code))];
  const up = order && !carrying && held.race === race.id ? held.code : null;
  const given = pointsIn(version, race);
  const shifted = new Set(movesTo(race.order, finished).map(([code]) => code));
  useSliding(list, people, still);
  useLayoutEffect(() => {
    if (changedLast.current) list.current.querySelector(`[data-code="${changedLast.current}"]`)?.focus({ preventScroll: true });
    changedLast.current = null;
  });

  const change = (make, code) => {
    changedLast.current = code;
    const place = onChange(make).indexOf(code) + 1;
    setHeld({});
    setSaid(place ? `${names[code]} is ${ordinal(place)}` : `${names[code]} is out of the race`);
  };
  const press = (code, place) => {
    if (up === code) setHeld({});
    else if (up) change((now) => moved(now, up, place < order.length ? place : null), up);
    else if (order.includes(code)) setHeld({ race: race.id, code });
    else change((now) => putBack(now, [{ code, was: homeOf(race, code) }]), code);
  };
  const onKeyDown = (e, code, place) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    const out = ['Delete', 'Backspace'].includes(e.key);
    if (e.key === 'Escape') setHeld({});
    if ((!by && !out) || e.metaKey || e.ctrlKey || e.altKey || place >= order.length) return;
    e.preventDefault();
    change((now) => {
      const at = now.indexOf(code);
      return at < 0 ? now : moved(now, code, out ? null : Math.min(now.length - 1, Math.max(0, at + by)));
    }, code);
  };
  const label = (code, place) => {
    if (order && place < order.length) return up && up !== code ? `Put ${names[up]} ${ordinal(place + 1)}, where ${names[code]} is` : `${ordinal(place + 1)}: ${names[code]}${given[place] ? `, ${count(given[place], version.wins ? 'win' : 'point')}` : ''}`;
    const why = WHY[race.out.find((o) => o.code === code)?.finish] ?? 'out of the race';
    return up ? `Take ${names[up]} out of the race, like ${names[code]}` : `${names[code]}, ${why}. Put them back in ${ordinal(homeOf(race, code))}`;
  };
  return (
    <section className="panel editor" aria-label="Change a race" data-gone={!order || undefined} data-carrying={carrying ?? undefined} data-waiting={up ? true : undefined}>
      <header>
        {circuits?.[race.circuitId] && <Outline key={race.circuitId} circuit={circuits[race.circuitId]} />}
        <span className="race-picker">
          <select aria-label="Race to change" value={race.round} onChange={(e) => onPick(String(e.target.value))}>
            {weekends.map((w) => <option key={w.round} value={w.round}>{w.short}{(w !== weekend && STATES[stateOf(version, w)]) || ''}</option>)}
          </select>
          <ChevronDown />
        </span>
        {weekend.races.length > 1 && (
          <span className="switch" role="group" aria-label="Which race">
            {weekend.races.map((r) => <button type="button" key={r.id} aria-pressed={r === race} onClick={() => onPick(r.id)}>{r.sprint ? 'Sprint' : 'Grand Prix'}</button>)}
          </span>
        )}
        <span className="ways">
          {up || carrying ? <button type="button" className="key" ref={bin} onClick={() => change((now) => moved(now, up, null), up)}>Out of the race</button> : (
            <>
              {order && isChanged(version, race) && <button type="button" className="key" onClick={() => onChange(() => race.order)}>As it was</button>}
              <button type="button" className="key" onClick={() => onChange((now) => (now ? null : race.order))}>{order ? 'Leave it out' : 'Put it back in'}</button>
            </>
          )}
        </span>
        <p className="hint">
          {!order ? 'This race doesn’t count.' : carrying ? `Let go to ${order.includes(carrying) ? `put ${names[carrying]} there` : `leave ${names[carrying]} out of the race`}.` : up ? `Which place for ${names[up]}?` : <><span className="drag">Drag anyone to another place. </span><span className="tap">Press anyone, then the place to give them. </span>{people.length > order.length && 'Press someone who’s out to put them back where they were.'}</>}
        </p>
      </header>
      <ol ref={list} className="cards" aria-label={`The ${race.short}${race.sprint ? ' sprint' : ''} ${order ? 'finishing order, then who didn’t finish' : 'as it finished'}`} {...(order ? hold : {})}>
        {people.map((code, place) => {
          const out = place >= finished.length;
          return (
            <li key={code} style={{ '--c': colors[code] }} data-out={out || undefined} data-first-out={place === finished.length || undefined} data-ghost={code === carrying || undefined}>
              <button
                type="button" data-code={code} data-driver={order ? code : undefined} disabled={!order} aria-label={label(code, place)} aria-pressed={up === code || undefined} data-mine={code === mine || undefined} data-shifted={shifted.has(code) || undefined}
                onClick={() => press(code, place)} onKeyDown={(e) => onKeyDown(e, code, place)}
              >
                <img src={driverImage(code, true)} alt="" draggable={false} />
                <b className="place">{out ? race.out.find((o) => o.code === code)?.finish ?? 'Out' : place + 1}</b>
                <span><b>{code}</b><small>{out ? ordinal(homeOf(race, code)) : given[place] ?? ''}</small></span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="visually-hidden" role="status">{said}</p>
    </section>
  );
}
