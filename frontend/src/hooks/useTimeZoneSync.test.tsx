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
  send.mockReset().mockResolvedValue();
});

it('sends the zone every time the app opens with a session, whatever another device sent', async () => {
  await open();
  expect(send).not.toHaveBeenCalled();
  await open('ana');
  await open('ana');
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenCalledWith(zone);
});

it('a failure does not reach the person', async () => {
  send.mockRejectedValueOnce(new Error('sin red'));
  await open('ana');
  expect(send).toHaveBeenCalledTimes(1);
});
