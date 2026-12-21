import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { decksApi } from '../services/api';
import StudyHub from './StudyHub';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn(), getStats: vi.fn(), hasDocument: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));

const open = (newCount: number, totalCount: number) => {
  vi.mocked(decksApi.getStats).mockResolvedValue({
    deck: { newCount, learningCount: 0, reviewCount: 0, totalCount },
  } as never);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/hub/deck']}>
        <Routes>
          <Route path="/hub/:deckId" element={<StudyHub />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
  vi.mocked(decksApi.hasDocument).mockResolvedValue({ hasDocument: false } as never);
});

it('does not say it is ready to review with nothing pending', async () => {
  open(0, 5);
  expect(await screen.findByText('5 tarjetas en este mazo')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Nada pendiente ahora' })).toBeInTheDocument();
  expect(screen.getByText('Al día')).toBeInTheDocument();
  expect(screen.queryByText('Listo para repasar')).toBeNull();
});

it('uses the singular for one card', async () => {
  open(1, 1);
  expect(await screen.findByText('1 tarjeta en este mazo')).toBeInTheDocument();
  expect(screen.getByText('1 pendiente')).toBeInTheDocument();
  expect(screen.getByText('Repasar 1 tarjeta')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Listo para repasar' })).toBeInTheDocument();
});
