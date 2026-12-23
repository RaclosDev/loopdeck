import { act, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareStudyGroup } from '../lib/studyPreparation';
import StudyPreparation from './StudyPreparation';

const counts = vi.hoisted(() => ({ updatedAt: 1 }));
vi.mock('../lib/studyPreparation', () => ({
  prepareStudyGroup: vi.fn().mockResolvedValue(undefined),
  preparedStudy: () => undefined,
  isPreparing: () => false,
}));
vi.mock('../lib/studyQuery', () => ({ loadStudy: vi.fn().mockResolvedValue({}) }));
vi.mock('../context/AuthContext', () => {
  const user = { id: 'u' };
  return { useAuth: () => ({ user }) };
});
vi.mock('../hooks/useDecks', () => {
  const decks = [{ id: 'deck' }];
  const stats = { deck: { totalCount: 3 } };
  return {
    useDecks: () => ({ data: decks }),
    useDeckStats: () => ({ data: stats, dataUpdatedAt: counts.updatedAt }),
  };
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(prepareStudyGroup).mockClear();
  counts.updatedAt = 1;
});
afterEach(() => vi.useRealTimers());

const enter = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <StudyPreparation />
      </MemoryRouter>
    </QueryClientProvider>,
  );

it('prepares on entering and on coming back to the app, never by polling', async () => {
  enter();
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(prepareStudyGroup).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
  expect(prepareStudyGroup).toHaveBeenCalledTimes(1);
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  expect(prepareStudyGroup).toHaveBeenCalledTimes(2);
});

it('prepares nothing from the counts saved on the device', async () => {
  counts.updatedAt = 0;
  enter();
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(prepareStudyGroup).not.toHaveBeenCalled();
});
