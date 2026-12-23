import type { Card, DueCardDto, Note, StudyBatch } from '../types';
import { DEMO } from '../demo/mode';
import { API_CACHE_NAME, lastAccount } from './offlineCache';
import { canStoreReviews, storedReviews } from './reviewOutbox';
import { TOKEN_KEY } from './session';
import { studyDayStart } from './studyDay';

/**
 * La última tanda de repaso de cada mazo, para seguir sin conexión. Va en la caché de la API: la vacían ya
 * cerrar sesión, cambiar de cuenta y borrar los datos, y el service worker la tira al cambiar o borrar el mazo.
 * Una tarjeta respondida no vuelve a salir, aunque el servidor aún no lo sepa.
 */
const MAX_DECKS = 8;
const PATH = /\/study\/saved-batch$/;

const batchKey = (account: string, deckId: string) =>
  `/api/decks/${encodeURIComponent(deckId)}/study/saved-batch?${new URLSearchParams({ account })}`;
const answersKey = (account: string, deckId: string) =>
  `/api/decks/${encodeURIComponent(deckId)}/study/saved-answers?${new URLSearchParams({ account })}`;

/** Repeticiones que llevaba cada tarjeta al responderla: si vuelve con más, es otro repaso. */
type Answers = Record<string, number>;
const repetitions = (card: Card) => card.repetitions ?? 0;

const available = () => !DEMO && typeof caches !== 'undefined';

const asResponse = (value: unknown) =>
  new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json', date: new Date().toUTCString() },
  });
const savedAt = (response: Response) => Date.parse(response.headers.get('date') ?? '');

/** De una en una: apuntar dos respuestas a la vez perdería la primera. */
let last: Promise<unknown> = Promise.resolve();
function inOrder<T>(action: (cache: Cache) => Promise<T>, fallback: T): Promise<T> {
  const next = last.then(async () => {
    try {
      return available() ? await action(await caches.open(API_CACHE_NAME)) : fallback;
    } catch {
      return fallback; // Sin sitio o sin permiso: se estudia igual, pero con conexión.
    }
  });
  last = next;
  return next;
}

export const rememberBatch = (account: string, deckId: string, batch: StudyBatch) =>
  inOrder(async (cache) => {
    const mine = () => localStorage.getItem(TOKEN_KEY) !== null && lastAccount() === account;
    // Sin service worker la app no abre sin red: no hay para qué guardarla. Las respuestas sí se apuntan siempre:
    // tras una recarga forzada no hay, pero la tanda de antes sigue ahí.
    if (!mine() || !navigator.serviceWorker?.controller) return;
    const key = batchKey(account, deckId);
    await cache.put(key, asResponse(batch.items));
    // La sesión ha podido cerrarse mientras se escribía.
    if (!mine()) return void (await cache.delete(key));
    const saved = (await cache.keys()).filter(({ url }) => PATH.test(new URL(url).pathname));
    if (saved.length <= MAX_DECKS) return;
    const dated = await Promise.all(
      saved.map(async (request) => {
        const response = await cache.match(request);
        return { request, at: response ? savedAt(response) : 0 };
      }),
    );
    dated.sort((a, b) => b.at - a.at);
    await Promise.all(dated.slice(MAX_DECKS).map(({ request }) => cache.delete(request)));
  }, undefined);

const readAnswers = async (cache: Cache, key: string): Promise<Answers> =>
  ((await (await cache.match(key))?.json()) as Answers | undefined) ?? {};

/** `answered: false` al deshacer: la tarjeta vuelve a estar pendiente. */
export const rememberAnswer = (account: string, deckId: string, card: Card, answered = true) =>
  inOrder(async (cache) => {
    const key = answersKey(account, deckId);
    const answers = await readAnswers(cache, key);
    if (answered) answers[card.id] = repetitions(card);
    else delete answers[card.id];
    await cache.put(key, asResponse(answers));
  }, undefined);

/**
 * Tras editar una nota (`note`) o borrarla (`null`), en la tanda del mazo que la tenga. Editar una de huecos puede
 * cambiar qué tarjetas hay: se quita.
 */
export const updateSavedNote = (id: string, note: Note | null) =>
  inOrder(async (cache) => {
    for (const request of await cache.keys()) {
      if (!PATH.test(new URL(request.url).pathname)) continue;
      const response = await cache.match(request);
      if (!response) continue;
      const items = (await response.clone().json()) as DueCardDto[];
      if (!items.some((item) => item.note.id === id)) continue;
      const keep = note && note.noteType !== 'cloze' ? note : null;
      const changed = items.flatMap((item) =>
        item.note.id !== id ? [item] : keep ? [{ ...item, note: { ...item.note, ...keep } }] : [],
      );
      // Con su fecha: sigue siendo la tanda de cuando se pidió.
      await cache.put(
        request,
        new Response(JSON.stringify(changed), { headers: response.headers }),
      );
    }
  }, undefined);

/**
 * Lo que queda por repasar de la tanda guardada hoy; vacío si no hay o si este navegador no puede guardar las
 * respuestas: al cerrar la pestaña se perderían.
 */
export async function savedCards(account: string, deckId: string): Promise<DueCardDto[]> {
  if (!(await canStoreReviews())) return [];
  const waiting = new Set((await storedReviews(account)).map((review) => review.cardId));
  return inOrder(async (cache) => {
    const response = await cache.match(batchKey(account, deckId));
    if (!response || !(savedAt(response) >= studyDayStart(new Date()).getTime() - 999)) return [];
    const answers = await readAnswers(cache, answersKey(account, deckId));
    const items = (await response.json()) as DueCardDto[];
    return items.filter(
      ({ card }) => !waiting.has(card.id) && !(answers[card.id] >= repetitions(card)),
    );
  }, []);
}
