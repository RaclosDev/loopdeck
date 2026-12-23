import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Dashboard from './Dashboard';
import { returningText, setReturningCard } from '../lib/returningCards';
import { useCreateDeck, useDeleteDeck, useUpdateDeck } from '../hooks/useDecks';

vi.mock('../hooks/useDecks', () => ({
  useLimitNewCards: () => ({}),
  useDecks: () => ({
    data: [{ id: 'deck', name: 'Historia' }],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useDeckStats: () => ({
    data: { deck: { newCount: 0, learningCount: 0, reviewCount: 0, totalCount: 3 } },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useCreateDeck: vi.fn(),
  useDeleteDeck: vi.fn(),
  useUpdateDeck: vi.fn(),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

const AddTo = () => <Link to="/">Añadiendo a {useParams().deckId}</Link>;

type Resolver = () => void;
let release: Resolver;
const slowMutation = () => {
  const mutateAsync = vi.fn(
    () =>
      new Promise<{ id: string }>((resolve) => {
        release = () => resolve({ id: 'nuevo' });
      }),
  );
  return { mutateAsync, isPending: false } as never;
};

let create: ReturnType<typeof slowMutation>;
let remove: ReturnType<typeof slowMutation>;
let update: ReturnType<typeof slowMutation>;

beforeEach(() => {
  vi.resetAllMocks();
  create = slowMutation();
  remove = slowMutation();
  update = slowMutation();
  vi.mocked(useCreateDeck).mockReturnValue(create);
  vi.mocked(useDeleteDeck).mockReturnValue(remove);
  vi.mocked(useUpdateDeck).mockReturnValue(update);
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/add/:deckId" element={<AddTo />} />
      </Routes>
    </MemoryRouter>,
  );
});

const calls = (mutation: unknown) =>
  (mutation as { mutateAsync: ReturnType<typeof vi.fn> }).mutateAsync.mock.calls.length;

describe('deck actions pressed twice', () => {
  it('creates the deck once when the button is clicked twice', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo mazo' }));
    fireEvent.change(await screen.findByLabelText('Nombre del mazo'), {
      target: { value: 'Química' },
    });
    const button = screen.getByRole('button', { name: 'Crear' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(calls(create)).toBe(1);
    await act(async () => release());
  });

  it('creates the deck once when Enter is repeated', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo mazo' }));
    const input = await screen.findByLabelText('Nombre del mazo');
    fireEvent.change(input, { target: { value: 'Química' } });
    fireEvent.submit(input);
    fireEvent.submit(input);
    expect(calls(create)).toBe(1);
    await act(async () => release());
  });

  it('can create another deck after the first one has finished', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo mazo' }));
    fireEvent.change(await screen.findByLabelText('Nombre del mazo'), {
      target: { value: 'Química' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    await act(async () => release());
    // Un mazo nuevo lleva a escribir su primera tarjeta.
    fireEvent.click(screen.getByText('Añadiendo a nuevo'));
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo mazo' }));
    fireEvent.change(await screen.findByLabelText('Nombre del mazo'), {
      target: { value: 'Física' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(calls(create)).toBe(2);
    await act(async () => release());
  });

  it('does not create a deck without a name', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo mazo' }));
    const input = await screen.findByLabelText('Nombre del mazo');
    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Crear' })).toBeDisabled();
    fireEvent.submit(input);
    expect(calls(create)).toBe(0);
  });

  it('stays in the list if the dialog is closed while the deck is being created', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo mazo' }));
    fireEvent.change(await screen.findByLabelText('Nombre del mazo'), {
      target: { value: 'Química' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await act(async () => release());
    expect(screen.getByRole('heading', { name: 'Mis mazos' })).toBeInTheDocument();
  });

  it('deletes the deck once when the confirmation is clicked twice', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Opciones del mazo Historia' }));
    fireEvent.click(await screen.findByText('Eliminar mazo'));
    const button = await screen.findByRole('button', { name: 'Eliminar' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(calls(remove)).toBe(1);
    await act(async () => release());
  });

  it('renames the deck once when the save is clicked twice', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Opciones del mazo Historia' }));
    fireEvent.click(await screen.findByText('Cambiar nombre'));
    fireEvent.change(await screen.findByLabelText('Nombre del mazo'), {
      target: { value: 'Historia universal' },
    });
    const button = screen.getByRole('button', { name: 'Guardar' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(calls(update)).toBe(1);
    await act(async () => release());
  });
});

it('says when a failed card comes back instead of that there is nothing left, and only its account', () => {
  const due = Date.now() + 60_000;
  act(() => setReturningCard('ajena', { account: 'otra', deckId: 'deck', due }));
  expect(screen.queryByText(/vuelve a las/)).toBeNull();
  act(() => setReturningCard('mia', { account: 'u', deckId: 'deck', due }));
  expect(screen.getByText(returningText(1, due))).toBeInTheDocument();
  act(() => setReturningCard('mia', null));
  expect(screen.queryByText(/vuelve a las/)).toBeNull();
});
