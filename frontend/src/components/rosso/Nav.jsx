import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { IS_PUBLIC_BUILD } from '../../utils/data-source';
import { seasonPath } from '../../utils/race-format';
import { useRouteSeason, useSeasonIndex } from '../../utils/seasons';

const SECTIONS = [
  ['Season', '#season'],
  ['Heart vs model', '#flow'],
  ['All races', '#races'],
  ['Drivers', '#drivers'],
];

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const index = useSeasonIndex();
  const season = useRouteSeason(index);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const home = seasonPath(season, index?.default);
  const featured = index?.seasons.find((s) => s.season === season)?.featured;
  const next = index?.next;
  const cta = next
    ? { to: `/race/${next.season}/${next.round}`, label: 'Call the next race' }
    : featured && { to: `/race/${season}/${featured}`, label: 'Make your call' };

  return (
    <header className={`nav${scrolled ? ' scrolled' : ''}`}>
      <div className="wrap nav-in">
        <Link className="brand" to="/" aria-label="F1 Analytics, home">F1 ANALYTICS<span className="tricolore" /></Link>
        <nav className="nav-links" aria-label="Sections">
          {SECTIONS.map(([label, hash]) => <Link key={label} to={{ pathname: home, hash }}>{label}</Link>)}
          {!IS_PUBLIC_BUILD && <NavLink to="/replay">Replay</NavLink>}
        </nav>
        <span className="sp" />
        {index?.seasons.length > 1 && (
          <nav className="season-switch" aria-label="Season">
            {index.seasons.map((s) => (
              <Link key={s.season} to={seasonPath(s.season, index.default)} aria-current={s.season === season ? 'page' : undefined}>{s.season}</Link>
            ))}
          </nav>
        )}
        {cta && <Link className="btn btn-red" to={cta.to}>{cta.label}</Link>}
      </div>
    </header>
  );
}
