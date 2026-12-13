import { Link } from 'react-router-dom';
import { AUTH_PATHS, PRIVACY_PATH, TERMS_PATH } from '../../lib/authRedirect';
import { useAuthLinkState } from './authOverlay';

/**
 * Pie de las páginas públicas: marca a la izquierda y enlaces a la derecha, como en la familia.
 * «Entrar» abre el acceso encima de la página.
 */
export default function PublicFooter() {
  const authState = useAuthLinkState();
  return (
    <footer className="fam-container fam-footer">
      <span className="fam-brand">
        <span>LoopDeck</span>
      </span>
      <p className="fam-footer__links">
        <span>Un repaso cada día.</span>
        <a className="fam-link" href="/demo">
          Demo
        </a>
        <Link className="fam-link" to={AUTH_PATHS.login} state={authState}>
          Entrar
        </Link>
        <Link className="fam-link" to={PRIVACY_PATH}>
          Privacidad
        </Link>
        <Link className="fam-link" to={TERMS_PATH}>
          Condiciones
        </Link>
      </p>
    </footer>
  );
}
