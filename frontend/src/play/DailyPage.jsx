import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import ShareKey from '../components/ShareKey';
import StartLights from '../components/StartLights';
import TopBar from '../dashboard/TopBar';
import Stage from '../garage/Stage';
import { useArrivalFocus } from '../garage/useArrivalFocus';
import { useSeason } from '../garage/useSeason';
import { putOn, takeOff } from '../predict/calls';
import { teamById, themeVars } from '../teams';
import { useChoice } from '../utils/choice';
import { driverImage, imageUrl, useLoaded, loadReplayIndex } from '../utils/data-source';
import { lastName } from '../utils/format';
import { useReducedMotion } from '../utils/motion';
import { formatDay } from '../utils/race-format';
import { useCarry } from '../utils/useCarry';
import { compare, dayOf, dayOfNumber, known, numberOf, progress, puzzleOf, ruledOut } from './daily';
import { clues, ending, hint, HOW, left, missed, nameOf, QUESTIONS, reveal, shareText, SHOWN } from './daily-words';
import DailyAnswers from './DailyAnswers';
import DailyEnd from './DailyEnd';
import DailyPicture from './DailyPicture';
import { keep, triesAt, useDays } from './streak';
import { usePuzzleData } from './useDaily';
import '../styles/screen.css';
import '../styles/podium.css';
import '../styles/cards.css';
import '../styles/daily.css';

const now = () => numberOf(dayOf(new Date()));
const MARKS = { right: '✓', other: '↔', no: '✕' };
const PICK = ['Check it', 'Pick one more', 'Pick two more', 'Pick three'];

