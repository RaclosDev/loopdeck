import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE = 'https://loopdeck.raclos.es';

interface PageMeta {
  title: string;
  description?: string;
  /** Ruta de la dirección canónica; sin ella, la página no declara ninguna. */
  path?: string;
  /** Página que los buscadores no deben guardar. */
  noindex?: boolean;
}

function tag(selector: string, create: () => HTMLElement) {
  const found = document.head.querySelector<HTMLElement>(selector);
  if (found) return found;
  return document.head.appendChild(create());
}

/**
 * Título, descripción y dirección canónica de la página. Al salir se devuelve todo a como estaba,
 * para que la siguiente pantalla no herede lo de esta. `null`: no toca nada.
 */
export function usePageMeta(meta: PageMeta | null) {
  const { title, description, path, noindex } = meta ?? {};
  useEffect(() => {
    if (!title) return;
    const undo: (() => void)[] = [];
    const previousTitle = document.title;
    document.title = title;
    undo.push(() => (document.title = previousTitle));
    if (description) {
      const element = tag('meta[name="description"]', () =>
        Object.assign(document.createElement('meta'), { name: 'description' }),
      );
      const previous = element.getAttribute('content') ?? '';
      element.setAttribute('content', description);
      undo.push(() => element.setAttribute('content', previous));
    }
    if (path) {
      const element = tag('link[rel="canonical"]', () =>
        Object.assign(document.createElement('link'), { rel: 'canonical' }),
      );
      element.setAttribute('href', SITE + path);
      undo.push(() => element.remove());
    }
    if (noindex) {
      const element = tag('meta[name="robots"]', () =>
        Object.assign(document.createElement('meta'), { name: 'robots' }),
      );
      element.setAttribute('content', 'noindex');
      undo.push(() => element.remove());
    }
    return () => undo.forEach((restore) => restore());
  }, [title, description, path, noindex]);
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
