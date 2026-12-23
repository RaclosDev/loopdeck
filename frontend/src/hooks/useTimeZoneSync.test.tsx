import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountApi } from '../services/api';
import { UNCHANGED_ZONE_DELAY_MS, useTimeZoneSync } from './useTimeZoneSync';

vi.mock('../services/api', () => ({ accountApi: { setTimeZone: vi.fn() } }));
const send = vi.mocked(accountApi.setTimeZone);
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
/** Abre la app, la deja abierta `ms` y la cierra. */
const open = async (account: string | undefined, ms = 0) => {
  const { unmount } = renderHook(() => useTimeZoneSync(account), { wrapper });
  await act(() => vi.advanceTimersByTimeAsync(ms));
  unmount();
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  send.mockReset().mockResolvedValue(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  client.clear();
});

it('sends a new zone at once and leaves the counts alone if the account already had it', async () => {
  const refresh = vi.spyOn(client, 'invalidateQueries');
  const restart = vi.spyOn(client, 'resetQueries');
  await open(undefined, UNCHANGED_ZONE_DELAY_MS);
  expect(send).not.toHaveBeenCalled();
  await open('ana');
  expect(send).toHaveBeenCalledExactlyOnceWith(zone);
  expect(refresh).not.toHaveBeenCalled();
  expect(restart).not.toHaveBeenCalled();
});

it('asks for the counts again when the account had another zone, even late', async () => {
  send.mockResolvedValue(true);
  const queryKey = ['deckStats', 'ana'];
  const restart = vi.spyOn(client, 'resetQueries');
  await open('ana');
  // Aún no habían llegado: los que vengan de camino cuentan con la zona anterior.
  expect(restart).toHaveBeenCalledWith({ queryKey });

  client.setQueryData(queryKey, {});
  await open('ana', UNCHANGED_ZONE_DELAY_MS);
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
});

it('sends the usual zone on every visit too, but after the first screen', async () => {
  await open('ana');
  await open('ana', UNCHANGED_ZONE_DELAY_MS - 1);
  expect(send).toHaveBeenCalledTimes(1);
  await open('ana', UNCHANGED_ZONE_DELAY_MS);
  expect(send).toHaveBeenCalledTimes(2);
});

it('what one account sent does not count for another', async () => {
  await open('ana');
  await open('luis');
  expect(send).toHaveBeenCalledTimes(2);
});

it('a failure does not reach the person and is sent at once the next time', async () => {
  send.mockRejectedValueOnce(new Error('sin red'));
  await open('ana');
  await open('ana');
  expect(send).toHaveBeenCalledTimes(2);
});
