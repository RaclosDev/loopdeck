import toast from 'react-hot-toast';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decksApi, notesApi } from '../services/api';
import { requestReload } from '../lib/reloadGuard';
import { createQuizOptions } from '../utils/quizOptions';
import StudyQuiz from './StudyQuiz';
import StudyChunkedQuiz from './StudyChunkedQuiz';
import type { Note } from '../types';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn() },
  notesApi: { getStudyChunk: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: vi.fn() }) }));

const note = (id: number, front: string, back: string): Note => ({
  id: String(id),
  userId: 'u',
  deckId: 'deck',
  noteType: 'basic',
  fieldsJson: JSON.stringify({ front, back }),
  tags: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => note(i, `Pregunta ${i + 1}.`, `Respuesta ${i + 1}.`));

function open(page: React.ReactElement, notes: Note[]) {
  vi.mocked(notesApi.getStudyChunk).mockResolvedValue({ notes, total: notes.length, next: null });
  return openPage(page);
}

function openPage(page: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/hub/deck/test']}>
        <Routes>
          <Route path="/hub/:deckId/test" element={page} />
          <Route path="/hub/:deckId" element={<p>Pantalla del mazo</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const optionButtons = async () =>
  within(await screen.findByRole('group', { name: 'Opciones' })).getAllByRole('button');
/** Contesta la pregunta «Pregunta N.» con su respuesta o con otra. */
async function answer(right = true) {
  const buttons = await optionButtons();
  const number = /Pregunta (\d+)\./.exec(
    document.querySelector('.quiz-question')!.textContent!,
  )![1];
  const isRight = (button: HTMLElement) => button.textContent!.includes(`Respuesta ${number}.`);
  fireEvent.click(buttons.find((button) => isRight(button) === right)!);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.scrollTo = vi.fn();
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
});

describe('quiz options', () => {
  const texts = (notes: Note[]) =>
    createQuizOptions(notes, 0).map((option) => [
      new DOMParser().parseFromString(option.html, 'text/html').body.textContent!.trim(),
      option.isCorrect,
    ]);

  it('never offers another option that reads like the correct one', () => {
    const notes = [
      note(0, 'Francia', 'París'),
      note(1, 'Ciudad de la luz', '<b>parís</b> '),
      note(2, 'Italia', 'Roma'),
      note(3, 'Coliseo', 'Roma'),
      note(4, 'Vacía', ''),
    ];
    expect(texts(notes).sort()).toEqual([
      ['París', true],
      ['Roma', false],
    ]);
  });

  it('skips the answers of notes with the same question', () => {
    const notes = [note(0, 'Rojo', 'Red'), note(1, 'Rojo', 'Crimson'), note(2, 'Azul', 'Blue')];
    expect(texts(notes).flat()).not.toContain('Crimson');
  });

  it('keeps apart answers that only differ in their image', () => {
    const notes = [
      note(0, 'España', '<img src="/es.png">'),
      note(1, 'Italia', '<img src="/it.png">'),
    ];
    expect(createQuizOptions(notes, 0)).toHaveLength(2);
  });

  it('has no links inside, because each option is a button', () => {
    const notes = [note(0, 'Uno', '<a href="https://x.test">París</a>'), note(1, 'Dos', 'Roma')];
    const html = createQuizOptions(notes, 0).map((option) => option.html);
    expect(html.join()).toContain('París');
    expect(html.join()).not.toContain('<a');
  });

  it('gives one correct option and three others when there are enough', () => {
    const options = createQuizOptions(many(10), 4);
    expect(options).toHaveLength(4);
    expect(options.filter((option) => option.isCorrect)).toHaveLength(1);
  });
});

describe.each([
  ['test de opciones', StudyQuiz],
  ['test por bloques', StudyChunkedQuiz],
])('%s', (_name, Page) => {
  it('says a wrong answer with text and announces the right one', async () => {
    open(<Page />, many(4));
    await answer(false);
    expect(screen.getByText('Tu respuesta, incorrecta')).toBeTruthy();
    expect(screen.getByText('Respuesta correcta')).toBeTruthy();
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Respuesta incorrecta\. La correcta es: Respuesta \d\.$/,
    );
  });

  it('moves the focus to the next button and then to the new question', async () => {
    open(<Page />, many(4));
    await answer();
    expect(screen.getByText('Has acertado')).toBeTruthy();
    expect(screen.getByRole('status')).toHaveTextContent('Respuesta correcta.');
    const next = screen.getByRole('button', { name: 'Siguiente' });
    expect(next).toHaveFocus();
    fireEvent.click(next);
    expect(document.querySelector('.quiz-question')).toHaveFocus();
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  });

  it('holds back a new version of the app until the test ends', async () => {
    open(<Page />, many(2));
    await answer();
    const reload = vi.fn();
    requestReload(reload);
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await answer();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Ver .*|Finalizar.*)$/ }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('counts only the first answer', async () => {
    open(<Page />, many(2));
    await answer(false);
    await answer(true);
    expect(screen.queryByText('Has acertado')).toBeNull();
  });
});

/** La cifra que acompaña a «Aciertos» en el resultado. */
const hits = () => screen.getByText('Aciertos').parentElement!;

describe('changing the size of a block halfway', () => {
  it('moves to the smaller block of the current question instead of showing «11 / 5»', async () => {
    open(<StudyChunkedQuiz />, many(24));
    await optionButtons();
    fireEvent.click(screen.getByRole('menuitemradio', { name: '20', hidden: true }));
    for (let i = 0; i < 10; i++) {
      await answer();
      fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    }
    expect(screen.getByLabelText('Pregunta 11 de 20')).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitemradio', { name: '5', hidden: true }));
    expect(screen.getByLabelText('Pregunta 1 de 5')).toBeTruthy();

    for (let i = 0; i < 5; i++) {
      await answer(i > 0);
      fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Finalizar bloque)$/ }));
    }
    const finished = await screen.findByRole('heading', { name: 'Bloque completado' });
    expect(finished).toHaveFocus();
    expect(hits()).toHaveTextContent('4 de 5');
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente bloque' }));
    expect(screen.getByLabelText('Pregunta 1 de 5')).toBeTruthy();
    await optionButtons();
    expect(screen.getByText('Pregunta 16.')).toBeTruthy();
  });

  it('starts the score again when the block is repeated', async () => {
    open(<StudyChunkedQuiz />, many(2));
    for (const right of [true, true]) {
      await answer(right);
      fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Finalizar bloque)$/ }));
    }
    fireEvent.click(await screen.findByRole('button', { name: 'Repetir bloque' }));
    for (const right of [false, true]) {
      await answer(right);
      fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Finalizar bloque)$/ }));
    }
    expect(screen.getByRole('heading', { name: 'Mazo completado' })).toBeTruthy();
    expect(hits()).toHaveTextContent('1 de 2');
    fireEvent.click(screen.getByRole('button', { name: 'Volver al mazo' }));
    await waitFor(() => expect(screen.getByText('Pantalla del mazo')).toBeTruthy());
  });
});

