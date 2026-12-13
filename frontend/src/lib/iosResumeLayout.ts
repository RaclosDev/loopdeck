import { isIOS } from './iosNoFocusZoom';

/**
 * En el iPhone, al volver a la app instalada desde segundo plano, los elementos fijos (la barra
 * inferior) pueden quedarse pegados al contenido y moverse con él en vez de seguir a la pantalla.
 * Pasa sobre todo si se salió con el teclado abierto: WebKit conserva una posición de pantalla que
 * ya no existe hasta que la página vuelve a recolocarse.
 *
 * Dos medidas: al salir se suelta el campo activo, para que no quede un teclado a medias; al volver
 * se mueve la página un píxel y se devuelve a su sitio, lo que obliga a WebKit a recolocar lo fijo.
 * Fuera de iOS no se hace nada.
 */
type Device = Parameters<typeof isIOS>[0];

export function keepFixedLayoutOnResume(
  win: Window = window,
  device: Device = navigator,
): () => void {
  if (!isIOS(device)) return () => {};
  const doc = win.document;

  const resync = () => {
    win.requestAnimationFrame(() => {
      const { scrollX, scrollY } = win;
      win.scrollTo(scrollX, scrollY + 1);
      win.requestAnimationFrame(() => win.scrollTo(scrollX, scrollY));
    });
  };

  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') {
      const active = doc.activeElement;
      if (active instanceof HTMLElement && active !== doc.body) active.blur();
      return;
    }
    resync();
  };
  // pageshow cubre el regreso desde la caché de páginas, que no siempre avisa con visibilitychange.
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) resync();
  };

  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pageshow', onPageShow);
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pageshow', onPageShow);
  };
}
