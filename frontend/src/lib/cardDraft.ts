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
/** Lo cambiado en una tarjeta que ya existe (noteDraft.ts). */
export const NOTE_DRAFT_PREFIX = 'loopdeck_note_draft:';

const hasContent = (draft: CardDraft) =>
  [draft.front, draft.back, draft.massInput, draft.tagInput].some((text) => text.trim() !== '') ||
  draft.importJob !== null;

/**
 * Guarda el borrador de la cuenta, o lo borra si ya no queda nada escrito. Nunca falla: dice si ha cabido.
 */
export function saveDraft(account: string, draft: CardDraft): boolean {
  const key = PREFIX + account;
  try {
    if (hasContent(draft)) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    return true;
  } catch {
    // No cabe (varias fotos): mejor sin borrador que con uno antiguo que se tomaría por el último.
    localStorage.removeItem(key);
    return false;
  }
}

/** Cambia solo la parte «En masa» del borrador guardado, si lo hay: la pantalla puede no estar abierta. */
export function updateMassDraft(
  account: string | undefined,
  change: Partial<Pick<CardDraft, 'massInput' | 'importJob'>>,
): void {
  const saved = account ? loadDraft(account) : null;
  if (account && saved) saveDraft(account, { ...saved, ...change });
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
    if ([PREFIX, NOTE_DRAFT_PREFIX].some((p) => key.startsWith(p) && key !== p + account))
      localStorage.removeItem(key);
}
