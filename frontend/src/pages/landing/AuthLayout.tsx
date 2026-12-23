import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthForm from '../../components/AuthForm';
import { useAuth } from '../../context/AuthContext';
import { usePasskeyAutoSignIn } from '../../hooks/usePasskeySignIn';
import { PASSKEY_TRIED_STATE } from '../../lib/passkeyDevice';
import { safeNext } from '../../lib/authRedirect';
import AuthDialog from './AuthDialog';
import CardWall from './CardWall';
import PublicFooter from './PublicFooter';
import PublicHeader from './PublicHeader';
import Reveal from './Reveal';
import { motionStyle } from './motion';
import './family.css';
import '../landing.css';
import '../landing-muro.css';

/**
 * Acceso único de /login y /registro: la misma puerta para entrar o crear la cuenta, con la tarjeta
 * común de las cuatro apps (`.fam-access`, ver family.css). Abierto encima de la portada
 * (`overlay`, ver authOverlay.ts) va en una ventana; quien entra directamente ve la tarjeta sola,
 * centrada sobre el muro de la portada y con la demo debajo.
 */
export default function AuthLayout({
  googleEnabled,
  overlay = false,
}: {
  googleEnabled: boolean;
  overlay?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  // Si ya se pidió al tocar «Entrar» y la cerraron, no se vuelve a abrir sola.
  // Se iba a una pantalla de la app: sin sesión, o porque ha caducado.
  const returning = safeNext(new URLSearchParams(location.search).get('next')) !== '/';
  const passkeyTried = Boolean(
    (location.state as Record<string, unknown> | null)?.[PASSKEY_TRIED_STATE],
  );
  usePasskeyAutoSignIn(!passkeyTried, login);

  useEffect(() => {
    if (!overlay) window.scrollTo(0, 0);
  }, [overlay]);

  const content = (TitleTag: 'h1' | 'h2') => (
    <>
      <TitleTag id="auth-title" className="fam-access__title">
        Entra en LoopDeck
      </TitleTag>
      <p className="fam-access__sub">
        {returning
          ? 'Entra para seguir donde estabas.'
          : 'Entra o crea tu cuenta con los mismos datos.'}
      </p>
      <AuthForm googleEnabled={googleEnabled} />
    </>
  );

  if (overlay)
    return (
      <AuthDialog
        labelledBy="auth-title"
        onClose={() => {
          // Se abrió desde la página de debajo: «atrás» la deja como estaba (scroll incluido).
          if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
          else navigate('/', { replace: true });
        }}
      >
        {content('h2')}
      </AuthDialog>
    );

  return (
    <div className="landing-page ld-page ld-muro fam">
      <PublicHeader auth />
      <main className="ld-hero ld-auth-page">
        <CardWall />
        <div className="ld-auth-page__stage">
          <Reveal
            onLoad
            className="fam-access"
            role="group"
            aria-labelledby="auth-title"
            style={motionStyle({ '--from-y': '24px', '--dur': '0.6s' })}
          >
            {content('h1')}
          </Reveal>
          <a href="/demo" className="fam-access__btn fam-access-demo">
            Probar la demo sin registrarte
          </a>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
