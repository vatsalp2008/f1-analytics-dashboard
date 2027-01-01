import { useMemo } from 'react';
import { loadNews, useLoaded } from '../utils/data-source';
import { storiesAbout } from './facts';

const BBC_F1 = 'https://www.bbc.co.uk/sport/formula1';

const Stories = ({ stories }) => (
  <ul className="list">
    {stories.map((s, i) => (
      <li key={i}>
        <a href={s.link} target="_blank" rel="noopener noreferrer"><b>{s.title}</b>{s.text && <small>{s.text}</small>}</a>
      </li>
    ))}
  </ul>
);

/**
 * Headlines. The Guardian's are the ones that mention the team or its drivers (`names`);
 * the BBC's are shown whole and in its order, as its terms ask.
 */
export default function NewsTile({ team, names }) {
  const news = useLoaded(loadNews, 'news');
  const bbc = news?.bbc?.stories ?? [];
  const guardian = useMemo(() => storiesAbout(news?.guardian?.stories ?? [], names), [news, names]);
  const none = news !== undefined && !bbc.length && !guardian.length;
  return (
    <section className="glass tile grow news-tile">
      <h2 className="wide">News</h2>
      <div className="scroller" tabIndex={bbc.length + guardian.length ? 0 : undefined} role="group" aria-label="News stories">
        {guardian.length > 0 && <><h3>{team.name}, from the Guardian</h3><Stories stories={guardian} /></>}
        {bbc.length > 0 && <>{guardian.length > 0 && <h3>From BBC Sport</h3>}<Stories stories={bbc} /></>}
        {none && <p className="soft">The news isn’t getting through right now. <a className="link" href={BBC_F1} target="_blank" rel="noopener noreferrer">Read it on BBC Sport</a></p>}
      </div>
      {bbc.length > 0 && !guardian.length && <p className="credit">From BBC Sport</p>}
    </section>
  );
}
