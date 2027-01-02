import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Podium from '../components/Podium';
import ShareKey from '../components/ShareKey';
import TopBar from '../dashboard/TopBar';
import Stage from '../garage/Stage';
import { useArrivalFocus } from '../garage/useArrivalFocus';
import { useSeason } from '../garage/useSeason';
import { teamById, teamLabel, themeVars } from '../teams';
import { useChoice } from '../utils/choice';
import { driverImage, imageUrl, loadCircuits, loadSeason, loadSeasons, useLoaded } from '../utils/data-source';
import { lastName } from '../utils/format';
import { gsap, useGSAP, useReducedMotion } from '../utils/motion';
import { useCarry } from '../utils/useCarry';
import { firstToShow, seasonBook } from './facts';
import { placeAt } from './place-at';
import { questionsFor } from './questions';
import RaceEditor from './RaceEditor';
import SeasonChart from './SeasonChart';
import Standing from './Standing';
import { championship, changed, fromSearch, isOfficial, letGo, OFFICIAL, orderIn, sameVersion, settledAfter, toSearch } from './title';
import { tookFor, verdict } from './words';
import '../styles/screen.css';
import '../styles/podium.css';
import '../styles/cards.css';
import '../styles/title.css';

const NOBODY = [null, null, null];

/** A season and the visitor's version of it, which is in the address, so that a link shares it. */
function Calculator({ book, seasons, circuits, team, driver, bar, reduced }) {
  const { year, over, races, crews, names, colors, official } = book;
  const root = useRef(null);
  const title = useArrivalFocus();
  const [query, setQuery] = useSearchParams();
  const version = useMemo(() => fromSearch(query, races), [query, races]);
  const mine = driver in names ? driver : null;
  const subject = mine ?? official.drivers[1].id; // whose title the questions are about
  const questions = useMemo(() => questionsFor(races, { driver: subject, names }), [races, subject, names]);
  const [at, setAt] = useState(() => firstToShow(races, version, mine)); // the id of the race to change, or its weekend's round
  const race = races.find(({ id }) => id === at) ?? races.find(({ round }) => String(round) === at); // on a Saturday there may be only a sprint
  const change = (next) => setQuery(toSearch(next, races), { replace: true, preventScrollReset: true });
  /** The same season with the order of the race on show made into another by `make`: {version, order}. */
  const rewritten = (from, make) => {
    const order = make(orderIn(from, race));
    return { version: changed(from, race, order), order };
  };
  /** Change the race on show. The page is drawn a moment after the address changes, so quick presses go on from the address. */
  const rewrite = (make) => {
    const next = rewritten(fromSearch(new URLSearchParams(window.location.search), races), make);
    change(next.version);
    return next.order;
  };

  // While somebody is being carried over a race, the whole page shows what it would be like to let go there
  const [list, bin] = [useRef(null), useRef(null)];
  const { carried, figure, hold } = useCarry((code, place) => rewrite((order) => letGo(order, code, place)), (e) => placeAt(list.current, bin.current, e));
  const shown = carried ? rewritten(version, (order) => letGo(order, carried.code, carried.over)).version : version;
  const now = useMemo(() => (isOfficial(shown) ? official : championship(races, shown, official)), [official, races, shown]);
  const asked = questions.find((q) => sameVersion(q.version, shown));
  const says = verdict({ year, over, version: shown, now: now.drivers, official: official.drivers, names, took: tookFor(asked, names[subject]) });
  const champion = names[says.who] ?? 'Nobody';

  const ask = (question) => {
    if (question === asked) { change(OFFICIAL); return; }
    change(question.version);
    const first = races.find(({ id }) => question.version.races[id]); // if it puts anyone in another place, that's the race to see
    if (first) setAt(first.id);
  };
  const share = <ShareKey what="this season" text={() => `${window.location.origin}${imageUrl(`play/title/${year}`)}?${toSearch(version, races)}`.replace(/\?$/, '')}>Copy link</ShareKey>;

  useEffect(() => { document.title = `What if… the ${year} title · F1 Analytics`; }, [year]);
  useLayoutEffect(() => { // a new name comes up from behind the floor
    if (!reduced) root.current.querySelector('.word').animate([{ translate: '0 45%', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 560, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }, [champion, reduced]);
  useGSAP(() => {
    if (!reduced) gsap.from('.boards > *', { y: 40, autoAlpha: 0, duration: 0.7, stagger: 0.07, ease: 'power3.out', clearProps: 'transform,opacity,visibility' });
  }, { scope: root });
  return (
    <div ref={root} data-carrying={carried ? true : undefined}>
      <Stage team={team} name={champion} view="title">
        <div className="stand"><Podium label="The first three in the championship" tone="race" places={says.who ? now.drivers.slice(0, 3).map(({ id }) => id) : NOBODY} names={names} colors={colors} /></div>
      </Stage>
      <main className="dash races calculator">
        <div className="screenful">
          {bar}
          <div className="ask">
            <p className="verdict" role="status"><b className="visually-hidden">{champion} </b>{says.text}</p>
            <div className="ways">
              {!isOfficial(version) && <button type="button" className="key" onClick={() => change(OFFICIAL)}>Start again</button>}
              {share}
              <div className="seasons" role="group" aria-label="Season">
                {seasons.map((s) => <Link key={s} className="wide" to={`/play/title/${s}`} aria-current={s === year ? 'page' : undefined}>{s}</Link>)}
              </div>
            </div>
          </div>
          <div className="what-if">
            <h1 className="wide" tabIndex={-1} ref={title}>What if…</h1>
            <div className="questions" role="group" aria-label="What if…">
              {questions.map((q) => <button type="button" key={q.id} className="key" aria-pressed={q === asked} onClick={() => ask(q)}>{q.ask}</button>)}
            </div>
          </div>
          <div className="boards">
            <SeasonChart book={book} version={shown} rows={now.drivers} settled={over && says.who ? settledAfter(races, shown, now) : null} mine={mine} at={race.round} circuits={circuits} onPick={(round) => setAt(String(round))} still={reduced} />
            <RaceEditor book={book} version={shown} race={race} circuits={circuits} mine={mine} carrying={carried?.code ?? null} hold={hold} list={list} bin={bin} onPick={setAt} onChange={rewrite} still={reduced} />
            <Standing title="Drivers" unit={version.wins ? 'Wins' : 'Points'} rows={now.drivers} official={official.drivers} look={(id) => ({ faces: [id], name: names[id], color: colors[id] })} mine={mine} still={reduced} />
            <Standing title="Teams" unit={version.wins ? 'Wins' : 'Points'} rows={now.teams} official={official.teams} look={(id) => ({ faces: crews[id], name: teamLabel(id), color: colors[crews[id][0]] })} mine={[team?.data, ...(team?.was ?? [])].find((id) => id in crews)} still={reduced} />
          </div>
        </div>
        <p className="legal">
          Unofficial fan project, not connected with Formula 1, the FIA or any team. Race data from OpenF1 and Jolpica.
          {' '}<Link className="link" to="/credits">Photo and data credits</Link>
        </p>
        <div className="dock">
          {says.who && <span className="dot" style={{ '--c': colors[says.who] }}><img src={driverImage(says.who, true)} alt="" /></span>}
          <p aria-hidden="true"><b>{champion}</b><small>{says.brief}</small></p>
          {share}
        </div>
        {carried && <div className="carried" ref={figure} aria-hidden="true"><img src={driverImage(carried.code, true)} alt="" /></div>}
      </main>
    </div>
  );
}

/** What if…? Any race of a season can be changed, and both championships are counted again. Opens without having chosen a team, so that a link works for anyone. */
export default function TitlePage() {
  const { season: asked } = useParams();
  const choice = useChoice();
  const team = teamById(choice?.team);
  const reduced = useReducedMotion();
  const facts = useSeason(); // for the name of the visitor's driver, who may not have raced in the season on show
  const index = useLoaded(loadSeasons, 'seasons');
  const circuits = useLoaded(loadCircuits, 'circuits');
  const seasons = index?.seasons.filter(({ completed }) => completed).map(({ season }) => season);
  const year = Number(asked) || index?.default || null;
  const season = useLoaded(() => loadSeason(year), year);
  const book = useMemo(() => season && seasonBook(season), [season]);

  useEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', team?.wall[1] ?? '#08090b'); }, [team]);
  const bar = <TopBar team={team} driver={choice?.driver} name={lastName(facts?.drivers[choice?.driver]?.name ?? choice?.driver)} home />;
  const failed = index === null || season === null;
  return (
    <div className="title-page" style={themeVars(team)}>
      {book?.races.length && seasons ? <Calculator key={year} book={book} seasons={seasons} circuits={circuits} team={team} driver={choice?.driver} bar={bar} reduced={reduced} /> : (
        <>
          <Stage team={team} name={year ? String(year) : ''} view="title" />
          <main className="dash races calculator">
            {bar}
            <p className="ask" role="status">{failed || book ? <>There are no results from {asked ?? 'that season'} to change. <Link className="link" to="/play/title">Try the latest season</Link></> : 'Loading the season…'}</p>
          </main>
        </>
      )}
    </div>
  );
}
