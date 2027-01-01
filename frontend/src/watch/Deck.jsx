import { useEffect, useMemo, useRef, useState } from 'react';
import { Back10, ChevronDown, Flag, Forward10, Keyboard, Link2, Pause, Play } from '../components/Icons';
import { SPEEDS } from '../replay/player';
import { clockText, FLAGS, momentWords } from '../replay/words';
import { along, foremost, lapMarks, pins } from './timeline';

/** How wide an element is, in pixels. */
function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const watcher = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [ref]);
  return width;
}

const SHAPES = {
  up: 'M6 1.5 11.2 10H.8Z', down: 'M6 10.5.8 2h10.4Z', fight: 'M6 .6 11.4 6 6 11.4.6 6Z',
  out: 'M2.4 1 6 4.6 9.6 1 11 2.4 7.4 6 11 9.6 9.6 11 6 7.4 2.4 11 1 9.6 4.6 6 1 2.4Z', dot: 'M6 1a5 5 0 1 1 0 10A5 5 0 0 1 6 1Z',
};
const SHAPE_OF = { pass: 'up', climb: 'up', lead: 'up', inherited: 'up', handed: 'up', passed: 'down', fall: 'down', fight: 'fight', fastest: 'fight', out: 'out' };

function Pin({ pin, model, names, lens, onJump }) {
  const m = foremost(pin.moments);
  const ends = m.kind === 'finish' || m.kind === 'win';
  return (
    <button
      type="button" tabIndex={-1} className="pin" data-kind={m.kind} data-compound={m.tyre ?? undefined}
      style={{ '--p': pin.at, '--c': lens === 'race' && m.car !== undefined ? model.cars[m.car].color : undefined }} onClick={() => onJump(m)}
    >
      {ends ? <Flag /> : <svg viewBox="0 0 12 12"><path d={SHAPES[SHAPE_OF[m.kind] ?? 'dot']} /></svg>}
      <span className="tip">
        {pin.moments.slice(0, 5).map((one, i) => <span key={i}><small>Lap {one.lap}</small> {momentWords(one, names, lens === 'driver')}</span>)}
        {pin.moments.length > 5 && <small>and {pin.moments.length - 5} more</small>}
      </span>
    </button>
  );
}

const ON_LINE = new Set(['start', 'grid', 'absent', 'green', ...Object.keys(FLAGS)]); // shown by the line itself

/**
 * The race from lights out to the flag: safety cars as bands, moments as pins to jump to.
 * The pins are for the mouse; the same moments are buttons in the list beside the picture.
 */
function Timeline({ player, t, when, moments, names, lens, onJump }) {
  const { model } = player;
  const box = useRef(null);
  const width = useWidth(box);
  const marks = useMemo(() => lapMarks(player, width || 800), [player, width]);
  const shown = useMemo(() => pins(player, moments.filter((m) => !ON_LINE.has(m.kind)), width || 800), [player, moments, width]);
  return (
    <div className="timeline" ref={box}>
      <div className="pins" aria-hidden="true">{shown.map((pin) => <Pin key={pin.at} pin={pin} model={model} names={names} lens={lens} onJump={onJump} />)}</div>
      <div className="bands" aria-hidden="true">
        {model.story.cautions.map(([from, to, kind]) => <i key={from} data-flag={kind} style={{ '--p': along(player, from), '--w': along(player, to) - along(player, from) }} title={FLAGS[kind]} />)}
      </div>
      <input
        className="scrub" type="range" min={player.start} max={player.end} step="1" value={t} style={{ '--p': along(player, t) }}
        aria-label="Race time" aria-valuetext={when} onChange={(e) => player.seek(Number(e.target.value))}
      />
      <div className="marks" aria-hidden="true">{marks.map(({ lap, at }) => <span key={lap} style={{ '--p': at }}>{lap}</span>)}</div>
    </div>
  );
}

/** Copies a link to this very second, with the camera where it is. */
function ShareKey({ link }) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return undefined;
    const timer = setTimeout(() => setSaid(''), 2600);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
      setSaid('Link to this moment copied');
    } catch {
      setSaid('The link couldn’t be copied');
    }
  };
  return (
    <span className="share">
      <button type="button" className="key icon" aria-label="Copy a link to this moment" title="Copy a link to this moment" onClick={copy}><Link2 /></button>
      <span className="said" role="status">{said}</span>
    </span>
  );
}

/** Everything under the picture: the timeline, play, cameras and speed. Speeds are a row of buttons where there's room, else a menu. */
export default function Deck({ ref, player, snapshot, moments, names, lens, followName, link, onJump, onHelp }) {
  const { model } = player;
  const { t, playing, speed, mode, flat, no3d, lap } = snapshot;
  const when = t < 0 ? 'On the grid' : `Lap ${lap} of ${model.totalLaps}`;
  return (
    <div className="deck" ref={ref}>
      <Timeline player={player} t={t} when={when} moments={moments} names={names} lens={lens} onJump={onJump} />
      <div className="controls">
        <div className="group">
          <button type="button" className="key icon main" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.toggle()}>{playing ? <Pause /> : <Play />}</button>
          <button type="button" className="key icon" aria-label="Back 10 seconds" title="Back 10 seconds" onClick={() => player.skip(-10)}><Back10 /></button>
          <button type="button" className="key icon" aria-label="Forward 10 seconds" title="Forward 10 seconds" onClick={() => player.skip(10)}><Forward10 /></button>
          <p className="clock"><b className="lapped">{t < 0 ? 'Grid' : `Lap ${lap}/${model.totalLaps}`}</b><span>{clockText(t)}<small> / {clockText(player.end)}</small></span></p>
        </div>
        <div className="group cameras" role="group" aria-label="Camera">
          <button type="button" className="key" aria-pressed={mode === 'track'} onClick={() => player.setMode('track')}>Whole track</button>
          <button type="button" className="key" aria-pressed={mode === 'follow'} onClick={() => player.setMode('follow')}>Follow<span className="whom"> {followName}</span></button>
          {!flat && <button type="button" className="key" aria-pressed={mode === 'free'} title="Or drag the picture" onClick={() => player.setMode('free')}>Free look</button>}
        </div>
        <div className="group">
          <div className="speeds" role="group" aria-label="Speed">
            {SPEEDS.map((s) => <button type="button" key={s} className="key" aria-pressed={speed === s} onClick={() => player.setSpeed(s)}>{s}x</button>)}
          </div>
          <span className="pace"><select className="key" aria-label="Speed" value={speed} onChange={(e) => player.setSpeed(Number(e.target.value))}>{SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}</select><ChevronDown /></span>
          {!no3d && <button type="button" className="key flat" aria-pressed={Boolean(flat)} onClick={() => player.setFlat(!flat)}>Flat map</button>}
          <ShareKey link={link} />
          <button type="button" className="key icon hint" aria-label="Keyboard controls" title="Keyboard controls" onClick={onHelp}><Keyboard /></button>
        </div>
      </div>
    </div>
  );
}
