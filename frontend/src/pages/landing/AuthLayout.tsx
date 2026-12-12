import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthForm from '../../components/AuthForm';
import { useAuth } from '../../context/AuthContext';
import { usePasskeyAutoSignIn } from '../../hooks/usePasskeySignIn';
import { PASSKEY_TRIED_STATE } from '../../lib/passkeyDevice';
import AuthDialog from './AuthDialog';
import PublicFooter from './PublicFooter';
import PublicHeader from './PublicHeader';
import Reveal from './Reveal';
import { motionStyle } from './motion';
import './family.css';
import '../landing.css';

/** Titular junto a la tarjeta en la página de acceso suelta (solo en pantallas anchas). */
const PITCH_POINTS = [
  'Tus tarjetas, en el móvil y en el ordenador.',
  'El repaso de cada día, calculado por ti.',
  'Gratis y sin instalar nada.',
];

/**
 * Acceso único de /login y /registro: la misma puerta para entrar o crear la cuenta. Abierto encima
 * de la portada (`overlay`, ver authOverlay.ts) va en una ventana; quien entra directamente ve la
 * página sola, con un titular junto a la tarjeta en escritorio.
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
  // Si ya se pidió al tocar «Iniciar sesión» y la cerraron, no se vuelve a abrir sola.
  const passkeyTried = Boolean(
    (location.state as Record<string, unknown> | null)?.[PASSKEY_TRIED_STATE],
  );
  usePasskeyAutoSignIn(!passkeyTried, login);

  useEffect(() => {
    if (!overlay) window.scrollTo(0, 0);
    document
      .querySelector<HTMLInputElement>('.ld-auth-card input[name="email"]')
      ?.focus({ preventScroll: true });
  }, [overlay]);

  const card = (
    <>
      <h1 id="auth-title" className="fam-card__title">
        Entra en LoopDeck
      </h1>
      <p className="fam-card__sub">
        ¿Es tu primera vez? Con tu email se crea la cuenta al momento.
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
        <section className="fam-card ld-auth-card" aria-labelledby="auth-title">
          {card}
        </section>
      </AuthDialog>
    );

  return (
    <div className="landing-page ld-page fam">
      <PublicHeader auth />
      <main className="fam-container ld-auth-split">
        <div className="ld-auth-split__pitch">
          <p className="ld-auth-split__title">Lo que estudias hoy, lo recuerdas en el examen.</p>
          <ul className="ld-auth-split__points">
            {PITCH_POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
        <div className="fam-auth">
          <Reveal
            as="section"
            onLoad
            className="fam-card ld-auth-card"
            aria-labelledby="auth-title"
            style={motionStyle({ '--from-y': '24px', '--dur': '0.6s' })}
          >
            {card}
          </Reveal>
          <a href="/demo" className="fam-btn fam-auth__demo">
            Probar la demo sin registrarte
          </a>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
