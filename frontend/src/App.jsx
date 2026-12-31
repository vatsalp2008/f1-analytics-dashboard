import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Nav from './components/rosso/Nav';
import ErrorBoundary from './components/ErrorBoundary';
import Landing from './pages/Landing';
import './styles/rosso.css';

const RaceFlow = lazy(() => import('./pages/RaceFlow'));
const ReplayPage = lazy(() => import('./pages/ReplayPage'));

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => { if (!hash) window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Nav />
      <ErrorBoundary>
        <Suspense fallback={<p className="status-msg">Loading…</p>}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/season/:season" element={<Landing />} />
            <Route path="/race/:season/:round" element={<RaceFlow />} />
            <Route path="/replay" element={<ReplayPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
