import { StrictMode } from 'react';
import { studyBatchOptions } from '../lib/studyQuery';
import { invalidateStudyData } from '../lib/queryInvalidation';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, expect, it, vi } from 'vitest';
import { studyApi } from '../services/api';
import { setReturningCard, useReturningCards } from '../lib/returningCards';
import { rememberAnswer, savedCards } from '../lib/savedBatch';
import { useStudySession } from './useStudySession';
import type { DueCardDto, StudyBatch } from '../types';

vi.mock('../services/api', () => ({
  studyApi: { getBatch: vi.fn(), reviewCard: vi.fn(), restoreCard: vi.fn() },
}));
vi.mock('../lib/savedBatch', () => ({
  savedCards: vi.fn(async () => []),
  rememberBatch: vi.fn(),
  rememberAnswer: vi.fn(),
}));
const pair = { card: { id: 'one', state: 'new' }, note: { id: 'note' } } as DueCardDto;
const batch = (items = [pair]): StudyBatch => ({
  items,
  counts: { newCount: items.length, learningCount: 0, reviewCount: 0, totalCount: items.length },
  hasMore: false,
});
function session(
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  account?: string,
) {
  return renderHook(() => useStudySession('deck', 'new_first', account), {
    wrapper: ({ children }) => (
      <StrictMode>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </StrictMode>
    ),
  });
}
beforeEach(() => vi.resetAllMocks());

it('retains a failed background review and retries the exact action only once', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ card: pair.card, reviewId: 'action' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));
  expect(result.current.queue).toHaveLength(0);
  expect(result.current.sessionStats.reviewed).toBe(0);
  expect(result.current.saveError).toBe(true);
  await act(() => result.current.retrySave());
  expect(studyApi.reviewCard).toHaveBeenNthCalledWith(
    2,
    'one',
    vi.mocked(studyApi.reviewCard).mock.calls[0][1],
  );
  expect(result.current.sessionStats.reviewed).toBe(1);
  expect(result.current.isComplete).toBe(true);
});

it('advances immediately and accepts the next answer while saves run in order', async () => {
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch([pair, second]))
    .mockResolvedValue(batch([]));
  let confirm!: (value: { card: DueCardDto['card']; reviewId: string }) => void;
  vi.mocked(studyApi.reviewCard).mockReturnValue(
    new Promise((resolve) => {
      confirm = resolve;
    }),
  );
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  let request!: Promise<void>;
  act(() => {
    request = result.current.handleRate(4);
    void result.current.handleRate(4);
  });
  await waitFor(() => expect(studyApi.reviewCard).toHaveBeenCalledTimes(1));
  expect(result.current.queue[0].card.id).toBe('two');
  expect(result.current.isFlipped).toBe(false);
  act(() => result.current.handleFlip());
  act(() => {
    void result.current.handleRate(3);
  });
  expect(result.current.queue).toHaveLength(0);
  expect(studyApi.reviewCard).toHaveBeenCalledTimes(1);
  await act(async () => {
    confirm({ card: pair.card, reviewId: 'action' });
    await request;
  });
  expect(result.current.sessionStats.reviewed).toBe(2);
});

it('one failed save does not stop the session: the next card can be answered', async () => {
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  const third = { ...pair, card: { ...pair.card, id: 'three' } };
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch([pair, second, third]));
  vi.mocked(studyApi.reviewCard).mockRejectedValue(new Error('offline'));
  const { result, unmount } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  for (const next of ['two', 'three']) {
    act(() => result.current.handleFlip());
    await act(() => result.current.handleRate(3));
    expect(result.current.saveError).toBe(true);
    expect(result.current.queue[0].card.id).toBe(next);
  }
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'ok' });
  await act(() => result.current.retrySave());
  expect(result.current.saveError).toBe(false);
  expect(result.current.sessionStats.reviewed).toBe(2);
  unmount();
});

it('retries by itself, waiting longer after each failure', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockRejectedValue(new Error('offline'));
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  vi.useFakeTimers();
  try {
    act(() => result.current.handleFlip());
    await act(() => result.current.handleRate(3));
    const sent = () => vi.mocked(studyApi.reviewCard).mock.calls.length;
    expect(sent()).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(sent()).toBe(2);
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(sent()).toBe(2);
    vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'ok' });
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(sent()).toBe(3);
    expect(result.current.saveError).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('says when the card was answered, not when it was finally sent', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ card: pair.card, reviewId: 'ok' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  const before = Date.now();
  await act(() => result.current.handleRate(3));
  const after = Date.now();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await act(() => result.current.retrySave());
  const answeredAt = Date.parse(vi.mocked(studyApi.reviewCard).mock.calls[1][1].reviewedAt!);
  expect(answeredAt).toBeGreaterThanOrEqual(before);
  expect(answeredAt).toBeLessThanOrEqual(after);
});

