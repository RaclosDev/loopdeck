import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decksApi, notesApi } from '../services/api';
import { useStudyNotes } from './useStudyNotes';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn() },
  notesApi: { getStudyChunk: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: vi.fn() }) }));

const getChunk = vi.mocked(notesApi.getStudyChunk);
const noNetwork = () => new AxiosError('Network Error', 'ERR_NETWORK');
const note = (id: string) => ({ id, noteType: 'basic', fieldsJson: '{}', tags: '' });

/** Mazo de `size` notas, de n0 (la más nueva) en adelante, servido en tramos de `step`. */
function serve(size: number, step = 200) {
  const ids = Array.from({ length: size }, (_, i) => `n${i}`);
  getChunk.mockImplementation(async (_deck, { offset, order, seed }) => {
    // Un barajado cualquiera, pero siempre el mismo: primero las impares.
    const sorted = seed
      ? [...ids.filter((_, i) => i % 2), ...ids.filter((_, i) => i % 2 === 0)]
      : order === 'oldest'
        ? [...ids].reverse()
        : ids;
    const end = offset + step;
    return {
      notes: sorted.slice(offset, end).map(note),
      total: size,
      next: end < size ? end : null,
    };
  });
  return ids;
}

type Props = Parameters<typeof useStudyNotes>[2] & {
  order?: Parameters<typeof useStudyNotes>[1];
  deckId?: string;
};
function mount(props: Props = {}, client = new QueryClient()) {
  client.setDefaultOptions({ queries: { retry: false } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/hub/deck/guide']}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return renderHook(
    ({ order = 'newest', deckId = 'deck', ...options }: Props) => ({
      study: useStudyNotes(deckId, order, options),
      path: useLocation().pathname,
    }),
    { wrapper, initialProps: props },
  );
}
type Mounted = ReturnType<typeof mount>['result'];
const ids = (result: Mounted) => result.current.study.notes.map((item) => item.id);
const loaded = (result: Mounted) =>
  waitFor(() => expect(result.current.study.deck?.name).toBe('Mazo'));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
});

describe('un mazo normal', () => {
  it('llega de una sola vez y pasar de un modo a otro no lo vuelve a descargar', async () => {
    const all = serve(200);
    const client = new QueryClient();
    const chunked = mount({ order: 'newest', position: 199 }, client);
    await loaded(chunked.result);
    const guide = mount({ order: 'oldest', position: 199 }, client);
    await loaded(guide.result);
    const quiz = mount({ order: 'random', position: 199 }, client);
    await loaded(quiz.result);

    expect(ids(chunked.result)).toEqual(all);
    expect(ids(guide.result)).toEqual([...all].reverse());
    expect(ids(quiz.result)).not.toEqual(all);
    expect([...ids(quiz.result)].sort()).toEqual([...all].sort());
    expect(quiz.result.current.study).toMatchObject({ total: 200, hasMore: false });
    expect(getChunk).toHaveBeenCalledTimes(1);
    expect(decksApi.getAll).toHaveBeenCalledTimes(1);
  });

  it('pide el mazo y sus notas a la vez, sin esperar a uno para pedir el otro', async () => {
    serve(2);
    vi.mocked(decksApi.getAll).mockReturnValue(new Promise(() => {}));
    mount();
    await waitFor(() => expect(getChunk).toHaveBeenCalled());
  });

  it('si no existe se avisa como tal, aunque sus notas fallen', async () => {
    getChunk.mockRejectedValue(new Error('400'));
    const { result } = mount({ deckId: 'otro' });
    await waitFor(() => expect(result.current.path).toBe('/'));
    expect(result.current.study.loadError).toBe(false);
  });

  it('si las notas fallan, se dice y se puede reintentar', async () => {
    getChunk.mockRejectedValue(new Error('500'));
    const { result } = mount();
    await waitFor(() => expect(result.current.study.loadError).toBe(true));
    serve(2);
    act(() => result.current.study.retry());
    await loaded(result);
    expect(result.current.study.loadError).toBe(false);
  });
});

