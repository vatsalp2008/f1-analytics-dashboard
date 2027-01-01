import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import StartLights from '../components/StartLights';
import { numberOf, progress, puzzleOf } from '../play/daily';
import { ending, left, QUESTIONS, reveal } from '../play/daily-words';
import DailyPicture from '../play/DailyPicture';
import { streakOf, triesAt, useDays } from '../play/streak';
import { usePuzzleData } from '../play/useDaily';
import { count } from '../utils/format';

/** Today's puzzle, and how the visitor is getting on with it. The whole tile leads there. */
export default function DailyTile({ day }) {
  const data = usePuzzleData();
  const all = useDays();
  const number = numberOf(day);
  const puzzle = useMemo(() => (data?.seasons.length ? puzzleOf(number, data) : null), [data, number]);
  const tries = puzzle ? triesAt(all, puzzle) : [];
  const { misses, won, over } = puzzle ? progress(puzzle, tries) : {};
  const { now: streak } = streakOf(all, number);
  const beside = streak > 0 && (over || !misses) ? `Streak: ${count(streak, 'day')}` : over ? 'Another tomorrow' : left(misses); // the lights
  return (
    <section className="glass tile daily-tile">
      <h2 className="wide"><Link to="/play/daily">Daily challenge</Link></h2>
      <div className="mystery" aria-hidden="true">{puzzle && <DailyPicture puzzle={puzzle} misses={misses} over={over} small />}</div>
      <p>{puzzle ? (over ? `${ending({ misses, won })}: ${reveal(puzzle).name}` : QUESTIONS[puzzle.kind]) : data === null ? 'It couldn’t be loaded.' : ''}</p>
      <p className="soft">{puzzle && <><StartLights lit={misses} green={won} small label={over ? 'Today’s is done' : `${misses} of 5 lights on`} />{beside}</>}</p>
    </section>
  );
}