it('retries a failed next block without submitting the confirmed review again', async () => {
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch())
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(batch([{ ...pair, card: { ...pair.card, id: 'next' } }]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));
  expect(result.current.loadError).toBe(true);
  await act(() => result.current.loadNext());
  expect(result.current.queue[0].card.id).toBe('next');
  expect(result.current.sessionStats.reviewed).toBe(1);
  expect(studyApi.reviewCard).toHaveBeenCalledTimes(1);
});

it('retains later answers behind a failed write and retries with their original request ids', async () => {
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch([pair, second]))
    .mockResolvedValue(batch([]));
  let reject!: (error: Error) => void;
  vi.mocked(studyApi.reviewCard)
    .mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    )
    .mockResolvedValue({ card: pair.card, reviewId: 'action' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  let request!: Promise<void>;
  act(() => {
    request = result.current.handleRate(4);
  });
  await waitFor(() => expect(studyApi.reviewCard).toHaveBeenCalledTimes(1));
  act(() => result.current.handleFlip());
  act(() => {
    void result.current.handleRate(2);
  });
  await act(async () => {
    reject(new Error('offline'));
    await request;
  });
  expect(result.current.saveError).toBe(true);
  expect(result.current.isComplete).toBe(false);
  expect(result.current.sessionStats.reviewed).toBe(0);
  await act(() => result.current.retrySave());
  const calls = vi.mocked(studyApi.reviewCard).mock.calls;
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[2]).toEqual(['two', expect.objectContaining({ rating: 2 })]);
  expect(calls[2][1].requestId).not.toBe(calls[0][1].requestId);
  expect(result.current.sessionStats).toMatchObject({ reviewed: 2, correct: 1 });
  expect(result.current.isComplete).toBe(true);
});

it('continues saving queued answers after leaving the study screen', async () => {
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch([pair, second]));
  let confirm!: (value: { card: DueCardDto['card']; reviewId: string }) => void;
  vi.mocked(studyApi.reviewCard)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        confirm = resolve;
      }),
    )
    .mockResolvedValue({ card: second.card, reviewId: 'second' });
  const { result, unmount } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  let request!: Promise<void>;
  act(() => {
    request = result.current.handleRate(4);
  });
  await waitFor(() => expect(studyApi.reviewCard).toHaveBeenCalledTimes(1));
  act(() => result.current.handleFlip());
  act(() => {
    void result.current.handleRate(3);
  });
  unmount();
  confirm({ card: pair.card, reviewId: 'first' });
  await request;
  expect(studyApi.reviewCard).toHaveBeenCalledTimes(2);
  expect(studyApi.reviewCard).toHaveBeenLastCalledWith(
    'two',
    expect.objectContaining({ rating: 3 }),
  );
});

it('undo uses the server action and deduplicates a card already returned by the next block', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch());
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
  vi.mocked(studyApi.restoreCard).mockResolvedValue({ card: pair.card, alreadyUndone: false });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));
  await act(() => result.current.handleUndo());
  expect(studyApi.restoreCard).toHaveBeenCalledWith('one', pair.card, 'action');
  expect(result.current.queue).toHaveLength(1);
  expect(result.current.counts.new).toBe(1);
  expect(result.current.sessionStats).toMatchObject({ reviewed: 0, correct: 0 });
});

it('undo shows the returning card while the server answers, and clears it when done', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch());
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
  let answer: (value: { card: typeof pair.card; alreadyUndone: boolean }) => void = () => {};
  vi.mocked(studyApi.restoreCard).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));

  let undo = Promise.resolve();
  act(() => {
    undo = result.current.handleUndo();
  });
  await waitFor(() => expect(studyApi.restoreCard).toHaveBeenCalled());
  expect(result.current.undoing?.card.id).toBe('one');

  await act(async () => {
    answer({ card: pair.card, alreadyUndone: false });
    await undo;
  });
  expect(result.current.undoing).toBeNull();
  expect(result.current.queue[0].card.id).toBe('one');
});

