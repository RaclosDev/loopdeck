import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SAVED_AT, isSavedCopy, retrySaved, showSavedDecks } from './savedDecks';
import { studyDayStart } from './studyDay';

const NOW = new Date(2026, 11, 23, 9, 0);
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toUTCString();
const decks = [{ id: 'deck', name: 'Historia' }];
const stats = { deck: { totalCount: 3 } };
let stored: Record<string, { body: unknown; date: string }>;
let client: QueryClient;

const controlledPage = (controller: object | null) =>
  Object.defineProperty(navigator, 'serviceWorker', { value: { controller }, configurable: true });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  client = new QueryClient();
  localStorage.setItem('loopdeck_last_sub', 'ana');
  controlledPage({});
  stored = {
    '/api/decks': { body: decks, date: hoursAgo(1) },
    '/api/decks/stats': { body: stats, date: hoursAgo(1) },
  };
  const match = async (path: string) =>
    stored[path] &&
    new Response(JSON.stringify(stored[path].body), { headers: { date: stored[path].date } });
  vi.stubGlobal('caches', { open: async () => ({ match }) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  localStorage.clear();
});

const shown = (key: string, account = 'ana') => client.getQueryData([key, account]);

it('shows the last visit, marked as old so that it is asked again', async () => {
  await showSavedDecks(client, 'ana');
  expect(shown('decks')).toEqual(decks);
  expect(shown('deckStats')).toEqual(stats);
  expect(isSavedCopy(client.getQueryState(['decks', 'ana'])?.dataUpdatedAt)).toBe(true);
  expect(
    client
      .getQueryCache()
      .find({ queryKey: ['decks', 'ana'] })
      ?.isStaleByTime(300_000),
  ).toBe(true);
});

it('keeps the decks of other days but not their counts', async () => {
  stored['/api/decks'].date = hoursAgo(30);
  stored['/api/decks/stats'].date = hoursAgo(6); // Las 3:00: otro día de estudio.
  await showSavedDecks(client, 'ana');
  expect(shown('decks')).toEqual(decks);
  expect(shown('deckStats')).toBeUndefined();
  client.clear();
  stored['/api/decks'].date = hoursAgo(8 * 24);
  await showSavedDecks(client, 'ana');
  expect(shown('decks')).toBeUndefined();
});

it('never replaces what the server has already answered', async () => {
  client.setQueryData(['decks', 'ana'], []);
  await showSavedDecks(client, 'ana');
  expect(shown('decks')).toEqual([]);
});

it('does not invite to create a first deck because the copy is empty', async () => {
  stored['/api/decks'].body = [];
  await showSavedDecks(client, 'ana');
  expect(shown('decks')).toBeUndefined();
});

it('keeps asking while what is shown is a copy and there is network', () => {
  const state = { dataUpdatedAt: SAVED_AT, data: decks };
  expect(retrySaved({ state })).toBeGreaterThan(0);
  expect(retrySaved({ state: { ...state, dataUpdatedAt: Date.now() } })).toBe(false);
  expect(retrySaved({ state: { dataUpdatedAt: SAVED_AT } })).toBe(false);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValueOnce(false);
  expect(retrySaved({ state })).toBe(false);
});

it('shows nothing of another account', async () => {
  localStorage.setItem('loopdeck_last_sub', 'luis');
  await showSavedDecks(client, 'ana');
  expect(shown('decks')).toBeUndefined();
});

it('starts without it when there is no service worker, no cache or it does not answer', async () => {
  controlledPage(null);
  await showSavedDecks(client, 'ana');
  controlledPage({});
  vi.stubGlobal('caches', { open: () => Promise.reject(new Error('denied')) });
  await showSavedDecks(client, 'ana');
  vi.stubGlobal('caches', { open: () => new Promise(() => undefined) });
  const stuck = showSavedDecks(client, 'ana');
  await vi.advanceTimersByTimeAsync(300);
  await stuck;
  expect(shown('decks')).toBeUndefined();
});

it('the study day starts at four', () => {
  expect(studyDayStart(new Date(2026, 11, 23, 3, 59))).toEqual(new Date(2026, 11, 22, 4));
  expect(studyDayStart(new Date(2026, 11, 23, 4, 0))).toEqual(new Date(2026, 11, 23, 4));
});
