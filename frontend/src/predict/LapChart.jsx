import { useMemo, useRef, useState } from 'react';
import { ordinal } from '../utils/format';
import { useSize } from '../utils/useSize';
import { apart, linesOf } from './chart';
import Name from '../components/Name';

const [TOP, RIGHT, BOTTOM, LEFT] = [8, 42, 24, 24];
const LINE = 12.5; // pixels a label needs
const ALONG = 5; // pixels a finger moves sideways before the chart follows it

/**
 * Everyone's place on every lap, with the visitor's three picks standing out. Moving along it, or
 * its slider, asks for a lap: `lap` is the one on show, null for the result. The mouse takes it along when it
 * leaves, but what a finger chose stays: on a phone, the order on that lap is further down the page.
 */
export default function LapChart({ orders, picks, names, lap, onLap }) {
  const box = useRef(null);
  const { width, height } = useSize(box);
  const [near, setNear] = useState(null); // the driver whose line is being pointed at
  const finger = useRef(null); // where one came down, until it moves along the chart: it may be scrolling the page instead
  const laps = orders.length - 1;
  const cars = orders[0].order.length;
  const step = (height - TOP - BOTTOM) / (cars - 1); // from one place to the next
  const { x, y, lines } = useMemo(() => {
    const across = (n) => LEFT + (n / laps) * (width - LEFT - RIGHT);
    const down = (place) => TOP + (place - 1) * step;
    return { x: across, y: down, lines: width ? linesOf(orders, across, down) : {} };
  }, [orders, laps, width, step]);
  const at = lap ?? laps;
  const placeOf = (code) => orders[at].order.indexOf(code) + 1;
  const running = (code) => !orders[at].out.has(code);

  const end = orders[laps];
  const labelled = end.order.filter((code) => !end.out.has(code) && (step >= LINE || picks.includes(code) || code === near));
  const heights = apart(labelled.map((code) => y(end.order.indexOf(code) + 1)), step < LINE ? LINE : 0, y(cars));

  const point = (e) => {
    const { left, top } = box.current.getBoundingClientRect();
    const on = Math.min(laps, Math.max(0, Math.round(((e.clientX - left - LEFT) / (width - LEFT - RIGHT)) * laps)));
    const code = orders[on].order[Math.round((e.clientY - top - TOP) / step)];
    onLap(on === laps ? null : on);
    setNear(code && !orders[on].out.has(code) ? code : null);
  };
  const follow = (e) => {
    if (e.pointerType === 'touch' && finger.current) {
      const along = Math.abs(e.clientX - finger.current.x);
      if (along < ALONG || along < Math.abs(e.clientY - finger.current.y)) return;
      finger.current = null;
    }
    point(e);
  };
  const leave = () => {
    onLap(null);
    setNear(null);
  };
  const how = (code) => (running(code) ? ordinal(placeOf(code)) : 'out');
  const reading = `${at ? `Lap ${at}` : 'On the grid'}: ${picks.map((code) => `${names[code]} ${how(code)}`).join(', ')}`;
  const ticks = Array.from({ length: Math.floor(laps / 10) + 1 }, (_, i) => i * 10).filter((n) => laps - n > 4);
  return (
    <figure className="panel laps">
      <figcaption>
        <h3>Lap by lap</h3>
        {lap === null ? <p>Move along the chart to see any lap</p> : (
          <p>
            <b>{at ? `Lap ${at}` : 'Grid'}</b>
            {picks.map((code) => <span key={code}><Name code={code} names={names} /> {how(code)}</span>)}
            {near && !picks.includes(near) && <span className="near"><Name code={near} names={names} /> {how(near)}</span>}
          </p>
        )}
      </figcaption>
      <div
        className="plot" ref={box} onPointerDown={(e) => { finger.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={follow} onPointerUp={point}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch') leave(); }}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            <rect className="top3" x={LEFT} y={y(0.5)} width={width - LEFT - RIGHT} height={step * 3} rx="4" />
            {[1, 5, 10, 15, 20].filter((p) => p <= cars).map((p) => <text key={p} x={LEFT - 7} y={y(p) + 4} textAnchor="end">{p}</text>)}
            {ticks.map((n) => <text key={n} x={x(n)} y={height - 5} textAnchor={n ? 'middle' : 'start'}>{n || 'Grid'}</text>)}
            <text x={x(laps)} y={height - 5} textAnchor="middle">{laps}</text>
            <g className="lines">
              {Object.entries(lines).filter(([code]) => !picks.includes(code)).map(([code, d]) => <path key={code} d={d} />)}
              {near && !picks.includes(near) && <path className="near" d={lines[near]} />}
              {picks.filter((code) => lines[code]).map((code) => <path key={code} className="mine" d={lines[code]} />)}
            </g>
            {labelled.map((code, i) => <text key={code} className={picks.includes(code) ? 'mine' : code === near ? 'near' : undefined} x={width - RIGHT + 7} y={heights[i] + 4}>{code}</text>)}
            {picks.filter((code) => lines[code] && end.out.has(code)).map((code) => {
              const [px, py] = lines[code].split(/[ML]/).at(-1).split(',').map(Number);
              return <text key={code} className="mine stopped" x={px + 6} y={py + 4}>{code}</text>;
            })}
            {lap !== null && <line className="cursor" x1={x(at)} x2={x(at)} y1={TOP - 6} y2={height - BOTTOM + 6} />}
            {lap !== null && picks.filter(running).map((code) => <circle key={code} className="spot" cx={x(at)} cy={y(placeOf(code))} r="4.5" />)}
          </svg>
        )}
        <input
          type="range" min="0" max={laps} value={at} aria-label="Lap" aria-valuetext={reading} style={{ left: LEFT - 8, width: Math.max(0, width - LEFT - RIGHT + 16) }}
          onChange={(e) => onLap(Number(e.target.value) === laps ? null : Number(e.target.value))} onBlur={leave}
        />
      </div>
    </figure>
  );
}
