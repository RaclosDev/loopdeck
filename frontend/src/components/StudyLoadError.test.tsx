import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import StudyLoadError from './StudyLoadError';
import { savedNoteCount } from '../lib/savedNotes';
import { storedReviews } from '../lib/reviewOutbox';

vi.mock('../lib/savedNotes', () => ({ savedNoteCount: vi.fn() }));
vi.mock('../lib/reviewOutbox', () => ({ storedReviews: vi.fn(async () => []) }));

const network = (online: boolean) =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online) &&
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
const open = (onRetry = vi.fn()) => {
  render(
    <MemoryRouter>
      <StudyLoadError deckId="d" title="Repaso" account="ana" needsNetwork onRetry={onRetry} />
    </MemoryRouter>,
  );
  return onRetry;
};

beforeEach(() => void network(false));
afterEach(() => vi.restoreAllMocks());

it('offers without connection the ways of studying that are saved, and retries when it is back', async () => {
  vi.mocked(savedNoteCount).mockResolvedValue(2);
  const retry = open();
  expect(await screen.findByRole('link', { name: 'Guía' })).toHaveAttribute('href', '/hub/d/guide');
  expect(screen.getByRole('link', { name: 'Test' })).toHaveAttribute('href', '/hub/d/quiz');
  expect(screen.getByRole('heading', { name: 'El repaso necesita conexión' })).toBeInTheDocument();
  act(() => void network(true));
  expect(retry).toHaveBeenCalledOnce();
});

it('says that the answers given here are safe', async () => {
  vi.mocked(savedNoteCount).mockResolvedValue(0);
  vi.mocked(storedReviews).mockResolvedValueOnce([{ deckId: 'd' }] as never);
  open();
  expect(await screen.findByText(/Tus respuestas están guardadas/)).toBeInTheDocument();
});

it('does not send anyone to another error when the deck is not saved', async () => {
  vi.mocked(savedNoteCount).mockResolvedValue(0);
  open();
  await act(async () => {});
  expect(screen.queryByRole('link')).toBeNull();
});

it('with connection a failure is still a failure', () => {
  network(true);
  open();
  expect(screen.getByText('No se han podido cargar las tarjetas')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
});
