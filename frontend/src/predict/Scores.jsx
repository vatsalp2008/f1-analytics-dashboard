import { count } from '../utils/format';
import { podiumBreakdown } from '../utils/podium-score';
import Name from '../components/Name';

const WHO = [['you', 'You'], ['model', 'The model'], ['quali', 'Qualifying']];

/** Three podiums side by side, and what each scores against the `real` one: still changing while the race runs. */
export default function Scores({ calls, real, names, settled }) {
  const sheets = WHO.map(([who, title]) => {
    const lines = podiumBreakdown(calls[who], real);
    return { who, title, lines, points: lines.reduce((sum, l) => sum + l.points, 0) };
  });
  const best = Math.max(...sheets.map((s) => s.points));
  return (
    <div className="scores" role="group" aria-label={settled ? 'The score' : 'The score so far'}>
      {sheets.map(({ who, title, lines, points }) => (
        <section key={who} className="panel sheet" data-who={who} data-best={(settled && points === best && best > 0) || undefined}>
          <h3>{title}</h3>
          <p className="wide total" key={points}><span aria-hidden="true">{points}</span><span className="visually-hidden">{count(points, 'point')}</span></p>
          <ol>
            {lines.map(({ driver, place, outcome, points: won }) => (
              <li key={driver} data-outcome={outcome ?? undefined}><small>{place}</small><span><Name code={driver} names={names} /></span><b>{won ? `+${won}` : '0'}</b></li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
