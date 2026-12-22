import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE = 'https://loopdeck.raclos.es';

interface PageMeta {
  description?: string;
  /** Ruta de la dirección canónica; sin ella, la de index.html. */
  path?: string;
  /** Página que los buscadores no deben guardar. */
  noindex?: boolean;
}

function tag(selector: string, create: () => HTMLElement) {
  const found = document.head.querySelector<HTMLElement>(selector);
  if (found) return found;
  return document.head.appendChild(create());
}

/** La dirección canónica de index.html. El servidor la cambia al servir las páginas legales. */
const HOME_URL = `${SITE}/`;

/**
 * Descripción y dirección canónica de la página (el título lo pone ScreenChange). Al salir vuelven
 * las de index.html, para que la siguiente pantalla no herede las de esta.
 */
export function usePageMeta({ description, path, noindex }: PageMeta) {
  useEffect(() => {
    const undo: (() => void)[] = [];
    if (description) {
      const element = tag('meta[name="description"]', () =>
        Object.assign(document.createElement('meta'), { name: 'description' }),
      );
      const previous = element.getAttribute('content') ?? '';
      element.setAttribute('content', description);
      undo.push(() => element.setAttribute('content', previous));
    }
    const canonical = tag('link[rel="canonical"]', () =>
      Object.assign(document.createElement('link'), { rel: 'canonical' }),
    );
    if (noindex) {
      // Una página que no existe no puede decir que es la portada.
      canonical.remove();
      undo.push(() => document.head.appendChild(canonical));
    } else if (path) canonical.setAttribute('href', SITE + path);
    undo.push(() => canonical.setAttribute('href', HOME_URL));
    if (noindex) {
      const element = tag('meta[name="robots"]', () =>
        Object.assign(document.createElement('meta'), { name: 'robots' }),
      );
      element.setAttribute('content', 'noindex');
      undo.push(() => element.remove());
    }
    return () => undo.forEach((restore) => restore());
  }, [description, path, noindex]);
}

/** Al abrir una página de texto: a la sección del `#` de la dirección o, si no hay, arriba. */
export function useScrollToSection() {
  const { hash } = useLocation();
  useEffect(() => {
    const section = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
    if (section) section.scrollIntoView({ behavior: 'instant', block: 'start' });
    else window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [hash]);
}
