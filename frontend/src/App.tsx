import { getTheme } from './utils/theme';
import { loadStudy } from './lib/studyQuery';
import { useEffect, useState, lazy, Suspense, Component } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { AuthProvider, useAuth } from './context/AuthContext';
import { GoogleClientIdContext } from './context/GoogleClientIdContext';

import { PublicRoutes, RedirectFromAuth } from './routes/authRoutes';
import ResetPasswordPage from './pages/ResetPasswordPage';
import PrivacyPage from './pages/PrivacyPage';
import { AUTH_PATHS, PRIVACY_PATH } from './lib/authRedirect';
import { DEMO } from './demo/mode';
import { useReviewOutbox } from './hooks/useReviewOutbox';
import { requestReload } from './lib/reloadGuard';
import Dashboard from './pages/Dashboard';

const Layout = lazy(() => import('./components/Layout'));
const Study = lazy(loadStudy);
const StudyHub = lazy(() => import('./pages/StudyHub'));
const StudyGuide = lazy(() => import('./pages/StudyGuide'));
const StudyExplore = lazy(() => import('./pages/StudyExplore'));
const StudyQuiz = lazy(() => import('./pages/StudyQuiz'));
const StudyTutor = lazy(() => import('./pages/StudyTutor'));
const StudyChunkedQuiz = lazy(() => import('./pages/StudyChunkedQuiz'));
const AddCard = lazy(() => import('./pages/AddCard'));
const Stats = lazy(() => import('./pages/Stats'));
const Browser = lazy(() => import('./pages/Browser'));
const Settings = lazy(() => import('./pages/Settings'));
const Templates = lazy(() => import('./pages/Templates'));
import api from './api/client';
import useStore, { BeforeInstallPromptEvent } from './store/useStore';

let currentAppVersion: string | null = null;

