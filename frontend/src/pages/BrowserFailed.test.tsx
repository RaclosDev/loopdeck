import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { notesApi } from '../services/api';
import Browser from './Browser';

vi.mock('../services/api', () => ({ notesApi: { getPage: vi.fn(), getTags: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('../hooks/useDecks', () => ({
  useDecks: () => ({ data: [{ id: 'deck', name: 'Mazo' }], isLoading: false, isError: false }),
}));

const row = (id: string, lapses?: number) => ({
  note: {
    id,
    deckId: 'deck',
    noteType: 'basic',
    fieldsJson: JSON.stringify({ front: id, back: 'b' }),
    tags: 'bio',
  },
  state: 'review',
  lapses,
});

it('says how many times each card was failed, and going back to all is one touch', async () => {
  window.scrollTo = vi.fn();
  vi.mocked(notesApi.getTags).mockResolvedValue([]);
  vi.mocked(notesApi.getPage).mockImplementation(
    async (_deck, _page, _search, _tag, failed) =>
      (failed
        ? { items: [row('tres', 3), row('una', 1)], total: 2 }
        : { items: [row('normal')], total: 1 }) as never,
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/browser?order=failed']}>
        <Browser />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText('3 fallos · Mazo · bio')).toBeInTheDocument();
  expect(screen.getByText('1 fallo · Mazo · bio')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Quitar «Las que más fallas»' }));
  expect(await screen.findByText('normal')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText(/fallo/)).toBeNull());
  expect(screen.queryByRole('button', { name: /Las que más fallas/ })).toBeNull();
});