/** What has been guessed so far, each with what it told. */
function Misses({ puzzle, tries }) {
  return (
    <ul className="misses" aria-label="Not it">
      {tries.filter((guess) => guess !== puzzle.answer).map((guess, i) => {
        const told = compare(puzzle, guess);
        return (
          <li key={i} data-kind={puzzle.kind}>
            <span className="visually-hidden">{missed(puzzle, guess)}</span>
            {puzzle.kind === 'podium' ? guess.split('.').map((code, step) => (
              <span key={code} className="mark" data-mark={told.marks[step]} aria-hidden="true"><img src={driverImage(code, true)} alt="" /><b>{MARKS[told.marks[step]]}</b></span>
            )) : (
              <span aria-hidden="true">
                {puzzle.kind === 'driver' ? <img src={driverImage(guess, true)} alt="" /> : <b>{nameOf(puzzle, guess)} </b>}
                <span className="told">{hint(puzzle, guess)}</span>
                {told.bearing !== undefined && <i className="way" style={{ transform: `rotate(${told.bearing}deg)` }}>↑</i>}
                {told.way !== undefined && <i className="way">{puzzle.kind === 'race' ? (told.way > 0 ? '→' : '←') : told.way > 0 ? '↓' : '↑'}</i>}
                {told.mates && ' same team'}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One puzzle: the picture on the wall, a light for each miss, and the answers below. */
function Puzzle({ puzzle, today, team, bar, reduced }) {
  const { number, kind, answer, season } = puzzle;
  const root = useRef(null);
  const title = useArrivalFocus();
  const all = useDays();
  const tries = triesAt(all, puzzle);
  const { misses, won, over } = progress(puzzle, tries);
  const gone = ruledOut(puzzle, tries);
  const [said, setSaid] = useState('');
  const soFar = useRef(null);
  const fresh = useRef(false); // an answer was just given
  const replays = useLoaded(loadReplayIndex, over ? 'replays' : null);

  const guess = (one) => {
    const next = [...tries, one];
    const then = progress(puzzle, next);
    fresh.current = true;
    keep(puzzle, next, then.over ? then.won : undefined, now());
    if (kind === 'podium') setPick(known(puzzle, next));
    setSaid(then.over ? '' : `${missed(puzzle, one)} ${left(then.misses)}.`);
  };

  // ── a podium to fill
  const [pick, setPick] = useState(() => (kind === 'podium' ? known(puzzle, tries) : [null, null, null]));
  const [aimed, setAimed] = useState(null); // the step to fill next, if they've said
  const [maybe, setMaybe] = useState(null); // the driver being pointed at
  const sure = kind === 'podium' ? known(puzzle, tries) : []; // these stay where they are
  const missing = pick.filter((code) => !code).length;
  const armed = kind !== 'podium' || !missing ? null : aimed !== null && !pick[aimed] ? aimed : pick.indexOf(null);
  const put = (code, at) => {
    if (sure[at] || sure.includes(code) || gone.has(code)) return;
    setPick(putOn(pick, code, at));
    setAimed(null);
  };
  const off = (code) => { if (!sure.includes(code)) setPick(takeOff(pick, code)); };
  const pressStep = (at) => {
    if (sure[at]) return;
    if (pick[at]) off(pick[at]);
    setAimed(at);
  };
  const { carried, figure, hold } = useCarry((code, at) => (at === null ? pick.includes(code) && off(code) : put(code, at)));
  const press = (option) => {
    if (kind !== 'podium') guess(option);
    else if (pick.includes(option)) off(option);
    else if (armed !== null) put(option, armed);
  };

  const end = over ? reveal(puzzle) : null;
  const watch = end?.watch && replays?.some((r) => r.season === end.watch.season && r.round === end.watch.round) ? end.watch : null;
  const told = over ? [] : clues(puzzle, misses);
  const silhouette = kind === 'driver' && (over || misses >= 2);

  useEffect(() => { document.title = `Daily challenge No. ${number} · F1 Analytics`; }, [number]);
  useLayoutEffect(() => {
    if (!fresh.current) return;
    fresh.current = false;
    const behavior = reduced ? 'instant' : 'smooth';
    if (!over) { // on a phone, what a miss tells is further up than the card that was pressed
      if (soFar.current.getBoundingClientRect().top < 0) soFar.current.scrollIntoView({ behavior, block: 'center' });
      return;
    }
    title.current.focus({ preventScroll: true }); // the answer comes up from behind the floor, and the focus goes there
    window.scrollTo({ top: 0, behavior });
    if (!reduced) root.current.querySelector('.word').animate([{ translate: '0 45%', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }, [tries.length, over, reduced, title]);
  return (
    <div ref={root} data-kind={kind} data-over={over || undefined} data-carrying={carried ? true : undefined}>
      <Stage team={team} name={end?.name ?? ''} view="daily" />
      <main className="dash daily">
        {bar}
        <div {...(kind === 'podium' && !over ? hold : {})}>
          <section className="puzzle" aria-label="The puzzle">
            <div className="say">
              <p className="which">{number === today ? 'Daily challenge' : 'Challenge'} <b>No. {number}</b>{number !== today && <>, from {formatDay(dayOfNumber(number))}. <Link className="link" to="/play/daily">Play today’s</Link></>}</p>
              <h1 className="wide" tabIndex={-1} ref={title}>{end ? <span className="visually-hidden">{end.name}</span> : QUESTIONS[kind]}</h1>
              {end ? (
                <>
                  <h2 className="wide">{ending({ misses, won })}</h2>
                  <p>{end.text}</p>
                </>
              ) : <p>{SHOWN[kind](puzzle)}{!misses && ` ${HOW[kind]}`}</p>}
            </div>
            <DailyPicture puzzle={puzzle} misses={misses} over={over} pick={pick} podium={{ armed: carried?.over ?? armed, maybe: carried?.code ?? (pick.includes(maybe) ? null : maybe), onPress: pressStep }} />
            <div className="so-far" ref={soFar}>
              <div className="lit">
                <StartLights lit={misses} green={won} label={over ? ending({ misses, won }) : left(misses)} />
                {kind === 'podium' && !over && <button type="button" className="go" aria-disabled={missing > 0 || undefined} onClick={() => !missing && guess(pick.join('.'))}>{PICK[missing]}</button>}
              </div>
              <Misses puzzle={puzzle} tries={tries} />
              {told.length > 0 && <p className="clue">{told.join(' ')}</p>}
              {silhouette && <img className="figure" src={driverImage(answer)} alt={over ? season.drivers[answer].name : 'The silhouette of a driver'} data-shadow={!over || undefined} />}
              {end && (
                <p className="ways">
                  <ShareKey label="Copy your result" done="Your result is copied" failed="It couldn’t be copied" text={() => shareText(number, { misses, won }, `${window.location.origin}${imageUrl(`play/daily/${number}`)}`)}>Copy your result</ShareKey>
                  {watch && <Link className="key" to={`/replay/${watch.season}/${watch.round}`}>{watch.label}</Link>}
                </p>
              )}
            </div>
          </section>
          {over ? <DailyEnd all={all} today={today} number={number} /> : <DailyAnswers puzzle={puzzle} tries={tries} gone={gone} pick={pick} onPress={press} onPoint={kind === 'podium' ? setMaybe : undefined} />}
        </div>
        <p className="visually-hidden" role="status">{said}</p>
        <p className="legal">
          Unofficial fan project, not connected with Formula 1, the FIA or any team. Race data from OpenF1 and Jolpica.
          {' '}<Link className="link" to="/credits">Photo and data credits</Link>
        </p>
        {carried && <div className="carried" ref={figure} aria-hidden="true"><img src={driverImage(carried.code, true)} alt="" /></div>}
      </main>
    </div>
  );
}

/** The daily challenge: one puzzle a day, the same for everyone. An earlier one opens by its number, and one that's still to come leads to today's. */
export default function DailyPage() {
  const { number: asked } = useParams();
  const choice = useChoice();
  const team = teamById(choice?.team);
  const reduced = useReducedMotion();
  const facts = useSeason(); // for the name of the visitor's driver
  const [today] = useState(now); // midnight doesn't take a puzzle away while someone is at it
  const number = Number(asked ?? today);
  const data = usePuzzleData();
  const sound = Number.isInteger(number) && number >= 1 && number <= today;
  const puzzle = useMemo(() => (data?.seasons.length && sound ? puzzleOf(number, data) : null), [data, number, sound]);

  useEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', team?.wall[1] ?? '#08090b'); }, [team]);
  if (!sound) return <Navigate to="/play/daily" replace />;
  const bar = <TopBar team={team} driver={choice?.driver} name={lastName(facts?.drivers[choice?.driver]?.name ?? choice?.driver)} home />;
  return (
    <div className="daily-page" style={themeVars(team)}>
      {puzzle ? <Puzzle key={number} puzzle={puzzle} today={today} team={team} bar={bar} reduced={reduced} /> : (
        <>
          <Stage team={team} name="" view="daily" />
          <main className="dash daily">
            {bar}
            <p className="puzzle" role="status">{data === undefined ? 'Today’s challenge is on its way…' : 'The challenge couldn’t be loaded. Check your connection, and try again.'}</p>
          </main>
        </>
      )}
    </div>
  );
}