class GlobalErrorBoundary extends Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    if (error.name === 'ChunkLoadError' || error.message?.includes('fetch')) {
      window.location.reload();
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="auth-stage">
          <section className="auth-paper paper-panel" role="alert">
            <h2 style={{ marginBottom: '10px' }}>Nueva versión disponible</h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>
              Estamos actualizando la app. Por favor, recarga.
            </p>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              Recargar
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

function AppContent({
  googleClientId,
  configLoaded,
}: {
  googleClientId: string | null;
  configLoaded: boolean;
}) {
  const { token, user, isLoading } = useAuth();
  const setDeferredPrompt = useStore((s) => s.setDeferredPrompt);
  const basename = DEMO ? '/demo' : undefined;
  // Repasos guardados sin enviar (recarga o sin conexión): se mandan al arrancar y al volver la red.
  useReviewOutbox(token && !isLoading && !DEMO ? user?.id : undefined);

  useEffect(() => {
    if (token && !isLoading) {
      api
        .get<{ version: string }>('/version')
        .then((res) => {
          currentAppVersion = res.data.version;
        })
        .catch((err) => console.error('Error fetching app version', err));

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          api
            .get<{ version: string }>('/version')
            .then((res) => {
              if (currentAppVersion && res.data.version !== currentAppVersion) {
                requestReload(() => window.location.reload());
              }
            })
            .catch((err) => console.error('Error fetching app version', err));
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }
  }, [token, isLoading]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as unknown as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, [setDeferredPrompt]);

  // Si está refrescando el token proactivamente, mostramos loader nativo del CSS
  if (isLoading) {
    return (
      <div
        style={{ display: 'flex', height: '100vh', justifyContent: 'center', alignItems: 'center' }}
      >
        <div className="spinner" />
      </div>
    );
  }

  // Si no hay token, el usuario necesita hacer login
  if (!token) {
    // Si aún no ha cargado la config de google, esperamos en login
    if (!configLoaded) {
      return (
        <div
          style={{
            display: 'flex',
            height: '100vh',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <div className="spinner" />
        </div>
      );
    }
    const publicRoutes = <PublicRoutes googleEnabled={!!googleClientId} />;
    return (
      <BrowserRouter basename={basename}>
        {googleClientId ? (
          <GoogleOAuthProvider clientId={googleClientId}>{publicRoutes}</GoogleOAuthProvider>
        ) : (
          publicRoutes
        )}
      </BrowserRouter>
    );
  }

  // Si hay token, renderizamos la app directamente
  return (
    <GoogleClientIdContext.Provider value={googleClientId}>
      <BrowserRouter basename={basename}>
        <Toaster
          position="top-center"
          containerStyle={{
            top: 70,
            left: 20,
            right: 20,
          }}
          toastOptions={{
            duration: 3000,
            style: {
              background: 'var(--paper)',
              color: 'var(--text-primary, #f1f5f9)',
              border: '1px solid var(--border-medium, rgba(255,255,255,0.1))',
              borderRadius: '4px',
              boxShadow: '3px 4px 0 #0003',
            },
          }}
        />
        <Routes key={user?.id || 'anonymous'}>
          <Route path={AUTH_PATHS.login} element={<RedirectFromAuth />} />
          <Route path={AUTH_PATHS.register} element={<RedirectFromAuth />} />
          <Route path={AUTH_PATHS.forgot} element={<RedirectFromAuth />} />
          {/* El enlace del correo debe funcionar aunque este navegador conserve una sesión. */}
          <Route path={AUTH_PATHS.reset} element={<ResetPasswordPage />} />
          <Route path={PRIVACY_PATH} element={<PrivacyPage />} />
          <Route
            path="/"
            element={
              <Suspense
                fallback={
                  <div className="min-h-screen bg-[var(--bg-primary)] flex items-center justify-center">
                    <div className="spinner" />
                  </div>
                }
              >
                <Layout />
              </Suspense>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="hub" element={<Navigate to="/" replace />} />
            <Route path="study/:deckId" element={<Study />} />
            <Route path="hub/:deckId" element={<StudyHub />} />
            <Route path="hub/:deckId/guide" element={<StudyGuide />} />
            <Route path="hub/:deckId/explore" element={<StudyExplore />} />
            <Route path="hub/:deckId/quiz" element={<StudyQuiz />} />
            <Route path="hub/:deckId/chunked" element={<StudyChunkedQuiz />} />
            <Route path="hub/:deckId/tutor" element={<StudyTutor />} />
            <Route path="add" element={<AddCard />} />
            <Route path="add/:deckId" element={<AddCard />} />
            <Route path="stats" element={<Stats />} />
            <Route path="browser" element={<Browser />} />
            <Route path="settings" element={<Settings />} />
            <Route path="templates" element={<Templates />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </GoogleClientIdContext.Provider>
  );
}

export default function App() {
  useEffect(() => {
    const savedTheme = getTheme();
    document.body.classList.remove('dark-mode', 'light-mode');
    document.body.classList.add(savedTheme === 'light' ? 'light-mode' : 'dark-mode');

    const handleFocusIn = (e: FocusEvent) => {
      if (
        e.target &&
        ((e.target as HTMLElement).tagName === 'INPUT' ||
          (e.target as HTMLElement).tagName === 'TEXTAREA')
      ) {
        document.body.classList.add('keyboard-open');
      }
    };

    const handleFocusOut = (e: FocusEvent) => {
      if (
        e.target &&
        ((e.target as HTMLElement).tagName === 'INPUT' ||
          (e.target as HTMLElement).tagName === 'TEXTAREA')
      ) {
        document.body.classList.remove('keyboard-open');
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);

    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, []);

  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const fallbackClientId =
    '498045926443-f4bjit64ge5b2uqcfbismjkuf61uob13.apps.googleusercontent.com';
  const initialClientId =
    envClientId && envClientId !== 'CHANGE_ME' ? envClientId : fallbackClientId;

  const [googleClientId, setGoogleClientId] = useState<string | null>(initialClientId);
  const [configLoaded, setConfigLoaded] = useState(!!initialClientId);

  useEffect(() => {
    if (!configLoaded) {
      // Usar ruta relativa para que funcione el proxy de vite
      fetch('/api/auth/config')
        .then((res) => {
          if (!res.ok) throw new Error('Failed config fetch');
          return res.json();
        })
        .then((data) => {
          if (data.googleClientId && data.googleClientId !== 'CHANGE_ME') {
            setGoogleClientId(data.googleClientId);
          }
          setConfigLoaded(true);
        })
        .catch((err) => {
          console.error('Error al cargar la config de auth:', err);
          setConfigLoaded(true); // Always unblock even if it fails
        });
    }
  }, [configLoaded]);

  return (
    <GlobalErrorBoundary>
      <AuthProvider>
        <AppContent googleClientId={googleClientId} configLoaded={configLoaded} />
      </AuthProvider>
    </GlobalErrorBoundary>
  );
}