it('reloads authoritative due cards after a replayed undo instead of enqueueing a future card', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
  vi.mocked(studyApi.restoreCard).mockResolvedValue({
    card: { ...pair.card, state: 'review', due: '2099-01-01' },
    alreadyUndone: true,
  });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(4));
  await act(() => result.current.handleUndo());
  expect(result.current.queue).toHaveLength(0);
  expect(result.current.counts.new).toBe(0);
  expect(result.current.isFlipped).toBe(false);
});

it('returns to the restored card first even when a mixed batch omits it', async () => {
  const other = { ...pair, card: { ...pair.card, id: 'other' } };
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch())
    .mockResolvedValueOnce(batch([other]))
    .mockResolvedValue({
      ...batch([other]),
      counts: { ...batch().counts, newCount: 2, totalCount: 2 },
    });
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
  vi.mocked(studyApi.restoreCard).mockResolvedValue({ card: pair.card, alreadyUndone: false });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));
  await act(() => result.current.handleUndo());
  expect(result.current.queue.map((item) => item.card.id)).toEqual(['one', 'other']);
  expect(result.current.counts.new).toBe(2);
});

it('consumes a recent prepared batch once and still refreshes the next block', async () => {
  const client = new QueryClient();
  client.setQueryData(['studyBatch', 'deck', undefined, 'new_first'], batch());
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(studyApi.getBatch).not.toHaveBeenCalled();
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(4));
  expect(studyApi.getBatch).toHaveBeenCalledTimes(1);
  expect(result.current.isComplete).toBe(true);
});

it('does not reuse an expired prepared batch', async () => {
  const client = new QueryClient();
  client.setQueryData(['studyBatch', 'deck', undefined, 'new_first'], batch(), {
    updatedAt: Date.now() - 11_000,
  });
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch([]));
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(studyApi.getBatch).toHaveBeenCalledTimes(1);
  expect(result.current.queue).toHaveLength(0);
});

it('discards prepared notes after an edit invalidates the deck data', async () => {
  const client = new QueryClient();
  client.setQueryData(['studyBatch', 'deck', undefined, 'new_first'], batch());
  await invalidateStudyData(client, 'deck');
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch([]));
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(studyApi.getBatch).toHaveBeenCalledTimes(1);
  expect(result.current.queue).toHaveLength(0);
});

it('cancels an in-flight preparation before edits invalidate its data', async () => {
  const client = new QueryClient();
  let resolve!: (value: StudyBatch) => void;
  vi.mocked(studyApi.getBatch)
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValue(batch([]));
  const preparing = client.prefetchQuery(studyBatchOptions('deck', undefined, 'new_first'));
  await waitFor(() => expect(studyApi.getBatch).toHaveBeenCalledTimes(1));
  await invalidateStudyData(client, 'deck');
  resolve(batch());
  await preparing;
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(studyApi.getBatch).toHaveBeenCalledTimes(2);
  expect(result.current.queue).toHaveLength(0);
});

it('shows two prepared cards while the rest is still loading and preserves the revealed side', async () => {
  const client = new QueryClient();
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  const third = { ...pair, card: { ...pair.card, id: 'three' } };
  client.setQueryData(['studyPreview', 'deck', undefined, 'new_first'], {
    batch: { ...batch([pair, second]), hasMore: true },
    validForMs: 60_000,
  });
  let finish!: (value: StudyBatch) => void;
  vi.mocked(studyApi.getBatch).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.queue).toHaveLength(2);
  act(() => result.current.handleFlip());
  await act(async () => {
    finish(batch([pair, second, third]));
  });
  expect(result.current.queue.map((item) => item.card.id)).toEqual(['one', 'two', 'three']);
  expect(result.current.isFlipped).toBe(true);
});

it('a late background block cannot reinsert a card after rating it', async () => {
  const client = new QueryClient();
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  client.setQueryData(['studyPreview', 'deck', undefined, 'new_first'], {
    batch: { ...batch([pair, second]), hasMore: true },
    validForMs: 60_000,
  });
  let finish!: (value: StudyBatch) => void;
  vi.mocked(studyApi.getBatch)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(4));
  await act(async () => {
    finish(batch([pair, second]));
  });
  expect(result.current.queue.map((item) => item.card.id)).toEqual(['two']);
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(4));
  expect(result.current.isComplete).toBe(true);
  // La tanda entera que canceló la respuesta, su repetición y la de la cola vacía.
  expect(studyApi.getBatch).toHaveBeenCalledTimes(3);
});

