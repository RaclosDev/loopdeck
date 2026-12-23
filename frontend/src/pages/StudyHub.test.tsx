import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { decksApi } from '../services/api';
import StudyHub from './StudyHub';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn(), getStats: vi.fn(), hasDocument: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

const open = (
  newCount: number,
  totalCount: number,
  noteCount?: number,
  client = new QueryClient(),
) => {
  vi.mocked(decksApi.getStats).mockResolvedValue({
    deck: { newCount, learningCount: 0, reviewCount: 0, totalCount, noteCount },
  } as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/hub/deck']}>
        <Routes>
          <Route path="/hub/:deckId" element={<StudyHub />} />
          <Route path="/" element={<p>Inicio</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
  vi.mocked(decksApi.hasDocument).mockResolvedValue({ hasDocument: false } as never);
});

it('does not offer a review with nothing pending', async () => {
  open(0, 5);
  expect(await screen.findByRole('link', { name: '5 tarjetas' })).toBeInTheDocument();
  expect(screen.getByText('Al día')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Repasar/ })).toBeNull();
});

it('uses the singular for one card', async () => {
  open(1, 1);
  expect(await screen.findByRole('link', { name: '1 tarjeta' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Repasar 1 tarjeta' })).toHaveAttribute(
    'href',
    '/study/deck',
  );
});

it('keeps every way of studying, adding, browsing and managing the deck', async () => {
  open(1, 1);
  await screen.findByRole('link', { name: '1 tarjeta' });
  for (const [name, href] of [
    ['Guía', '/hub/deck/guide'],
    ['Paseo', '/hub/deck/explore'],
    ['Test', '/hub/deck/quiz'],
    ['Test por bloques', '/hub/deck/chunked'],
    ['Tutor IA', '/hub/deck/tutor'],
    ['Añadir', '/add/deck'],
    ['1 tarjeta', '/browser?deck=deck'],
  ])
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  expect(screen.getByRole('button', { name: /Añadir apuntes/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Opciones del mazo Mazo' }));
  expect(await screen.findByText('Cambiar nombre')).toBeInTheDocument();
  expect(screen.getByText('Eliminar mazo')).toBeInTheDocument();
});

it('goes back to the list, without calling it missing, when the deck is deleted here', async () => {
  vi.mocked(decksApi.delete).mockResolvedValue(undefined);
  open(1, 1);
  fireEvent.click(await screen.findByRole('button', { name: 'Opciones del mazo Mazo' }));
  fireEvent.click(await screen.findByText('Eliminar mazo'));
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
  expect(await screen.findByText('Inicio')).toBeInTheDocument();
  await waitFor(() => expect(decksApi.delete).toHaveBeenCalledWith('deck'));
  expect(toast.error).not.toHaveBeenCalled();
});

it('explains why there are no tests with a single card', async () => {
  vi.mocked(decksApi.getStats).mockReset();
  open(1, 1, 1);
  await screen.findByRole('link', { name: '1 tarjeta' });
  for (const name of [/^Test Desde 2/, /^Test por bloques/])
    expect(screen.getByRole('button', { name })).toBeDisabled();
  expect(screen.getByRole('link', { name: 'Guía' })).toBeInTheDocument();
});

it('counts the cards as they are written: one with reverse is one, reviewed twice', async () => {
  open(24, 24, 12);
  expect(await screen.findByRole('link', { name: '12 tarjetas' })).toHaveAttribute(
    'href',
    '/browser?deck=deck',
  );
  expect(screen.getByRole('link', { name: 'Hacer 24 repasos' })).toBeInTheDocument();
});

it('a deck missing from the copy of the device is not called deleted: it could not be checked', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['decks', 'u'], [{ id: 'otro', name: 'Otro' }], { updatedAt: 0 });
  vi.mocked(decksApi.getAll).mockRejectedValue(new Error('sin red'));
  open(1, 1, undefined, client);
  expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  expect(screen.queryByText(/no encontrado/i)).toBeNull();
});

it('does not offer adding notes when it could not check whether the deck already has some', async () => {
  vi.mocked(decksApi.hasDocument).mockRejectedValueOnce(new Error('500'));
  vi.mocked(decksApi.hasDocument).mockResolvedValue({ hasDocument: true });
  open(1, 1, undefined, new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  const unknown = await screen.findByRole('button', { name: /Apuntes No cargan/ });
  expect(screen.queryByRole('button', { name: /Añadir apuntes/ })).toBeNull();
  fireEvent.click(unknown);
  expect(await screen.findByRole('button', { name: 'Apuntes' })).toBeEnabled();
});
