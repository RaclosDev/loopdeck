import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, CanceledError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiApi, decksApi, notesApi } from '../services/api';
import StudyGuide from './StudyGuide';
import StudyExplore from './StudyExplore';
import StudyQuiz from './StudyQuiz';
import StudyChunkedQuiz from './StudyChunkedQuiz';
import StudyTutor from './StudyTutor';
import { requestReload } from '../lib/reloadGuard';
import type { Note } from '../types';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn() },
  notesApi: { getStudyChunk: vi.fn(), create: vi.fn() },
  aiApi: { chat: vi.fn(), report: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

const note = (id: string, noteType: string, fields: Record<string, string>): Note => ({
  id,
  userId: 'u',
  deckId: 'deck',
  noteType,
  fieldsJson: JSON.stringify(fields),
  tags: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});
const cloze = note('cloze', 'cloze', {
  text: 'La capital de {{c1::Francia::país}} es {{c2::París}}.',
});
const capital = note('capital', 'cloze', {
  text: '{{c1::Madrid::ciudad}} es la capital de España',
});
const basic = note('basic', 'basic', { front: 'Pregunta básica', back: 'Respuesta básica' });

/** El mazo tiene estas notas, dadas de la más nueva a la más antigua, y caben en un tramo. */
const inDeck = (notes: Note[]) =>
  vi.mocked(notesApi.getStudyChunk).mockResolvedValue({ notes, total: notes.length, next: null });

function open(page: React.ReactElement) {
  // Caché nueva en cada prueba, sin reintentos: un fallo simulado se ve al momento.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/study/deck']}>
        <Routes>
          <Route path="/study/:deckId" element={page} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function ask(question: string) {
  fireEvent.change(await screen.findByLabelText('Pregunta al tutor IA'), {
    target: { value: question },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  window.HTMLElement.prototype.scrollTo = vi.fn();
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
});

describe('cloze notes outside the classic study screen', () => {
  it('shows the question with the gap and the answer in the guide', async () => {
    inDeck([cloze]);
    open(<StudyGuide />);
    expect(await screen.findByText(/La capital de \[país\] es París\./)).toBeTruthy();
    expect(screen.getByText('Francia')).toBeTruthy();
  });

  it('shows the gap on the front of the explore card and the answer on the back', async () => {
    inDeck([cloze]);
    const { container } = open(<StudyExplore />);
    await waitFor(() => expect(container.textContent).toContain('La capital de [país] es París.'));
    expect(container.textContent).toContain('Francia');
  });

  it('asks the cloze question in the quiz and offers the answers as options', async () => {
    inDeck([cloze, capital]);
    const { container } = open(<StudyQuiz />);
    await waitFor(() => expect(container.textContent).toMatch(/\[(país|ciudad)\]/));
    expect(container.textContent).toContain('Francia');
    expect(container.textContent).toContain('Madrid');
  });

  it('does the same in the chunked quiz', async () => {
    inDeck([cloze, capital]);
    const { container } = open(<StudyChunkedQuiz />);
    await waitFor(() => expect(container.textContent).toMatch(/\[(país|ciudad)\]/));
    expect(container.textContent).toContain('Francia');
    expect(container.textContent).toContain('Madrid');
  });

  it('sends the tutor a question and an answer for a cloze note', async () => {
    inDeck([cloze]);
    vi.mocked(aiApi.chat).mockResolvedValue({ response: 'Vale' });
    open(<StudyTutor />);
    fireEvent.change(await screen.findByLabelText('Pregunta al tutor IA'), {
      target: { value: 'Explícamelo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aiApi.chat).toHaveBeenCalled());
    const context = vi.mocked(aiApi.chat).mock.calls[0][0].context;
    expect(context).toContain('Pregunta: La capital de [país] es París.');
    expect(context).toContain('Respuesta: Francia');
  });
});

describe('tutor cancellation', () => {
  it('lets the user cancel a slow reply and aborts the request', async () => {
    inDeck([basic]);
    let signal: AbortSignal | undefined;
    vi.mocked(aiApi.chat).mockImplementation(
      (_payload, received) =>
        new Promise((_resolve, reject) => {
          signal = received;
          received?.addEventListener('abort', () => reject(new CanceledError()));
        }),
    );
    open(<StudyTutor />);
    fireEvent.change(await screen.findByLabelText('Pregunta al tutor IA'), {
      target: { value: 'Algo lento' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(signal?.aborted).toBe(true);
    expect(await screen.findByText('Has cancelado la consulta.')).toBeTruthy();
    expect(screen.queryByText(/escribiendo/)).toBeNull();
    expect((screen.getByLabelText('Pregunta al tutor IA') as HTMLInputElement).disabled).toBe(
      false,
    );
  });

  it('still reports a real failure as an error', async () => {
    inDeck([basic]);
    vi.mocked(aiApi.chat).mockRejectedValue(new AxiosError('boom'));
    open(<StudyTutor />);
    fireEvent.change(await screen.findByLabelText('Pregunta al tutor IA'), {
      target: { value: 'Hola' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText(/No he podido responder/)).toBeTruthy();
  });
});

describe('tutor conversation', () => {
  it('holds back a new version of the app until the screen is left', async () => {
    inDeck([basic]);
    vi.mocked(aiApi.chat).mockResolvedValue({ response: 'Vale' });
    const { unmount } = open(<StudyTutor />);
    fireEvent.change(await screen.findByLabelText('Pregunta al tutor IA'), {
      target: { value: 'Hola' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText('Vale');
    const reload = vi.fn();
    requestReload(reload);
    expect(reload).not.toHaveBeenCalled();
    unmount();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });
});

describe('explore mode', () => {
  it('changes card and side at once, without showing the next answer', async () => {
    inDeck([
      note('a', 'basic', { front: 'Frente A', back: 'Dorso A' }),
      note('b', 'basic', { front: 'Frente B', back: 'Dorso B' }),
    ]);
    open(<StudyExplore />);
    await screen.findByText('Frente B');
    fireEvent.click(screen.getByRole('button', { name: 'Voltear tarjeta' }));
    expect(screen.getByText('Dorso B').closest('[aria-hidden="true"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tarjeta siguiente' }));
    expect(screen.queryByText('Dorso B')).toBeNull();
    expect(screen.getByText('Dorso A').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('Frente A').closest('[aria-hidden="true"]')).toBeNull();
  });
});

describe('tutor conversation', () => {
  it('sends what was already said, without the attempts that failed', async () => {
    inDeck([basic]);
    vi.mocked(aiApi.chat).mockResolvedValueOnce({ response: '¿Capital de Francia?' });
    open(<StudyTutor />);
    await ask('Hazme una pregunta');
    await screen.findByText('¿Capital de Francia?');

    vi.mocked(aiApi.chat).mockRejectedValueOnce(
      new AxiosError('429', undefined, undefined, undefined, {
        status: 429,
        data: { error: 'Has llegado al límite de hoy.' },
      } as never),
    );
    await ask('París');
    // La causa se dice, y la pregunta se puede repetir sin volver a escribirla.
    await screen.findByText('No he podido responder. Has llegado al límite de hoy.');
    vi.mocked(aiApi.chat).mockResolvedValueOnce({ response: 'Correcto' });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('Correcto');
    expect(screen.queryByText(/No he podido responder/)).toBeNull();
    expect(screen.getAllByText('París')).toHaveLength(1);
    expect(vi.mocked(aiApi.chat).mock.calls[2][0]).toMatchObject({
      prompt: 'París',
      history: [
        { fromTutor: false, text: 'Hazme una pregunta' },
        { fromTutor: true, text: '¿Capital de Francia?' },
      ],
    });
  });

  it('turns a reply into a card without leaving the conversation', async () => {
    inDeck([basic]);
    vi.mocked(aiApi.chat).mockResolvedValue({ response: 'La **mitocondria** produce ATP' });
    vi.mocked(notesApi.create).mockResolvedValue({ id: 'nueva' } as never);
    open(<StudyTutor />);
    await ask('¿Qué produce <ATP>?');
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar como tarjeta' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('button', { name: 'Tarjeta guardada' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    const [created] = vi.mocked(notesApi.create).mock.calls[0];
    expect(created).toMatchObject({ deckId: 'deck', noteType: 'basic', tags: '' });
    expect(JSON.parse(created.fieldsJson)).toEqual({
      front: '¿Qué produce &lt;ATP&gt;?',
      back: '<p>La <strong>mitocondria</strong> produce ATP</p>',
    });
    expect(screen.getByRole('log')).toHaveTextContent('¿Qué produce <ATP>?');
  });

  it('keeps a question that is too long and says the limit', async () => {
    inDeck([basic]);
    open(<StudyTutor />);
    await ask('x'.repeat(2001));
    expect(screen.getByRole('alert')).toHaveTextContent('como máximo 2.000 caracteres');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(aiApi.chat).not.toHaveBeenCalled();
  });

  it('is a live log that says who speaks and lets the user keep writing', async () => {
    inDeck([basic]);
    let reply: (value: { response: string }) => void = () => {};
    vi.mocked(aiApi.chat).mockReturnValue(new Promise((resolve) => (reply = resolve)));
    open(<StudyTutor />);
    const log = await screen.findByRole('log', { name: 'Conversación con el tutor' });
    const input = screen.getByLabelText('Pregunta al tutor IA') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Una duda' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(input.disabled).toBe(false);
    reply({ response: 'Una respuesta' });
    await waitFor(() => expect(log).toHaveTextContent('Tú: Una duda'));
    await waitFor(() => expect(log).toHaveTextContent('Tutor: Una respuesta'));
  });
});

describe('a deck that comes in chunks', () => {
  /** `size` tarjetas, dadas de la más nueva a la más antigua o al revés, en tramos de `step`. */
  const serve = (size: number, step: number, text = '') => {
    const all = Array.from({ length: size }, (_, i) =>
      note(`${i}`, 'basic', { front: `Frente ${i + 1}.`, back: `Dorso ${i + 1}. ${text}` }),
    );
    vi.mocked(notesApi.getStudyChunk).mockImplementation(async (_deck, { offset, order }) => {
      const sorted = order === 'oldest' ? all : [...all].reverse();
      const next = offset + step;
      return { notes: sorted.slice(offset, next), total: size, next: next < size ? next : null };
    });
  };

  it('the tutor asks only for what fits in its context', async () => {
    serve(1000, 10, 'x'.repeat(2000));
    vi.mocked(aiApi.chat).mockResolvedValue({ response: 'Vale' });
    open(<StudyTutor />);
    fireEvent.change(await screen.findByLabelText('Pregunta al tutor IA'), {
      target: { value: 'Hola' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText('Vale');
    // El primero, común a todos los modos, y tres en su orden: 30 tarjetas de unos 2.000 caracteres.
    expect(notesApi.getStudyChunk).toHaveBeenCalledTimes(4);
    const context = vi.mocked(aiApi.chat).mock.calls[0][0].context;
    expect(context.length).toBeLessThanOrEqual(50_000);
    expect(context).toContain('Frente 1.');
    expect(context).toMatch(/truncado\)$/);
  });

  it('the tutor does not download a deck of photos looking for text', async () => {
    serve(1000, 1);
    open(<StudyTutor />);
    await screen.findByLabelText('Pregunta al tutor IA');
    expect(notesApi.getStudyChunk).toHaveBeenCalledTimes(6);
  });

  it('explore waits after the last card it has, and goes on when the rest arrives', async () => {
    serve(9, 6);
    const server = vi.mocked(notesApi.getStudyChunk).getMockImplementation()!;
    let down = true;
    vi.mocked(notesApi.getStudyChunk).mockImplementation(async (deck, options) => {
      if (down && options.offset > 0) throw new Error('500');
      return server(deck, options);
    });
    open(<StudyExplore />);
    await screen.findByText('Frente 1.');
    expect(screen.getByLabelText('Tarjeta 1 de 9')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tarjeta anterior' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    const next = screen.getByRole('button', { name: 'Tarjeta siguiente' });
    for (let i = 0; i < 6; i++) fireEvent.click(next);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar más');
    expect(next).toHaveAttribute('aria-disabled', 'true');
    down = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Frente 7.')).toBeTruthy();
    // En la última se queda: volver a la primera sin avisar parecía otra tarjeta más.
    for (let i = 0; i < 5; i++) fireEvent.click(next);
    expect(screen.getByLabelText('Tarjeta 9 de 9')).toBeTruthy();
    expect(next).toHaveAttribute('aria-disabled', 'true');
  });

  it('the guide shows the total and every card, oldest first', async () => {
    serve(120, 50);
    open(<StudyGuide />);
    expect(await screen.findByText('120 tarjetas')).toBeTruthy();
    await screen.findByText('Frente 120.', undefined, { timeout: 5000 });
    expect(screen.getAllByText(/^Frente \d+\.$/).map((item) => item.textContent)).toEqual(
      Array.from({ length: 120 }, (_, i) => `Frente ${i + 1}.`),
    );
  });
});

describe('what comes from a card or from the AI is sanitized', () => {
  const hostile = '<img src="/x.png" onerror="x()"><script>x()</script>';

  it('explore', async () => {
    inDeck([note('a', 'basic', { front: hostile, back: hostile })]);
    const { container } = open(<StudyExplore />);
    await waitFor(() => expect(container.querySelectorAll('img')).toHaveLength(2));
    expect(container.querySelector('script, [onerror]')).toBeNull();
  });

  it('tutor', async () => {
    inDeck([basic]);
    vi.mocked(aiApi.chat).mockResolvedValue({ response: `${hostile} Listo` });
    const { container } = open(<StudyTutor />);
    await ask('Hola');
    await screen.findByText('Listo');
    // Tampoco imágenes: el navegador las pediría al pintarlas.
    expect(container.querySelector('script, [onerror], img')).toBeNull();
  });
});

describe('reporting an AI reply', () => {
  it('sends that reply with the reason, only offers it on real replies and marks it as done', async () => {
    inDeck([basic]);
    vi.mocked(aiApi.chat).mockResolvedValue({ response: 'Una barbaridad' });
    vi.mocked(aiApi.report).mockRejectedValueOnce(new AxiosError('boom')).mockResolvedValue();
    open(<StudyTutor />);
    await screen.findByLabelText('Pregunta al tutor IA');
    // El saludo lo escribe la app, no la IA.
    expect(screen.queryByRole('button', { name: 'Denunciar respuesta' })).toBeNull();
    await ask('Hola');
    fireEvent.click(await screen.findByRole('button', { name: 'Denunciar respuesta' }));
    fireEvent.change(await screen.findByLabelText(/Qué le pasa/), { target: { value: 'Miente' } });
    const send = screen.getByRole('button', { name: 'Denunciar' });
    await act(async () => fireEvent.click(send));
    // Si falla, el motivo sigue escrito.
    expect(screen.getByLabelText(/Qué le pasa/)).toHaveValue('Miente');
    await act(async () => fireEvent.click(send));
    expect(aiApi.report).toHaveBeenLastCalledWith('Una barbaridad', 'Miente');
    expect(await screen.findByRole('button', { name: 'Respuesta denunciada' })).toBeDisabled();
  });
});
