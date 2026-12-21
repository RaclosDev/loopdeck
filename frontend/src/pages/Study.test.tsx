import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../lib/queryClient';
import { requestReload } from '../lib/reloadGuard';
import { decksApi, studyApi } from '../services/api';
import Study from './Study';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn() },
  studyApi: { getBatch: vi.fn(), reviewCard: vi.fn(), restoreCard: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));

const pair = (id: string) => ({
  card: { id, state: 'new', cardOrdinal: 0 },
  note: { id, noteType: 'basic', fieldsJson: `{"front":"Pregunta ${id}","back":"Solución ${id}"}` },
  intervals: { 1: '1m', 2: '6m', 3: '10m', 4: '4d' },
});

beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
  vi.mocked(studyApi.getBatch).mockResolvedValue({
    items: [pair('uno'), pair('dos')],
    counts: { newCount: 2, learningCount: 0, reviewCount: 0 },
    hasMore: false,
  } as never);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={['/study/deck']}>
        <Routes>
          <Route path="/study/:deckId" element={<Study />} />
          <Route path="/hub/:deckId" element={<p>Centro</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: 'Mostrar respuesta' });
});
afterEach(() => vi.useRealTimers());

const show = () => {
  const button = screen.getByRole('button', { name: 'Mostrar respuesta' });
  button.focus();
  fireEvent.click(button);
};
const good = () => screen.getByRole('button', { name: /Bien/ });

it('ignores taps on the ratings until there has been time to see the answer', () => {
  vi.useFakeTimers();
  show();
  const area = good().closest('[style*="pointer-events"]');
  expect(area).toHaveStyle({ pointerEvents: 'none' });
  act(() => void vi.advanceTimersByTime(299));
  expect(area).toHaveStyle({ pointerEvents: 'none' });
  act(() => void vi.advanceTimersByTime(1));
  expect(area).toHaveStyle({ pointerEvents: 'auto' });
});

it('keeps the focus and reads out the answer and the next question', async () => {
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: {}, reviewId: 'r' } as never);
  show();
  expect(screen.getByRole('group', { name: 'Valora tu respuesta' })).toHaveFocus();
  expect(screen.getByText('Respuesta: Solución uno')).toBeInTheDocument();
  good().focus();
  await act(async () => void fireEvent.click(good()));
  expect(await screen.findByText('Pregunta: Pregunta dos')).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Controles de la tarjeta' })).toHaveFocus();
});

it('goes on studying when a save fails, says so, and only stops at the last card', async () => {
  vi.mocked(studyApi.reviewCard).mockRejectedValue(new Error('offline'));
  show();
  fireEvent.click(good());
  expect(await screen.findByText(/Respuestas sin enviar/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mostrar respuesta' })).toBeEnabled();
  show();
  fireEvent.click(good());
  expect(
    await screen.findByRole('heading', { name: 'Faltan respuestas por enviar' }),
  ).toBeVisible();
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ card: {}, reviewId: 'r' } as never);
  vi.mocked(studyApi.getBatch).mockResolvedValue({
    items: [],
    counts: { newCount: 0, learningCount: 0, reviewCount: 0 },
    hasMore: false,
  } as never);
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar ahora' }));
  expect(await screen.findByRole('heading', { name: '¡Sesión completada!' })).toHaveFocus();
});

it('a new version waits until the session is left', async () => {
  const reload = vi.fn();
  requestReload(reload);
  expect(reload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Volver al centro del mazo' }));
  await screen.findByText('Centro');
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
});
