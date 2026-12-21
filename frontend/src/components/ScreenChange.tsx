import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { EMBED } from '../demo/mode';
import { authBackground } from '../pages/landing/authOverlay';
import { AUTH_PATHS, PRIVACY_PATH, TERMS_PATH } from '../lib/authRedirect';
import { noteScreen } from '../lib/routeTrail';

const APP = 'LoopDeck';
/** El mismo que en index.html. No se lee del documento: el servidor pone el suyo en las páginas legales. */
const HOME_TITLE = 'LoopDeck · Tarjetas de estudio con repetición espaciada, gratis';

const TITLES: [RegExp, string][] = [
  [/^\/study\/[^/]+$/, 'Repaso espaciado'],
  [/^\/hub\/[^/]+\/guide$/, 'Guía de estudio'],
  [/^\/hub\/[^/]+\/explore$/, 'Modo paseo'],
  [/^\/hub\/[^/]+\/quiz$/, 'Test de opciones'],
  [/^\/hub\/[^/]+\/chunked$/, 'Test por bloques'],
  [/^\/hub\/[^/]+\/tutor$/, 'Tutor IA'],
  [/^\/hub\/[^/]+$/, 'Mazo'],
  [/^\/add(\/[^/]+)?$/, 'Añadir tarjeta'],
  [/^\/stats$/, 'Estadísticas'],
  [/^\/browser$/, 'Explorar tarjetas'],
  [/^\/settings$/, 'Configuración'],
  [/^\/templates$/, 'Plantillas'],
  [new RegExp(`^(${AUTH_PATHS.login}|${AUTH_PATHS.register})$`), 'Entrar'],
  [new RegExp(`^${AUTH_PATHS.forgot}$`), 'Recuperar contraseña'],
  [new RegExp(`^${AUTH_PATHS.reset}$`), 'Cambiar contraseña'],
  [new RegExp(`^${PRIVACY_PATH}$`), 'Política de privacidad'],
  [new RegExp(`^${TERMS_PATH}$`), 'Condiciones de uso'],
];

/**
 * Lo que un navegador hace solo al cambiar de página y una app de una sola página pierde: el título, el
 * foco al principio del contenido y que un lector de pantalla diga dónde se está. El título de todas las
 * pantallas sale de aquí, con y sin sesión; las páginas no ponen el suyo.
 */
export default function ScreenChange({ home }: { home?: string }) {
  const location = useLocation();
  const { pathname } = location;
  const overlay = !!authBackground(location);
  const [announcement, setAnnouncement] = useState('');
  const previous = useRef({ pathname, overlay });

  // Antes que los efectos de la página, que ya pueden querer volver.
  useLayoutEffect(() => noteScreen(pathname), [pathname]);

  useEffect(() => {
    const path = pathname.replace(/\/+$/, '').toLowerCase();
    const name =
      path === ''
        ? home
        : (TITLES.find(([screen]) => screen.test(path))?.[1] ?? 'Página no encontrada');
    document.title = name ? `${name} · ${APP}` : HOME_TITLE;
    const last = previous.current;
    previous.current = { pathname, overlay };
    // La primera pantalla ya la anuncia el navegador, y el acceso sobre la portada es un diálogo que
    // gestiona su propio foco. En la demo incrustada, la página es la que la contiene.
    if (EMBED || last.pathname === pathname || overlay || last.overlay) return;
    setAnnouncement(name ?? APP);
    const main = document.querySelector('main');
    if (!main || main.contains(document.activeElement)) return;
    main.tabIndex = -1;
    main.style.outline = 'none';
    main.focus({ preventScroll: true });
  }, [pathname, overlay, home]);

  return (
    <p className="sr-only" aria-live="polite">
      {announcement}
    </p>
  );
}
