import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { decksApi } from '../services/api';
import Stats from './Stats';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn(), getStats: vi.fn(), getActivity: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));

const week = [3, 0, 5, 1, 0, 8, 2].map((reviews, i) => ({ date: `2026-03-0${i + 1}`, reviews }));
const open = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <Stats />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'd', name: 'Historia' }] as never);
  vi.mocked(decksApi.getStats).mockResolvedValue({
    d: { newCount: 2, learningCount: 1, reviewCount: 4, totalCount: 30 },
  });
});

it('shows the streak, the accuracy and the reviews of the day that is touched', async () => {
  vi.mocked(decksApi.getActivity).mockResolvedValue({ streak: 1, accuracy: 91, days: week });
  open();
  expect((await screen.findByText('Racha')).nextElementSibling).toHaveTextContent('1 día');
  expect(screen.getByText('Aciertos, 30 días').nextElementSibling).toHaveTextContent('91 %');
  expect(screen.getByRole('status')).toHaveTextContent('2 hoy');
  // El día sale de la fecha local, no de la medianoche UTC.
  fireEvent.click(screen.getByRole('button', { name: /^viernes,? 6: 8 repasos$/ }));
  expect(screen.getByRole('status')).toHaveTextContent(/^8 el viernes/);
  expect(screen.getByRole('link', { name: 'Historia' })).toHaveAttribute('href', '/hub/d');
});

it('does not invent an accuracy, and keeps the decks if the activity cannot be loaded', async () => {
  vi.mocked(decksApi.getActivity).mockRejectedValueOnce(new Error('500'));
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar tu actividad');
  expect(screen.getByRole('link', { name: 'Historia' })).toBeInTheDocument();
  vi.mocked(decksApi.getActivity).mockResolvedValue({ streak: 0, accuracy: null, days: week });
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect((await screen.findByText('Aciertos, 30 días')).nextElementSibling).toHaveTextContent('—');
});

const never = () => new Promise<never>(() => undefined);

it('shows each part as soon as it arrives', async () => {
  vi.mocked(decksApi.getStats).mockImplementation(never);
  vi.mocked(decksApi.getActivity).mockResolvedValue({ streak: 1, accuracy: 91, days: week });
  const { unmount } = open();
  expect(await screen.findByText('Racha')).toBeInTheDocument();
  expect(screen.getByLabelText('Cargando los mazos')).toBeInTheDocument();
  unmount();

  vi.mocked(decksApi.getStats).mockResolvedValue({
    d: { newCount: 2, learningCount: 1, reviewCount: 4, totalCount: 30 },
  });
  vi.mocked(decksApi.getActivity).mockImplementation(never);
  open();
  expect(await screen.findByRole('link', { name: 'Historia' })).toBeInTheDocument();
  expect(screen.getByLabelText('Cargando tu actividad')).toBeInTheDocument();
});

it('waits to know whether there is anything before showing zeros or an empty page', async () => {
  const empty = { streak: 0, accuracy: null, days: week.map((day) => ({ ...day, reviews: 0 })) };
  vi.mocked(decksApi.getActivity).mockResolvedValue(empty);
  let arrive: (stats: object) => void = () => undefined;
  vi.mocked(decksApi.getStats).mockReturnValue(
    new Promise((resolve) => (arrive = resolve as never)),
  );
  open();
  await waitFor(() => expect(decksApi.getStats).toHaveBeenCalled());
  expect(screen.getByLabelText('Cargando estadísticas')).toBeInTheDocument();
  expect(screen.queryByText('Racha')).toBeNull();
  arrive({ d: { newCount: 0, learningCount: 0, reviewCount: 0, totalCount: 0 } });
  expect(await screen.findByText('Sin datos aún')).toBeInTheDocument();
});

it('leads to the cards that are failed most, only if there are any', async () => {
  vi.mocked(decksApi.getActivity).mockResolvedValue({ streak: 1, accuracy: 91, days: week });
  const { unmount } = open();
  await screen.findByText('Racha');
  expect(screen.queryByRole('link', { name: 'Las que más fallas' })).toBeNull();
  unmount();
  vi.mocked(decksApi.getActivity).mockResolvedValue({
    streak: 1,
    accuracy: 91,
    days: week,
    failed: true,
  });
  open();
  expect(await screen.findByRole('link', { name: 'Las que más fallas' })).toHaveAttribute(
    'href',
    '/browser?order=failed',
  );
});

it('without reviews in thirty days the server leaves the accuracy out', async () => {
  vi.mocked(decksApi.getActivity).mockResolvedValue({ streak: 0, days: week });
  open();
  expect((await screen.findByText('Aciertos, 30 días')).nextElementSibling).toHaveTextContent(
    /^—$/,
  );
});
