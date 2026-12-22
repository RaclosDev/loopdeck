import { expect, it, vi } from 'vitest';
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
