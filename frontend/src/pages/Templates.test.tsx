import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { decksApi, templatesApi } from '../services/api';
import StudyHub from './StudyHub';
import Templates from './Templates';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn(), getStats: vi.fn(), hasDocument: vi.fn() },
  templatesApi: { getAll: vi.fn(), import: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

it('opens the new deck even when the list was already loaded without it', async () => {
  const old = { id: 'viejo', name: 'Biología' };
  const added = { id: 'nuevo', name: 'Capitales de Europa' };
  const client = new QueryClient();
  client.setQueryData(['decks', 'u'], [old]);
  vi.mocked(decksApi.getAll).mockResolvedValue([old, added] as never);
  vi.mocked(decksApi.getStats).mockResolvedValue({});
  vi.mocked(decksApi.hasDocument).mockResolvedValue({ hasDocument: false } as never);
  vi.mocked(templatesApi.getAll).mockResolvedValue([
    { id: 't', name: added.name, category: 'Geografía', cardCount: 10 },
  ] as never);
  vi.mocked(templatesApi.import).mockResolvedValue(added as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/templates']}>
        <Routes>
          <Route path="/templates" element={<Templates />} />
          <Route path="/hub/:deckId" element={<StudyHub />} />
          <Route path="/" element={<p>Inicio</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /Añadir/ }));
  expect(await screen.findByRole('heading', { name: added.name, level: 1 })).toBeInTheDocument();
  await waitFor(() => expect(decksApi.getAll).toHaveBeenCalled());
  expect(screen.getByRole('heading', { name: added.name, level: 1 })).toBeInTheDocument();
  expect(toast.error).not.toHaveBeenCalled();
});

it('opens the deck of a template that was already added instead of repeating it', async () => {
  const client = new QueryClient();
  client.setQueryData(['decks', 'u'], [{ id: 'mio', name: 'Capitales de Europa' }]);
  vi.mocked(templatesApi.getAll).mockResolvedValue([
    { id: 't', name: 'Capitales de Europa', cardCount: 10 },
    { id: 'o', name: 'Banderas', cardCount: 12 },
  ] as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Templates />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('link', { name: 'Abrir Capitales de Europa' })).toHaveAttribute(
    'href',
    '/hub/mio',
  );
  expect(screen.queryByRole('button', { name: 'Añadir Capitales de Europa' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Añadir Banderas' })).toBeInTheDocument();
});
