import { useEffect, useRef, useState } from 'react';
import { DEMO } from '../demo/mode';
import type { Note } from '../types';
import { NOTE_DRAFT_PREFIX } from './cardDraft';
import { TOKEN_KEY } from './session';

/** Lo cambiado en una tarjeta y sin guardar. */
export interface NoteDraft {
  noteId: string;
  /** La que tenía la tarjeta al empezar: si ya es otra, se cambió después en otro sitio. */
  version: number | undefined;
  front: string;
  back: string;
  tags: string;
}
type Written = Pick<NoteDraft, 'front' | 'back' | 'tags'>;

const SAVE_AFTER_MS = 500;
/** Con varias fotos ocuparía el sitio de los repasos sin enviar y del borrador de Añadir. */
const MAX_LENGTH = 1_000_000;
const keyOf = (note: Note) => NOTE_DRAFT_PREFIX + note.userId;

function read(note: Note): NoteDraft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(note)) ?? 'null') as NoteDraft | null;
    return saved?.noteId === note.id &&
      [saved.front, saved.back, saved.tags].every((text) => typeof text === 'string')
      ? saved
      : null;
  } catch {
    return null;
  }
}

/** Olvida lo que quedara de esta tarjeta: se ha guardado, descartado o borrado. */
export function forgetNoteDraft(note: Note): void {
  if (read(note)) localStorage.removeItem(keyOf(note));
}

function save(note: Note, version: number | undefined, written: Written): void {
  // Sin sesión no se guarda: «Cerrar sesión» ya lo ha borrado y quedaría para quien entre después.
  if (!localStorage.getItem(TOKEN_KEY)) return;
  const draft: NoteDraft = { noteId: note.id, version, ...written };
  const text = JSON.stringify(draft);
  try {
    if (text.length > MAX_LENGTH) throw new Error('No cabe');
    localStorage.setItem(keyOf(note), text);
  } catch {
    // Mejor sin borrador que con uno antiguo que se tomaría por el último.
    forgetNoteDraft(note);
  }
}

/**
 * Guarda en el dispositivo lo que se va cambiando en una tarjeta, una sola a la vez, y devuelve lo que quedara de la
 * última vez para ofrecerlo. Nunca se aplica solo, y mientras no se elija no se guarda nada encima. Las tarjetas nuevas
 * y la demo no guardan nada.
 */
export function useNoteDraft(
  note: Note | null,
  original: Written,
  written: Written,
  changed: boolean,
) {
  const kept = note?.id && note.userId && !DEMO ? note : null;
  const [found, setFound] = useState<{
    note: Note | null;
    draft: NoteDraft | null;
    /** De qué versión parte lo escrito. */
    version?: number;
  }>({ note: null, draft: null });
  if (kept !== found.note)
    setFound({ note: kept, draft: kept && read(kept), version: kept?.version });
  const { draft: left } = found;
  const offered =
    found.note === kept &&
    left &&
    (left.front !== original.front || left.back !== original.back || left.tags !== original.tags)
      ? left
      : null;
  const waiting = !!offered;

  const latest = useRef(written);
  latest.current = written;
  const { version } = found;
  const { front, back, tags } = written;
  useEffect(() => {
    if (!kept || !changed || waiting) return;
    const write = () => save(kept, version, latest.current);
    const timer = setTimeout(write, SAVE_AFTER_MS);
    window.addEventListener('pagehide', write);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', write);
    };
  }, [kept, changed, waiting, version, front, back, tags]);
  // Se ha vuelto a dejar como estaba: no queda nada que recuperar.
  const wasChanged = useRef(false);
  useEffect(() => {
    if (kept && !waiting && wasChanged.current && !changed) forgetNoteDraft(kept);
    wasChanged.current = !!kept && changed;
  }, [kept, changed, waiting]);

  return {
    draft: offered,
    /** Se sigue con él: parte de la versión de entonces, así que si la tarjeta cambió se volverá a avisar. */
    adopt: () => setFound((current) => ({ ...current, draft: null, version: offered?.version })),
    dismiss: () => setFound((current) => ({ ...current, draft: null })),
  };
}
