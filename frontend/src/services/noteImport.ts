import { notesApi } from './api';
import { UserError } from '../lib/errorMessage';
import type { ImportNoteBody } from '../types';

export interface ImportJob {
  deckId: string;
  notes: ImportNoteBody[];
  saved: number;
  keys: string[];
  /** Conceptos pedidos que la IA no ha devuelto: no se pierden, vuelven a la lista. */
  missing?: string[];
  /** Lo que había en el cuadro y no se ha importado, porque las tarjetas venían de un archivo. */
  kept?: string;
}
const BATCH_SIZE = 100;

/** Tope de la lista que acepta el servidor (AiController). */
export const MAX_MASS_LENGTH = 5000;

const sameConcept = (text: string) =>
  text.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('es');

/** Los conceptos de la lista, uno por línea y sin repetir: «Mitosis» y «mitosis» son el mismo. */
export function listedConcepts(list: string): string[] {
  const concepts = new Map<string, string>();
  for (const line of list.split('\n')) {
    const key = sameConcept(line);
    if (key && !concepts.has(key)) concepts.set(key, line.trim());
  }
  return [...concepts.values()];
}

/** Lo que la IA cambia al devolver un concepto sin dejar de ser el mismo: tildes, viñetas, números, puntos. */
const loosely = (text: string) =>
  sameConcept(text)
    .replace(/^(?:[-*•·–—]\s*|\d+[.)-]\s+)/, '')
    .replace(/[.,;:]+$/, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

/** Los pedidos que no están entre las tarjetas. Si han llegado tantas distintas como conceptos, no falta ninguno. */
export function missingConcepts(asked: string[], job: ImportJob): string[] {
  const made = new Set(
    job.notes.map((note) => loosely((JSON.parse(note.fieldsJson) as { front: string }).front)),
  );
  if (made.size >= asked.length) return [];
  return asked.filter((concept) => !made.has(loosely(concept)));
}

export const importJobOf = (deckId: string, notes: ImportNoteBody[], kept?: string): ImportJob => ({
  deckId,
  notes,
  kept,
  saved: 0,
  keys: Array.from({ length: Math.ceil(notes.length / BATCH_SIZE) }, () => crypto.randomUUID()),
});

export function createImportJob(deckId: string, response: unknown, tags = ''): ImportJob {
  let generated: unknown = response;
  if (typeof generated === 'string') {
    try {
      generated = JSON.parse(generated.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw new UserError('La respuesta no contiene tarjetas válidas. Vuelve a generar.');
    }
  }
  if (!Array.isArray(generated) || generated.length === 0 || generated.length > 1000)
    throw new UserError('No se han recibido tarjetas válidas.');
  const notes = generated.map((value: unknown): ImportNoteBody => {
    if (
      !value ||
      typeof value !== 'object' ||
      !('front' in value) ||
      !('back' in value) ||
      typeof value.front !== 'string' ||
      typeof value.back !== 'string' ||
      !value.front.trim() ||
      !value.back.trim()
    )
      throw new UserError('La respuesta contiene una tarjeta incompleta. Vuelve a generar.');
    const fieldsJson = JSON.stringify({ front: value.front, back: value.back });
    if (fieldsJson.length > 5_000_000)
      throw new UserError('Una de las tarjetas es demasiado grande.');
    return { noteType: 'basic', fieldsJson, tags };
  });
  return importJobOf(deckId, notes);
}

export async function saveImportJob(
  job: ImportJob,
  onProgress: (saved: number, total: number) => void,
) {
  onProgress(job.saved, job.notes.length);
  while (job.saved < job.notes.length) {
    const batch = job.notes.slice(job.saved, job.saved + BATCH_SIZE);
    await notesApi.importBulk(job.deckId, batch, job.keys[Math.floor(job.saved / BATCH_SIZE)]);
    job.saved += batch.length;
    onProgress(job.saved, job.notes.length);
  }
}
