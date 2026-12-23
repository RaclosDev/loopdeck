import { CanceledError } from 'axios';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiApi, notesApi } from '../services/api';
import { lookupDefinition } from '../utils/definitionService';
import toast from 'react-hot-toast';
import AddCard from './AddCard';

vi.mock('../services/api', () => ({
  notesApi: { create: vi.fn(), importBulk: vi.fn() },
  aiApi: { massDefine: vi.fn() },
}));
vi.mock('../utils/definitionService', () => ({ lookupDefinition: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ana' } }) }));
const decksState = vi.hoisted(() => ({ dataUpdatedAt: 1, ids: ['deck'] }));
vi.mock('../hooks/useDecks', () => ({
  useLimitNewCards: () => ({}),
  useDecks: () => ({
    data: decksState.ids.map((id) => ({ id, name: id === 'deck' ? 'Historia' : 'Otro' })),
    dataUpdatedAt: decksState.dataUpdatedAt,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock('../utils/imageSearch', async (original) => ({
  ...(await original<typeof import('../utils/imageSearch')>()),
  findImages: vi.fn(async () => [{ url: 'https://fotos.test/gato.jpg', title: 'Gato' }]),
}));
vi.mock('../lib/queryInvalidation', () => ({ invalidateStudyData: vi.fn() }));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

function open() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/add/deck']}>
        <Routes>
          <Route path="/add/:deckId" element={<AddCard />} />
          <Route path="/" element={<p>Inicio</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const side = (name: 'Frente' | 'Dorso') =>
  screen.getByRole('textbox', { name: `${name} de la tarjeta`, hidden: true });
function type(name: 'Frente' | 'Dorso', html: string) {
  const editor = side(name);
  editor.innerHTML = html;
  fireEvent.input(editor);
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('loopdeck_jwt_token', 'sesión');
});

describe('saving twice from the keyboard', () => {
  it('creates a single note when Ctrl+Enter is pressed twice before the server answers', async () => {
    let finish: () => void = () => undefined;
    vi.mocked(notesApi.create).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({} as never);
        }),
    );
    open();
    type('Frente', 'Término');
    type('Dorso', 'Significado');
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    expect(notesApi.create).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitFor(() => expect(side('Frente').innerHTML).toBe(''));
  });

  it('allows saving the next note once the first one has finished', async () => {
    vi.mocked(notesApi.create).mockResolvedValue({} as never);
    open();
    type('Frente', 'Uno');
    type('Dorso', 'A');
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(side('Frente').innerHTML).toBe(''));
    type('Frente', 'Dos');
    type('Dorso', 'B');
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(notesApi.create).toHaveBeenCalledTimes(2));
  });
});

describe('switching between one by one and bulk mode', () => {
  it('shows again what was typed instead of keeping it hidden', () => {
    open();
    type('Frente', 'Término');
    type('Dorso', 'Significado');
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    expect(screen.queryByRole('textbox', { name: 'Frente de la tarjeta' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Una a una' }));
    expect(side('Frente').innerHTML).toBe('Término');
    expect(side('Dorso').innerHTML).toBe('Significado');
  });

  it('saves exactly what the editors show after coming back', async () => {
    vi.mocked(notesApi.create).mockResolvedValue({} as never);
    open();
    type('Frente', 'Término');
    type('Dorso', 'Significado');
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Una a una' }));
    fireEvent.click(screen.getByRole('button', { name: /^Añadir\s*Ctrl/ }));
    await waitFor(() => expect(notesApi.create).toHaveBeenCalled());
    expect(JSON.parse(vi.mocked(notesApi.create).mock.calls[0][0].fieldsJson)).toEqual({
      front: 'Término',
      back: 'Significado',
    });
  });
});

describe('tags', () => {
  it('keeps accents and ñ', async () => {
    vi.mocked(notesApi.create).mockResolvedValue({} as never);
    open();
    type('Frente', 'Término');
    type('Dorso', 'Significado');
    const input = document.getElementById('add-card-tags') as HTMLInputElement;
    for (const tag of ['Español', '#programación', 'C++', 'derecho  civil']) {
      fireEvent.change(input, { target: { value: tag } });
      fireEvent.keyDown(input, { key: 'Enter' });
    }
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(notesApi.create).toHaveBeenCalled());
    expect(vi.mocked(notesApi.create).mock.calls[0][0].tags).toBe(
      'español,programación,c++,derecho civil',
    );
  });
});

describe('looking up a definition', () => {
  beforeEach(() => {
    vi.mocked(lookupDefinition).mockResolvedValue({ definition: 'Un animal doméstico' } as never);
  });

  it('asks before replacing a back that already has content, and keeps it if refused', async () => {
    open();
    type('Frente', 'gato');
    type('Dorso', 'Mi propia respuesta');
    fireEvent.click(screen.getByRole('button', { name: 'Definición' }));
    expect(await screen.findByText('¿Sustituir el dorso?')).toBeTruthy();
    expect(side('Dorso').innerHTML).toBe('Mi propia respuesta');
    fireEvent.click(screen.getByRole('button', { name: 'Conservar lo escrito' }));
    await waitFor(() => expect(screen.queryByText('¿Sustituir el dorso?')).toBeNull());
    expect(side('Frente').innerHTML).toBe('gato');
    expect(side('Dorso').innerHTML).toBe('Mi propia respuesta');
  });

  it('replaces the content when the user accepts', async () => {
    open();
    type('Frente', 'gato');
    type('Dorso', 'Mi propia respuesta');
    fireEvent.click(screen.getByRole('button', { name: 'Definición' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sustituir' }));
    await waitFor(() => expect(side('Frente').textContent).toBe('Un animal doméstico'));
    expect(side('Dorso').textContent).toBe('GATO');
  });

  it('fills the sides without asking when the back is empty', async () => {
    open();
    type('Frente', 'gato');
    fireEvent.click(screen.getByRole('button', { name: 'Definición' }));
    await waitFor(() => expect(side('Frente').textContent).toBe('Un animal doméstico'));
    expect(screen.queryByText('¿Sustituir el dorso?')).toBeNull();
    expect(side('Dorso').textContent).toBe('GATO');
  });
});

const save = () => fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
const tagInput = () => document.getElementById('add-card-tags') as HTMLInputElement;

describe('not losing what is written', () => {
  it('keeps both sides when the note type changes', () => {
    open();
    type('Frente', 'Término');
    type('Dorso', 'Significado');
    fireEvent.click(screen.getByRole('button', { name: 'Con reversa' }));
    expect(side('Frente').innerHTML).toBe('Término');
    expect(side('Dorso').innerHTML).toBe('Significado');
  });

  it('brings back the draft after leaving, and starts over when asked', () => {
    const first = open();
    type('Frente', '<b>Término</b>');
    fireEvent.change(tagInput(), { target: { value: 'biología' } });
    first.unmount();
    const second = open();
    expect(side('Frente').innerHTML).toBe('<b>Término</b>');
    expect(tagInput().value).toBe('biología');
    fireEvent.click(screen.getByRole('button', { name: 'Empezar de cero' }));
    expect(side('Frente').innerHTML).toBe('');
    second.unmount();
    open();
    expect(screen.queryByText(/Borrador recuperado/)).toBeNull();
  });

  it('does not run code that got into a stored draft', () => {
    const first = open();
    type('Frente', 'x<img src="a" onerror="alert(1)">');
    first.unmount();
    open();
    expect(side('Frente').innerHTML).not.toContain('onerror');
  });

  it('leaves no draft behind once saved, nor after the session is closed', async () => {
    vi.mocked(notesApi.create).mockResolvedValue({} as never);
    const first = open();
    type('Frente', 'Uno');
    type('Dorso', 'A');
    fireEvent.click(screen.getByRole('button', { name: 'Añadir y cerrar' }));
    await screen.findByText('Inicio');
    first.unmount();
    expect(localStorage.getItem('loopdeck_card_draft:ana')).toBeNull();

    const second = open();
    type('Frente', 'Dos');
    localStorage.removeItem('loopdeck_jwt_token');
    second.unmount();
    expect(localStorage.getItem('loopdeck_card_draft:ana')).toBeNull();
  });

  it('does not delete what is typed while the previous card is being saved', async () => {
    let finish: () => void = () => undefined;
    vi.mocked(notesApi.create).mockReturnValue(
      new Promise((resolve) => (finish = () => resolve({} as never))),
    );
    open();
    type('Frente', 'Uno');
    type('Dorso', 'A');
    save();
    type('Frente', 'Dos');
    await act(async () => finish());
    expect(side('Frente').innerHTML).toBe('Dos');
  });

  it('includes the tag that was typed but not confirmed, and splits at a comma', async () => {
    vi.mocked(notesApi.create).mockResolvedValue({} as never);
    open();
    type('Frente', 'Uno');
    type('Dorso', 'A');
    fireEvent.change(tagInput(), { target: { value: 'Año,' } });
    expect(tagInput().value).toBe('');
    fireEvent.change(tagInput(), { target: { value: 'pendiente' } });
    save();
    await waitFor(() => expect(notesApi.create).toHaveBeenCalled());
    expect(vi.mocked(notesApi.create).mock.calls[0][0].tags).toBe('año,pendiente');
  });
});

describe('repeating a save whose answer was lost', () => {
  const keys = () => vi.mocked(notesApi.create).mock.calls.map((call) => call[1]);

  it('uses the same key, even after leaving and coming back, and a new one for the next card', async () => {
    vi.mocked(notesApi.create)
      .mockRejectedValueOnce(new Error('perdida'))
      .mockRejectedValueOnce(new Error('perdida'))
      .mockResolvedValue({} as never);
    const first = open();
    type('Frente', 'Uno');
    type('Dorso', 'A');
    save();
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    save();
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    first.unmount();
    open();
    save();
    await waitFor(() => expect(side('Frente').innerHTML).toBe(''));
    type('Frente', 'Uno');
    type('Dorso', 'A');
    save();
    await waitFor(() => expect(keys()).toHaveLength(4));
    expect(keys()[0]).toBeTruthy();
    expect(new Set(keys().slice(0, 3)).size).toBe(1);
    expect(keys()[3]).not.toBe(keys()[0]);
  });
});

it('a photo also asks before replacing a back that already has content', async () => {
  open();
  type('Frente', 'gato');
  type('Dorso', 'Mi propia respuesta');
  fireEvent.click(screen.getByRole('button', { name: 'Foto' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar imagen: Gato' }));
  expect(await screen.findByText('¿Sustituir el dorso?')).toBeTruthy();
  expect(side('Frente').innerHTML).toBe('gato');
  expect(side('Dorso').innerHTML).toBe('Mi propia respuesta');
  fireEvent.click(screen.getByRole('button', { name: 'Sustituir' }));
  await waitFor(() => expect(side('Frente').querySelector('img')).not.toBeNull());
  expect(side('Dorso').textContent).toBe('GATO');
});

describe('a definition that arrives late', () => {
  it('does not overwrite what has been written meanwhile', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const pending = () => new Promise((resolve) => (answer = resolve)) as never;
    vi.mocked(lookupDefinition).mockImplementation(pending);
    open();
    type('Frente', 'gato');
    fireEvent.click(screen.getByRole('button', { name: 'Definición' }));
    type('Dorso', 'Lo escribo yo');
    await act(async () => answer({ definition: 'Un animal' }));
    expect(side('Dorso').innerHTML).toBe('Lo escribo yo');
    fireEvent.click(await screen.findByRole('button', { name: 'Conservar lo escrito' }));

    fireEvent.click(screen.getByRole('button', { name: 'Definición', hidden: true }));
    type('Frente', 'perro');
    await act(async () => answer({ definition: 'Un animal' }));
    expect(side('Frente').innerHTML).toBe('perro');
    expect(side('Dorso').innerHTML).toBe('Lo escribo yo');
  });
});

it('says which side is missing next to it, and remembers the deck for the next visit', async () => {
  vi.mocked(notesApi.create).mockResolvedValue({} as never);
  open();
  type('Frente', 'Uno');
  save();
  expect(screen.getByRole('alert')).toHaveTextContent('Escribe el dorso');
  expect(side('Dorso')).toHaveFocus();
  expect(notesApi.create).not.toHaveBeenCalled();
  type('Dorso', 'A');
  expect(screen.queryByRole('alert')).toBeNull();
  save();
  await waitFor(() => expect(side('Frente').innerHTML).toBe(''));
  expect(localStorage.getItem('loopdeck_last_deck')).toBe('deck');
});

describe('pasting cards that are already made', () => {
  const paste = (value: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    fireEvent.change(screen.getByLabelText(/^Conceptos/), { target: { value } });
  };

  it('shows how they look and adds them without the AI, as text and with the tags', async () => {
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    open();
    paste('List<String>;una lista\nperro;dog\nsuelta');
    expect(screen.getByRole('list', { name: 'Así quedan' })).toHaveTextContent('List<String>');
    expect(screen.getByText(/^1 línea no se añadirá/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Etiquetas'), { target: { value: 'java' } });
    fireEvent.click(screen.getByRole('button', { name: /^Añadir 2 tarjetas/ }));
    expect(await screen.findByRole('link', { name: 'Ver tarjetas creadas' })).toBeInTheDocument();
    expect(aiApi.massDefine).not.toHaveBeenCalled();
    const [deckId, notes] = vi.mocked(notesApi.importBulk).mock.calls[0];
    expect(deckId).toBe('deck');
    expect(notes[0]).toEqual({
      noteType: 'basic',
      fieldsJson: JSON.stringify({ front: 'List&lt;String&gt;', back: 'una lista' }),
      tags: 'java',
    });
  });

  it('offers to spread the new cards over several days only when there are many', async () => {
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    open();
    const add = async (count: number) => {
      paste(Array.from({ length: count }, (_, i) => `p${i};r${i}`).join('\n'));
      fireEvent.click(
        screen.getByRole('button', { name: new RegExp(`^Añadir ${count} tarjetas`) }),
      );
      await screen.findByRole('link', { name: 'Ver tarjetas creadas' });
    };
    const offer = () => screen.queryByRole('button', { name: 'Repartirlas en varios días' });
    await add(50);
    expect(offer()).toBeNull();
    await add(51);
    await waitFor(() => expect(offer()).toBeInTheDocument());
    fireEvent.click(offer()!);
    expect(await screen.findByRole('dialog', { name: 'Nuevas por día' })).toBeInTheDocument();
  });

  it('opens a file, and says it when there are no cards in it', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    const input = document.querySelector('input[type=file][accept*=".csv"]')!;
    fireEvent.change(input, { target: { files: [new File(['solo texto'], 'nota.txt')] } });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('No hay tarjetas')),
    );
    const csv = new File(['front,back\ngato,cat'], 'palabras.csv');
    fireEvent.change(input, { target: { files: [csv] } });
    expect(await screen.findByText('palabras.csv')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Añadir 1 tarjeta/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(screen.getByLabelText(/^Conceptos/)).toBeInTheDocument();
  });

  it('keeps the concepts that were written when the cards come from a file', async () => {
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    open();
    paste('Mitosis\nMeiosis');
    fireEvent.change(document.querySelector('input[type=file][accept*=".csv"]')!, {
      target: { files: [new File(['gato;cat'], 'palabras.csv')] },
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Añadir 1 tarjeta/ }));
    await screen.findByRole('link', { name: 'Ver tarjetas creadas' });
    expect(screen.getByLabelText(/^Conceptos/)).toHaveValue('Mitosis\nMeiosis');
  });

  it('does not add more than ten thousand at once, and leaves the AI at hand', () => {
    open();
    paste('a;b\n'.repeat(10_001));
    expect(screen.getByRole('alert')).toHaveTextContent('como máximo 10.000');
    expect(screen.getByRole('button', { name: /^Añadir tarjetas/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /crearlas con IA/ })).toBeInTheDocument();
  });
});

describe('importing in bulk', () => {
  it('makes one card per line, commas included, with the tags on screen', async () => {
    vi.mocked(aiApi.massDefine).mockResolvedValue([{ front: 'Uno', back: 'A' }] as never);
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    fireEvent.change(screen.getByLabelText(/^Conceptos/), {
      target: { value: 'Revolución rusa, 1917\n\n Primera Guerra Mundial ' },
    });
    fireEvent.change(screen.getByLabelText('Etiquetas'), { target: { value: 'historia' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear tarjetas con IA/ }));
    expect(await screen.findByRole('link', { name: 'Ver tarjetas creadas' })).toHaveAttribute(
      'href',
      '/browser?deck=deck',
    );
    expect(aiApi.massDefine).toHaveBeenCalledWith(
      'Revolución rusa, 1917\nPrimera Guerra Mundial',
      expect.any(AbortSignal),
    );
    expect(JSON.stringify(vi.mocked(notesApi.importBulk).mock.calls[0])).toContain('historia');
  });

  it('sends each concept once and keeps in the list the ones the AI left out', async () => {
    vi.mocked(aiApi.massDefine).mockResolvedValue([{ front: 'mitosis', back: 'A' }] as never);
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    const list = screen.getByLabelText(/^Conceptos/);
    fireEvent.change(list, { target: { value: 'Mitosis\nMeiosis\nmitosis ' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear tarjetas con IA/ }));
    expect(await screen.findByText(/Falta 1 concepto/)).toBeInTheDocument();
    expect(vi.mocked(aiApi.massDefine).mock.calls[0][0]).toBe('Mitosis\nMeiosis');
    expect(list).toHaveValue('Meiosis');
  });

  it('does not call missing what came back written in another way', async () => {
    vi.mocked(aiApi.massDefine).mockResolvedValue([
      { front: 'Fotosíntesis', back: 'A' },
      { front: 'Herencia.', back: 'B' },
    ] as never);
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    const list = screen.getByLabelText(/^Conceptos/);
    fireEvent.change(list, { target: { value: 'fotosintesis\n- herencia\nATP' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear tarjetas con IA/ }));
    expect(await screen.findByText(/Falta 1 concepto/)).toBeInTheDocument();
    expect(list).toHaveValue('ATP');
  });

  it('says the limit of the list instead of sending it', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    fireEvent.change(screen.getByLabelText(/^Conceptos/), { target: { value: 'x'.repeat(5001) } });
    expect(screen.getByRole('alert')).toHaveTextContent('como máximo 5.000 caracteres');
    expect(screen.getByRole('button', { name: /Crear tarjetas con IA/ })).toBeDisabled();
  });

  it('can be cancelled while the AI is writing, and the list stays', async () => {
    vi.mocked(aiApi.massDefine).mockImplementation(
      (_words, signal) =>
        new Promise((_resolve, reject) =>
          signal?.addEventListener('abort', () => reject(new CanceledError())),
        ),
    );
    open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    fireEvent.change(screen.getByLabelText(/^Conceptos/), { target: { value: 'Uno' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear tarjetas con IA/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByRole('button', { name: /Crear tarjetas con IA/ })).toBeEnabled();
    expect(screen.getByLabelText(/^Conceptos/)).toHaveValue('Uno');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('continues a half saved import after coming back instead of generating it again', async () => {
    vi.mocked(aiApi.massDefine).mockResolvedValue([{ front: 'Uno', back: 'A' }] as never);
    vi.mocked(notesApi.importBulk).mockRejectedValueOnce(new Error('perdida'));
    const first = open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    fireEvent.change(screen.getByLabelText(/^Conceptos/), { target: { value: 'Uno' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear tarjetas con IA/ }));
    await screen.findByRole('button', { name: 'Reintentar guardado' });
    first.unmount();
    open();
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar guardado' }));
    await waitFor(() => expect(notesApi.importBulk).toHaveBeenCalledTimes(2));
    expect(aiApi.massDefine).toHaveBeenCalledTimes(1);
    const calls = vi.mocked(notesApi.importBulk).mock.calls;
    expect(calls[1]).toEqual(calls[0]);
    await waitFor(() => expect(localStorage.getItem('loopdeck_card_draft:ana')).toBeNull());
  });

  it('shows the import still running after leaving and coming back, without starting another', async () => {
    let answer: (cards: object[]) => void = () => undefined;
    vi.mocked(aiApi.massDefine).mockReturnValue(
      new Promise((resolve) => (answer = resolve as typeof answer)) as never,
    );
    vi.mocked(notesApi.importBulk).mockResolvedValue(undefined);
    const first = open();
    fireEvent.click(screen.getByRole('button', { name: 'En masa' }));
    fireEvent.change(screen.getByLabelText(/^Conceptos/), { target: { value: 'Uno' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear tarjetas con IA/ }));
    first.unmount();
    open();
    const list = screen.getByLabelText(/^Conceptos/);
    expect(list).toHaveValue('Uno');
    for (const button of screen.queryAllByRole('button', { name: /Crear tarjetas con IA/ }))
      expect(button).toBeDisabled();
    await act(async () => answer([{ front: 'Uno', back: 'A' }]));
    await waitFor(() => expect(list).toHaveValue(''));
    expect(aiApi.massDefine).toHaveBeenCalledTimes(1);
    expect(notesApi.importBulk).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Crear tarjetas con IA/ })).toBeInTheDocument();
  });
});

it('does not move the card to another deck because the copy of the device lacks the chosen one', async () => {
  vi.mocked(notesApi.create).mockResolvedValue({} as never);
  Object.assign(decksState, { dataUpdatedAt: 0, ids: ['otro'] });
  try {
    open();
    type('Frente', 'Término');
    type('Dorso', 'Significado');
    save();
    await waitFor(() =>
      expect(notesApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ deckId: 'deck' }),
        expect.anything(),
      ),
    );
  } finally {
    Object.assign(decksState, { dataUpdatedAt: 1, ids: ['deck'] });
  }
});

it('a card is not added without the picture that is still being prepared', async () => {
  vi.stubGlobal(
    'FileReader',
    class {
      readAsDataURL() {}
    },
  );
  const { container } = open();
  type('Frente', 'Término');
  type('Dorso', 'Significado');
  fireEvent.change(container.querySelector('input[type=file][accept="image/*"]')!, {
    target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
  });
  fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
  await act(async () => undefined);
  expect(notesApi.create).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
