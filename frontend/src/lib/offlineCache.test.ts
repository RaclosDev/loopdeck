import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adoptAccount,
  clearOfflineApiCache,
  offlineCacheFor,
  outdatedByWrite,
  API_CACHE_NAME,
  STUDY_CACHE_NAME,
} from './offlineCache';

describe('clearOfflineApiCache', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deletes the API cache of the service worker', async () => {
    const remove = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', { delete: remove });
    await clearOfflineApiCache();
    expect(remove).toHaveBeenCalledWith(API_CACHE_NAME);
    expect(remove).toHaveBeenCalledWith(STUDY_CACHE_NAME);
  });

  it('never throws when CacheStorage fails or is missing', async () => {
    vi.stubGlobal('caches', { delete: vi.fn().mockRejectedValue(new Error('denied')) });
    await expect(clearOfflineApiCache()).resolves.toBeUndefined();
    vi.stubGlobal('caches', undefined);
    await expect(clearOfflineApiCache()).resolves.toBeUndefined();
  });
});

const cacheOf = (path: string) => offlineCacheFor(new URL(path, 'https://loopdeck.test'));

describe('offlineCacheFor', () => {
  it('allows only decks, their stats and their notes', () => {
    for (const path of [
      '/api/decks',
      '/api/decks/stats',
      '/api/decks/d1/notes',
      '/api/decks/d1/notes/page',
      '/api/decks/d1/notes/tags',
      '/api/decks/d1/card-states',
      '/api/decks/d1/study-notes?offset=0',
      '/api/decks/d1/study-notes?offset=0&order=oldest',
    ])
      expect(cacheOf(path), path).toBe(API_CACHE_NAME);
  });

  it('keeps the later chunks of a big deck apart, and never a shuffled one', () => {
    expect(cacheOf('/api/decks/d1/study-notes?offset=200')).toBe(STUDY_CACHE_NAME);
    for (const offset of [0, 200])
      expect(cacheOf(`/api/decks/d1/study-notes?offset=${offset}&seed=a1`)).toBeNull();
  });

  it('never stores the study queue, exports, documents, passkeys, profile, AI or auth', () => {
    for (const path of [
      '/api/decks/d1/study',
      '/api/decks/d1/study/batch',
      '/api/study/prepare',
      '/api/users/me/export',
      '/api/users/me',
      '/api/users/me/passkeys',
      '/api/decks/d1/document',
      '/api/decks/d1/document/info',
      '/api/ai/definition',
      '/api/auth/refresh',
      '/api/templates',
      '/api//decks',
      '/api/decks/',
      '/api/decks/d1',
      '/api/decks/d1/notes/extra',
    ])
      expect(cacheOf(path), path).toBeNull();
  });
});

describe('adoptAccount', () => {
  const remove = vi.fn().mockResolvedValue(true);
  beforeEach(() => {
    localStorage.clear();
    remove.mockClear();
    vi.stubGlobal('caches', { delete: remove });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the cache for the same account and wipes it when the account changes', async () => {
    await adoptAccount('a');
    remove.mockClear();
    expect(await adoptAccount('a')).toBe(false);
    expect(remove).not.toHaveBeenCalled();
    expect(await adoptAccount('b')).toBe(true);
    expect(remove).toHaveBeenCalledWith(API_CACHE_NAME);
    expect(localStorage.getItem('loopdeck_last_sub')).toBe('b');
  });

  it('wipes the cache when this browser has no record of a previous account', async () => {
    expect(await adoptAccount('a')).toBe(true);
    expect(remove).toHaveBeenCalledWith(API_CACHE_NAME);
  });
});

it('limiting the new cards of a deck drops its counts and its saved batch, not the notes', () => {
  const drops = (path: string) =>
    outdatedByWrite('/api/decks/d1/new-per-day').some((pattern) => pattern.test(path));
  expect(drops('/api/decks')).toBe(true);
  expect(drops('/api/decks/stats')).toBe(true);
  expect(drops('/api/decks/d1/study/saved-batch')).toBe(true);
  expect(drops('/api/decks/d2/study/saved-batch')).toBe(false);
  expect(drops('/api/decks/d1/notes/page')).toBe(false);
});
