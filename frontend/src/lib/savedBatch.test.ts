import { beforeEach, expect, it, vi } from 'vitest';
import type { DueCardDto, StudyBatch } from '../types';
import { outdatedByWrite } from './offlineCache';
import { canStoreReviews, storedReviews } from './reviewOutbox';
import { rememberAnswer, rememberBatch, savedCards, updateSavedNote } from './savedBatch';

vi.mock('./reviewOutbox', () => ({
  canStoreReviews: vi.fn(),
  storedReviews: vi.fn(),
  purgeReviewsExcept: vi.fn(),
}));

const stored = new Map<string, Response>();
const cache = {
  put: async (key: string | Request, response: Response) =>
    void stored.set(new URL(typeof key === 'string' ? key : key.url, 'https://x').href, response),
  match: async (key: string | Request) =>
    stored.get(new URL(typeof key === 'string' ? key : key.url, 'https://x').href)?.clone(),
  delete: async (key: string | Request) =>
    stored.delete(new URL(typeof key === 'string' ? key : key.url, 'https://x').href),
  keys: async () => [...stored.keys()].map((url) => ({ url })),
};
const pair = (id: string, repetitions = 1) =>
  ({
    card: { id, state: 'review', repetitions },
    note: { id: `n${id}` },
    intervals: {},
  }) as DueCardDto;
const batch = (...items: DueCardDto[]) => ({ items, hasMore: false }) as unknown as StudyBatch;
const left = async (deck = 'd') => (await savedCards('ana', deck)).map(({ card }) => card.id);

beforeEach(() => {
  stored.clear();
  vi.useRealTimers();
  vi.mocked(canStoreReviews).mockResolvedValue(true);
  vi.mocked(storedReviews).mockResolvedValue([]);
  vi.stubGlobal('caches', { open: async () => cache });
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { controller: {} },
    configurable: true,
  });
  localStorage.setItem('loopdeck_jwt_token', 't');
  localStorage.setItem('loopdeck_last_sub', 'ana');
});

it('gives back the batch of the day without what has been answered here', async () => {
  await rememberBatch('ana', 'd', batch(pair('1'), pair('2'), pair('3')));
  await Promise.all([
    rememberAnswer('ana', 'd', pair('1').card),
    rememberAnswer('ana', 'd', pair('2').card),
  ]);
  expect(await left()).toEqual(['3']);
  // Deshecha, vuelve; y una que el servidor manda con más repasos es otra vuelta.
  await rememberAnswer('ana', 'd', pair('1').card, false);
  await rememberBatch('ana', 'd', batch(pair('1'), pair('2', 2), pair('3')));
  expect(await left()).toEqual(['1', '2', '3']);
});

it('leaves out what is still waiting to be sent', async () => {
  await rememberBatch('ana', 'd', batch(pair('1'), pair('2')));
  vi.mocked(storedReviews).mockResolvedValue([{ cardId: '2' }] as never);
  expect(await left()).toEqual(['1']);
});

it('belongs to one account, one deck and one day, and needs somewhere to keep the answers', async () => {
  await rememberBatch('ana', 'd', batch(pair('1')));
  expect(await savedCards('luis', 'd')).toEqual([]);
  expect(await left('otro')).toEqual([]);
  vi.mocked(canStoreReviews).mockResolvedValue(false);
  expect(await left()).toEqual([]);
  vi.mocked(canStoreReviews).mockResolvedValue(true);
  vi.useFakeTimers({ now: Date.now() + 24 * 60 * 60 * 1000, toFake: ['Date'] });
  expect(await left()).toEqual([]);
});

it('notes the answers after a forced reload, when no service worker controls the page', async () => {
  await rememberBatch('ana', 'd', batch(pair('1'), pair('2')));
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
  await rememberAnswer('ana', 'd', pair('1').card);
  expect(await left()).toEqual(['2']);
  await rememberBatch('ana', 'otro', batch(pair('3')));
  expect(await left('otro')).toEqual([]);
});

it('is not written once the session has ended', async () => {
  localStorage.removeItem('loopdeck_jwt_token');
  await rememberBatch('ana', 'd', batch(pair('1')));
  expect(stored.size).toBe(0);
});

it('keeps the last eight decks', async () => {
  for (let i = 0; i < 10; i++) {
    vi.useFakeTimers({ now: Date.now() + 1000, toFake: ['Date'] });
    await rememberBatch('ana', `d${i}`, batch(pair('1')));
  }
  expect([...stored.keys()].filter((key) => key.includes('saved-batch'))).toHaveLength(8);
  expect(await left('d0')).toEqual([]);
});

it('a corrected card stays corrected, and a deleted one leaves, without losing the other decks', async () => {
  await rememberBatch('ana', 'd', batch(pair('1'), pair('2')));
  await rememberBatch('ana', 'e', batch(pair('3')));
  await updateSavedNote('n1', { id: 'n1', noteType: 'basic', fieldsJson: 'nuevo' } as never);
  await updateSavedNote('n2', null);
  const [only, ...rest] = await savedCards('ana', 'd');
  expect(only.note.fieldsJson).toBe('nuevo');
  expect(rest).toEqual([]);
  expect(await left('e')).toEqual(['3']);
});

it('is thrown away when its deck changes, and only then', () => {
  const clears = (write: string, deck = 'd') =>
    outdatedByWrite(write).some((path) => path.test(`/api/decks/${deck}/study/saved-batch`));
  expect(clears('/api/decks/d')).toBe(true);
  expect(clears('/api/decks/d', 'otro')).toBe(false);
  expect(clears('/api/notes/n')).toBe(false);
  expect(clears('/api/cards/c/review')).toBe(false);
});
