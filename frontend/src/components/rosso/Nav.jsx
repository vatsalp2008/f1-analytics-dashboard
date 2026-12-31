import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { IS_PUBLIC_BUILD } from '../../utils/data-source';
import { FEATURED_ROUND, SEASON } from '../../utils/race-format';

const LINKS = [
  { label: 'Season', to: { pathname: '/', hash: '#season' } },
  { label: 'Heart vs model', to: { pathname: '/', hash: '#flow' } },
  { label: 'All races', to: { pathname: '/', hash: '#races' } },
  { label: 'Drivers', to: { pathname: '/', hash: '#drivers' } },
];

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`nav${scrolled ? ' scrolled' : ''}`}>
      <div className="wrap nav-in">
        <Link className="brand" to="/" aria-label="F1 Analytics, home">F1 ANALYTICS<span className="tricolore" /></Link>
        <nav className="nav-links" aria-label="Sections">
          {LINKS.map((l) => <Link key={l.label} to={l.to}>{l.label}</Link>)}
          {!IS_PUBLIC_BUILD && <NavLink to="/replay">Replay</NavLink>}
        </nav>
        <span className="sp" />
        <span className="season">{SEASON} SEASON</span>
        <Link className="btn btn-red" to={`/race/${SEASON}/${FEATURED_ROUND}`}>Make your call</Link>
      </div>
    </header>
  );
}
