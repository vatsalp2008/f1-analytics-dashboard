import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import LightsOut from '../components/rosso/LightsOut';
import Footer from '../components/rosso/Footer';
import { useReveal, useTilt } from '../components/rosso/effects';
import { loadRace, loadSeason } from '../utils/data-source';
import { ScrollTrigger, useReducedMotion } from '../utils/motion';
import { useSeasonIndex } from '../utils/seasons';
import Hero from './landing/Hero';
import SeasonRibbon from './landing/SeasonRibbon';
import HeartVsModel from './landing/HeartVsModel';
import RacesTable from './landing/RacesTable';
import DriverCards from './landing/DriverCards';

/** "/" shows the default season; "/season/:season" any other. */
export default function LandingRoute() {
  const { season: param } = useParams();
  const { hash } = useLocation();
  const index = useSeasonIndex();
  if (!index) return <p className="status-msg" aria-live="polite">Loading…</p>;
  const season = param ? Number(param) : index.default;
  if (param && season === index.default) return <Navigate to={{ pathname: '/', hash }} replace />;
  if (!season) return <p className="status-msg">No season data yet. Run scripts/export_site_data.py first.</p>;
  return <Landing key={season} season={season} index={index} />;
}

function Landing({ season: year, index }) {
  const reduced = useReducedMotion();
  const [season, setSeason] = useState(null);
  const [featured, setFeatured] = useState(null);
  const [error, setError] = useState(null);
  const [ready, setReady] = useState(false);
  const ref = useRef(null);
  const { hash } = useLocation();

  useEffect(() => {
    document.title = `F1 Analytics · Can a model call Ferrari’s Sunday? · ${year}`;
    loadSeason(year)
      .then((s) => Promise.all([s, s.featured ? loadRace(year, s.featured).catch(() => null) : null]))
      .then(([s, r]) => { setSeason(s); setFeatured(r); })
      .catch((e) => setError(e.message));
  }, [year]);

  // Jump to #section links (from the nav on other pages) once content exists.
  useEffect(() => {
    if (!season || !hash) return;
    const el = document.querySelector(hash);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }));
  }, [season, hash, reduced]);

  useEffect(() => { if (season) ScrollTrigger.refresh(); }, [season, featured]);

  useReveal(ref, reduced, [season]);
  useTilt(ref, reduced, [season]);

  if (error) return <p className="status-msg">Couldn&apos;t load the {year} season ({error}).</p>;
  if (!season) return <p className="status-msg" aria-live="polite">Loading the {year} season…</p>;

  const hasResults = Boolean(season.aggregate);
  return (
    <>
      <LightsOut reduced={reduced} onReveal={() => setReady(true)} />
      <main ref={ref}>
        <Hero season={season} index={index} ready={ready} reduced={reduced} />
        <SeasonRibbon season={season} reduced={reduced} />
        {featured && <HeartVsModel key={String(reduced)} race={featured} reduced={reduced} />}
        {hasResults && <RacesTable season={season} index={index} reduced={reduced} />}
        {hasResults && <DriverCards season={season} reduced={reduced} />}
      </main>
      <Footer />
    </>
  );
}
