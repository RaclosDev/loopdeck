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

function save(note: Note, written: Written): void {
  // Sin sesión no se guarda: «Cerrar sesión» ya lo ha borrado y quedaría para quien entre después.
  if (!localStorage.getItem(TOKEN_KEY)) return;
  const draft: NoteDraft = { noteId: note.id, version: note.version, ...written };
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
 * última vez para ofrecerlo. Nunca se aplica solo. Las tarjetas nuevas y la demo no guardan nada.
 */
export function useNoteDraft(note: Note | null, written: Written, changed: boolean) {
  const kept = note?.id && note.userId && !DEMO ? note : null;
  const [found, setFound] = useState<{ note: Note | null; draft: NoteDraft | null }>({
    note: null,
    draft: null,
  });
  if (kept !== found.note) setFound({ note: kept, draft: kept && read(kept) });
  const same = (draft: NoteDraft) =>
    draft.front === written.front && draft.back === written.back && draft.tags === written.tags;

  const latest = useRef(written);
  latest.current = written;
  const { front, back, tags } = written;
  useEffect(() => {
    if (!kept || !changed) return;
    const write = () => save(kept, latest.current);
    const timer = setTimeout(write, SAVE_AFTER_MS);
    window.addEventListener('pagehide', write);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', write);
    };
  }, [kept, changed, front, back, tags]);
  // Se ha vuelto a dejar como estaba: no queda nada que recuperar.
  const wasChanged = useRef(false);
  useEffect(() => {
    if (kept && wasChanged.current && !changed) forgetNoteDraft(kept);
    wasChanged.current = !!kept && changed;
  }, [kept, changed]);

  return {
    draft:
      found.note === kept && found.draft && !changed && !same(found.draft) ? found.draft : null,
    dismiss: () => setFound((current) => ({ ...current, draft: null })),
  };
}
