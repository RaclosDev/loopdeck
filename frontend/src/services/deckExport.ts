import type { Deck, StudyNote } from '../types';
import { cardsToCsv } from '../lib/cardsCsv';
import { downloadFile } from '../lib/downloadFile';
import { notesApi } from './api';

/** Descarga las tarjetas de un mazo. Si falla un tramo, falla entera: un archivo a medias parecería completo. */
export async function exportDeck(deck: Deck): Promise<number> {
  const notes = new Map<string, StudyNote>();
  let offset: number | null = 0;
  let total = 0;
  while (offset !== null) {
    const chunk = await notesApi.getStudyChunk(deck.id, { offset, order: 'oldest' });
    for (const note of chunk.notes) notes.set(note.id, note);
    total = chunk.total;
    offset = chunk.next;
  }
  if (notes.size < total) throw new Error('El mazo ha cambiado durante la descarga');
  // Lo que Windows no admite en un nombre de archivo.
  const name =
    deck.name
      .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
      .trim()
      .slice(0, 80) || 'mazo';
  downloadFile(new Blob([cardsToCsv([...notes.values()])], { type: 'text/csv' }), `${name}.csv`);
  return notes.size;
}
