import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { decksApi, notesApi } from '../services/api';
import type { Deck, Note } from '../types';

const DECKS_FRESH_MS = 5 * 60 * 1000;
/** Las notas de un mazo se reutilizan entre modos; al añadir, editar o borrar se invalidan. */
const NOTES_FRESH_MS = 5 * 60 * 1000;

export interface DeckStudyData {
  /** Sin valor si el mazo no existe o no es de esta cuenta. */
  deck?: Deck;
  notes: Note[];
}

/**
 * Lo que necesitan los modos de estudio (guía, explorar, test, test por bloques y tutor): el mazo y
 * todas sus notas. Pide las dos cosas a la vez y las guarda en la caché compartida, así que pasar
 * de un modo a otro no vuelve a descargar el mazo, y la lista de mazos es la misma que ya tiene la
 * pantalla anterior.
 */
export function useDeckStudyLoader() {
  const client = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  return useCallback(
    async (deckId: string): Promise<DeckStudyData> => {
      const [decks, notes] = await Promise.allSettled([
        client.fetchQuery({
          queryKey: ['decks', userId],
          queryFn: () => decksApi.getAll(),
          staleTime: DECKS_FRESH_MS,
        }),
        client.fetchQuery({
          queryKey: ['deckNotes', deckId, userId],
          queryFn: () => notesApi.getByDeck(deckId),
          staleTime: NOTES_FRESH_MS,
        }),
      ]);
      if (decks.status === 'rejected') throw decks.reason;
      const deck = decks.value.find((candidate) => candidate.id === deckId);
      // Un mazo ajeno o borrado hace fallar también la petición de notas: manda que no existe.
      if (!deck) return { notes: [] };
      if (notes.status === 'rejected') throw notes.reason;
      // Copia: cada modo ordena o baraja la lista y la de la caché no debe cambiar.
      return { deck, notes: [...notes.value] };
    },
    [client, userId],
  );
}