it('does not complete from an empty preview that still reports pending cards', async () => {
  const client = new QueryClient();
  client.setQueryData(['studyPreview', 'deck', undefined, 'new_first'], {
    batch: { ...batch([]), hasMore: true },
    validForMs: 60_000,
  });
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch());
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.isComplete).toBe(false);
  expect(result.current.queue).toHaveLength(1);
});

const conflict = () =>
  new AxiosError('conflict', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 409,
  } as AxiosResponse);

it('sends the repetitions of the card shown as expectedReps', async () => {
  const seen = { ...pair, card: { ...pair.card, repetitions: 4 } };
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch([seen]))
    .mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: seen.card, reviewId: 'action' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));
  expect(studyApi.reviewCard).toHaveBeenCalledWith(
    'one',
    expect.objectContaining({ rating: 3, expectedReps: 4 }),
  );
});

it('drops a review rejected with 409 and carries on with the next card without retrying', async () => {
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch([pair, second]))
    .mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard)
    .mockRejectedValueOnce(conflict())
    .mockResolvedValue({ card: second.card, reviewId: 'second' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));
  expect(result.current.saveError).toBe(false);
  expect(result.current.queue.map((item) => item.card.id)).toEqual(['two']);
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(3));
  const calls = vi.mocked(studyApi.reviewCard).mock.calls.map((call) => call[0]);
  expect(calls).toEqual(['one', 'two']);
  expect(result.current.sessionStats.reviewed).toBe(1);
  expect(result.current.isComplete).toBe(true);
});

const failed = (due: Date) => ({
  ...pair.card,
  state: 'learning',
  due: due.toISOString(),
  repetitions: 1,
});

it('puts a failed card back in the queue as soon as its learning step is due', async () => {
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  const third = { ...pair, card: { ...pair.card, id: 'three' } };
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch([pair, second, third]))
    .mockResolvedValue(batch([second, third]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({
    card: failed(new Date(Date.now() - 1000)),
    reviewId: 'action',
  });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(1));
  await waitFor(() =>
    expect(result.current.queue.map((item) => item.card.id)).toEqual(['two', 'one', 'three']),
  );
  expect(result.current.queue[1].card.state).toBe('learning');
});

it('shows on a returning card the intervals it has now, never the ones from before', async () => {
  const seen = { ...pair, intervals: { 3: '10d' } };
  const second = { ...seen, card: { ...pair.card, id: 'two' } };
  vi.mocked(studyApi.getBatch).mockResolvedValue(batch([seen, second]));
  const card = failed(new Date(Date.now() - 1000));
  vi.mocked(studyApi.reviewCard)
    .mockResolvedValueOnce({ card, reviewId: 'a', intervals: { 3: '10m' } })
    // Un servidor anterior no los manda: en blanco, no los antiguos.
    .mockResolvedValueOnce({ card: { ...card, id: 'two' }, reviewId: 'b' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(1));
  await waitFor(() => expect(result.current.queue[1]?.card.state).toBe('learning'));
  expect(result.current.queue[1].intervals).toEqual({ 3: '10m' });
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(1));
  await waitFor(() => expect(result.current.queue[1]?.card.id).toBe('two'));
  expect(result.current.queue[1].intervals).toEqual({});
});

it('waits for the learning step to be due and then requeues the failed card, even with nothing else left', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({
    card: failed(new Date(Date.now() + 1_500)),
    reviewId: 'action',
  });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(1));
  expect(result.current.isComplete).toBe(true);
  expect(result.current.queue).toHaveLength(0);
  await waitFor(() => expect(result.current.queue.map((item) => item.card.id)).toEqual(['one']));
  expect(result.current.isComplete).toBe(false);
  expect(result.current.counts.learning).toBe(1);
});

it('does not requeue a card whose rating was undone or a card that graduated', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({
    card: failed(new Date(Date.now() + 100)),
    reviewId: 'action',
  });
  vi.mocked(studyApi.restoreCard).mockResolvedValue({ card: pair.card, alreadyUndone: true });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(1));
  await act(() => result.current.handleUndo());
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(result.current.queue).toHaveLength(0);
});

it('sends a custom interval as a real "Good" review that stays in the history', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'custom' });
  const { result } = session();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleCustomInterval(3 * 1440));
  expect(studyApi.reviewCard).toHaveBeenCalledTimes(1);
  expect(vi.mocked(studyApi.reviewCard).mock.calls[0][0]).toBe('one');
  expect(vi.mocked(studyApi.reviewCard).mock.calls[0][1]).toMatchObject({
    rating: 3,
    customIntervalMinutes: 3 * 1440,
  });
  expect(result.current.sessionStats).toMatchObject({ reviewed: 1, correct: 1 });
  expect(result.current.undoStack).toHaveLength(1);
});

