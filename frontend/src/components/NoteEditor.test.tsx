import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { purgeDraftsExcept } from '../lib/cardDraft';
import { notesApi } from '../services/api';
import type { Note } from '../types';
import NoteEditor from './NoteEditor';

vi.mock('../services/api', () => ({ notesApi: { update: vi.fn(), create: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

const note = {
  id: 'n',
  userId: 'ana',
  deckId: 'd',
  noteType: 'basic',
  fieldsJson: JSON.stringify({ front: 'Frente', back: 'Dorso' }),
  tags: '',
  version: 3,
} as Note;
const KEY = 'loopdeck_note_draft:ana';
const open = (shown: Note = note) =>
  render(<NoteEditor note={shown} onClose={vi.fn()} onSaved={vi.fn()} />);
const front = () => screen.getByRole('textbox', { name: 'Frente de la tarjeta' });
const write = (text: string) => {
  front().innerHTML = text;
  fireEvent.input(front());
};
/** Se escribe y la pestaña se cierra sin guardar. */
const leave = (text = 'Cambiado') => {
  const { unmount } = open();
  write(text);
  window.dispatchEvent(new Event('pagehide'));
  unmount();
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('loopdeck_jwt_token', 'sesión');
});
afterEach(() => vi.useRealTimers());

it('offers what was left unsaved, without applying it alone', async () => {
  leave();
  open();
  expect(front()).toHaveTextContent('Frente');
  expect(screen.getByRole('status')).toHaveTextContent('cambios sin guardar de la última vez');
  fireEvent.click(screen.getByRole('button', { name: 'Recuperar' }));
  expect(front()).toHaveTextContent('Cambiado');
  expect(screen.queryByRole('button', { name: 'Recuperar' })).toBeNull();
  vi.mocked(notesApi.update).mockResolvedValue({} as Note);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
  expect(vi.mocked(notesApi.update).mock.calls[0][1]).toMatchObject({
    fieldsJson: JSON.stringify({ front: 'Cambiado', back: 'Dorso' }),
  });
});

it('warns when the card was changed afterwards, and can be thrown away', () => {
  leave();
  open({ ...note, version: 4 });
  expect(screen.getByRole('status')).toHaveTextContent('la tarjeta se ha cambiado después');
  fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
  expect(screen.queryByRole('status')).toBeNull();
  expect(localStorage.getItem(KEY)).toBeNull();
});

it('is kept while writing, and goes away if the text is put back or the change is discarded', () => {
  vi.useFakeTimers();
  open();
  write('Otra');
  expect(localStorage.getItem(KEY)).toBeNull();
  act(() => void vi.advanceTimersByTime(600));
  expect(localStorage.getItem(KEY)).toContain('Otra');
  write('Frente');
  expect(localStorage.getItem(KEY)).toBeNull();
  write('Otra más');
  act(() => void vi.advanceTimersByTime(600));
  fireEvent.keyDown(front(), { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
  act(() => void vi.advanceTimersByTime(600));
  expect(localStorage.getItem(KEY)).toBeNull();
});

it('belongs to one card and one account, and is not written without a session', () => {
  leave();
  const { unmount } = open({ ...note, id: 'otra' });
  expect(screen.queryByRole('status')).toBeNull();
  unmount();
  purgeDraftsExcept('ana');
  expect(localStorage.getItem(KEY)).not.toBeNull();
  purgeDraftsExcept('luis');
  expect(localStorage.getItem(KEY)).toBeNull();
  localStorage.removeItem('loopdeck_jwt_token');
  leave();
  expect(localStorage.getItem(KEY)).toBeNull();
});

it('leaves no old copy behind when the new one does not fit', () => {
  open();
  write('Cabe');
  window.dispatchEvent(new Event('pagehide'));
  expect(localStorage.getItem(KEY)).toContain('Cabe');
  write('x'.repeat(1_000_001));
  window.dispatchEvent(new Event('pagehide'));
  expect(localStorage.getItem(KEY)).toBeNull();
});

it('still warns the next time if what was recovered is older than the card', () => {
  leave();
  const { unmount } = open({ ...note, version: 4 });
  fireEvent.click(screen.getByRole('button', { name: 'Recuperar' }));
  window.dispatchEvent(new Event('pagehide'));
  unmount();
  open({ ...note, version: 4 });
  expect(screen.getByRole('status')).toHaveTextContent('la tarjeta se ha cambiado después');
});

it('typing before choosing does not lose what was offered', () => {
  leave();
  const { unmount } = open();
  write('Frente y una letra');
  expect(screen.getByRole('button', { name: 'Recuperar' })).toBeInTheDocument();
  write('Frente');
  window.dispatchEvent(new Event('pagehide'));
  unmount();
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Recuperar' }));
  expect(front()).toHaveTextContent('Cambiado');
});

it('keeps what was left in several cards, and saving one does not lose the others', async () => {
  const other = { ...note, id: 'otra' };
  const leaveIn = (shown: Note, text: string) => {
    const { unmount } = open(shown);
    write(text);
    window.dispatchEvent(new Event('pagehide'));
    unmount();
  };
  leaveIn(note, 'Una');
  leaveIn(other, 'Dos');
  const { unmount } = open();
  fireEvent.click(screen.getByRole('button', { name: 'Recuperar' }));
  expect(front()).toHaveTextContent('Una');
  vi.mocked(notesApi.update).mockResolvedValue({} as Note);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(localStorage.getItem(KEY)).not.toContain('Una'));
  unmount();
  open(other);
  fireEvent.click(screen.getByRole('button', { name: 'Recuperar' }));
  expect(front()).toHaveTextContent('Dos');
});

it('drops the oldest ones when there are too many, and still reads the single one of before', () => {
  const draft = (noteId: string) => ({ noteId, version: 3, front: 'x', back: 'Dorso', tags: '' });
  localStorage.setItem(
    KEY,
    JSON.stringify(Array.from({ length: 20 }, (_, index) => draft(`t${index}`))),
  );
  leave();
  const kept = (JSON.parse(localStorage.getItem(KEY)!) as { noteId: string }[]).map(
    ({ noteId }) => noteId,
  );
  expect(kept).toHaveLength(20);
  expect(kept[0]).toBe('n');
  expect(kept).not.toContain('t19');
  localStorage.setItem(KEY, JSON.stringify(draft('n')));
  open();
  expect(screen.getByRole('button', { name: 'Recuperar' })).toBeInTheDocument();
});
