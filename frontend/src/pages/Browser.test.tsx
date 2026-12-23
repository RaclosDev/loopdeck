import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import toast from 'react-hot-toast';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { notesApi } from '../services/api';
import Browser from './Browser';

vi.mock('../services/api', () => ({
  notesApi: { getPage: vi.fn(), getTags: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('../hooks/useDecks', () => ({
  useDecks: () => ({
    data: [{ id: 'deck', name: 'Mazo' }],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

const HOSTILE = '<img src="/x.png" onerror="x()"><b>texto</b>';

beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(notesApi.getTags).mockResolvedValue([]);
  const note = {
    id: 'n',
    noteType: 'basic',
    fieldsJson: JSON.stringify({ front: `Frente ${HOSTILE}`, back: `Dorso ${HOSTILE}` }),
    tags: 'Siglo XX, repaso',
  };
  vi.mocked(notesApi.getPage).mockResolvedValue({
    items: [{ note, state: 'new' }],
    total: 1,
  } as never);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Browser />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /^Editar/ }));
});

const side = (name: string) => screen.getByRole('textbox', { name: `${name} de la tarjeta` });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

it('sanitizes the cards in the list and in the editor', () => {
  // Cuatro: las dos caras en la lista y las dos en el editor.
  expect(document.querySelectorAll('img[src="/x.png"]')).toHaveLength(4);
  expect(document.querySelector('[onerror]')).toBeNull();
});

it('does not save a card with an empty side', () => {
  const back = side('Dorso');
  back.innerHTML = '&nbsp;<br>';
  fireEvent.input(back);
  save();
  expect(notesApi.update).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('Escribe el dorso');
  expect(side('Dorso')).toHaveFocus();
  expect(side('Dorso')).toHaveAttribute('aria-invalid', 'true');
  expect(side('Frente')).toHaveAttribute('aria-invalid', 'false');
});

it('says that the card was deleted elsewhere and refreshes the list', async () => {
  vi.mocked(notesApi.update).mockRejectedValue(
    new AxiosError('no', 'ERR', undefined, undefined, { status: 404 } as never),
  );
  save();
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'Esa tarjeta ya no existe: se ha borrado en otro sitio.',
    ),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(notesApi.getPage).toHaveBeenCalledTimes(2));
});

it('searches in every deck unless one is chosen', () => {
  expect(notesApi.getPage).toHaveBeenCalledWith('', 0, '', '', false, expect.anything());
});

it('changes the tags and respects the ones it already had', async () => {
  vi.mocked(notesApi.update).mockResolvedValue({} as never);
  const tags = screen.getByLabelText('Etiquetas');
  expect(tags).toHaveValue('Siglo XX, repaso');
  fireEvent.change(tags, { target: { value: 'Siglo XX, Nueva' } });
  save();
  await waitFor(() =>
    expect(notesApi.update).toHaveBeenCalledWith(
      'n',
      expect.objectContaining({ tags: 'Siglo XX,nueva' }),
    ),
  );
});

it('deletes the card from its editor, after confirming', async () => {
  vi.mocked(notesApi.delete).mockResolvedValue(undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
  expect(notesApi.delete).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
  await waitFor(() => expect(notesApi.delete).toHaveBeenCalledWith('n'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('shows the change at once, without waiting for the list to be asked again', async () => {
  vi.mocked(notesApi.update).mockResolvedValue({} as never);
  vi.mocked(notesApi.getPage).mockReturnValue(new Promise(() => undefined));
  const front = side('Frente');
  front.innerHTML = 'Corregida';
  fireEvent.input(front);
  save();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByText('Corregida')).toBeInTheDocument();
});

it('takes the deleted card out at once', async () => {
  vi.mocked(notesApi.delete).mockResolvedValue(undefined);
  vi.mocked(notesApi.getPage).mockReturnValue(new Promise(() => undefined));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull();
});

it('ignores the space the keyboard adds after a word, and leaves it in the box', async () => {
  fireEvent.keyDown(side('Frente'), { key: 'Escape' });
  const box = await screen.findByRole('searchbox', { name: 'Buscar tarjetas' });
  fireEvent.change(box, { target: { value: 'perro ' } });
  await waitFor(() =>
    expect(vi.mocked(notesApi.getPage).mock.lastCall?.slice(0, 3)).toEqual(['', 0, 'perro']),
  );
  expect(box).toHaveValue('perro ');
});
