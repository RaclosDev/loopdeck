import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import type { DeckStats } from '../types';
import Dashboard from './Dashboard';

const counts = (reviewCount: number): DeckStats => ({
  newCount: 0,
  learningCount: 0,
  reviewCount,
  totalCount: 9,
});
const server = vi.hoisted(() => ({
  stats: { data: undefined, isLoading: true } as Record<string, unknown>,
}));
vi.mock('../hooks/useDecks', () => ({
  useLimitNewCards: () => ({}),
  useDecks: () => ({
    data: [
      { id: 'a', name: 'Historia' },
      { id: 'b', name: 'Química' },
    ],
    isLoading: false,
  }),
  useDeckStats: () => ({ isError: false, refetch: vi.fn(), ...server.stats }),
  useCreateDeck: () => ({}),
  useDeleteDeck: () => ({}),
  useUpdateDeck: () => ({}),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));

const page = () => (
  <MemoryRouter>
    <Dashboard />
  </MemoryRouter>
);
beforeEach(() => {
  server.stats = { data: undefined, isLoading: true };
});

it('the decks can be opened while their counts are on the way', () => {
  render(page());
  expect(screen.getByRole('link', { name: 'Historia' })).toHaveAttribute('href', '/hub/a');
  expect(screen.getByText('Cargando recuentos…')).toBeInTheDocument();
  expect(screen.queryByText('Recuento no disponible')).toBeNull();
});

it('says that saved counts are being updated and keeps the deck it offers', () => {
  server.stats = {
    data: { a: counts(5), b: counts(2) },
    dataUpdatedAt: 0,
    isFetching: true,
  };
  const { rerender } = render(page());
  expect(screen.getByText(/Actualizando…/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Repasar Historia' })).toBeInTheDocument();

  server.stats = { data: { a: counts(1), b: counts(8) }, dataUpdatedAt: 1, isFetching: false };
  rerender(page());
  expect(screen.queryByText(/Actualizando…/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Repasar Historia' })).toBeInTheDocument();
});

it('says so when the saved counts could not be updated', () => {
  server.stats = { data: { a: counts(5) }, dataUpdatedAt: 0, isFetching: false };
  render(page());
  expect(screen.getByText(/Sin actualizar/)).toBeInTheDocument();
});

it('keeps the open dialog and the height when the counts arrive', async () => {
  const { rerender } = render(page());
  const deck = screen.getByRole('link', { name: 'Historia' });
  fireEvent.click(screen.getByRole('button', { name: 'Opciones del mazo Historia' }));
  fireEvent.click(await screen.findByText('Cambiar nombre'));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();

  server.stats = { data: { a: counts(1), b: counts(8) }, dataUpdatedAt: 1 };
  rerender(page());
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(deck).toBeInTheDocument();
  expect(document.querySelector('.today-sheet')).toHaveClass('is-held');
});

it('a deck the counts do not know yet waits for them while they are being asked', () => {
  server.stats = { data: { a: counts(5) }, dataUpdatedAt: 0, isFetching: true };
  const { rerender } = render(page());
  expect(screen.queryByText('Recuento no disponible')).toBeNull();
  server.stats = { data: { a: counts(5) }, dataUpdatedAt: 1, isFetching: false };
  rerender(page());
  expect(screen.getByText('Recuento no disponible')).toBeInTheDocument();
});
