import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** Listas a las que se vuelve por el mismo punto también desde un enlace o una pestaña. */
const LISTS = ['/', '/browser'];
/** Lo que se espera a que la lista vuelva a tener altura para poder bajar hasta el punto guardado. */
const RESTORE_MS = 3000;

/**
 * Posición de cada pantalla. Una pantalla nueva empieza arriba; al volver atrás, o a Mis mazos y a
 * Explorar por cualquier camino, se recupera el punto donde se dejó. Si la lista aún está cargando
 * se sigue intentando mientras crece, salvo que la persona ya se esté desplazando.
 */
export function useScrollMemory() {
  const { pathname, search, key } = useLocation();
  const navigation = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const isList = LISTS.includes(pathname);
  const here = isList ? pathname + search : key;
  const place = useRef(here);
  place.current = here;

  useLayoutEffect(() => {
    const saved = positions.current;
    const target = isList || navigation === 'POP' ? (saved.get(place.current) ?? 0) : 0;
    let restoring = target > 0;
    window.scrollTo({ top: target, left: 0, behavior: 'instant' });

    const remember = () => {
      if (!restoring) saved.set(place.current, window.scrollY);
    };
    const stop = () => {
      restoring = false;
      observer?.disconnect();
      clearTimeout(timer);
    };
    const retry = () => {
      if (!restoring) return;
      window.scrollTo({ top: target, left: 0, behavior: 'instant' });
      if (Math.abs(window.scrollY - target) <= 1) stop();
    };
    const observer =
      restoring && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(retry) : undefined;
    const timer = restoring ? setTimeout(stop, RESTORE_MS) : undefined;
    observer?.observe(document.body);

    const byHand = ['wheel', 'touchmove', 'keydown'] as const;
    byHand.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      stop();
      byHand.forEach((name) => window.removeEventListener(name, stop));
      window.removeEventListener('scroll', remember);
    };
    // Los filtros de Explorar cambian la dirección sin cambiar de pantalla: no mueven la lista.
  }, [isList ? pathname : key]);
}
