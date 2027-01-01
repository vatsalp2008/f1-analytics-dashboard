import { useMemo, useRef, useState } from 'react';
import { Outline } from '../components/Icons';
import Podium from '../components/Podium';
import { linesOf } from '../predict/chart';
import { lapOrders } from '../predict/laps';
import { loadRace, useLoaded } from '../utils/data-source';
import { lastName, ordinal } from '../utils/format';
import { isClassified } from '../utils/race-format';
import { useSize } from '../utils/useSize';
import { CODES } from './facts';
import '../styles/podium.css';
import '../styles/picture.css';

const OUTS = { DNF: 'retired', DSQ: 'disqualified', DNS: 'didn’t start' };

/** A driver's season as beams of light from the floor, one for each race: the better the result, the higher. They have the team's colour once that's `known`. */
function Beams({ puzzle, known, small }) {
  const { season, answer } = puzzle;
  const [near, setNear] = useState(null); // the race being pointed at
  const { rounds, color } = season.drivers[answer];
  const cars = Object.values(season.drivers).filter((d) => d.rounds.some((r) => r.round === season.races[0].round)).length;
  const races = season.races.map(({ round, short, circuitId }) => {
    const finish = rounds.find((r) => r.round === round)?.finish ?? 'DNS';
    return { round, short, code: CODES[circuitId], finish, place: isClassified(finish) ? Number(finish) : null, how: isClassified(finish) ? ordinal(Number(finish)) : OUTS[finish] ?? 'out' };
  });
  const on = races.find(({ round }) => round === near);
  return (
    <figure className="picture beams" style={{ '--c': known ? color : '#fff' }} data-small={small || undefined}>
      {!small && <figcaption aria-hidden="true">{on ? <><b>{on.short}</b> {on.how}</> : <>Place in every race of {season.season}</>}</figcaption>}
      <ol aria-label={`Their results in ${season.season}`} onPointerLeave={(e) => { if (e.pointerType !== 'touch') setNear(null); }}>
        {races.map(({ round, short, code, finish, place, how }) => (
          <li key={round} style={{ '--h': place ? (cars + 1 - place) / cars : 0 }} data-top={(place && place <= 3) || undefined} data-out={!place || undefined} data-near={round === near || undefined} onPointerEnter={small ? undefined : () => setNear(round)} onPointerDown={small ? undefined : () => setNear(round)}>
            <i><b aria-hidden="true">{place ?? (finish === 'DNS' ? '–' : '✕')}</b></i>
            <small aria-hidden="true">{code}</small>
            <span className="visually-hidden">{short}: {how}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

const [TOP, BOTTOM] = [10, 24];

/** A race as its lap chart, without names: how many lines have one is `shown`, from the winner down. */
function Lines({ puzzle, shown, small }) {
  const { season, race: { round }, top } = puzzle;
  const box = useRef(null);
  const { width, height } = useSize(box);
  const race = useLoaded(() => loadRace(season.season, round), puzzle.id);
  const orders = useMemo(() => (race ? lapOrders(race) : null), [race]);
  const [left, right] = small ? [2, 2] : [24, shown ? 42 : 12];
  const laps = orders ? orders.length - 1 : 0;
  const cars = orders?.[0].order.length ?? 1;
  const step = (height - (small ? 4 : TOP + BOTTOM)) / (cars - 1);
  const drawing = useMemo(() => {
    if (!orders || !width) return null;
    const x = (n) => left + (n / laps) * (width - left - right);
    const y = (place) => (small ? 2 : TOP) + (place - 1) * step;
    return { x, y, lines: linesOf(orders, x, y) };
  }, [orders, width, laps, left, right, step, small]);
  const named = orders ? orders[laps].order.filter((code) => (shown > 3 ? true : top.slice(0, shown).includes(code))) : [];
  const atFlag = named.filter((code) => !orders[laps].out.has(code));
  const ends = drawing ? Object.keys(drawing.lines).filter((code) => orders[laps].out.has(code)).map((code) => [code, drawing.lines[code].split(/[ML]/).at(-1).split(',').map(Number)]) : [];
  return (
    <figure className="picture lap-lines" data-small={small || undefined} ref={box} role="img" aria-label={`The places of ${cars} cars over ${laps} laps. ${ends.length ? `${ends.length} didn’t finish.` : 'They all finished.'}`}>
      {drawing && (
        <svg width={width} height={height} aria-hidden="true">
          {!small && [1, 5, 10, 15, 20].filter((p) => p <= cars).map((p) => <text key={p} x={left - 7} y={drawing.y(p) + 4} textAnchor="end">{p}</text>)}
          {!small && [...Array.from({ length: Math.floor(laps / 10) + 1 }, (_, i) => i * 10).filter((n) => laps - n > 4), laps].map((n) => <text key={n} x={drawing.x(n)} y={height - 5} textAnchor={n ? 'middle' : 'start'}>{n ? n : 'Grid'}</text>)}
          {Object.entries(drawing.lines).sort(([a], [b]) => named.includes(a) - named.includes(b)).map(([code, d]) => (
            <path key={code} d={d} data-named={named.includes(code) || undefined} data-top={(shown && top.slice(0, shown).includes(code)) || undefined} style={{ '--c': season.drivers[code]?.color }} />
          ))}
          {!small && ends.map(([code, [x, y]]) => <text key={code} className="stopped" x={x + 3} y={y + 4}>✕</text>)}
          {!small && atFlag.map((code) => <text key={code} className="who" x={width - right + 7} y={drawing.y(orders[laps].order.indexOf(code) + 1) + 4} style={{ fontSize: Math.min(12, step / 0.9) }}>{code}</text>)}
        </svg>
      )}
      {race === null && <p className="soft">This race couldn’t be loaded.</p>}
    </figure>
  );
}

/**
 * What a puzzle shows on the wall, with more of it after each of `misses` and all of it once it's `over`.
 * `pick` is who the visitor put on the podium, `podium` what else that needs. A `small` one is only to look at.
 */
export default function DailyPicture({ puzzle, misses, over, pick = [null, null, null], podium, small = false }) {
  const { kind, circuits, season, answer } = puzzle;
  if (kind === 'circuit') return <figure className="picture neon"><Outline circuit={circuits[answer]} draw label={over ? circuits[answer].name : 'The outline of a circuit'} /></figure>;
  if (kind === 'driver') return <Beams puzzle={puzzle} known={over || misses >= 3} small={small} />;
  if (kind === 'race') return <Lines puzzle={puzzle} shown={over || misses >= 3 ? 99 : misses && [1, 3][misses - 1]} small={small} />;
  const of = (read) => Object.fromEntries(Object.entries(season.drivers).map(([code, d]) => [code, read(d)]));
  return (
    <figure className="picture on-stand" data-small={small || undefined}>
      <Podium label={over ? 'The podium' : 'Your podium'} tone={over ? 'race' : 'mine'} places={over ? answer.split('.') : pick} names={of((d) => lastName(d.name))} colors={of((d) => d.color)} {...(over ? {} : podium)} />
    </figure>
  );
}
