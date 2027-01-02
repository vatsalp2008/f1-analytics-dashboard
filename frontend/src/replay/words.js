/** How a replay puts things: gaps, tyres, flags, and what happened. */
import { lapTime, ordinal } from '../utils/format';

export const FLAGS = { SC: 'Safety car', VSC: 'Virtual safety car', RED: 'Red flag' };
export const TYRES = { S: 'soft', M: 'medium', H: 'hard', I: 'intermediate', W: 'wet' };

/** What ReplayModel.gapAt() says, as on a timing screen: "+1.2", "+2 laps". */
export function gapText(gap) {
  if (!gap) return '';
  return gap.laps ? `+${gap.laps} lap${gap.laps > 1 ? 's' : ''}` : `+${gap.seconds.toFixed(1)}`;
}

/** 5025 -> "1:23:45", 95 -> "1:35" */
export function clockText(t) {
  const s = Math.max(0, Math.floor(t));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
}

/** A lap to a tenth of a second, which is as well as the lap clock knows it. */
export const lapText = (seconds) => lapTime(Math.round(seconds * 10) / 10).slice(0, -2);

const place = (pos) => (pos === 1 ? 'the lead' : ordinal(pos));

/** What a car did, as the end of a sentence about its driver. */
function deed({ kind, pos, from, after, tyre, stopped, minutes, time, official }, other) {
  switch (kind) {
    case 'pass': return `passed ${other} for ${place(pos)}`;
    case 'passed': return `lost ${place(pos - 1)} to ${other}`;
    case 'fight': return `fought ${other} for ${place(pos)}`;
    case 'climb': return `climbed from ${ordinal(from)} to ${ordinal(pos)}`;
    case 'fall': return `fell from ${ordinal(from)} to ${ordinal(pos)}`;
    case 'lead': return `took the lead from ${other}`;
    case 'handed': return `led as ${other} pitted`;
    case 'inherited': return `took the lead as ${other} stopped`;
    case 'grid': return `started ${pos ? ordinal(pos) : 'from the pit lane'}${after ? `, ${ordinal(after)} after a lap` : ''}`;
    case 'pit': return `${tyre ? `pitted for ${TYRES[tyre]} tyres` : 'made a pit stop'}${stopped ? `, ${stopped.toFixed(1)} s` : ''}`;
    case 'garage': return `spent ${minutes} minutes in the garage`;
    case 'fastest': return `set the fastest lap, ${lapTime(time)}`;
    case 'out': return 'retired';
    case 'absent': return 'didn’t start';
    case 'win': return 'won';
    default:
      if (official === 'DSQ') return `crossed the line ${ordinal(pos)}, then was disqualified`;
      if (typeof official === 'string') return 'finished too far back to be classified';
      if (official !== pos) return `crossed the line ${ordinal(pos)}, ${ordinal(official)} after penalties`;
      return pos === 1 ? 'won the race' : `finished ${ordinal(pos)}`;
  }
}

/**
 * A moment from story.js in words. `name` turns a car's index into a surname; the driver's own
 * list leaves it out: "Russell passed Verstappen for the lead", "Passed Verstappen for the lead".
 */
export function momentWords(m, name, own = false) {
  if (m.kind === 'start') return m.rolling ? 'Start behind the safety car' : 'Lights out';
  if (m.kind === 'green') return 'Racing again';
  if (FLAGS[m.kind]) return FLAGS[m.kind];
  const text = deed(m, m.other === undefined ? '' : name(m.other));
  return own ? text[0].toUpperCase() + text.slice(1) : `${name(m.car)} ${text}`;
}
