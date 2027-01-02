import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { matchPath, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Dashboard from '../dashboard/Dashboard';
import { GRID_SEASON, teamById, themeVars } from '../teams';
import { setChoice, useChoice } from '../utils/choice';
import { loadReplayIndex, useLoaded } from '../utils/data-source';
import { lastName } from '../utils/format';
import { gsap, useGSAP, useReducedMotion } from '../utils/motion';
import PickDriver, { DriverPair } from './PickDriver';
import PickRace from './PickRace';
import PickTeam from './PickTeam';
import Stage from './Stage';
import { useSeason } from './useSeason';
import '../styles/garage.css';

const ModelPage = lazy(() => import('../predict/ModelPage'));

/** Which screen an address shows, and whose garage it is. Choosing a race, to watch or to call, works without having chosen a team. */
function screenFor(pathname, choice) {
  const picking = matchPath('/start/:team', pathname);
  if (picking) return { view: 'pick', team: teamById(picking.params.team) };
  const mine = teamById(choice?.team);
  const races = matchPath('/replay/:season?', pathname);
  if (races) return { view: 'races', team: mine, year: Number(races.params.season) || null };
  const model = matchPath('/predict/:season?', pathname);
  if (model) return { view: 'model', team: mine, year: Number(model.params.season) || null };
  if (pathname === '/') return { view: 'dash', team: mine };
  return { view: 'start', team: null };
}

/**
 * Choosing a team, a driver and a race, and the dashboard, are one place: the lane
 * you pick grows into the team's garage, and the roller door comes down and up
 * again between the garage and the dashboard. So one component stays on screen
 * across all those addresses and moves the parts they share.
 */
export default function Garage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const choice = useChoice();
  const reduced = useReducedMotion();
  const facts = useSeason();
  const { view, team, year = null } = screenFor(pathname, choice);
  const replays = useLoaded(loadReplayIndex, view === 'races' && !year ? 'races' : null);
  const season = year ?? replays?.at(-1)?.season ?? facts?.year ?? GRID_SEASON; // whose races are on the wall: the latest to watch, or to call

  const [lane, setLane] = useState(null); // the lane that is growing into the stage, while it grows
  const [pointed, setPointed] = useState(null); // the driver being pointed at
  const [seen, setSeen] = useState(null); // the last one, whose car stays out
  const [arriving, setArriving] = useState(false); // behind the roller door, or just through it
  const [doorName, setDoorName] = useState('');
  const root = useRef(null);
  const stage = useRef(null);
  const door = useRef(null);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', team?.wall[1] ?? '#08090b');
  }, [team]);
  useEffect(() => {
    if (view === 'start') document.title = 'Pick your team · F1 Analytics';
    if (view === 'pick' && team) document.title = `${team.name}: pick your driver · F1 Analytics`;
    if (view === 'races') document.title = `Watch a ${season} race · F1 Analytics`;
    if (view === 'model') document.title = `You against the model in ${season} · F1 Analytics`;
  }, [view, team, season]);

  const pickTeam = (node) => {
    if (reduced) return;
    const box = node.getBoundingClientRect();
    setLane({ top: box.top, bottom: window.innerHeight - box.bottom, ride: node.querySelector('.ride img').getBoundingClientRect(), scroll: window.scrollY });
  };

  // The chosen lane opens up to fill the window, and its car rolls to the front.
  useGSAP(() => {
    if (!lane || view !== 'pick' || !stage.current) return;
    const node = stage.current;
    const car = node.querySelector('.car');
    const end = car.getBoundingClientRect();
    const clip = { top: lane.top, bottom: lane.bottom };
    const cut = () => { node.style.clipPath = `inset(${clip.top}px 0 ${clip.bottom}px 0)`; };
    cut();
    const tl = gsap.timeline({ onComplete: () => { node.style.clipPath = ''; setLane(null); } });
    tl.to(clip, { top: 0, bottom: 0, duration: 0.75, ease: 'power4.inOut', onUpdate: cut }, 0);
    tl.from(car, { x: lane.ride.left - end.left, y: lane.ride.bottom - end.bottom, scale: lane.ride.width / end.width, transformOrigin: '0 100%', duration: 0.95, ease: 'power4.inOut', clearProps: 'transform' }, 0);
    // fromTo, not from: these have CSS transitions, which from() can catch half-way
    tl.fromTo('.stage .word', { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power2.out', clearProps: 'opacity' }, 0.45);
    tl.fromTo('.who .rise', { yPercent: 40, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.85, stagger: 0.09, ease: 'power4.out', clearProps: 'all' }, 0.5);
    tl.fromTo('.pick .tag, .pick h1, .pick .foot', { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.6, stagger: 0.07, ease: 'power3.out', clearProps: 'all' }, 0.75);
  }, { scope: root, dependencies: [lane, view] });

  // The roller door comes down on the choice and goes up on the dashboard.
  const closing = useRef(false);
  const pickDriver = (code) => {
    const enter = () => {
      setChoice({ team: team.id, driver: code });
      navigate('/');
    };
    if (reduced) { enter(); return; }
    if (closing.current) return;
    closing.current = true;
    setDoorName(lastName(facts?.drivers[code]?.name ?? code));
    gsap.timeline({ onComplete: () => { closing.current = false; setArriving(false); } })
      .fromTo(door.current, { y: 0, yPercent: -104 }, { y: 0, yPercent: 0, duration: 0.5, ease: 'power3.in' }) // y: 0 drops the style sheet's own offset
      .add(() => { setArriving(true); enter(); })
      .fromTo(door.current, { scaleY: 1 }, { scaleY: 0.994, duration: 0.07, yoyo: true, repeat: 1, transformOrigin: '50% 100%' })
      .to(door.current, { yPercent: -104, duration: 0.95, ease: 'power3.inOut' }, '+=0.42')
      .set(door.current, { clearProps: 'all' });
  };

  useGSAP(() => {
    if (arriving && stage.current) gsap.fromTo(stage.current.querySelector('.car'), { x: '58vw' }, { x: 0, duration: 1.35, ease: 'power3.out', delay: 0.35, clearProps: 'transform' });
  }, { dependencies: [arriving] });

  if (!team && (view === 'pick' || view === 'dash')) return <Navigate to="/start" replace />;

  const shown = view === 'pick' ? seen : choice?.driver;
  const car = team?.drivers.includes(shown) ? shown : team?.drivers[0];
  const cars = view === 'pick' ? team.drivers : team ? [car] : [];
  const point = (code) => {
    setPointed(code);
    if (code) setSeen(code);
  };
  const mine = teamById(choice?.team);
  const wall = view === 'model' ? 'races' : view; // both have a season's number on the wall, and a small car
  return (
    <div className="garage" ref={root} style={themeVars(team)}>
      {facts && (view === 'start' || lane) && (
        <PickTeam
          facts={facts} reduced={reduced} leaving={view === 'start' ? null : lane} onChoose={pickTeam}
          current={mine && `${mine.name} and ${lastName(facts.drivers[choice.driver]?.name ?? choice.driver)}`}
        />
      )}
      {view !== 'start' && (
        <Stage ref={stage} key={team?.id ?? 'nobody'} team={team} name={wall === 'races' ? String(season) : undefined} view={wall} cars={cars} car={car} number={facts?.drivers[car]?.number} season={GRID_SEASON} waking={arriving}>
          {view === 'pick' && facts && <DriverPair team={team} facts={facts} onPoint={point} onChoose={pickDriver} />}
        </Stage>
      )}
      {view === 'pick' && facts && <PickDriver team={team} facts={facts} pointed={pointed} onChoose={pickDriver} />}
      {view === 'races' && <PickRace team={team} driver={choice?.driver} facts={facts} year={season} reduced={reduced} />}
      {view === 'model' && <Suspense fallback={null}><ModelPage team={team} driver={choice?.driver} facts={facts} year={season} reduced={reduced} /></Suspense>}
      {view === 'dash' && <Dashboard key={`${team.id}-${choice.driver}`} team={team} driver={choice.driver} facts={facts} reduced={reduced} arriving={arriving} />}
      <div className="door" ref={door} aria-hidden="true"><b className="wide">{doorName && `${doorName}’s garage`}</b></div>
    </div>
  );
}
