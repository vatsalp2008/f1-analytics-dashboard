import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { TEAMS, themeVars } from '../teams';
import { carImage, driverImage } from '../utils/data-source';
import { count, ordinal } from '../utils/format';
import { gsap, useGSAP } from '../utils/motion';
import { useArrivalFocus } from './useArrivalFocus';

/** Choose a team: the grid as eleven lanes, in championship order, each car further ahead the more points it has. */
export default function PickTeam({ facts, reduced, leaving, current, onChoose }) {
  const ref = useRef(null);
  const title = useArrivalFocus();
  const standing = (t) => facts.teams[t.id];
  const teams = [...TEAMS].sort((a, b) => (standing(a)?.pos ?? 99) - (standing(b)?.pos ?? 99));
  const most = Math.max(1, ...Object.values(facts.teams).map((t) => t.points));

  useGSAP(() => {
    if (reduced) return;
    gsap.from('.lane', { clipPath: 'inset(0 100% 0 0)', duration: 0.8, stagger: 0.045, ease: 'power3.out', clearProps: 'clipPath' });
    gsap.from('.ride', { x: '70vw', duration: 1.25, stagger: 0.055, ease: 'power3.out', delay: 0.12, clearProps: 'transform' });
    gsap.from('h1', { yPercent: 60, autoAlpha: 0, duration: 0.7, ease: 'power3.out' });
  }, { scope: ref });

  return (
    <main className={`start${leaving ? ' leaving' : ''}`} ref={ref} inert={Boolean(leaving)} style={leaving ? { top: -leaving.scroll } : undefined}>
      <header>
        <h1 className="wide" tabIndex={-1} ref={title}>Pick your team</h1>
        <div>
          <p>The whole site changes to match. {facts.year ? `The teams are in ${facts.year} championship order.` : ''}</p>
          {current && <Link className="pill" to="/">Keep {current}</Link>}
        </div>
      </header>
      <ul className="lanes">
        {teams.map((t) => {
          const now = standing(t);
          return (
            <li key={t.id} style={{ ...themeVars(t), '--ahead': `${27 + 15 * ((now?.points ?? 0) / most)}vw` }}>
              <Link
                className="lane"
                to={`/start/${t.id}`}
                aria-label={now ? `${t.name}, ${ordinal(now.pos)} in ${facts.year}, ${count(now.points, 'point')}` : t.name}
                onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) onChoose(e.currentTarget); }}
              >
                <span className="road" />
                <span className="place tight">{now?.pos}</span>
                <span className="label">
                  <span className="name wide">{t.name}</span>
                  {now && <span className="pts tight">{count(now.points, 'point')}</span>}
                </span>
                <span className="crew">{t.drivers.map((code) => <img key={code} src={driverImage(code)} alt="" loading="lazy" fetchPriority="low" />)}</span>
                <span className="ride"><img src={carImage(t.drivers[0], true)} alt="" /></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
