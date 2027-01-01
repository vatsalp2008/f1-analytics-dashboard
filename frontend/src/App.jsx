import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Garage from './garage/Garage';

const Credits = lazy(() => import('./pages/Credits'));
// The race page keeps the old look until it's rebuilt.
const RaceFlow = lazy(() => import('./pages/RaceFlow'));
const ReplayPage = lazy(() => import('./watch/ReplayPage'));
const CallPage = lazy(() => import('./predict/CallPage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname]);
  return null;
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
            <Route path="/race/:season/:round" element={<RaceFlow />} />
            <Route path="/replay/:season/:round" element={<ReplayPage />} />
            <Route path="/predict/:season/:round" element={<CallPage />} />
            <Route path="/credits" element={<Credits />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
