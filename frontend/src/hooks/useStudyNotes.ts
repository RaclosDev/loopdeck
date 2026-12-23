import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { decksApi, notesApi } from '../services/api';
import { keepPhotos } from '../lib/preloadImages';
import { shuffleArray } from '../utils/quizOptions';
import type { Deck, StudyNote, StudyNotesChunk } from '../types';

/** Los tramos se reutilizan entre modos; al añadir, editar o borrar notas se invalidan. */
const FRESH_MS = 5 * 60 * 1000;
/** Notas por delante con las que ya se pide el tramo siguiente, aunque los tramos sean muy cortos. */
const MIN_AHEAD = 5;

type StudyOrder = 'newest' | 'oldest' | 'random';
/** De dónde salen los tramos: un orden del servidor o, con semilla, el mazo barajado por él. */
interface Source {
  order: 'newest' | 'oldest';
  seed?: string;
}

interface Loaded {
  deck: Deck;
  notes: StudyNote[];
  /** Notas del mazo, estén o no cargadas. */
  total: number;
  /** Dónde empieza el tramo siguiente; nulo si ya están todas. */
  next: number | null;
  source: Source;
  chunks: number;
  lastChunk: number;
}

interface Options {
  /** Por dónde va la persona: al acercarse al final de lo cargado se pide el tramo siguiente. */
  position?: number;
  /** Mientras no baste con lo cargado se siguen pidiendo tramos. Función estable. */
  enough?: (notes: StudyNote[], chunks: number) => boolean;
}

const isNetworkFailure = (error: unknown) =>
  !(error as { response?: unknown } | null)?.response && !!error;

/**
 * El mazo y sus notas para los modos de estudio (guía, paseo, tests y tutor), por tramos.
 *
 * El primer tramo es siempre el mismo, sin barajar: es el que comparten todos los modos y el que se
 * guarda para usarlo sin conexión. Un mazo normal cabe entero en él, y se ordena o baraja aquí. Solo
 * si hay más se piden los tramos en el orden del modo; sin red, se sigue con los que haya guardados.
 *
 * Lo cargado no cambia mientras se estudia: los tramos nuevos se añaden al final.
 */
export function useStudyNotes(
  deckId: string,
  order: StudyOrder,
  { position, enough }: Options = {},
) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const failedAt = useRef<number | undefined>(undefined);

  const fetchChunk = useCallback(
    ({ order: sorted, seed }: Source, offset: number) =>
      client.fetchQuery<StudyNotesChunk>({
        queryKey: ['deckNotes', deckId, userId, seed ?? sorted, offset],
        queryFn: () => notesApi.getStudyChunk(deckId, { offset, order: sorted, seed }),
        staleTime: FRESH_MS,
        // Cada test baraja con otra semilla: nadie volverá a pedir esos tramos.
        gcTime: seed ? 0 : undefined,
      }),
    [client, deckId, userId],
  );

  useEffect(() => {
    let current = true;
    setLoaded(null);
    setLoadError(false);
    setMore('idle');

    const load = async (): Promise<Loaded | null> => {
      const [decks, first] = await Promise.allSettled([
        client.fetchQuery({
          queryKey: ['decks', userId],
          queryFn: () => decksApi.getAll(),
          staleTime: FRESH_MS,
        }),
        fetchChunk({ order: 'newest' }, 0),
      ]);
      if (decks.status === 'rejected') throw decks.reason;
      const deck = decks.value.find((candidate) => candidate.id === deckId);
      // Un mazo ajeno o borrado hace fallar también la petición de notas: manda que no existe.
      if (!deck) return null;
      if (first.status === 'rejected') throw first.reason;

      const opened = (chunk: StudyNotesChunk, source: Source, notes: StudyNote[]): Loaded => ({
        deck,
        notes,
        total: chunk.total,
        next: chunk.next,
        source,
        chunks: 1,
        lastChunk: notes.length,
      });
      const { value } = first;
      const asStored = () =>
        opened(
          value,
          { order: 'newest' },
          order === 'random' ? shuffleArray(value.notes) : value.notes,
        );
      if (value.next === null && order === 'oldest')
        return opened(value, { order }, [...value.notes].reverse());
      if (value.next === null || order === 'newest') return asStored();
      const source: Source =
        order === 'random'
          ? { order: 'newest', seed: Math.random().toString(36).slice(2) }
          : { order };
      try {
        const chunk = await fetchChunk(source, 0);
        return opened(chunk, source, chunk.notes);
      } catch (error) {
        if (!isNetworkFailure(error)) throw error;
        return asStored();
      }
    };

    load().then(
      (result) => {
        if (!current) return;
        if (result) {
          setLoaded(result);
          return;
        }
        toast.error('Mazo no encontrado');
        void navigate('/', { replace: true });
      },
      () => current && setLoadError(true),
    );
    return () => {
      current = false;
    };
  }, [client, deckId, userId, order, attempt, fetchChunk, navigate]);

  const loadMore = useCallback(async () => {
    if (!loaded || loaded.next === null) return;
    const { source, next, deck } = loaded;
    setMore('loading');
    try {
      const chunk = await fetchChunk(source, next);
      setLoaded((state) => {
        // Se ha vuelto a cargar mientras tanto, o este tramo ya está puesto.
        if (!state || state.deck !== deck || state.source !== source || state.next !== next)
          return state;
        // Si el mazo ha cambiado entre tramos, una nota puede venir también en el siguiente.
        const known = new Set(state.notes.map((note) => note.id));
        const fresh = chunk.notes.filter((note) => !known.has(note.id));
        return {
          ...state,
          notes: [
            ...state.notes,
            ...(order === 'random' && !source.seed ? shuffleArray(fresh) : fresh),
          ],
          total: chunk.total,
          next: chunk.next,
          chunks: state.chunks + 1,
          lastChunk: chunk.notes.length,
        };
      });
      setMore('idle');
    } catch {
      failedAt.current = position;
      setMore('failed');
    }
  }, [loaded, fetchChunk, order, position]);

  useEffect(() => {
    if (!loaded || loaded.next === null || more === 'loading') return;
    // Un tramo que ha fallado se vuelve a pedir solo cuando la persona avanza, no en bucle.
    if (more === 'failed' && failedAt.current === position) return;
    const { notes, chunks, lastChunk } = loaded;
    const ahead = position === undefined ? Infinity : notes.length - position;
    const near = ahead <= Math.max(MIN_AHEAD, Math.ceil(lastChunk / 4));
    if (near || (enough && !enough(notes, chunks))) void loadMore();
  }, [loaded, more, position, enough, loadMore]);

  useEffect(() => {
    if (more !== 'failed') return;
    const retry = () => setMore('idle');
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [more]);

  // Lo cargado se puede seguir estudiando sin conexión: también sus fotos.
  const loadedNotes = loaded?.notes;
  useEffect(() => {
    if (loadedNotes) void keepPhotos(loadedNotes);
  }, [loadedNotes]);

  const hasMore = !!loaded && loaded.next !== null;
  return {
    /** Sin valor mientras carga o si no se ha podido cargar. */
    deck: loaded?.deck,
    notes: loaded?.notes ?? NO_NOTES,
    total: hasMore ? loaded.total : (loaded?.notes.length ?? 0),
    chunks: loaded?.chunks ?? 0,
    hasMore,
    loadError,
    moreFailed: more === 'failed',
    /** Vuelve a pedir el tramo que ha fallado. */
    loadMore,
    /** Empieza de nuevo tras un fallo del primer tramo. */
    retry: () => setAttempt((count) => count + 1),
  };
}

const NO_NOTES: StudyNote[] = [];
