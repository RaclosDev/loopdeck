import { useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { decksApi } from '../services/api';
import { retrySaved } from '../lib/savedDecks';
import { invalidateStudyData } from '../lib/queryInvalidation';
import { createRequestKey } from '../lib/requestKey';
import { Deck } from '../types';

// `isError` de las dos consultas solo es cierto si no hay nada que enseñar: que falle una
// actualización (sin cobertura, por ejemplo) no debe cambiar los mazos ya cargados por un error.

export function useDecks() {
  const { user } = useAuth();
  const query = useQuery<Deck[], Error>({
    queryKey: ['decks', user?.id],
    queryFn: async () => {
      const data = await decksApi.getAll();
      return data;
    },
    staleTime: 5 * 60 * 1000,
    refetchInterval: retrySaved,
  });
  return { ...query, isError: query.isLoadingError };
}

export function useDeckStats() {
  const { user } = useAuth();
  // Una sola petición trae los recuentos de todos los mazos y no depende de la lista de mazos:
  // sale a la vez que ella, no después.
  const query = useQuery({
    queryKey: ['deckStats', user?.id],
    queryFn: async () => {
      const data = await decksApi.getStats();
      return data;
    },
    staleTime: 60 * 1000,
    refetchInterval: retrySaved,
  });
  return { ...query, isError: query.isLoadingError };
}

/** Racha, aciertos y repasos por día. */
export function useActivity() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['activity', user?.id],
    queryFn: () => decksApi.getActivity(),
    staleTime: 60 * 1000,
    refetchInterval: retrySaved,
  });
  return { ...query, isError: query.isLoadingError };
}

export function useCreateDeck() {
  const { user } = useAuth();
  const decksKey = ['decks', user?.id];
  const queryClient = useQueryClient();
  const requestKey = useRef(createRequestKey());
  return useMutation({
    mutationFn: (newDeck: { name: string; description?: string }) =>
      decksApi.create(newDeck, requestKey.current.for(JSON.stringify(newDeck))),
    onMutate: async (newDeck) => {
      await queryClient.cancelQueries({ queryKey: decksKey });
      const previousDecks = queryClient.getQueryData<Deck[]>(decksKey);

      const temporaryId = 'temp-' + Date.now();
      if (previousDecks) {
        queryClient.setQueryData<Deck[]>(decksKey, [
          ...previousDecks,
          {
            ...newDeck,
            id: temporaryId,
            userId: 'temp',
            createdAt: new Date().toISOString(),
          } as Deck,
        ]);
      }

      return { previousDecks, temporaryId };
    },
    onSuccess: (created, _newDeck, context) => {
      requestKey.current.done();
      // El provisional pasa a ser el de verdad sin esperar a que la lista vuelva a cargar.
      queryClient.setQueryData<Deck[]>(decksKey, (decks) =>
        decks?.map((deck) => (deck.id === context.temporaryId ? created : deck)),
      );
    },
    onError: (err, _newDeck, context) => {
      requestKey.current.failed(err);
      if (context?.previousDecks) {
        queryClient.setQueryData(decksKey, context.previousDecks);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: decksKey });
      queryClient.invalidateQueries({ queryKey: ['deckStats'] });
    },
  });
}

export function useDeleteDeck() {
  const { user } = useAuth();
  const decksKey = ['decks', user?.id];
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => decksApi.delete(id),
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: decksKey });
      const previousDecks = queryClient.getQueryData<Deck[]>(decksKey);

      if (previousDecks) {
        queryClient.setQueryData<Deck[]>(
          decksKey,
          previousDecks.filter((d) => d.id !== id),
        );
      }

      return { previousDecks };
    },
    onError: (err, id, context) => {
      if (context?.previousDecks) {
        queryClient.setQueryData(decksKey, context.previousDecks);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: decksKey });
      queryClient.invalidateQueries({ queryKey: ['deckStats'] });
    },
  });
}

export function useUpdateDeck() {
  const { user } = useAuth();
  const decksKey = ['decks', user?.id];
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { name: string; description?: string } }) =>
      decksApi.update(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: decksKey });
      const previousDecks = queryClient.getQueryData<Deck[]>(decksKey);

      if (previousDecks) {
        queryClient.setQueryData<Deck[]>(
          decksKey,
          previousDecks.map((d) => (d.id === id ? { ...d, ...data } : d)),
        );
      }

      return { previousDecks };
    },
    onError: (err, variables, context) => {
      if (context?.previousDecks) {
        queryClient.setQueryData(decksKey, context.previousDecks);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: decksKey });
    },
  });
}

/** Cuántas nuevas salen al día en un mazo. Se ve al momento; los recuentos los da el servidor. */
export function useLimitNewCards() {
  const { user } = useAuth();
  const decksKey = ['decks', user?.id];
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, limit }: { id: string; limit: number | null }) =>
      decksApi.limitNewCards(id, limit),
    onMutate: async ({ id, limit }) => {
      await queryClient.cancelQueries({ queryKey: decksKey });
      const previousDecks = queryClient.getQueryData<Deck[]>(decksKey);
      queryClient.setQueryData<Deck[]>(decksKey, (decks) =>
        decks?.map((deck) => (deck.id === id ? { ...deck, newPerDay: limit } : deck)),
      );
      return { previousDecks };
    },
    onError: (_error, _variables, context) => {
      if (context?.previousDecks) queryClient.setQueryData(decksKey, context.previousDecks);
    },
    onSettled: (_deck, _error, { id }) => {
      queryClient.invalidateQueries({ queryKey: decksKey });
      void invalidateStudyData(queryClient, id);
    },
  });
}
