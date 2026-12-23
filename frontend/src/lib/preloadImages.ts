import type { Note } from '../types';
import { cardHtml } from './cardHtml';
import { parseNoteFields } from './noteFields';

type WithPhotos = Pick<Note, 'fieldsJson'>;

/** Con el ahorro de datos activado no se adelanta nada. */
const savingData = () =>
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

function photosOf(note: WithPhotos): string[] {
  return Object.values(parseNoteFields(note.fieldsJson || '{}')).flatMap((field) => {
    // Casi ninguna tarjeta lleva fotos: las demás no se analizan. Las pegadas ya vienen en el texto.
    if (!/https?:/.test(field)) return [];
    // DOMParser no carga nada ni ejecuta nada: solo se leen las direcciones, ya saneadas.
    const { images } = new DOMParser().parseFromString(cardHtml(field), 'text/html');
    return [...images].map(({ src }) => src).filter((src) => /^https?:/.test(src));
  });
}

/** Pide las fotos de una nota antes de enseñarla. */
export function preloadNoteImages(note: WithPhotos | undefined): void {
  if (!note || savingData()) return;
  for (const src of photosOf(note)) new Image().src = src;
}

/** Fotos que se guardan de una vez, y cuántas a la vez: sin quitarle la red a la tarjeta que se está viendo. */
const MAX_KEPT = 200;
const AT_ONCE = 2;

/**
 * Trae las fotos de lo que se guarda para estudiar sin conexión, aunque aún no se hayan visto: las guarda el service
 * worker al pasar por él (ver public/sw.js). Sin service worker no hay dónde guardarlas. Nunca falla.
 */
export async function keepPhotos(notes: WithPhotos[]): Promise<void> {
  if (savingData() || typeof caches === 'undefined' || !navigator.serviceWorker?.controller) return;
  const waiting = [...new Set(notes.flatMap(photosOf))].slice(0, MAX_KEPT);
  const bringSome = async () => {
    for (let src = waiting.shift(); src; src = waiting.shift()) {
      if (await caches.match(src, { ignoreVary: true }).catch(() => undefined)) continue;
      const photo = new Image();
      await new Promise((done) => {
        photo.onload = photo.onerror = done;
        photo.src = src;
      });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, bringSome));
}
