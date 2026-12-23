import { cardsText } from '../lib/countText';
import { isCancel } from 'axios';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { updateMassDraft } from '../lib/cardDraft';
import { errorMessage } from '../lib/errorMessage';
import { invalidateStudyData } from '../lib/queryInvalidation';
import { saveImportJob, type ImportJob } from '../services/noteImport';

interface MassImport {
  account: string | undefined;
  running: boolean;
  /** Generada y sin guardar entera: al repetir se continúa. */
  pending: ImportJob | null;
  progress: { saved: number; total: number } | null;
  /** Sube al terminar cada una, para que la pantalla que esté abierta vacíe la lista. */
  finished: number;
  /** Mazo de la última que ha terminado. */
  finishedDeck: string | null;
  /** Cuántas tarjetas ha creado. */
  created: number;
  /** Los conceptos de la última que la IA no ha definido. */
  missing: string[];
  /** Lo que queda en el cuadro al terminar. */
  left: string;
}

// Fuera del componente: salir de Añadir no detiene la importación, así que al volver hay que verla en
// marcha. Si no, el botón estaría libre y la lista entera se generaría y guardaría otra vez.
let state: MassImport = {
  account: undefined,
  running: false,
  pending: null,
  progress: null,
  finished: 0,
  finishedDeck: null,
  created: 0,
  missing: [],
  left: '',
};
/** La petición a la IA en curso, para poder cancelarla aunque se haya salido y vuelto a entrar. */
let generating: AbortController | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const set = (change: Partial<MassImport>) => {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
};
const progressOf = (job: ImportJob | null) => job && { saved: job.saved, total: job.notes.length };

/**
 * Importación por tandas que se puede retomar donde se quedó: cada tanda lleva su clave, así que
 * repetir una que ya llegó al servidor no duplica tarjetas.
 *
 * @param resumed la que quedó a medias la última vez
 */
export function useMassImport(account: string | undefined, resumed: ImportJob | null) {
  const client = useQueryClient();
  useState(() => {
    if (state.running && state.account === account) return;
    state = { ...state, account, running: false, pending: resumed, progress: progressOf(resumed) };
  });
  const { running, pending, progress, finished, finishedDeck, created, missing, left } =
    useSyncExternalStore(subscribe, () => state);

  /** Continúa la pendiente o empieza la que devuelva `prepare`. */
  const run = async (prepare: (signal: AbortSignal) => Promise<ImportJob>): Promise<void> => {
    if (state.running) return;
    // Si entra otra cuenta mientras tanto, lo que termine aquí ya no es suyo.
    const mine = () => state.account === account;
    let job = state.pending;
    set({ running: true });
    try {
      if (!job) {
        generating = new AbortController();
        job = await prepare(generating.signal);
        generating = null;
      }
      const current = job;
      if (mine()) set({ pending: current });
      await saveImportJob(current, () => {
        if (mine()) set({ progress: progressOf(current) });
      });
      await invalidateStudyData(client, current.deckId);
      toast.success(
        current.notes.length === 1
          ? 'Tarjeta añadida'
          : `${cardsText(current.notes.length)} añadidas`,
      );
      const missing = current.missing ?? [];
      const left = current.kept ?? missing.join('\n');
      updateMassDraft(account, { massInput: left, importJob: null });
      if (mine())
        set({
          running: false,
          pending: null,
          progress: null,
          finished: state.finished + 1,
          finishedDeck: current.deckId,
          created: current.notes.length,
          missing,
          left,
        });
    } catch (error) {
      if (isCancel(error)) {
        if (mine()) set({ running: false });
        return;
      }
      if (job?.saved) await invalidateStudyData(client, job.deckId);
      if (job) updateMassDraft(account, { importJob: job });
      toast.error(errorMessage(error, 'No se han podido guardar todas las tarjetas.'));
      if (mine()) set({ running: false });
    }
  };

  const discard = useCallback(() => set({ pending: null, progress: null }), []);

  const cancel = useCallback(() => generating?.abort(), []);

  return {
    pending,
    running,
    progress,
    finished,
    finishedDeck,
    created,
    missing,
    left,
    run,
    cancel,
    discard,
  };
}