describe('un mazo grande', () => {
  it.each(['newest', 'oldest', 'random'] as const)(
    'en orden %s pide el tramo siguiente al acercarse al final, sin huecos ni repetidos',
    async (order) => {
      const all = serve(450);
      const { result, rerender } = mount({ order, position: 0 });
      await loaded(result);
      expect(result.current.study).toMatchObject({ total: 450, hasMore: true });
      expect(ids(result)).toHaveLength(200);
      rerender({ order, position: 149 });
      await act(async () => {});
      expect(ids(result)).toHaveLength(200);
      const first = ids(result);
      for (const position of [150, 350]) {
        rerender({ order, position });
        await waitFor(() => expect(ids(result).length).toBeGreaterThan(position + 50));
      }
      expect(ids(result).slice(0, 200)).toEqual(first);
      expect([...ids(result)].sort()).toEqual([...all].sort());
      expect(result.current.study.hasMore).toBe(false);
      if (order !== 'random')
        expect(ids(result)).toEqual(order === 'oldest' ? [...all].reverse() : all);
    },
  );

  it('conserva lo cargado si falla un tramo, y lo pide otra vez al avanzar o al reintentar', async () => {
    serve(450);
    const { result, rerender } = mount({ position: 0 });
    await loaded(result);
    getChunk.mockClear().mockRejectedValue(noNetwork());
    rerender({ position: 180 });
    await waitFor(() => expect(result.current.study.moreFailed).toBe(true));
    await act(async () => {});
    expect(getChunk).toHaveBeenCalledTimes(1);
    expect(ids(result)).toHaveLength(200);

    rerender({ position: 181 });
    await waitFor(() => expect(getChunk).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.study.moreFailed).toBe(true));
    serve(450);
    await act(() => result.current.study.loadMore());
    expect(ids(result)).toHaveLength(400);
    expect(result.current.study.moreFailed).toBe(false);
  });

  it('retoma el tramo que falló cuando vuelve la red', async () => {
    serve(300);
    const { result, rerender } = mount({ position: 0 });
    await loaded(result);
    getChunk.mockRejectedValue(noNetwork());
    rerender({ position: 199 });
    await waitFor(() => expect(result.current.study.moreFailed).toBe(true));
    serve(300);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(ids(result)).toHaveLength(300));
  });

  it.each(['oldest', 'random'] as const)(
    'sin red, el modo en orden %s sigue con los tramos guardados',
    async (order) => {
      const all = serve(450);
      const online = getChunk.getMockImplementation()!;
      getChunk.mockImplementation(async (deck, options) => {
        // Guardado: solo el orden por defecto. Lo barajado no se guarda.
        if (options.seed || options.order === 'oldest') throw noNetwork();
        return online(deck, options);
      });
      const { result, rerender } = mount({ order, position: 0 });
      await loaded(result);
      expect([...ids(result)].sort()).toEqual(all.slice(0, 200).sort());
      rerender({ order, position: 199 });
      await waitFor(() => expect(ids(result)).toHaveLength(400));
      rerender({ order, position: 399 });
      await waitFor(() => expect([...ids(result)].sort()).toEqual([...all].sort()));
    },
  );

  it('no repite una nota que se ha desplazado de tramo mientras tanto', async () => {
    serve(300);
    const { result, rerender } = mount({ position: 0 });
    await loaded(result);
    getChunk.mockResolvedValue({ notes: [note('n199'), note('n200')], total: 201, next: null });
    rerender({ position: 199 });
    await waitFor(() => expect(result.current.study.hasMore).toBe(false));
    expect(ids(result).slice(-2)).toEqual(['n199', 'n200']);
    expect(result.current.study.total).toBe(201);
  });

  it('con tramos de una sola nota sigue pidiendo hasta tener bastante', async () => {
    serve(20, 1);
    const enough = (notes: unknown[]) => notes.length >= 8;
    const { result } = mount({ order: 'oldest', enough });
    await waitFor(() => expect(ids(result)).toHaveLength(8));
    await act(async () => {});
    expect(ids(result)).toHaveLength(8);
    expect(result.current.study).toMatchObject({ total: 20, hasMore: true });
  });
});
