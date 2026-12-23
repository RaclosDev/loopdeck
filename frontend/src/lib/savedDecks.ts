import type { QueryClient } from '@tanstack/react-query';
import { API_CACHE_NAME, lastAccount, stillUseful } from './offlineCache';

/** Leer lo guardado cuesta milisegundos; si el navegador se atasca, se arranca sin ello. */
const READ_LIMIT_MS = 300;

/** Fecha que llevan los datos guardados: siempre antiguos, así que se piden de nuevo al pintarse. */
export const SAVED_AT = 0;
/** Consultas que se enseñan desde la copia del dispositivo. */
export const SAVED_KEYS = ['decks', 'deckStats', 'activity'];
/** Cada cuánto se vuelve a pedir lo que aún es una copia: el servidor puede estar despertando. */
const RETRY_SAVED_MS = 15_000;
/** Para `refetchInterval`. */
export const retrySaved = (query: { state: { dataUpdatedAt: number; data?: unknown } }) =>
  query.state.data !== undefined && isSavedCopy(query.state.dataUpdatedAt) && navigator.onLine
    ? RETRY_SAVED_MS
    : false;
/** Lo que hay en pantalla es la copia del dispositivo: el servidor aún no ha respondido. */
export const isSavedCopy = (dataUpdatedAt: number | undefined) => dataUpdatedAt === SAVED_AT;

async function read(cache: Cache, path: string): Promise<unknown> {
  const response = await cache.match(path, { ignoreVary: true });
  // Leer la caché directamente se salta la caducidad del service worker: se mira aquí.
  return response && stillUseful(path, response) ? response.json() : undefined;
}

/**
 * Al abrir la app, pone en pantalla los mazos y recuentos de la última visita mientras llegan los del
 * servidor. Solo lo que guardó el service worker para esta cuenta, y solo si sigue controlando la página:
 * sin él las escrituras no borran lo antiguo. La cola de repaso no se guarda nunca (ver offlineCache.ts).
 */
export async function showSavedDecks(client: QueryClient, account: string): Promise<void> {
  if (typeof caches === 'undefined' || !navigator.serviceWorker?.controller) return;
  const load = async () => {
    const cache = await caches.open(API_CACHE_NAME);
    return Promise.all(
      ['/api/decks', '/api/decks/stats', '/api/decks/activity'].map((path) => read(cache, path)),
    );
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), READ_LIMIT_MS);
  });
  const saved = await Promise.race([load().catch(() => undefined), limit]);
  clearTimeout(timer);
  // Otra pestaña ha podido cambiar de cuenta, y con ella la caché, mientras se leía.
  if (!saved || !Array.isArray(saved[0]) || lastAccount() !== account) return;
  // Sin mazos no hay nada que adelantar, e invitar a crear el primero sería falso si ya hay en otro sitio.
  if (!saved[0].length) return;
  for (const [index, key] of SAVED_KEYS.entries()) {
    const queryKey = [key, account];
    if (saved[index] && client.getQueryData(queryKey) === undefined)
      client.setQueryData(queryKey, saved[index], { updatedAt: SAVED_AT });
  }
}
