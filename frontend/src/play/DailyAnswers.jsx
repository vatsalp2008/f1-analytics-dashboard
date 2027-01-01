import FaceCard from '../components/FaceCard';
import { Outline } from '../components/Icons';
import { ordinal } from '../utils/format';
import { nameOf } from './daily-words';

const LABELS = { circuit: 'Which circuit?', driver: 'Which driver? In the order of the championship', race: 'Which race? In the order they were run', podium: 'The grid' };

/** What a puzzle can be answered with, as cards to press. Those in `gone` can't be right any more, and `tries` are what was guessed. */
export default function DailyAnswers({ puzzle, tries, gone, pick, onPress, onPoint }) {
  const { kind, options, circuits, season } = puzzle;
  const faces = kind === 'driver' || kind === 'podium';
  const card = (option, i) => {
    const out = gone.has(option);
    const up = kind === 'podium' && pick.includes(option);
    const name = nameOf(puzzle, option);
    const label = `${faces ? `${ordinal(i + 1)}: ` : ''}${name}${tries.includes(option) ? ', not it' : out ? ', ruled out' : up ? ', on your podium' : ''}`;
    const common = { 'aria-label': label, 'aria-disabled': out || undefined, 'data-guessed': tries.includes(option) || undefined, onClick: () => { if (!out) onPress(option); } };
    if (faces) {
      return (
        <FaceCard
          key={option} code={option} color={season.drivers[option].color} corner={i + 1} {...common} data-driver={kind === 'podium' && !out ? option : undefined} data-up={up || undefined}
          onPointerEnter={onPoint && ((e) => { if (e.pointerType !== 'touch') onPoint(out ? null : option); })} onPointerLeave={onPoint && (() => onPoint(null))}
        />
      );
    }
    const race = kind === 'race' && season.races.find(({ round }) => String(round) === option);
    return <button type="button" key={option} {...common}>{race && <><small aria-hidden="true">{option}</small>{circuits[race.circuitId] && <Outline circuit={circuits[race.circuitId]} />}</>}<span>{name}</span></button>;
  };
  return (
    <ul className={`answers${faces ? ' cards' : ''}`} data-kind={kind} aria-label={LABELS[kind]} style={{ '--half': Math.ceil(options.length / 2) }}>
      {options.map((option, i) => <li key={option}>{card(option, i)}</li>)}
    </ul>
  );
}
