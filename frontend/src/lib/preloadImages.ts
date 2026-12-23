import type { Note } from '../types';
import { cardHtml } from './cardHtml';
import { parseNoteFields } from './noteFields';

/** Pide las fotos de una nota antes de enseñarla. Con el ahorro de datos activado no adelanta nada. */
export function preloadNoteImages(note: Pick<Note, 'fieldsJson'> | undefined): void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (!note || connection?.saveData) return;
  for (const field of Object.values(parseNoteFields(note.fieldsJson || '{}'))) {
    // Casi ninguna tarjeta lleva fotos: las demás no se analizan. Las pegadas ya vienen en el texto.
    if (typeof field !== 'string' || !/https?:/.test(field)) continue;
    // DOMParser no carga nada ni ejecuta nada: solo se leen las direcciones, ya saneadas.
    const { images } = new DOMParser().parseFromString(cardHtml(field), 'text/html');
    for (const { src } of images) if (/^https?:/.test(src)) new Image().src = src;
  }
}
