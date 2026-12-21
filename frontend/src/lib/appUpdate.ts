import { registerSW } from 'virtual:pwa-register';
import { requestReload } from './reloadGuard';

/**
 * Estrenar una versión: el service worker nuevo espera y es la página quien le da paso, cuando no hay
 * nada a medias (`requestReload`). Al activarse toma el control de todas las pestañas y cada una se
 * recarga por su cuenta cuando pueda; mientras, sus fragmentos salen de lo que guardó sw.js.
 *
 * Es siempre la misma acción y mira el estado al ejecutarse: si otra pestaña ya activó la versión
 * mientras esta esperaba, aquí solo queda recargar.
 */
async function applyUpdate() {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration?.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  else window.location.reload();
}

const updateWhenSafe = () => requestReload(() => void applyUpdate());

export function startAppUpdates() {
  // La primera vez que hay service worker también cambia el controlador, y no hay nada que estrenar.
  let controlled = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (controlled) updateWhenSafe();
    controlled = true;
  });
  registerSW({
    immediate: true,
    onNeedRefresh: updateWhenSafe,
    // Sin esto la librería recarga por su cuenta, sin mirar si hay algo a medias.
    onNeedReload: () => undefined,
  });
}

/** El servidor ha cambiado de versión: busca la nueva de la app, que se estrenará como siempre. */
export async function checkForUpdate() {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration) await registration.update();
  else updateWhenSafe();
}
