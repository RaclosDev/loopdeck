import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { AUTH_PATHS } from '../../lib/authRedirect';
import { PASSKEY_TRIED_STATE, quickPasskeyWanted } from '../../lib/passkeyDevice';
import { useAuthLinkState } from './authOverlay';

const SECTIONS = [
  { href: '#como-funciona', label: 'Cómo funciona' },
  { href: '#pruebalo', label: 'Pruébalo' },
  { href: '#metodos', label: 'Métodos' },
];

type PasskeyTap = typeof import('../../lib/passkeyOnTap');

/**
 * Cabecera de las páginas públicas, la misma que en Ascension y PorrApp: marca a la izquierda,
 * secciones y «Demo» en medio, «Entrar» a la derecha. En el acceso y las páginas de cuenta,
 * solo «← Volver» (a `backTo`, o nada si es `null`).
 *
 * «Entrar» abre el acceso encima de la página. Si este dispositivo ya entró con una llave,
 * en ese mismo toque abre Face ID o la huella, con el reto pedido de antemano (Safari no la abre si
 * antes hay que esperar al servidor); si la cierran, se abre el acceso sin volver a pedirla.
 */
export default function PublicHeader({
  auth = false,
  backTo = '/',
}: {
  auth?: boolean;
  backTo?: string | null;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  // En la portada, la marca sube arriba del todo (y quita el #sección de la dirección).
  const toTop = (event: React.MouseEvent) => {
    if (location.pathname !== '/') return;
    event.preventDefault();
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
    if (location.hash) navigate({ pathname: '/', search: location.search }, { replace: true });
  };

  return (
    <header className="fam-container fam-header">
      <Link className="fam-brand" to="/" aria-label="LoopDeck, inicio" onClick={toTop}>
        <span>LoopDeck</span>
      </Link>
      <div className="fam-header__end">
        {auth ? (
          backTo && (
            <Link className="fam-navlink" to={backTo}>
              ← Volver
            </Link>
          )
        ) : (
          <>
            <nav className="fam-nav" aria-label="Secciones">
              {SECTIONS.map((section) => (
                <a key={section.href} className="fam-navlink" href={section.href}>
                  {section.label}
                </a>
              ))}
              <a className="fam-navlink" href="/demo">
                Demo
              </a>
            </nav>
            <SignInLink />
          </>
        )}
      </div>
    </header>
  );
}

/**
 * «Entrar»: abre el acceso encima de la página o, en un dispositivo con llave, la llave en
 * ese mismo toque.
 */
function SignInLink() {
  const navigate = useNavigate();
  const authState = useAuthLinkState();
  const { login } = useAuth();

  // El código de la llave se carga aparte y solo en los dispositivos que ya tienen una.
  const passkeyTap = useRef<PasskeyTap | null>(null);
  useEffect(() => {
    if (!quickPasskeyWanted()) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import('../../lib/passkeyOnTap').then((module) => {
      if (cancelled) return;
      passkeyTap.current = module;
      stop = module.preparePasskeyTap();
    });
    return () => {
      cancelled = true;
      stop?.();
      passkeyTap.current = null;
    };
  }, []);

  const passkeyOnTap = (event: React.MouseEvent) => {
    const module = passkeyTap.current;
    const ceremony = module?.takePasskeyTap();
    if (!module || !ceremony) return;
    event.preventDefault();
    void module.signInWithPasskey({ automatic: true, ceremony }).then((token) => {
      if (token) login(token);
      else navigate(AUTH_PATHS.login, { state: { ...authState, [PASSKEY_TRIED_STATE]: true } });
    });
  };

  return (
    <Link
      className="fam-btn fam-btn--ink fam-entrar"
      to={AUTH_PATHS.login}
      state={authState}
      onClick={passkeyOnTap}
    >
      Entrar
    </Link>
  );
}
