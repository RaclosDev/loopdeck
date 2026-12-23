import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import OfflineNotice from '../components/OfflineNotice';
import { createQueryClient } from '../lib/queryClient';
import { decksApi, notesApi, templatesApi } from '../services/api';
import Browser from './Browser';
import Dashboard from './Dashboard';
import StudyGuide from './StudyGuide';
import Templates from './Templates';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn(), getStats: vi.fn(), create: vi.fn() },
  notesApi: { getStudyChunk: vi.fn(), getPage: vi.fn(), getTags: vi.fn(), update: vi.fn() },
  templatesApi: { getAll: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

let online = true;
const setOnline = (value: boolean) => {
  online = value;
  act(() => void window.dispatchEvent(new Event(value ? 'online' : 'offline')));
};
const noNetwork = () => new AxiosError('Network Error', 'ERR_NETWORK');
const deck = { id: 'deck', name: 'Historia' };
const note = {
  id: 'n',
  deckId: 'deck',
  noteType: 'basic',
  tags: '',
  fieldsJson: '{"front":"Pregunta","back":"Respuesta"}',
};

function open(path: string) {
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/browser" element={<Browser />} />
          <Route path="/templates" element={<Templates />} />
          <Route path="/hub/:deckId/guide" element={<StudyGuide />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  vi.resetAllMocks();
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.mocked(decksApi.getAll).mockResolvedValue([deck] as never);
  vi.mocked(decksApi.getStats).mockResolvedValue({});
  vi.mocked(notesApi.getTags).mockResolvedValue([]);
});
afterEach(() => {
  setOnline(true);
  vi.restoreAllMocks();
});

it.each([
  ['/browser', () => vi.mocked(notesApi.getPage), 'No se han podido cargar las tarjetas'],
  ['/templates', () => vi.mocked(templatesApi.getAll), 'No se han podido cargar las plantillas'],
  [
    '/hub/deck/guide',
    () => vi.mocked(notesApi.getStudyChunk),
    'No se han podido cargar las tarjetas',
  ],
])(
  '%s without network or copy shows an error to retry, not an empty list',
  async (path, api, text) => {
    setOnline(false);
    api().mockRejectedValue(noNetwork());
    open(path);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText(/Sin resultados|Aún no hay|No hay plantillas/)).toBeNull();
    api().mockResolvedValue(
      ({
        '/browser': { items: [{ note, state: 'new' }], total: 1 },
        '/hub/deck/guide': { notes: [note], total: 1, next: null },
      }[path] ?? []) as never,
    );
    const retry = screen.getByRole('button', { name: 'Reintentar' });
    // Los modos de estudio se recuperan solos al volver la red; en las listas se pide a mano.
    setOnline(true);
    if (path !== '/hub/deck/guide') fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByText(text)).toBeNull());
  },
);

it('uses the copy the service worker returns while offline', async () => {
  setOnline(false);
  vi.mocked(notesApi.getPage).mockResolvedValue({
    items: [{ note, state: 'new' }],
    total: 1,
  } as never);
  open('/browser');
  expect(await screen.findByText('Pregunta')).toBeInTheDocument();
});

it('keeps the decks already on screen when refreshing them fails', async () => {
  const client = open('/');
  await screen.findByRole('heading', { name: 'Historia' });
  setOnline(false);
  vi.mocked(decksApi.getAll).mockRejectedValue(noNetwork());
  vi.mocked(decksApi.getStats).mockRejectedValue(noNetwork());
  await act(() => client.invalidateQueries());
  expect(screen.getByRole('heading', { name: 'Historia' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('a deck created offline fails at once, says why and can be repeated with the same key', async () => {
  open('/');
  await screen.findByRole('heading', { name: 'Historia' });
  setOnline(false);
  vi.mocked(decksApi.create).mockRejectedValue(noNetwork());
  fireEvent.click(screen.getByRole('button', { name: 'Nuevo mazo' }));
  fireEvent.change(await screen.findByLabelText('Nombre del mazo'), {
    target: { value: 'Química' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('No tienes conexión')),
  );
  expect(await screen.findByLabelText('Nombre del mazo')).toHaveValue('Química');
  setOnline(true);
  vi.mocked(decksApi.create).mockResolvedValue({ id: 'nuevo', name: 'Química' } as never);
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const [first, second] = vi.mocked(decksApi.create).mock.calls;
  expect(first[1]).toBeTruthy();
  expect(second[1]).toBe(first[1]);
});

it('says «Sin conexión» in a region that already existed, and stops when it returns', () => {
  const { container } = render(<OfflineNotice />);
  const region = container.querySelector('[aria-live="polite"]');
  expect(region).toBeEmptyDOMElement();
  setOnline(false);
  expect(region).toHaveTextContent('Sin conexión');
  setOnline(true);
  expect(region).toBeEmptyDOMElement();
});

it('asks before discarding an edited note and keeps it if refused', async () => {
  vi.mocked(notesApi.getPage).mockResolvedValue({
    items: [{ note, state: 'new' }],
    total: 1,
  } as never);
  open('/browser');
  fireEvent.click(await screen.findByRole('button', { name: /^Editar/ }));
  const front = await screen.findByRole('textbox', { name: 'Frente de la tarjeta' });
  front.innerHTML = 'Otra pregunta';
  fireEvent.input(front);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(await screen.findByText('¿Descartar los cambios?')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
  await waitFor(() => expect(screen.queryByText('¿Descartar los cambios?')).toBeNull());
  expect(screen.getByRole('textbox', { name: 'Frente de la tarjeta' }).innerHTML).toBe(
    'Otra pregunta',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }));
  await waitFor(() => expect(screen.queryByText('Editar tarjeta')).toBeNull());
  expect(notesApi.update).not.toHaveBeenCalled();
});
