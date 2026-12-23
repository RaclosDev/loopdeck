import { purgeDraftsExcept } from './cardDraft';
import { purgeReviewsExcept } from './reviewOutbox';
import { studyDayStart } from './studyDay';

/** Caché del service worker con respuestas de la API (ver public/sw.js). */
export const API_CACHE_NAME = 'api-cache';
/** Los tramos de notas que siguen al primero, aparte: un mazo enorme no echa a los demás mazos. */
export const STUDY_CACHE_NAME = 'api-cache-tramos';

/** La pone el service worker en lo que sirve de su caché porque la red no ha respondido a tiempo. */
export const SAVED_COPY_HEADER = 'x-loopdeck-saved-copy';

/** Los nombres de los mazos y las notas valen días; los recuentos y la actividad, solo el mismo día de estudio. */
export const SAVED_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ONLY_TODAY = /^\/api\/decks\/(stats|activity)$/;

/** Si una respuesta guardada aún se puede enseñar. Unos recuentos de otro día dirían «Al día» sin ser verdad. */
export function stillUseful(pathname: string, response: Response, now = new Date()): boolean {
  const savedAt = Date.parse(response.headers.get('date') ?? '');
  return ONLY_TODAY.test(pathname)
    ? savedAt >= studyDayStart(now).getTime()
    : !(savedAt < now.getTime() - SAVED_MAX_AGE_MS);
}

/** Última cuenta que usó este navegador: si cambia, la caché sin conexión ya no es suya. */
const LAST_ACCOUNT_KEY = 'loopdeck_last_sub';
export const lastAccount = () => localStorage.getItem(LAST_ACCOUNT_KEY);

/**
 * Lista blanca de lo que se guarda para consultar sin conexión: los mazos, sus estadísticas y sus
 * notas. Todo lo demás se queda fuera a propósito: la exportación, los documentos, las passkeys,
 * el perfil, la IA, las plantillas y la sesión no deben quedarse en el disco. La cola de estudio
 * (/study) tampoco la guarda el service worker, porque serviría tarjetas ya repasadas: la guarda la app,
 * que sabe cuáles se han respondido (ver savedBatch.ts).
 */
const DECKS = /^\/api\/decks$/;
const STATS = /^\/api\/decks\/stats$/;
const ACTIVITY = /^\/api\/decks\/activity$/;
const NOTES = /^\/api\/decks\/[^/]+\/notes$/;
const NOTE_PAGES = /^\/api\/(?:decks\/[^/]+\/)?notes\/page$/;
const NOTE_TAGS = /^\/api\/(?:decks\/[^/]+\/)?notes\/tags$/;
const CARD_STATES = /^\/api\/decks\/[^/]+\/card-states$/;
const STUDY_NOTES = /^\/api\/decks\/[^/]+\/study-notes$/;
/**
 * La tanda de repaso que guarda la app de un mazo; no es una ruta del servidor. Se tira al cambiar o borrar el
 * mazo; al editar una tarjeta la corrige la propia app, sin dejar sin repaso a los demás mazos.
 */
const savedBatchOf = (deckPath: string) =>
  new RegExp(`^${deckPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/study/saved-(?:batch|answers)$`);
const ONE_DECK = /^\/api\/decks\/[^/]+$/;
const OFFLINE_API_PATHS = [
  DECKS,
  STATS,
  ACTIVITY,
  NOTES,
  NOTE_PAGES,
  NOTE_TAGS,
  CARD_STATES,
  STUDY_NOTES,
];

/** Escrituras que dejan antigua parte de lo guardado: un repaso no toca el contenido de las notas. */
const REVIEW_WRITE = /^\/api\/cards\/[^/]+\/(?:review|restore)$/;
/** Cambia cuántas nuevas salen hoy de un mazo, no sus tarjetas. */
const LIMIT_WRITE = /^(\/api\/decks\/[^/]+)\/new-per-day$/;
const CONTENT_WRITE =
  /^\/api\/(?:decks(?:\/[^/]+(?:\/import)?)?|notes(?:\/[^/]+)?|templates\/import)$/;

/**
 * En qué caché guarda el service worker la respuesta de esta dirección; nulo si no se guarda. Los
 * tramos barajados (`seed`) no se guardan: cada test trae otra semilla, no se volverían a pedir nunca.
 * Sin conexión, el test baraja los tramos sin semilla (ver useStudyNotes).
 */
export function offlineCacheFor({
  pathname,
  searchParams,
}: Pick<URL, 'pathname' | 'searchParams'>): string | null {
  if (!OFFLINE_API_PATHS.some((pattern) => pattern.test(pathname))) return null;
  if (!STUDY_NOTES.test(pathname)) return API_CACHE_NAME;
  if (searchParams.has('seed')) return null;
  return Number(searchParams.get('offset') ?? 0) === 0 ? API_CACHE_NAME : STUDY_CACHE_NAME;
}

/** Rutas guardadas que dejan de valer cuando se escribe en `pathname`; vacío si no afecta a ninguna. */
export function outdatedByWrite(pathname: string): RegExp[] {
  if (REVIEW_WRITE.test(pathname)) return [STATS, ACTIVITY, NOTE_PAGES, CARD_STATES];
  const limited = LIMIT_WRITE.exec(pathname)?.[1];
  if (limited) return [DECKS, STATS, savedBatchOf(limited)];
  if (!CONTENT_WRITE.test(pathname)) return [];
  return ONE_DECK.test(pathname)
    ? [...OFFLINE_API_PATHS, savedBatchOf(pathname)]
    : OFFLINE_API_PATHS;
}

/** Mensaje al service worker: lo que aún esté en camino es de la sesión que se cierra y no se guarda. */
export const FORGET_API = 'FORGET_API';

/** Borra las respuestas de la API guardadas para usar sin conexión. Nunca falla. */
export async function clearOfflineApiCache(): Promise<void> {
  navigator.serviceWorker?.controller?.postMessage({ type: FORGET_API });
  if (typeof caches === 'undefined') return;
  try {
    await Promise.all([caches.delete(API_CACHE_NAME), caches.delete(STUDY_CACHE_NAME)]);
  } catch {
    // Sin acceso a CacheStorage (modo privado, permisos): no hay nada que borrar.
  }
}

/**
 * Apunta qué cuenta está usando el navegador. Si no es la misma que la última (o no hay registro,
 * por ejemplo tras una versión antigua), borra la caché sin conexión antes de que nadie la lea.
 * También vacía la cola de repasos pendientes y los borradores de cualquier otra cuenta.
 */
export async function adoptAccount(subject: string | undefined): Promise<boolean> {
  const previous = lastAccount();
  const changed = previous !== (subject ?? null);
  if (changed) await clearOfflineApiCache();
  // Los repasos pendientes de otra cuenta no se envían con esta sesión: se descartan.
  if (subject) await purgeReviewsExcept(subject);
  if (subject) purgeDraftsExcept(subject);
  if (subject) localStorage.setItem(LAST_ACCOUNT_KEY, subject);
  return changed;
}
