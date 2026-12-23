import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../lib/queryClient';
import { requestReload } from '../lib/reloadGuard';
import { decksApi, notesApi, studyApi } from '../services/api';
import Study from './Study';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn(), getStats: vi.fn() },
  studyApi: { getBatch: vi.fn(), reviewCard: vi.fn(), restoreCard: vi.fn() },
  notesApi: { update: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));

const pair = (id: string) => ({
  card: { id, state: 'new', cardOrdinal: 0 },
  note: {
    id,
    version: 3,
    noteType: 'basic',
    fieldsJson: `{"front":"Pregunta ${id}","back":"Solución ${id}"}`,
  },
  intervals: { 1: '1m', 2: '6m', 3: '10m', 4: '4d' },
});

const open = () =>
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

beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
  vi.mocked(studyApi.getBatch).mockResolvedValue({
    items: [pair('uno'), pair('dos')],
    counts: { newCount: 2, learningCount: 0, reviewCount: 0 },
    hasMore: false,
  } as never);
  open();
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
  expect(await screen.findByRole('heading', { name: 'Sesión completada' })).toHaveFocus();
});

it('a new version waits until the session is left', async () => {
  const reload = vi.fn();
  requestReload(reload);
  expect(reload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Volver al mazo' }));
  await screen.findByText('Centro');
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
});

it('says there is nothing to review instead of celebrating a session that never happened', async () => {
  vi.mocked(studyApi.getBatch).mockResolvedValue({
    items: [],
    counts: { newCount: 0, learningCount: 0, reviewCount: 0 },
    hasMore: false,
  } as never);
  cleanup();
  open();
  expect(await screen.findByRole('heading', { name: 'Al día' })).toBeVisible();
});

it('a double tap on a rating does not show the next answer unread', () => {
  vi.useFakeTimers();
  show();
  act(() => void vi.advanceTimersByTime(300));
  fireEvent.click(good());
  const next = screen.getByRole('button', { name: 'Mostrar respuesta' });
  expect(next).toHaveStyle({ pointerEvents: 'none' });
  act(() => void vi.advanceTimersByTime(300));
  expect(next).toHaveStyle({ pointerEvents: 'auto' });
});

it('says when the failed card comes back instead of celebrating the end', async () => {
  const due = new Date(Date.now() + 60_000).toISOString();
  vi.mocked(studyApi.reviewCard).mockImplementation(
    async (id) => ({ card: { id, state: 'learning', due }, reviewId: id }) as never,
  );
  for (let i = 0; i < 2; i++) {
    show();
    vi.mocked(studyApi.getBatch).mockResolvedValue({
      items: [],
      counts: { newCount: 0, learningCount: 0, reviewCount: 0 },
      hasMore: false,
    } as never);
    fireEvent.click(screen.getByRole('button', { name: /Olvidada/ }));
  }
  expect(await screen.findByRole('heading', { name: 'Hecho por ahora' })).toBeVisible();
  expect(screen.getByText(/2 tarjetas vuelven a partir de las/)).toBeVisible();
});

it('offers the deck with the most cards left when the session ends, and starts it from zero', async () => {
  const empty = { newCount: 0, learningCount: 0, reviewCount: 0, totalCount: 2 };
  vi.mocked(decksApi.getAll).mockResolvedValue([
    { id: 'deck', name: 'Mazo' },
    { id: 'poco', name: 'Poco' },
    { id: 'mucho', name: 'Mucho' },
  ] as never);
  vi.mocked(decksApi.getStats).mockResolvedValue({
    deck: empty,
    poco: { ...empty, newCount: 1 },
    mucho: { ...empty, reviewCount: 9 },
  } as never);
  vi.mocked(studyApi.getBatch).mockResolvedValue({
    items: [],
    counts: { newCount: 0, learningCount: 0, reviewCount: 0 },
    hasMore: false,
  } as never);
  cleanup();
  open();
  const next = await screen.findByRole('link', { name: 'Seguir con Mucho 9' });
  vi.mocked(studyApi.getBatch).mockResolvedValue({
    items: [pair('tres')],
    counts: { newCount: 0, learningCount: 0, reviewCount: 9 },
    hasMore: false,
  } as never);
  fireEvent.click(next);
  expect(await screen.findByRole('button', { name: 'Mostrar respuesta' })).toBeInTheDocument();
  expect(vi.mocked(studyApi.getBatch).mock.lastCall?.[0]).toBe('mucho');
});

const pencil = () => screen.queryByRole('button', { name: 'Corregir la tarjeta' });

it('corrects the card with the answer in sight and goes on with it, also after undoing', async () => {
  vi.mocked(notesApi.update).mockImplementation(
    async (id, changes) => ({ id, noteType: 'basic', ...changes, version: 4 }) as never,
  );
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ reviewId: 'r' } as never);
  vi.mocked(studyApi.restoreCard).mockResolvedValue({ card: pair('uno').card } as never);
  // Antes de ver la respuesta no se puede corregir: enseñaría el dorso.
  expect(pencil()).toBeNull();
  fireEvent.keyDown(document.body, { key: 'e' });
  expect(screen.queryByRole('dialog')).toBeNull();

  show();
  fireEvent.click(pencil()!);
  const back = await screen.findByRole('textbox', { name: 'Dorso de la tarjeta' });
  expect(screen.queryByRole('button', { name: 'Eliminar' })).toBeNull();
  back.innerHTML = 'Corregida';
  fireEvent.input(back);
  // Con el editor abierto, los números no valoran.
  fireEvent.keyDown(back, { key: '3' });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Corregida', { selector: '.flashcard-text *' })).toBeVisible();
  expect(notesApi.update).toHaveBeenCalledWith(
    'uno',
    expect.objectContaining({
      version: 3,
      fieldsJson: JSON.stringify({ front: 'Pregunta uno', back: 'Corregida' }),
    }),
  );
  expect(studyApi.reviewCard).not.toHaveBeenCalled();
  expect(studyApi.getBatch).toHaveBeenCalledTimes(1);

  fireEvent.click(good());
  await vi.waitFor(() => expect(screen.getByRole('button', { name: /Deshacer/ })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: /Deshacer/ }));
  // La tanda que se vuelve a pedir trae aún la versión anterior: manda la corregida.
  await vi.waitFor(() => expect(studyApi.getBatch).toHaveBeenCalledTimes(2));
  expect(
    await screen.findByText('Corregida', { selector: '.flashcard-text *' }),
  ).toBeInTheDocument();
});

it('does not open the editor over the next card if it took long to load', async () => {
  vi.mocked(studyApi.reviewCard).mockResolvedValue({ reviewId: 'r' } as never);
  show();
  fireEvent.click(pencil()!);
  // Aún no ha llegado el editor y ya se ha valorado.
  fireEvent.click(good());
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps what was written when the card was changed elsewhere', async () => {
  vi.mocked(notesApi.update).mockRejectedValue(
    new AxiosError('no', 'ERR', undefined, undefined, {
      status: 409,
      data: { error: 'Se ha cambiado en otro sitio.' },
    } as never),
  );
  show();
  fireEvent.click(pencil()!);
  const back = await screen.findByRole('textbox', { name: 'Dorso de la tarjeta' });
  back.innerHTML = 'Lo mío';
  fireEvent.input(back);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await screen.findByRole('button', { name: 'Guardar' });
  expect(back).toHaveTextContent('Lo mío');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  // Aunque el foco se haya ido del diálogo, las teclas no valoran la tarjeta de detrás.
  fireEvent.keyDown(document.body, { key: '3' });
  expect(studyApi.reviewCard).not.toHaveBeenCalled();
});
