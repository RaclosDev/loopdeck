import type { StudyNotesChunk } from '../types';
import { API_CACHE_NAME, stillUseful } from './offlineCache';

/** Cuántas tarjetas del mazo hay guardadas en el dispositivo para estudiar sin conexión. */
export async function savedNoteCount(deckId: string): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  const path = `/api/decks/${deckId}/study-notes`;
  try {
    const cache = await caches.open(API_CACHE_NAME);
    const response = await cache.match(`${path}?offset=0`, { ignoreVary: true });
    if (!response || !stillUseful(path, response)) return 0;
    return ((await response.json()) as StudyNotesChunk).notes.length;
  } catch {
    return 0;
  }
}