it('repeats the test from the first question with the score at zero', async () => {
  open(<StudyQuiz />, many(2));
  for (let i = 0; i < 2; i++) {
    await answer();
    fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Ver resultado)$/ }));
  }
  expect(hits()).toHaveTextContent('2 de 2');
  fireEvent.click(screen.getByRole('button', { name: 'Repetir todo' }));
  await optionButtons();
  expect(screen.getByLabelText('Pregunta 1 de 2')).toBeTruthy();
  for (const right of [false, true]) {
    await answer(right);
    fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Ver resultado)$/ }));
  }
  expect(hits()).toHaveTextContent('1 de 2');
});

it('offers another round with only the missed questions', async () => {
  open(<StudyQuiz />, many(4));
  const asked: string[] = [];
  for (const right of [true, false, true, false]) {
    await optionButtons();
    if (!right) asked.push(document.querySelector('.quiz-question')!.textContent!);
    await answer(right);
    fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Ver resultado)$/ }));
  }
  expect(hits()).toHaveTextContent('2 de 4');
  fireEvent.click(screen.getByRole('button', { name: 'Repetir las 2 falladas' }));
  for (const question of asked) {
    await optionButtons();
    expect(document.querySelector('.quiz-question')!.textContent).toBe(question);
    await answer(question !== asked[0]);
    fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Ver resultado)$/ }));
  }
  expect(hits()).toHaveTextContent('1 de 2');
  fireEvent.click(screen.getByRole('button', { name: 'Repetir la fallada' }));
  await answer();
  fireEvent.click(screen.getByRole('button', { name: 'Ver resultado' }));
  expect(hits()).toHaveTextContent('1 de 1');
  expect(screen.queryByRole('button', { name: /fallada/ })).toBeNull();
});

