import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useArrivalFocus } from '../garage/useArrivalFocus';
import { dayOf } from '../play/daily';
import { loadCalendar, loadCircuits, loadMoments, loadReplayIndex, useLoaded } from '../utils/data-source';
import { lastName } from '../utils/format';
import { gsap, readStore, useGSAP } from '../utils/motion';
import CalculatorTile from './CalculatorTile';
import DailyTile from './DailyTile';
import DriverTile from './DriverTile';
import { nextSession, raceToCall } from './facts';
import MomentsTile from './MomentsTile';
import NewsTile from './NewsTile';
import NextRaceTile from './NextRaceTile';
import PodiumTile from './PodiumTile';
import TopBar from './TopBar';
import { useNow } from './useNow';
import WatchTile from './WatchTile';
import '../styles/dashboard.css';

const LEAD_UP = 7; // seconds shown before a best moment

const called = (season, round) => readStore(`rosso-pick-${season}-${round}`, []).length === 3;

/** The pit wall: one big screen, and everything around it that a fan of this team and driver would want. */
export default function Dashboard({ team, driver, facts, reduced, arriving }) {
  const root = useRef(null);
  const screen = useRef(null);
  const title = useArrivalFocus();
  const now = useNow(60000);
  const day = dayOf(new Date(now));
  const circuits = useLoaded(loadCircuits, 'circuits');
  const calendar = useLoaded(loadCalendar, 'calendar');
  const races = useLoaded(loadReplayIndex, 'races');
  const moments = useLoaded(loadMoments, 'moments');
  const [chosen, setChosen] = useState(null); // the race picked for the big screen
  const latest = races?.at(-1);
  const showing = chosen ?? (latest ? { season: latest.season, round: latest.round, cue: null } : null);
  const next = calendar ? nextSession(calendar, now) : null;
  const call = facts && (facts.season ? raceToCall(facts.season, facts.next, called, day) : null);
  const name = lastName(facts?.drivers[driver]?.name ?? driver);
  const names = useMemo(() => [team.name, ...team.drivers.map((code) => lastName(facts?.drivers[code]?.name))], [team, facts]);

  useEffect(() => { document.title = `${name}’s garage · F1 Analytics`; }, [name]);

  useGSAP(() => {
    if (reduced) return;
    const wait = arriving ? 0.75 : 0.1; // the roller door is still going up
    gsap.from('.watch, .low > *, .mid > *, .side > *', { y: 46, autoAlpha: 0, duration: 0.75, stagger: 0.07, ease: 'power3.out', delay: wait, clearProps: 'transform,opacity,visibility' });
    gsap.from('.bar', { autoAlpha: 0, duration: 0.6, delay: wait + 0.35, clearProps: 'opacity,visibility' });
  }, { scope: root });

  const play = (m) => {
    setChosen({ season: m.season, round: m.round, cue: { t: m.t - LEAD_UP } });
    screen.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <main className="dash" ref={root}>
      <h1 className="visually-hidden" tabIndex={-1} ref={title}>{name}’s garage: {team.name}</h1>
      <TopBar team={team} driver={driver} name={name} next={next} place={circuits?.[next?.event.circuitId]?.short ?? next?.event.name} now={now} />
      <div className="wall">
        <WatchTile ref={screen} races={races} showing={showing} driver={driver} name={name} accent={team.word[0]} reduced={reduced} onShow={setChosen} />
        <div className="low">
          <PodiumTile call={call} />
          <CalculatorTile season={facts?.season} driver={driver} reduced={reduced} />
          <DailyTile key={day} circuits={circuits} day={day} />
        </div>
        <div className="mid">
          <NextRaceTile calendar={calendar} circuits={circuits} />
          <NewsTile team={team} names={names} />
        </div>
        <div className="side">
          <DriverTile facts={facts} team={team} driver={driver} />
          <MomentsTile moments={moments && (moments[driver] ?? [])} facts={facts} onPlay={play} />
        </div>
      </div>
      <p className="legal">
        Unofficial fan project, not connected with Formula 1, the FIA or any team. Race data from OpenF1 and Jolpica.
        {' '}<Link className="link" to="/credits">Photo and data credits</Link>
      </p>
    </main>
  );
}
