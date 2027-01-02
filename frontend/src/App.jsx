import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Garage from './garage/Garage';

const Credits = lazy(() => import('./pages/Credits'));
const ReplayPage = lazy(() => import('./watch/ReplayPage'));
const CallPage = lazy(() => import('./predict/CallPage'));
const TitlePage = lazy(() => import('./play/TitlePage'));
const DailyPage = lazy(() => import('./play/DailyPage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname]);
  return null;
}

/** Where a season and a race used to be: shared links still work. */
function OldLink() {
  const { season, round } = useParams();
  return <Navigate to={round ? `/predict/${season}/${round}` : `/predict/${season}`} replace />;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <ErrorBoundary>
        <Suspense fallback={<p className="message" role="status">Loading…</p>}>
          <Routes>
            <Route element={<Garage />}>
              <Route path="/" element={null} />
              <Route path="/start" element={null} />
              <Route path="/start/:team" element={null} />
              <Route path="/replay/:season?" element={null} />
              <Route path="/predict/:season?" element={null} />
            </Route>
            <Route path="/replay/:season/:round" element={<ReplayPage />} />
            <Route path="/predict/:season/:round" element={<CallPage />} />
            <Route path="/play/title/:season?" element={<TitlePage />} />
            <Route path="/play/daily/:number?" element={<DailyPage />} />
            <Route path="/season/:season" element={<OldLink />} />
            <Route path="/race/:season/:round" element={<OldLink />} />
            <Route path="/credits" element={<Credits />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
