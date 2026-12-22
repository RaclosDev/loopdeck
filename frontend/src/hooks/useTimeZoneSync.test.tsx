import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { accountApi } from '../services/api';
import { useTimeZoneSync } from './useTimeZoneSync';

vi.mock('../services/api', () => ({ accountApi: { setTimeZone: vi.fn() } }));
const send = vi.mocked(accountApi.setTimeZone);
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const open = async (account?: string) => {
  const { unmount } = renderHook(() => useTimeZoneSync(account));
  await act(async () => undefined);
  unmount();
};

beforeEach(() => {
  localStorage.clear();
  send.mockReset().mockResolvedValue();
});

it('sends the zone once per account, and nothing without a session', async () => {
  await open();
  expect(send).not.toHaveBeenCalled();
  await open('ana');
  await open('ana');
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(zone);
  await open('luis');
  expect(send).toHaveBeenCalledTimes(2);
});

it('tries again the next time after a failure, or when the zone changes', async () => {
  send.mockRejectedValueOnce(new Error('sin red'));
  await open('ana');
  await open('ana');
  expect(send).toHaveBeenCalledTimes(2);
  localStorage.setItem('loopdeck_time_zone:ana', 'America/Mexico_City');
  await open('ana');
  expect(send).toHaveBeenCalledTimes(3);
});
