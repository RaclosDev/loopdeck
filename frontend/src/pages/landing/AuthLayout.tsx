import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthForm, { type AuthMode } from '../../components/AuthForm';
import { AUTH_PATHS, PRIVACY_PATH } from '../../lib/authRedirect';
import { isAndroidApp } from '../../services/androidApp';
import PublicFooter from './PublicFooter';
import PublicHeader from './PublicHeader';
import Reveal from './Reveal';
import { motionStyle } from './motion';
import './family.css';
import '../landing.css';

const TITLE: Record<AuthMode, string> = { login: 'Inicia sesión', register: 'Crea tu cuenta' };

/**
 * Página de acceso compartida por /login y /registro: la tarjeta común de la familia. En la app de
 * Google Play es la primera pantalla (no hay portada ni demo) y lleva la nota de privacidad.
 */
export default function AuthLayout({
  mode,
  googleEnabled,
}: {
  mode: AuthMode;
  googleEnabled: boolean;
}) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const app = isAndroidApp();

  useEffect(() => {
    window.scrollTo(0, 0);
    document
      .querySelector<HTMLInputElement>('.fam-auth input[name="email"]')
      ?.focus({ preventScroll: true });
  }, [mode]);

  // Cambiar de modo cambia de ruta sin apilar historial: «atrás» sigue llevando a la portada.
  const changeMode = (next: AuthMode) =>
    navigate({ pathname: AUTH_PATHS[next], search }, { replace: true });

  return (
    <div className="landing-page ld-page fam">
      <PublicHeader auth backTo={app ? null : '/'} />
      <main className="fam-container fam-auth">
        <Reveal
          as="section"
          onLoad
          className="fam-card"
          aria-labelledby="auth-title"
          style={motionStyle({ '--from-y': '24px', '--dur': '0.6s' })}
        >
          <h1 id="auth-title" className="fam-card__title">
            {TITLE[mode]}
          </h1>
          <AuthForm googleEnabled={googleEnabled} mode={mode} onModeChange={changeMode} />
        </Reveal>
        {app ? (
          <p className="fam-legal">
            Al continuar aceptas la <Link to={PRIVACY_PATH}>política de privacidad</Link>.
          </p>
        ) : (
          <a href="/demo" className="fam-btn fam-auth__demo">
            Probar la demo sin registrarte
          </a>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
