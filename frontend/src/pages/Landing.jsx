import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import LightsOut from '../components/rosso/LightsOut';
import Footer from '../components/rosso/Footer';
import { useReveal, useTilt } from '../components/rosso/effects';
import { loadRace, loadSeason } from '../utils/data-source';
import { ScrollTrigger, useReducedMotion } from '../utils/motion';
import { FEATURED_ROUND, SEASON } from '../utils/race-format';
import Hero from './landing/Hero';
import SeasonRibbon from './landing/SeasonRibbon';
import HeartVsModel from './landing/HeartVsModel';
import RacesTable from './landing/RacesTable';
import DriverCards from './landing/DriverCards';

export default function Landing() {
  const reduced = useReducedMotion();
  const [season, setSeason] = useState(null);
  const [featured, setFeatured] = useState(null);
  const [error, setError] = useState(null);
  const [ready, setReady] = useState(false);
  const ref = useRef(null);
  const { hash } = useLocation();

  useEffect(() => {
    document.title = 'F1 Analytics · Can a model call Ferrari’s Sunday?';
    Promise.all([loadSeason(SEASON), loadRace(SEASON, FEATURED_ROUND).catch(() => null)])
      .then(([s, r]) => { setSeason(s); setFeatured(r); })
      .catch((e) => setError(e.message));
  }, []);

  // Jump to #section links (from the nav on other pages) once content exists.
  useEffect(() => {
    if (!season || !hash) return;
    const el = document.querySelector(hash);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }));
  }, [season, hash, reduced]);

  useEffect(() => { if (season) ScrollTrigger.refresh(); }, [season, featured]);

  useReveal(ref, reduced, [season]);
  useTilt(ref, reduced, [season]);

  if (error) return <p className="status-msg">Couldn&apos;t load the season data ({error}). Run scripts/export_site_data.py first.</p>;
  if (!season) return <p className="status-msg" aria-live="polite">Loading the {SEASON} season…</p>;

  return (
    <>
      <LightsOut reduced={reduced} onReveal={() => setReady(true)} />
      <main ref={ref}>
        <Hero season={season} ready={ready} reduced={reduced} />
        <SeasonRibbon season={season} reduced={reduced} />
        {featured && <HeartVsModel key={String(reduced)} race={featured} reduced={reduced} />}
        <RacesTable season={season} reduced={reduced} />
        {season.drivers.LEC && season.drivers.HAM && <DriverCards season={season} reduced={reduced} />}
      </main>
      <Footer />
    </>
  );
}