it('is answered with 1 to 4 and left with Escape', async () => {
  open(<StudyQuiz />, many(4));
  const buttons = await optionButtons();
  // La pregunta se ve un instante antes de que escuche el teclado.
  await act(async () => {});
  fireEvent.keyDown(document.body, { key: '9' });
  expect(buttons[1]).toHaveAttribute('aria-disabled', 'false');
  fireEvent.keyDown(document.body, { key: '2' });
  expect(buttons[1].className).toMatch(/is-(correct|wrong)/);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Siguiente' }), { key: 'Escape' });
  expect(await screen.findByText('Pantalla del mazo')).toBeTruthy();
});

it('repeats only the missed questions of a block', async () => {
  open(<StudyChunkedQuiz />, many(3));
  for (const right of [true, false, false]) {
    await answer(right);
    fireEvent.click(screen.getByRole('button', { name: /^(Siguiente|Finalizar bloque)$/ }));
  }
  expect(hits()).toHaveTextContent('1 de 3');
  fireEvent.click(screen.getByRole('button', { name: 'Repetir las 2 falladas' }));
  await optionButtons();
  expect(screen.getByLabelText('Pregunta 1 de 2')).toBeTruthy();
  expect(screen.getByText('Pregunta 2.')).toBeTruthy();
  await answer();
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  await answer(false);
  fireEvent.click(screen.getByRole('button', { name: 'Finalizar bloque' }));
  expect(hits()).toHaveTextContent('1 de 2');
  expect(screen.getByRole('button', { name: 'Repetir la fallada' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Repetir bloque' }));
  await optionButtons();
  expect(screen.getByLabelText('Pregunta 1 de 3')).toBeTruthy();
});

describe('a deck that comes in chunks', () => {
  const PER_CHUNK = 5;
  const serve = (notes: Note[], fails: () => boolean = () => false) =>
    vi.mocked(notesApi.getStudyChunk).mockImplementation(async (_deck, { offset }) => {
      if (offset > 0 && fails()) throw new Error('500');
      const end = offset + PER_CHUNK;
      return {
        notes: notes.slice(offset, end),
        total: notes.length,
        next: end < notes.length ? end : null,
      };
    });
  const advance = async () => {
    await answer();
    fireEvent.click(
      screen.getByRole('button', { name: /^(Siguiente|Ver resultado|Finalizar bloque)$/ }),
    );
  };

  it('counts the whole deck, and a chunk that arrives does not change the question', async () => {
    let arrive = () => {};
    const notes = many(7);
    serve(notes);
    const server = vi.mocked(notesApi.getStudyChunk).getMockImplementation()!;
    vi.mocked(notesApi.getStudyChunk).mockImplementation(async (deck, options) => {
      if (options.offset > 0) await new Promise<void>((resolve) => (arrive = resolve));
      return server(deck, options);
    });
    openPage(<StudyQuiz />);
    const texts = async () => (await optionButtons()).map((button) => button.textContent);
    const before = await texts();
    expect(screen.getByLabelText('Pregunta 1 de 7')).toBeTruthy();
    await act(async () => arrive());
    expect(await texts()).toEqual(before);
    for (let i = 0; i < 7; i++) await advance();
    expect(await screen.findByText('Aciertos')).toBeTruthy();
    expect(hits()).toHaveTextContent('7 de 7');
  });

  it.each([
    ['test de opciones', StudyQuiz, 'Pregunta 6 de 7'],
    ['test por bloques', StudyChunkedQuiz, 'Pregunta 6 de 7'],
  ])(
    '%s: a chunk that fails is said and retried without losing the progress',
    async (_name, Page, place) => {
      let down = true;
      serve(many(7), () => down);
      openPage(<Page />);
      for (let i = 0; i < 5; i++) await advance();
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se han podido cargar más tarjetas',
      );
      expect(screen.getByLabelText(place)).toBeTruthy();
      down = false;
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      await optionButtons();
      expect(screen.queryByRole('alert')).toBeNull();
      await waitFor(() => expect(document.querySelector('.quiz-question')).toHaveFocus());
      for (let i = 0; i < 2; i++) await advance();
      await screen.findByText('Aciertos');
      expect(hits()).toHaveTextContent('7 de 7');
    },
  );
});

it.each([
  ['test', <StudyQuiz />],
  ['chunked test', <StudyChunkedQuiz />],
])('a %s with the same answer everywhere goes back to the deck', async (_name, page) => {
  open(
    page,
    [1, 2, 3, 4, 5].map((id) => note(id, `Pregunta ${id}.`, 'Verdadero')),
  );
  expect(await screen.findByText('Pantalla del mazo')).toBeInTheDocument();
  expect(toast).toHaveBeenCalledWith(expect.stringContaining('repiten la pregunta o la respuesta'));
});
