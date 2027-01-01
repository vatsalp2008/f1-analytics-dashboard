import { useRef } from 'react';
import { teamLabel } from '../teams';
import { lapTime, lastName, ordinal } from '../utils/format';
import { useSliding } from '../utils/useSliding';

// What each board tells after the name: [the cell's class, its heading, and the rest of it where there's room]
const COLUMNS = {
  quali: [['time', 'Best time'], ['gap', 'Gap', ' to pole'], ['sectors', 'Sectors'], ['speed', 'km/h'], ['recent', 'Last three'], ['called', 'You']],
  model: [['gap', 'Gap', ' to pole'], ['recent', 'Last three'], ['was', 'Qualified'], ['moved', 'Moves'], ['called', 'You']],
  race: [['was', 'Started'], ['moved', 'Moved'], ['called', 'You'], ['called', 'Model'], ['called', 'Quali']],
};
const TIMED = ['sectors', 'speed'];
const STOPPED = { DNS: 'Didn’t start', DSQ: 'Disqualified' };

/** How far behind pole, as a dot along a line and in seconds. */
function Gap({ gap, scale }) {
  if (gap === null) return <span className="gap" />;
  return (
    <span className="gap">
      <span className="rail" aria-hidden="true"><i style={{ '--at': Math.min(1, gap / scale) }} data-far={gap > scale || undefined} /></span>
      <span className="by">{gap === 0 ? 'Pole' : `+${gap.toFixed(3)}`}</span>
    </span>
  );
}

const Recent = ({ finishes, none }) => (
  <span className="recent">
    {none ? null : finishes.length ? finishes.map((finish, i) => <i key={i} data-top={Number(finish) <= 3 || undefined}>{Number(finish) ? finish : 'Out'}</i>) : <i>–</i>}
  </span>
);

/** Up or down so many places. */
const Moved = ({ by }) => <span className="moved" data-way={by > 0 ? 'up' : by < 0 ? 'down' : undefined}>{by ? <><span aria-hidden="true">{by > 0 ? '▲' : '▼'}</span><span className="visually-hidden">{by > 0 ? 'up' : 'down'} </span>{Math.abs(by)}</> : '–'}</span>;

/** Which step someone's podium had a driver on, and whether that came true: 'exact', or 'podium' for another step. */
const Called = ({ who, step, outcome }) => (
  <span className="called">{step > 0 && <i data-outcome={outcome ?? undefined}><span className="visually-hidden">{who}: </span>{step}</i>}</span>
);

const spoken = (row, clocked) => [
  `${ordinal(row.place)}, ${row.name}`, row.time ? lapTime(row.time) : clocked ? 'no time' : '', row.gap ? `${row.gap.toFixed(3)} behind pole` : '',
  row.starts ? (row.starts === 'pit' ? 'starts from the pit lane' : `starts ${ordinal(row.starts)}`) : '',
  row.recent.length ? `last results: ${row.recent.map((f) => (Number(f) ? ordinal(Number(f)) : 'out')).join(', ')}` : '',
].filter(Boolean).join('. ');

/**
 * Every driver, one line each, in any order: the lines slide when it changes. `kind` says what each line tells:
 * 'quali' what was known before the start, 'model' what the model makes of that, 'race' how it's going.
 * `calls` are the podiums of {you, model, quali}, `outcome(code, i)` how step i came out.
 */
export default function Board({ kind, title, note, rows, order, out, scale, clocked, timed, mine, calls, outcome, full, onPress, onPoint, onStep, still }) {
  const list = useRef(null);
  useSliding(list, order, still);
  const columns = COLUMNS[kind].filter(([cell]) => timed || !TIMED.includes(cell));
  const fresh = order.every((code) => !rows[code].recent.length); // the first race there is
  const called = (who, code) => <Called key={who} who={who} step={calls[who].indexOf(code) + 1} outcome={outcome?.(code, calls[who].indexOf(code))} />;
  return (
    <section className="panel board" aria-label={title} data-kind={kind} data-timed={timed || undefined} data-fresh={fresh || undefined} style={{ '--cars': order.length }}>
      <header><h2 className="wide">{title}</h2><p>{note}</p></header>
      <div className="line heads" aria-hidden="true"><span /><span /><span>Driver</span>{columns.map(([cell, name, rest]) => <span key={name} className={cell}>{fresh && cell === 'recent' ? null : name}{rest && <span className="rest">{rest}</span>}</span>)}</div>
      <ol ref={list} className="scroller" onPointerLeave={onPoint && (() => onPoint(null))}>
        {order.map((code, i) => {
          const row = rows[code];
          const on = calls.you.includes(code);
          const line = (
            <>
              <span className="place">{i + 1}</span><i className="team" />
              <span className="name">
                <b>{lastName(row.name)}</b>
                {kind === 'quali' && row.starts && <small className="late">{row.starts === 'pit' ? 'pit lane' : <><span className="rest">starts </span><span className="brief">↓</span>{ordinal(row.starts)}</>}</small>}
                {kind === 'race' && <small>{teamLabel(row.team)}</small>}
              </span>
              {kind === 'quali' && (
                <>
                  <span className="time">{row.time ? lapTime(row.time) : clocked && 'No time'}</span>
                  <Gap gap={row.gap} scale={scale} />
                  {timed && <span className="sectors">{row.sectors.map((place, n) => <i key={n} data-first={place === 1 || undefined}>{place ?? '–'}</i>)}</span>}
                  {timed && <span className="speed">{row.speed ?? '–'}</span>}
                  <Recent finishes={row.recent} none={fresh} />
                </>
              )}
              {kind === 'model' && (
                <>
                  <Gap gap={row.gap} scale={scale} />
                  <Recent finishes={row.recent} none={fresh} />
                  <span className="was"><span className="visually-hidden">Qualified </span>{ordinal(row.place)}</span>
                  <Moved by={row.place - (i + 1)} />
                </>
              )}
              {kind === 'race' && (
                <>
                  <span className="was"><span className="visually-hidden">Started </span>{row.started}</span>
                  {out.has(code) ? <span className="moved">{STOPPED[row.finish] ? <abbr title={STOPPED[row.finish]}>{row.finish}</abbr> : 'Out'}</span> : <Moved by={row.from - (i + 1)} />}
                </>
              )}
              {kind === 'race' ? ['you', 'model', 'quali'].map((who) => called(who, code)) : called('you', code)}
            </>
          );
          return (
            <li key={code} data-mine={mine[code]} data-called={(kind !== 'race' && on) || undefined} data-out={out?.has(code) || undefined} style={{ '--c': row.color }}>
              {onPress ? (
                <button
                  type="button" className="line" data-driver={code} aria-pressed={on} aria-disabled={(full && !on) || undefined} aria-label={spoken(row, clocked)}
                  onClick={() => onPress(code)} onPointerEnter={(e) => { if (e.pointerType !== 'touch') onPoint(code); }} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) onPoint(code); }} onBlur={() => onPoint(null)}
                  onKeyDown={(e) => { if (['1', '2', '3'].includes(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) onStep(code, Number(e.key) - 1); }}
                >{line}</button>
              ) : <div className="line">{line}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
