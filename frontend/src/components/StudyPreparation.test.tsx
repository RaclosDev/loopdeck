import { act, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareStudyGroup } from '../lib/studyPreparation';
import StudyPreparation from './StudyPreparation';

vi.mock('../lib/studyPreparation', () => ({
  prepareStudyGroup: vi.fn().mockResolvedValue(undefined),
  preparedStudy: () => undefined,
}));
vi.mock('../lib/studyQuery', () => ({ loadStudy: vi.fn().mockResolvedValue({}) }));
vi.mock('../context/AuthContext', () => {
  const user = { id: 'u' };
  return { useAuth: () => ({ user }) };
});
vi.mock('../hooks/useDecks', () => {
  const decks = [{ id: 'deck' }];
  const stats = { deck: { totalCount: 3 } };
  return { useDecks: () => ({ data: decks }), useDeckStats: () => ({ data: stats }) };
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('prepares on entering and on coming back to the app, never by polling', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <StudyPreparation />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(prepareStudyGroup).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
  expect(prepareStudyGroup).toHaveBeenCalledTimes(1);
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  expect(prepareStudyGroup).toHaveBeenCalledTimes(2);
});
