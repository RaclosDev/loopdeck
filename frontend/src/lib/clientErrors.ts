import { DEMO } from '../demo/mode';
import { routePattern } from './webVitals';

/**
 * Errores del navegador que nadie ha capturado, enviados al propio servidor para saber que algo falla.
 * Sin usuario ni contenido: el mensaje se limpia de textos entre comillas (el de un JSON mal formado
 * trae un trozo del dato), correos, direcciones y tokens, y la ruta va sin identificadores.
 */
const ENDPOINT = '/api/client-errors';
const COUNT_KEY = 'loopdeck:client-errors';
/** Por sesión, contando recargas: un fallo que se repite no debe convertirse en un goteo. */
const MAX_PER_SESSION = 10;
const MAX_MESSAGE = 200;

/** El hash del archivo principal: identifica qué compilación está ejecutando el navegador. */
const BUILD = /-([\w-]{6,})\.js/.exec(import.meta.url)?.[1] ?? 'dev';

const seen = new Set<string>();
let enabled = false;

/** Ruido que no es un fallo de la app: cancelaciones, falta de red y scripts de terceros. */
function isNoise(error: unknown): boolean {
  if (error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name))
    return true;
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (['ERR_CANCELED', 'ERR_NETWORK', 'ECONNABORTED'].includes(code ?? '')) return true;
  return /^Script error|ResizeObserver loop/.test(message ?? '') || navigator.onLine === false;
}

export function cleanMessage(error: unknown): string {
  if (!(error instanceof Error)) return `Rechazo sin Error (${typeof error})`;
  // En «reading 'x'» lo entrecomillado es código: es lo más útil para encontrar el fallo.
  const property = /\((?:reading|setting) '([\w$]{1,40})'\)/.exec(error.message)?.[1];
  const text = error.message
    .replace(/["'`«“][^]*["'`»”]/g, '…')
    .replace(/\S+@\S+/g, '…')
    .replace(/https?:\/\/\S+/g, '…')
    .replace(/[\w-]{20,}(?:\.[\w-]+)*/g, '…')
    .replace(/\s+/g, ' ')
    .trim();
  const where = /([\w.-]+\.(?:js|tsx?)(?:\?[^:\s)]*)?):(\d+:\d+)/.exec(error.stack ?? '');
  return [
    `${error.name}: ${text}`.slice(0, MAX_MESSAGE),
    property && `propiedad ${property}`,
    where && `${where[1].split('?')[0]}:${where[2]}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function takeTurn(): boolean {
  try {
    const sent = Number(sessionStorage.getItem(COUNT_KEY)) || 0;
    if (sent >= MAX_PER_SESSION) return false;
    sessionStorage.setItem(COUNT_KEY, String(sent + 1));
    return true;
  } catch {
    return seen.size <= MAX_PER_SESSION;
  }
}

export function reportClientError(kind: 'error' | 'rejection' | 'render', error: unknown): void {
  try {
    if (!enabled || isNoise(error)) return;
    const message = cleanMessage(error);
    if (seen.has(message)) return;
    seen.add(message);
    if (!takeTurn()) return;
    const body = JSON.stringify({
      kind,
      message,
      route: routePattern(window.location.pathname),
      version: BUILD,
      device: window.matchMedia('(max-width: 768px)').matches ? 'mobile' : 'desktop',
    });
    // Su propio fallo se calla: avisar de él volvería a entrar aquí.
    void fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // Avisar de un error nunca puede provocar otro.
  }
}

export function startErrorReporting(): void {
  if (DEMO || enabled) return;
  enabled = true;
  window.addEventListener('error', (event) => reportClientError('error', event.error ?? event));
  window.addEventListener('unhandledrejection', (event) =>
    reportClientError('rejection', event.reason),
  );
}
