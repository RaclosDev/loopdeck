import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiApi } from '../services/api';
import { lookupDefinition } from './definitionService';

vi.mock('../services/api', () => ({ aiApi: { definition: vi.fn() } }));

describe('lookupDefinition', () => {
  beforeEach(() => {
    vi.mocked(aiApi.definition).mockRejectedValue(new Error('503'));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('usa la definición de la IA sin llamar a Wikipedia', async () => {
    vi.mocked(aiApi.definition).mockResolvedValue({ definition: 'Insecto de cuerpo aplanado.' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect((await lookupDefinition(' Cucaracha '))?.definition).toBe('Insecto de cuerpo aplanado.');
    expect(aiApi.definition).toHaveBeenCalledWith('cucaracha');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no espera a Wikipedia sin límite', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    // No se ha podido buscar: no es lo mismo que no haberla encontrado.
    await expect(lookupDefinition('cucaracha')).rejects.toThrow('503');

    expect(fetchMock.mock.calls[0]).toHaveLength(2);
    expect((fetchMock.mock.calls[0] as unknown[])[1]).toMatchObject({
      signal: expect.any(AbortSignal),
    });
  });

  it('dice que no hay definición solo si se ha podido buscar', async () => {
    vi.mocked(aiApi.definition).mockResolvedValue({ definition: '' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ query: { pages: [{ missing: true }] } }))),
    );
    expect(await lookupDefinition('xyzzy')).toBeNull();
  });

  it('sigue las redirecciones de Wikipedia cuando la IA no responde', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.hostname !== 'es.wikipedia.org') return new Response('', { status: 503 });
      const redirected = url.searchParams.get('redirects') === '1';
      const page = redirected
        ? { title: 'Blattodea', extract: 'Insectos de cuerpo aplanado; incluyen a las cucarachas.' }
        : { title: 'Cucaracha', extract: '' };
      return new Response(JSON.stringify({ query: { pages: [page] } }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await lookupDefinition('cucaracha');

    expect(result?.definition).toMatch(/^Insectos de cuerpo aplanado/);
    expect(result?.definition).not.toMatch(/cucaracha/i);
  });
});
