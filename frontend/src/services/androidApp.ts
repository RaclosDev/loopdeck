/**
 * Detecta si la web se abre dentro de la app de Android de Google Play (una Trusted Web Activity).
 *
 * Ahí LoopDeck se comporta como una app: sin portada pública, con su propia pantalla de acceso y
 * sin ofrecer instalarse. La app abre `/?app=android` y Chrome pone `android-app://<paquete>` como
 * referrer, pero solo en la primera carga: se guarda en `sessionStorage` para el resto de la visita.
 *
 * Una ventana nueva de la app (al tocar un enlace que la abre) no trae ninguna de las dos señales.
 * Por eso también se recuerda en `localStorage`, que la app comparte con Chrome, y solo cuenta si la
 * página va a pantalla completa (`display-mode: standalone`) en Android: una pestaña normal de
 * Chrome no lo cumple. La única ventana que se confunde es la de la web instalada desde Chrome en el
 * mismo móvil, donde tampoco sobra comportarse como app.
 */
export const ANDROID_PACKAGE = 'es.raclos.loopdeck.twa';
const STORAGE_KEY = 'loopdeck:android-app';
const VERSION_KEY = 'loopdeck:android-app-version';

/**
 * Última versión de la app (versionCode) aprobada en Google Play. Se sube al publicar cada versión,
 * cuando Google la aprueba: las que estén por debajo verán el aviso para actualizar.
 */
export const LATEST_ANDROID_VERSION = 1;

function launchedAsStandalone(): boolean {
  return (
    /Android/i.test(navigator.userAgent) &&
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
  );
}

/** Antes de pintar: recuerda si la web se ha abierto desde la app y con qué versión. */
export function rememberAndroidApp(): void {
  try {
    const query = new URLSearchParams(window.location.search);
    const fromQuery = query.get('app') === 'android';
    const fromReferrer = document.referrer.startsWith(`android-app://${ANDROID_PACKAGE}`);
    if (fromQuery || fromReferrer) {
      sessionStorage.setItem(STORAGE_KEY, '1');
      localStorage.setItem(STORAGE_KEY, '1');
    }
    // La app abre la web con su número de versión (versionCode).
    const version = Number(query.get('version'));
    if (fromQuery && Number.isInteger(version) && version > 0) {
      localStorage.setItem(VERSION_KEY, String(version));
    }
  } catch {
    // Sin almacenamiento (modo privado estricto) se queda como en la web.
  }
}

export function isAndroidApp(): boolean {
  try {
    if (sessionStorage.getItem(STORAGE_KEY) === '1') return true;
    return localStorage.getItem(STORAGE_KEY) === '1' && launchedAsStandalone();
  } catch {
    return false;
  }
}

/** Versión de la app instalada (versionCode), o `null` si no se sabe. */
export function androidAppVersion(): number | null {
  try {
    const version = Number(localStorage.getItem(VERSION_KEY));
    return Number.isInteger(version) && version > 0 ? version : null;
  } catch {
    return null;
  }
}

/** Si la app instalada es más antigua que la última publicada en Google Play. */
export function androidAppOutdated(latest = LATEST_ANDROID_VERSION): boolean {
  if (!isAndroidApp()) return false;
  const version = androidAppVersion();
  return version !== null && version < latest;
}

/** Abre la ficha de LoopDeck en la app de Google Play (o en la web de Play si no está). */
export function openAndroidStoreListing(): void {
  const web = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
  window.location.assign(
    `intent://details?id=${ANDROID_PACKAGE}#Intent;scheme=market;package=com.android.vending;` +
      `S.browser_fallback_url=${encodeURIComponent(web)};end`,
  );
}

const REPORTED_KEY = 'loopdeck:android-app-version-enviada';

/**
 * Con la sesión iniciada en la app, apunta en la cuenta qué versión de la app usa, para saber quién
 * la tiene y quién no la ha actualizado. Una vez por visita, cuenta y versión.
 */
export function reportAndroidAppVersion(
  userId: string,
  send: (version: number) => Promise<unknown>,
): void {
  const version = androidAppVersion();
  if (!isAndroidApp() || version === null) return;
  const mark = `${userId}:${version}`;
  try {
    if (sessionStorage.getItem(REPORTED_KEY) === mark) return;
    sessionStorage.setItem(REPORTED_KEY, mark);
  } catch {
    return;
  }
  void send(version).catch(() => {
    try {
      sessionStorage.removeItem(REPORTED_KEY);
    } catch {
      // Se volverá a intentar en la próxima visita.
    }
  });
}
