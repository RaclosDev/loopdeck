import type { QueryClient } from '@tanstack/react-query';
import { studyApi } from '../services/api';
import type { PreparedStudy } from '../types';

export const previewKey = (deck: string, account: string | undefined, order: string) => [
  'studyPreview',
  deck,
  account,
  order,
];

export function preparedStudy(
  client: QueryClient,
  deck: string,
  account: string | undefined,
  order: string,
) {
  const state = client.getQueryState<PreparedStudy>(previewKey(deck, account, order));
  return state?.data &&
    !state.isInvalidated &&
    Date.now() - state.dataUpdatedAt < state.data.validForMs
    ? state.data
    : undefined;
}

/** Preparaciones en marcha, por mazo, para no pedir dos veces la misma al cambiar de pantalla. */
const underway = new WeakMap<QueryClient, Map<string, Promise<void>>>();
const deckKey = (deck: string, account: string | undefined, order: string) =>
  JSON.stringify(previewKey(deck, account, order));

export const isPreparing = (
  client: QueryClient,
  deck: string,
  account: string | undefined,
  order: string,
) => underway.get(client)?.has(deckKey(deck, account, order)) ?? false;

export function prepareStudyGroup(
  client: QueryClient,
  decks: string[],
  account: string | undefined,
  order: string,
): Promise<void> {
  const group = requestGroup(client, decks, account, order);
  const running = underway.get(client) ?? new Map<string, Promise<void>>();
  underway.set(client, running);
  const settled = group
    .catch(() => undefined)
    .finally(() => {
      for (const deck of decks) {
        const key = deckKey(deck, account, order);
        if (running.get(key) === settled) running.delete(key);
      }
    });
  for (const deck of decks) running.set(deckKey(deck, account, order), settled);
  return group;
}

async function requestGroup(
  client: QueryClient,
  decks: string[],
  account: string | undefined,
  order: string,
) {
  const requestedAt = Date.now();
  const result = await client.fetchQuery({
    queryKey: ['studyPreparation', account, order, decks],
    queryFn: ({ signal }) => studyApi.prepare(decks, order, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  for (const deck of decks) {
    const preview = result[deck];
    if (preview)
      client.setQueryData(previewKey(deck, account, order), preview, { updatedAt: requestedAt });
  }
}
