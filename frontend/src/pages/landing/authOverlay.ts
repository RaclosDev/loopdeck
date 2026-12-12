import { useLocation, type Location } from 'react-router-dom';
import { AUTH_PATHS } from '../../lib/authRedirect';

/**
 * Acceso por encima de la página: «Iniciar sesión» y «Empezar a estudiar» llevan a /login o
 * /registro con la página de la que salen en `state.background`. Así la dirección cambia (se puede
 * compartir y «atrás» lo cierra) pero la portada sigue montada debajo, sin recargarse. Quien entra
 * directamente en /login ve la página de acceso sola.
 */
const OVERLAY_PATHS = new Set<string>([AUTH_PATHS.login, AUTH_PATHS.register]);

interface OverlayState {
  background?: Location;
}

/** La página que queda debajo del acceso, si el acceso se ha abierto encima de una. */
export function authBackground(location: Location): Location | undefined {
  if (!OVERLAY_PATHS.has(location.pathname)) return undefined;
  const background = (location.state as OverlayState | null)?.background;
  return background && !OVERLAY_PATHS.has(background.pathname) ? background : undefined;
}

/** Estado para un enlace al acceso: abre encima de la página actual (o mantiene la de debajo). */
export function useAuthLinkState(): OverlayState {
  const location = useLocation();
  return { background: authBackground(location) ?? location };
}
