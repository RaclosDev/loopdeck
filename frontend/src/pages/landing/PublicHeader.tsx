import { Link } from 'react-router-dom';
import { AUTH_PATHS } from '../../lib/authRedirect';
import { isAndroidApp } from '../../services/androidApp';

const SECTIONS = [
  { href: '#como-funciona', label: 'Cómo funciona' },
  { href: '#metodos', label: 'Métodos' },
];

/**
 * Cabecera de las páginas públicas, la misma que en Ascension y PorrApp: marca a la izquierda,
 * secciones y «Demo» en medio, «Iniciar sesión» a la derecha. En /login y /registro, solo «← Volver».
 *
 * En la app de Google Play no hay portada: la marca no enlaza a ningún sitio y «← Volver» lleva a
 * donde diga `backTo` (o no aparece si es `null`).
 */
export default function PublicHeader({
  auth = false,
  backTo = '/',
}: {
  auth?: boolean;
  backTo?: string | null;
}) {
  const app = isAndroidApp();
  return (
    <header className="fam-container fam-header">
      {app ? (
        <span className="fam-brand">
          <span>LoopDeck</span>
        </span>
      ) : (
        <Link className="fam-brand" to="/" aria-label="LoopDeck, inicio">
          <span>LoopDeck</span>
        </Link>
      )}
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
            <Link className="fam-btn fam-btn--ink" to={AUTH_PATHS.login}>
              Iniciar sesión
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
