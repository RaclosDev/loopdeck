import { Link } from 'react-router-dom';
import { AUTH_PATHS, PRIVACY_PATH } from '../../lib/authRedirect';
import { isAndroidApp } from '../../services/androidApp';

/**
 * Pie de las páginas públicas: marca a la izquierda y enlaces a la derecha, como en la familia. En
 * la app de Google Play no hay demo ni portada: solo queda la política de privacidad.
 */
export default function PublicFooter() {
  const app = isAndroidApp();
  return (
    <footer className="fam-container fam-footer">
      <span className="fam-brand">
        <span>LoopDeck</span>
      </span>
      <p className="fam-footer__links">
        <span>Un repaso cada día.</span>
        {!app && (
          <>
            <a className="fam-link" href="/demo">
              Demo
            </a>
            <Link className="fam-link" to={AUTH_PATHS.login}>
              Iniciar sesión
            </Link>
          </>
        )}
        <Link className="fam-link" to={PRIVACY_PATH}>
          Privacidad
        </Link>
      </p>
    </footer>
  );
}
