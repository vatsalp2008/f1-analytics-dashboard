import { useMemo, useState } from 'react';
import { Outline } from '../components/Icons';
import { circuitOfTheDay, readGuess, saveGuess } from '../play/daily';

/** Which circuit is this? One a day. */
export default function DailyTile({ circuits, day }) {
  const [guess, setGuess] = useState(() => readGuess(day));
  const puzzle = useMemo(() => (circuits ? circuitOfTheDay(Object.keys(circuits), day) : null), [circuits, day]);
  const answer = puzzle && circuits[puzzle.answer];
  const choose = (id) => {
    if (guess) return;
    setGuess(id);
    saveGuess(day, id);
  };
  const tone = (id) => (!guess ? '' : id === puzzle.answer ? ' right' : id === guess ? ' wrong' : ' faded');
  return (
    <section className="glass tile daily-tile">
      <h2 className="wide">Daily challenge</h2>
      <div className="mystery">{answer && <Outline circuit={answer} draw label={guess ? answer.name : 'The outline of a circuit'} />}</div>
      <p className="soft" role="status">
        {!puzzle ? '' : !guess ? 'Where is this?' : guess === puzzle.answer ? `Right: ${answer.name}` : `It’s ${answer.name}`}
      </p>
      <div className="chips">
        {puzzle?.options.map((id) => (
          <button type="button" key={id} className={`chip${tone(id)}`} aria-disabled={Boolean(guess)} onClick={() => choose(id)}>{circuits[id].short}</button>
        ))}
      </div>
    </section>
  );
}
