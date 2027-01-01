import { useMemo, useRef, useState } from 'react';
import { Flag, Outline } from '../components/Icons';
import { apart } from '../predict/chart';
import { driverImage } from '../utils/data-source';
import { useGlide } from '../utils/useGlide';
import { useSize } from '../utils/useSize';
import { drawn, gapsOf, marks, stateOf } from './facts';

const [TOP, BOTTOM] = [20, 48];
const WIDE = 600; // pixels: room for a face at the end of each line
const ROOMY = [[25, 'letters'], [20, 'circuits'], [0, 'dots']]; // what's under each race, when there are so many pixels for it
const FACE = 26; // pixels from one of those to the next
const ALONG = 5; // pixels a finger moves sideways before the chart follows it

/**
 * How far everyone was behind the leader after each race, for the first few and the visitor's driver. Lines glide when
 * the season changes. Pressing a race asks for it: `at` is the round being changed, and `settled` the weekend, counted
 * from 0, that decided the title.
 */
export default function SeasonChart({ book, version, rows, settled, mine, at, circuits, onPick, still }) {
  const { weekends, names, colors } = book;
  const box = useRef(null);
  const { width, height } = useSize(box);
  const [near, setNear] = useState(null); // the weekend being pointed at, counted from 0
  const press = useRef(null); // where one began, if it was here, and whether it has gone along the chart: a finger may be scrolling the page instead
  const gaps = useMemo(() => gapsOf(rows), [rows]);
  const everyone = useMemo(() => Object.keys(gaps).sort(), [gaps]);
  const lines = useMemo(() => drawn(rows, mine), [rows, mine]);
  const target = useMemo(() => [Math.max(1, ...lines.flatMap((code) => gaps[code])), ...everyone.flatMap((code) => gaps[code])], [gaps, lines, everyone]);
  const [most, ...flat] = useGlide(target, still);

  const wide = width >= WIDE;
  const [left, right] = wide ? [36, 106] : [28, 76];
  const step = (width - left - right) / weekends.length;
  const under = ROOMY.find(([pixels]) => step >= pixels)?.[1];
  const tall = height - TOP - BOTTOM;
  const x = (n) => left + (n + 1) * step;
  const y = (gap) => TOP + (gap / most) * tall;
  const path = (code) => {
    const from = everyone.indexOf(code) * weekends.length;
    return `M${left},${y(0)}${weekends.map((_, n) => `L${x(n).toFixed(1)},${y(flat[from + n]).toFixed(1)}`).join('')}`;
  };
  const ends = apart(lines.map((code) => TOP + (gaps[code].at(-1) / target[0]) * tall), Math.min(FACE, tall / Math.max(1, lines.length - 1)), TOP + tall);

  const second = (code) => lines.slice(0, lines.indexOf(code)).some((other) => colors[other] === colors[code]) || undefined; // a team's second line is dashed

  const picked = weekends.findIndex(({ round }) => round === at);
  const on = near ?? picked;
  const standing = (n) => (!rows.some(({ after }) => after[n]) ? [] : [...new Set([...[...everyone].sort((a, b) => gaps[a][n] - gaps[b][n]).slice(0, 3), ...lines.filter((code) => code === mine)])]);
  const spoken = (n) => `After the ${weekends[n].short}${weekends[n].races.at(-1).sprint ? ' sprint' : ''}: ${standing(n).map((code) => (gaps[code][n] ? `${names[code]} ${gaps[code][n]} behind` : `${names[code]} leads`)).join(', ') || 'nobody leads yet'}`;

  const nearest = (e) => Math.min(weekends.length - 1, Math.max(0, Math.round((e.clientX - box.current.getBoundingClientRect().left - left) / step) - 1));
  const follow = (e) => {
    if (e.pointerType === 'touch' && !press.current?.along) {
      const along = Math.abs(e.clientX - press.current?.x);
      if (!(along >= ALONG && along >= Math.abs(e.clientY - press.current.y))) return;
      press.current.along = true;
    }
    setNear(nearest(e));
  };
  const leave = () => {
    press.current = null;
    setNear(null);
  };
  const choose = (e) => {
    if (!press.current) return;
    press.current = null;
    onPick(weekends[nearest(e)].round);
    if (e.pointerType === 'touch') setNear(null);
  };
  return (
    <section className="panel season-chart" aria-label="The season, race by race">
      <header>
        <h2 className="wide">{version.wins ? 'Wins' : 'Points'} behind the leader</h2>
        <p><b>{weekends[on].short}</b>{standing(on).map((code) => <span key={code}>{code} {gaps[code][on] ? `−${gaps[code][on]}` : 'leads'}</span>)}{!standing(on).length && <span>Nobody leads yet</span>}</p>
      </header>
      <div
        className="plot" ref={box} data-under={under} onPointerDown={(e) => { press.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={follow} onPointerUp={choose} onPointerLeave={leave}
      >
        {width > 0 && (
          <>
            <i className="band" style={{ left: x(picked) - step / 2, width: step }} />
            <svg className="lines" width={width} height={height} aria-hidden="true">
              {marks(most).map((n) => <g key={n} className="mark"><line x1={left} x2={x(weekends.length - 1)} y1={y(n)} y2={y(n)} /><text x={left - 8} y={y(n) + 4} textAnchor="end">{n}</text></g>)}
              <line className="cursor" x1={x(on)} x2={x(on)} y1={TOP} y2={height - BOTTOM} />
              {[...lines].reverse().map((code) => <path key={code} d={path(code)} style={{ '--c': colors[code] }} data-mine={code === mine || undefined} data-second={second(code)} />)}
              {lines.map((code, i) => <path key={code} className="tie" d={`M${x(weekends.length - 1)},${y(flat[(everyone.indexOf(code) + 1) * weekends.length - 1])}L${width - right + 15},${ends[i]}`} style={{ '--c': colors[code] }} data-second={second(code)} />)}
              {lines.map((code) => <circle key={code} cx={x(on)} cy={y(gaps[code][on])} r="4" style={{ '--c': colors[code] }} />)}
            </svg>
            <ol className="ends" aria-hidden="true">
              {lines.map((code, i) => (
                <li key={code} data-mine={code === mine || undefined} style={{ '--c': colors[code], left: width - right + 18, transform: `translateY(${ends[i]}px)` }}>
                  {wide && <span className="dot"><img src={driverImage(code, true)} alt="" /></span>}<b>{code}</b>{gaps[code].at(-1) > 0 && <span>−{gaps[code].at(-1)}</span>}
                </li>
              ))}
            </ol>
            {settled !== null && <p className="settled" aria-hidden="true" style={{ right: width - x(settled) }}>Title won<Flag /></p>}
            <ol className="rounds" aria-hidden="true">
              {weekends.map((weekend, n) => (
                <li key={weekend.round} data-state={stateOf(version, weekend)} data-on={n === on || undefined} data-picked={n === picked || undefined} style={{ left: x(n) - step / 2, width: step }}>
                  {under !== 'dots' && circuits?.[weekend.circuitId] ? <Outline circuit={circuits[weekend.circuitId]} /> : <i />}
                  <small>{weekend.code}</small>
                </li>
              ))}
            </ol>
          </>
        )}
        <input type="range" min="0" max={weekends.length - 1} value={picked} aria-label="Race" aria-valuetext={spoken(picked)} onChange={(e) => onPick(weekends[Number(e.target.value)].round)} />
      </div>
    </section>
  );
}
