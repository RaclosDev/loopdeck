import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import ResetPasswordPage from '../pages/ResetPasswordPage';
import PrivacyPage from '../pages/PrivacyPage';
import TermsPage from '../pages/TermsPage';
import NotFoundPage from '../pages/NotFoundPage';
import { authBackground } from '../pages/landing/authOverlay';
import { AUTH_PATHS, PRIVACY_PATH, TERMS_PATH, loginPathFor, safeNext } from '../lib/authRedirect';

// El acceso (formulario, Google y llave) se carga al abrirse: la portada no lo necesita para verse.
const LoginPage = lazy(() => import('../pages/LoginPage'));

/** Sin sesión, una ruta privada manda a /login recordando adónde se quería ir. */
function RedirectToLogin() {
  const { pathname, search } = useLocation();
  return <Navigate to={loginPathFor(pathname + search)} replace />;
}

/** Pantallas de la app: sin sesión llevan al acceso. Las demás direcciones no existen. */
const PRIVATE_PATHS = [
  '/hub/*',
  '/study/:deckId',
  '/add/:deckId?',
  '/stats',
  '/browser',
  '/settings',
  '/templates',
];

/** Con sesión, /login y /registro llevan a la app (al ?next= validado o al inicio). */
export function RedirectFromAuth() {
  const [params] = useSearchParams();
  return <Navigate to={safeNext(params.get('next'))} replace />;
}

/**
 * Rutas públicas: portada, acceso, recuperar la contraseña, privacidad y condiciones de uso. Las pantallas de la app
 * piden iniciar sesión. La portada es la entrada en todos los sitios (web, app instalada y app de Google Play);
 * /login y /registro son la misma puerta y, abiertas desde la portada, van encima de ella.
 */
export function PublicRoutes({ googleEnabled }: { googleEnabled: boolean }) {
  const location = useLocation();
  const background = authBackground(location);
  const login = (overlay: boolean) => (
    <Suspense fallback={null}>
      <LoginPage googleEnabled={googleEnabled} overlay={overlay} />
    </Suspense>
  );
  return (
    <>
      <Routes location={background ?? location}>
        <Route path="/" element={<LandingPage />} />
        <Route path={PRIVACY_PATH} element={<PrivacyPage />} />
        <Route path={TERMS_PATH} element={<TermsPage />} />
        <Route path={AUTH_PATHS.login} element={login(false)} />
        <Route path={AUTH_PATHS.register} element={login(false)} />
        <Route path={AUTH_PATHS.forgot} element={<ForgotPasswordPage />} />
        <Route path={AUTH_PATHS.reset} element={<ResetPasswordPage />} />
        {PRIVATE_PATHS.map((path) => (
          <Route key={path} path={path} element={<RedirectToLogin />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {background && login(true)}
    </>
  );
}
