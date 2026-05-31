import '@/globals.css';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense, useEffect } from 'react';
import { useColorSchemeStore } from '@/stores/colorSchemeStore';

// Lazy load pages for better code splitting
const HomePage = lazy(() => import('./pages/home'));
const WledControlPage = lazy(() => import('./pages/wled'));
const SongsPage = lazy(() => import('./pages/songs'));
const SettingsPage = lazy(() => import('./pages/settings'));

function LoadingFallback() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
      <div className="text-primary font-mono text-sm animate-pulse">Loading...</div>
    </div>
  );
}

function App() {
  useEffect(() => {
    void useColorSchemeStore.getState().hydrate();
  }, []);

  return (
    <HashRouter>
      <Suspense fallback={<LoadingFallback />}>
        <div className="min-h-screen w-full overflow-x-hidden">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/wled" element={<WledControlPage />} />
            <Route path="/songs" element={<SongsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/phrase-editor" element={<Navigate to="/wled" replace />} />
            <Route path="/dashboard" element={<Navigate to="/wled" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </Suspense>
    </HashRouter>
  );
}

export default App;
