import { useEffect, useRef } from 'react';
import { leadUp } from '../replay/story';
import { momentWords } from '../replay/words';

/** What happened, as a list to jump around by. The latest to have happened is marked, and kept in view, also when a tab `opened` the list. */
export default function Moments({ moments, names, own, lens, onLens, t, onJump, opened }) {
  const list = useRef(null);
  const now = moments.findLastIndex((m) => m.t <= t + 0.5);
  useEffect(() => {
    const row = list.current?.children[Math.max(0, now)];
    if (!row || list.current.matches(':hover, :focus-within')) return; // not while someone is reading it
    const { offsetTop, offsetHeight } = row;
    list.current.scrollTo({ top: offsetTop - list.current.clientHeight / 2 + offsetHeight / 2, behavior: 'smooth' });
  }, [now, moments, opened]);
  return (
    <section className="panel moments" aria-label="What happened">
      <div className="tabs" role="group" aria-label="Whose moments">
        <button type="button" aria-pressed={lens === 'driver'} onClick={() => onLens('driver')}>{own}</button>
        <button type="button" aria-pressed={lens === 'race'} onClick={() => onLens('race')}>Whole race</button>
      </div>
      <ol ref={list} className="scroller">
        {moments.map((m, i) => (
          <li key={i} aria-current={i === now || undefined} data-kind={m.kind} data-past={i < now || undefined}>
            <button type="button" onClick={() => onJump(m)}>
              <small>{leadUp(m) < 0 ? 'Start' : `Lap ${m.lap}`}</small>
              <span>{momentWords(m, names, lens === 'driver')}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
