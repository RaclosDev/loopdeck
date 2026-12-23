import { expect, it, vi } from 'vitest';
import api from '../api/client';
import { SAVED_COPY_HEADER } from './offlineCache';
import { isSavedCopy } from './savedDecks';
import { createQueryClient } from './queryClient';

it.each([
  [404, 1],
  [429, 1],
  [503, 2],
])('a %i is asked for %i time(s)', async (status, times) => {
  const client = createQueryClient();
  // fetchQuery no reintenta por defecto: se le pasa la norma de las pantallas.
  const { retry } = client.getDefaultOptions().queries!;
  const queryFn = vi.fn().mockRejectedValue({ response: { status } });
  await expect(
    client.fetchQuery({ queryKey: ['x'], queryFn, retryDelay: 0, retry }),
  ).rejects.toBeTruthy();
  expect(queryFn).toHaveBeenCalledTimes(times);
});

it('what the service worker answers from its copy is still old; what the server answers is not', async () => {
  const client = createQueryClient();
  const headers: Record<string, string> = { [SAVED_COPY_HEADER]: '1' };
  const queryFn = async () => {
    const adapter = async (config: object) =>
      ({ data: [{ id: 'a' }], status: 200, statusText: '', headers, config }) as never;
    return (await api.get('/decks', { adapter })).data;
  };
  const updated = () => client.getQueryState(['decks', 'ana'])?.dataUpdatedAt;
  await client.fetchQuery({ queryKey: ['decks', 'ana'], queryFn });
  expect(isSavedCopy(updated())).toBe(true);
  delete headers[SAVED_COPY_HEADER];
  await client.fetchQuery({ queryKey: ['decks', 'ana'], queryFn });
  expect(isSavedCopy(updated())).toBe(false);
});
