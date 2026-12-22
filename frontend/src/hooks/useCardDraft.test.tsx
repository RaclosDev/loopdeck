import { renderHook } from '@testing-library/react';
import toast from 'react-hot-toast';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadDraft, saveDraft, type CardDraft } from '../lib/cardDraft';
import { useDraftSaving } from './useCardDraft';

vi.mock('react-hot-toast', () => ({ default: vi.fn() }));

const draft = (front: string): CardDraft => ({
  deckId: 'deck',
  type: 'basic',
  mode: 'single',
  front,
  back: '',
  tags: [],
  tagInput: '',
  massInput: '',
  importJob: null,
  attempt: null,
});
const tab = (front: string) =>
  renderHook(({ text }) => useDraftSaving('ana', draft(text)), { initialProps: { text: front } });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem('loopdeck_jwt_token', 'sesión');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('saves at once when the system hides the app', () => {
  const { rerender } = tab('');
  rerender({ text: 'a medias' });
  expect(loadDraft('ana')).toBeNull();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(loadDraft('ana')?.front).toBe('a medias');
});

it('a tab where nothing was written does not delete the draft of another', () => {
  const { unmount } = tab('');
  saveDraft('ana', draft('en la otra'));
  vi.advanceTimersByTime(1_000);
  unmount();
  expect(loadDraft('ana')?.front).toBe('en la otra');
});

it('a recovered draft that is sent without touching it keeps the key that avoids a duplicate', () => {
  const recovered = draft('recuperado');
  saveDraft('ana', recovered);
  const { rerender, unmount } = renderHook((props: CardDraft) => useDraftSaving('ana', props), {
    initialProps: recovered,
  });
  rerender({ ...recovered, attempt: { content: 'recuperado', key: 'clave' } });
  unmount();
  expect(loadDraft('ana')?.attempt?.key).toBe('clave');
});

it('says once that it does not fit, and does not keep the old one as if it were the last', () => {
  saveDraft('ana', draft('antiguo'));
  const { rerender } = tab('antiguo');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('lleno', 'QuotaExceededError');
  });
  for (const text of ['una foto', 'otra foto']) {
    rerender({ text });
    vi.advanceTimersByTime(400);
  }
  expect(loadDraft('ana')).toBeNull();
  expect(toast).toHaveBeenCalledTimes(1);
});
