import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CountsNotice, LONG_WAIT_MS } from './StudyCounts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it('explains a long wait, and only then', async () => {
  render(<CountsNotice loading error={false} onRetry={vi.fn()} />);
  await wait(LONG_WAIT_MS - 1);
  expect(screen.getByRole('status')).toHaveTextContent('Cargando recuentos…');
  await wait(1);
  expect(screen.getByRole('status')).toHaveTextContent(/puede estar despertando/);
});

it('does not blame the server without network', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  render(<CountsNotice loading error={false} onRetry={vi.fn()} />);
  await wait(LONG_WAIT_MS);
  expect(screen.getByRole('status')).toHaveTextContent('Cargando recuentos…');
});
