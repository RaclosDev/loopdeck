import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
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

const show = (address: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[address]}>
        <Browser />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  window.scrollTo = vi.fn();
  vi.mocked(notesApi.getTags).mockResolvedValue([]);
});

it('says how many times each card was failed, and going back to all is one touch', async () => {
  vi.mocked(notesApi.getPage).mockImplementation(
    async (_deck, _page, _search, _tag, failed) =>
      (failed
        ? { items: [row('tres', 3), row('una', 1)], total: 2 }
        : { items: [row('normal')], total: 1 }) as never,
  );
  show('/browser?order=failed');
  expect(await screen.findByText('3 fallos · Mazo · bio')).toBeInTheDocument();
  expect(screen.getByText('1 fallo · Mazo · bio')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Quitar «Las que más fallas»' }));
  expect(await screen.findByText('normal')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText(/fallo/)).toBeNull());
  expect(screen.queryByRole('button', { name: /Las que más fallas/ })).toBeNull();
});

it('a page that does not arrive still lets you go back to the previous one', async () => {
  vi.mocked(notesApi.getPage).mockImplementation(async (_deck, page) => {
    if (page > 0) throw new Error('sin red');
    return { items: [row('guardada')], total: 40 } as never;
  });
  show('/browser?page=1');
  expect(await screen.findByText('No se han podido cargar las tarjetas')).toBeInTheDocument();
  expect(screen.getByText('Página 2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
  expect(await screen.findByText('guardada')).toBeInTheDocument();
});

it('the chosen tag keeps its name when no card has it any more, and a photo is named by its back', async () => {
  const photo = row('x');
  photo.note.fieldsJson = JSON.stringify({ front: '<img src="/f.png">', back: 'Mitocondria' });
  vi.mocked(notesApi.getPage).mockResolvedValue({ items: [photo], total: 1 } as never);
  show('/browser?tag=antigua');
  expect(await screen.findByRole('button', { name: 'Editar «Mitocondria»' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Etiqueta/ })).toHaveTextContent('antigua');
});