it('asks again when another part of the app cancels the batch, instead of showing a load error', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(studyApi.getBatch)
    .mockImplementationOnce(() => new Promise(() => undefined))
    .mockResolvedValue(batch());
  const { result } = session(client);
  await act(() => client.cancelQueries());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.loadError).toBe(false);
  expect(result.current.queue).toHaveLength(1);
});

it.each([
  ['comes back within hours', { due: 5 }, 1],
  ['is left to the server when it is far away', { due: 7 }, 0],
  ['never comes back once suspended', { due: 0, suspended: true }, 0],
])('a failed card %s', async (_name, { due, ...card }, waiting) => {
  vi.mocked(studyApi.getBatch).mockResolvedValueOnce(batch()).mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({
    card: { ...failed(new Date(Date.now() + due * 3_600_000)), ...card },
    reviewId: 'action',
  });
  const { result } = session();
  const returning = renderHook(() => useReturningCards(undefined, () => undefined));
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(1));
  await waitFor(() => expect(result.current.isComplete).toBe(true));
  expect(result.current.queue).toHaveLength(0);
  expect(returning.result.current).toHaveLength(waiting);
  act(() => setReturningCard('one', null));
});

it.each([
  [
    'a review due later today is shown first again',
    'review',
    '2026-03-11T02:00:00',
    ['one', 'other'],
  ],
  ['a review of tomorrow is not', 'review', '2026-03-11T04:00:00', ['other']],
  ['nor a learning step still to come', 'relearning', '2026-03-10T21:00:00', ['other']],
])('after undoing, %s', async (_name, state, due, expected) => {
  vi.useFakeTimers({ now: new Date('2026-03-10T20:00:00'), toFake: ['Date'] });
  try {
    const other = { ...pair, card: { ...pair.card, id: 'other' } };
    const card = { ...pair.card, state, due: new Date(due).toISOString() };
    vi.mocked(studyApi.getBatch)
      .mockResolvedValueOnce(batch())
      .mockResolvedValue(batch([other]));
    vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'action' });
    vi.mocked(studyApi.restoreCard).mockResolvedValue({ card, alreadyUndone: false });
    const { result } = session();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.handleFlip());
    await act(() => result.current.handleRate(3));
    await act(() => result.current.handleUndo());
    expect(result.current.queue.map((item) => item.card.id)).toEqual(expected);
  } finally {
    vi.useRealTimers();
  }
});

it('goes on without network with the batch saved in the device, and only without network', async () => {
  vi.mocked(studyApi.getBatch).mockRejectedValue(new Error('offline'));
  vi.mocked(studyApi.reviewCard).mockRejectedValue(new Error('offline'));
  vi.mocked(savedCards).mockResolvedValue([pair]);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const failed = session(undefined, 'ana');
  await waitFor(() => expect(failed.result.current.loadError).toBe(true));
  failed.unmount();

  online.mockReturnValue(false);
  const { result } = session(undefined, 'ana');
  await waitFor(() => expect(result.current.queue).toHaveLength(1));
  expect(result.current.loadError).toBe(false);
  expect(result.current.counts.new).toBe(1);
  act(() => result.current.handleFlip());
  await act(async () => void (await result.current.handleRate(3)));
  expect(rememberAnswer).toHaveBeenCalledWith('ana', 'deck', pair.card);
  expect(result.current.saveError).toBe(true);
  online.mockRestore();
});

it('asks for the counts of the decks when the queue ends, not after every answer', async () => {
  const client = new QueryClient();
  const refetched = vi.spyOn(client, 'invalidateQueries');
  const second = { ...pair, card: { ...pair.card, id: 'two' } };
  vi.mocked(studyApi.getBatch)
    .mockResolvedValueOnce(batch([pair, second]))
    .mockResolvedValue(batch([]));
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: pair.card, reviewId: 'ok' });
  const { result } = session(client);
  await waitFor(() => expect(result.current.loading).toBe(false));
  const counts = () =>
    refetched.mock.calls
      .map(([filters]) => filters!)
      .filter(({ queryKey }) => queryKey?.[0] === 'deckStats')
      .map(({ refetchType }) => refetchType);
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(4));
  expect(counts()).toEqual(['none']);
  act(() => result.current.handleFlip());
  await act(() => result.current.handleRate(4));
  expect(counts()).toEqual(['none', 'active']);
});
