import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decksApi, notesApi } from '../services/api';
import { useDeckStudyLoader } from './useDeckStudyData';
import type { Note } from '../types';

vi.mock('../services/api', () => ({
  decksApi: { getAll: vi.fn() },
  notesApi: { getByDeck: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));

const notes = [{ id: 'n1' }, { id: 'n2' }] as Note[];

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useDeckStudyLoader(), { wrapper }).result;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(decksApi.getAll).mockResolvedValue([{ id: 'deck', name: 'Mazo' }] as never);
  vi.mocked(notesApi.getByDeck).mockResolvedValue(notes);
});

describe('useDeckStudyLoader', () => {
  it('pasar de un modo de estudio a otro no vuelve a descargar el mazo', async () => {
    const load = mount();
    await load.current('deck');
    const again = await load.current('deck');

    expect(again.deck?.name).toBe('Mazo');
    expect(again.notes).toEqual(notes);
    expect(decksApi.getAll).toHaveBeenCalledTimes(1);
    expect(notesApi.getByDeck).toHaveBeenCalledTimes(1);
  });

  it('pide el mazo y sus notas a la vez, sin esperar a uno para pedir el otro', async () => {
    let releaseDecks: (value: never) => void = () => {};
    vi.mocked(decksApi.getAll).mockReturnValue(new Promise((resolve) => (releaseDecks = resolve)));
    const load = mount();
    const pending = load.current('deck');
    await Promise.resolve();

    expect(notesApi.getByDeck).toHaveBeenCalledWith('deck');
    releaseDecks([{ id: 'deck', name: 'Mazo' }] as never);
    await pending;
  });

  it('cada modo recibe su propia copia: ordenarla no cambia lo guardado', async () => {
    const load = mount();
    (await load.current('deck')).notes.reverse();

    expect((await load.current('deck')).notes.map((note) => note.id)).toEqual(['n1', 'n2']);
  });

  it('un mazo que no existe se avisa como tal aunque sus notas fallen', async () => {
    vi.mocked(notesApi.getByDeck).mockRejectedValue(new Error('400'));

    expect(await mount().current('otro')).toEqual({ notes: [] });
  });

  it('si el mazo existe pero las notas fallan, el error llega a la pantalla', async () => {
    vi.mocked(notesApi.getByDeck).mockRejectedValue(new Error('500'));

    await expect(mount().current('deck')).rejects.toThrow('500');
  });
});
