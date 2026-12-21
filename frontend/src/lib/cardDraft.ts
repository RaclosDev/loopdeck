import type { ImportJob } from '../services/noteImport';

/** Lo que hay a medio escribir en Añadir. */
export interface CardDraft {
  deckId: string;
  type: string;
  mode: 'single' | 'mass';
  front: string;
  back: string;
  tags: string[];
  /** Etiqueta escrita que aún no se ha confirmado con Intro o coma. */
  tagInput: string;
  massInput: string;
  /** Importación generada y guardada a medias: al volver se continúa, no se repite. */
  importJob: ImportJob | null;
  /** Clave del último intento de guardar, por si el servidor lo guardó y se perdió la respuesta. */
  attempt: { content: string; key: string } | null;
}

const PREFIX = 'loopdeck_card_draft:';

const hasContent = (draft: CardDraft) =>
  [draft.front, draft.back, draft.massInput, draft.tagInput].some((text) => text.trim() !== '') ||
  draft.importJob !== null;

/** Guarda el borrador de la cuenta, o lo borra si ya no queda nada escrito. Nunca falla. */
export function saveDraft(account: string, draft: CardDraft): void {
  const key = PREFIX + account;
  try {
    if (hasContent(draft)) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
  } catch {
    // No cabe (varias fotos): mejor sin borrador que con uno antiguo que se tomaría por el último.
    localStorage.removeItem(key);
  }
}

export function loadDraft(account: string): CardDraft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + account) ?? 'null') as CardDraft | null;
    if (!saved || typeof saved.front !== 'string' || !Array.isArray(saved.tags)) return null;
    return hasContent(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** Borra los borradores de cualquier cuenta que no sea `account`; sin ella, todos. */
export function purgeDraftsExcept(account?: string): void {
  for (const key of Object.keys(localStorage))
    if (key.startsWith(PREFIX) && key !== PREFIX + account) localStorage.removeItem(key);
}
