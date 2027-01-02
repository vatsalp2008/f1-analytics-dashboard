import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, Expand, Grid, Pause, Play } from '../components/Icons';
import { loadReplay } from '../replay/load';
import { RacePlayer } from '../replay/player';
import RaceView from '../replay/RaceView';
import { FLAGS, gapText } from '../replay/words';
import { useLoaded } from '../utils/data-source';
import '../styles/screen.css';

const SPEEDS = [1, 8, 30];
const ROW = 25; // height of a line of the running order, as in dashboard.css
const NARROW = 560;

/** How things fit a tile of this size: rows of the running order, and the pixels the picture leaves clear for it and the buttons. */
function room({ width, height }) {
  if (width < NARROW) return { rows: 4, pad: { left: 0, right: 0, top: 35, bottom: 35 } };
  const edge = Math.round(Math.min(58, height * 0.15));
  return { rows: Math.max(5, Math.min(12, Math.floor((height - 128) / ROW))), pad: { left: 190, right: 0, top: edge, bottom: edge } };
}

function useRoom(ref) {
  const [size, setSize] = useState(null);
  useEffect(() => {
    const watcher = new ResizeObserver(([e]) => {
      const next = room(e.contentRect);
      setSize((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [ref]);
  return size;
}

/** The front of the race, always including the chosen driver. */
function Order({ model, driver, t, rows }) {
  const order = model.orderAt(t);
  const mine = model.index[driver];
  const shown = order.slice(0, rows);
  if (mine !== undefined && !shown.includes(mine)) shown[shown.length - 1] = mine;
  return (
    <ol className="order" aria-label="Running order">
      {shown.map((i) => (
        <li key={i} className={i === mine ? 'mine' : undefined} style={{ '--c': model.cars[i].color }}>
          <span>{order.indexOf(i) + 1}</span><i /><b>{model.cars[i].code}</b>
          <span>{!model.running(i, t) ? 'Out' : i === order[0] ? 'Leader' : gapText(model.gapAt(i, order[0], t))}</span>
        </li>
      ))}
    </ol>
  );
}

/** The same race on its own page, from the second it's at here, and with the same camera. */
function FullPage({ player, showing, driver }) {
  const navigate = useNavigate();
  const page = `/replay/${showing.season}/${showing.round}`;
  const open = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    navigate(`${page}?t=${Math.round(player.t)}${player.base === 'follow' && driver in player.model.index ? `&driver=${driver}` : ''}`);
  };
  return <Link className="key icon" to={page} onClick={open} aria-label="Open this race on its own page" title="Open this race on its own page"><Expand /></Link>;
}

function Screen({ player, showing, driver, name, accent, reduced, size }) {
  const { model } = player;
  const { t, playing, speed, mode, lap, caution } = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const progress = (t - player.start) / (player.end - player.start);
  const when = t < 0 ? 'Lights out in a moment' : `Lap ${lap} of ${model.totalLaps}`;
  return (
    <>
      <RaceView player={player} driver={driver} accent={accent} reduced={reduced} pad={size.pad} />
      <p className="lap">{when}{model.estimated && <span> · positions worked out from lap times</span>}</p>
      {caution && <p className={caution === 'RED' ? 'flag red' : 'flag'}>{FLAGS[caution]}</p>}
      <Order model={model} driver={driver} t={t} rows={size.rows} />
      <div className="ways">
        <Link className="key" to={`/replay/${showing.season}`} aria-label="All races"><Grid /><span>All races</span></Link>
        <FullPage player={player} showing={showing} driver={driver} />
      </div>
      <div className="cameras" role="group" aria-label="Camera">
        <button type="button" className="key" aria-pressed={mode === 'track'} onClick={() => player.setMode('track')}>Whole track</button>
        <button type="button" className="key" aria-pressed={mode === 'follow'} onClick={() => player.setMode('follow')}>
          Follow<span className="whom"> {driver in model.index ? name : 'the leader'}</span>
        </button>
      </div>
      <div className="deck">
        <button type="button" className="key icon" aria-label={playing ? 'Pause' : 'Play'} onClick={() => (playing ? player.pause() : player.play())}>{playing ? <Pause /> : <Play />}</button>
        <input
          className="scrub" type="range" min={player.start} max={player.end} step="1" value={t} style={{ '--at': `${progress * 100}%` }}
          aria-label="Race time" aria-valuetext={when} onChange={(e) => player.seek(Number(e.target.value))}
        />
        <div className="speeds" role="group" aria-label="Speed">
          {SPEEDS.map((s) => <button type="button" key={s} className="key" data-speed={s} aria-pressed={speed === s} onClick={() => player.setSpeed(s)}>{s}x</button>)}
        </div>
      </div>
    </>
  );
}

/** Every race with a replay, newest first, as the tile's heading. */
function RacePicker({ races, showing, onShow }) {
  const seasons = [...new Set(races.map((r) => r.season))].sort((a, b) => b - a);
  return (
    <span className="race-picker">
      <select aria-label="Race to watch" value={`${showing.season}/${showing.round}`} onChange={(e) => { const [season, round] = e.target.value.split('/').map(Number); onShow({ season, round, cue: null }); }}>
        {seasons.map((season) => (
          <optgroup key={season} label={season}>
            {races.filter((r) => r.season === season).reverse().map((r) => <option key={r.round} value={`${season}/${r.round}`}>{r.name} {season}</option>)}
          </optgroup>
        ))}
      </select>
      <ChevronDown />
    </span>
  );
}

/**
 * The big screen: a race in 3D. `showing` is {season, round, cue}; a cue is a second of
 * the race to jump to with the camera behind the driver, for the best moments.
 */
export default function WatchTile({ ref, races, showing, driver, name, accent, reduced, onShow }) {
  const tile = useRef(null);
  const size = useRoom(tile);
  const model = useLoaded(() => loadReplay(showing.season, showing.round), showing && `${showing.season}/${showing.round}`);
  const player = useMemo(() => (model ? new RacePlayer(model, { playing: !reduced }) : null), [model, reduced]);
  const cue = showing?.cue;
  useEffect(() => {
    if (!player || !cue) return;
    player.setMode('follow');
    player.seek(cue.t);
    player.play();
  }, [player, cue]);

  return (
    <section className="glass watch" ref={(node) => { tile.current = node; if (ref) ref.current = node; }} aria-label="Watch a race">
      {races && showing && <RacePicker races={races} showing={showing} onShow={onShow} />}
      {player && size && <Screen key={`${showing.season}/${showing.round}`} player={player} showing={showing} driver={driver} name={name} accent={accent} reduced={reduced} size={size} />}
      {!player && (
        <p className="waiting" role="status">
          {model === null || races === null ? 'This race couldn’t be loaded. Try another one, or reload the page.' : 'Loading the race…'}
        </p>
      )}
    </section>
  );
}
