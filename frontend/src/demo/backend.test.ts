import { describe, expect, it } from 'vitest';
import type { InternalAxiosRequestConfig } from 'axios';
import { demoAdapter } from './backend';
import type { StudyNotesChunk } from '../types';

type Deck = { id: string; name: string };

async function call<T = unknown>(method: string, url: string, data?: unknown, params?: object) {
  const config = { method, url, data, params, headers: {} } as InternalAxiosRequestConfig;
  return (await demoAdapter(config)).data as T;
}

describe('backend del modo demo', () => {
  it('trae varios mazos de prueba con notas y estadísticas', async () => {
    const decks = await call<Deck[]>('get', '/decks');
    expect(decks.length).toBeGreaterThan(2);

    const stats = await call<Record<string, unknown>>('get', '/decks/stats');
    expect(Object.keys(stats)).toHaveLength(decks.length);

    const deckId = decks[0].id;
    const study = await call<StudyNotesChunk>('get', `/decks/${deckId}/study-notes`);
    expect(study.notes.length).toBeGreaterThan(0);
    expect(study.next).toBeNull();
    expect(await call('get', `/decks/${deckId}/notes/tags`)).toBeInstanceOf(Array);
    expect(await call('get', `/decks/${deckId}/card-states`)).toBeTypeOf('object');
    expect(await call('get', `/decks/${deckId}/document/info`)).toEqual({ hasDocument: false });

    const page = await call<{ items: unknown[]; total: number }>(
      'get',
      `/decks/${deckId}/notes/page?size=5&page=0`,
    );
    expect(page.items.length).toBeLessThanOrEqual(5);
    expect(page.total).toBe(study.total);
  });

  it('con límite de nuevas, el recuento y la tanda dicen lo mismo al repasar y al deshacer', async () => {
    type Batch = { items: { card: { id: string; state: string } }[]; counts: { newCount: number } };
    const deck = await call<Deck>('post', '/decks', { name: 'Cupo' });
    const fieldsJson = JSON.stringify({ front: 'a', back: 'b' });
    await call('post', `/decks/${deck.id}/import`, Array(5).fill({ fieldsJson }));
    const news = async () => {
      const batch = await call<Batch>('get', `/decks/${deck.id}/study/batch`);
      expect(batch.items).toHaveLength(batch.counts.newCount);
      return batch;
    };
    await call('put', `/decks/${deck.id}/new-per-day`, { limit: 2 });
    const { items } = await news();
    expect(items).toHaveLength(2);
    const card = items[0].card.id;
    const { reviewId } = await call<{ reviewId: string }>('post', `/cards/${card}/review`, {
      rating: 4,
    });
    expect((await news()).items).toHaveLength(1);
    await call('post', `/cards/${card}/restore`, { reviewId });
    expect((await news()).items).toHaveLength(2);
    await call('put', `/decks/${deck.id}/new-per-day`, { limit: null });
    expect((await news()).items).toHaveLength(5);
    await call('delete', `/decks/${deck.id}`);
  });

  it('ordena por fallos solo lo que se ha fallado', async () => {
    type Page = { items: { lapses?: number }[]; total: number };
    const all = await call<Page>('get', '/notes/page');
    const failed = await call<Page>('get', '/notes/page', undefined, { order: 'failed' });
    expect(all.items[0].lapses).toBeUndefined();
    expect(failed.total).toBeGreaterThan(0);
    expect(failed.total).toBeLessThan(all.total);
    const lapses = failed.items.map((item) => item.lapses ?? 0);
    expect(lapses).toEqual([...lapses].sort((x, y) => y - x));
    expect(Math.min(...lapses)).toBeGreaterThan(0);
  });

  it('permite crear, editar y borrar mazos y notas en memoria', async () => {
    const deck = await call<Deck>('post', '/decks', JSON.stringify({ name: 'Prueba' }));
    expect(deck.name).toBe('Prueba');
    await expect(call('post', '/decks', { name: ' ' })).rejects.toMatchObject({
      response: { status: 400 },
    });

    const renamed = await call<Deck>('put', `/decks/${deck.id}`, { name: 'Renombrado' });
    expect(renamed.name).toBe('Renombrado');

    const fieldsJson = JSON.stringify({ front: 'hola', back: 'hello' });
    const note = await call<{ id: string }>('post', '/notes', { deckId: deck.id, fieldsJson });
    await call('put', `/notes/${note.id}`, { fieldsJson, tags: 'saludos' });
    await call('post', `/decks/${deck.id}/import`, [{ fieldsJson }]);
    const search = await call<{ total: number }>('get', `/decks/${deck.id}/notes/page`, undefined, {
      search: 'hola',
      tag: 'saludos',
    });
    expect(search.total).toBe(1);

    await call('delete', `/notes/${note.id}`);
    expect(await call('get', `/decks/${deck.id}/study-notes`)).toMatchObject({ total: 1 });
    await call('delete', `/decks/${deck.id}`);
    await expect(call('get', `/decks/${deck.id}/study-notes`)).rejects.toMatchObject({
      response: { status: 404 },
    });
  });

  it('simula el estudio: repaso, deshacer y preparación de lotes', async () => {
    const [deck] = await call<Deck[]>('get', '/decks');
    const queue = await call<{ card: { id: string } }[] | { id: string }[]>(
      'get',
      `/decks/${deck.id}/study`,
    );
    expect(queue.length).toBeGreaterThan(0);
    const batch = await call<{ items: unknown[] }>('get', `/decks/${deck.id}/study/batch`);
    expect(batch.items.length).toBeGreaterThan(0);

    const prepared = await call<Record<string, unknown>>('post', '/study/prepare', {
      deckIds: [deck.id, 'no-existe'],
    });
    expect(Object.keys(prepared)).toEqual([deck.id]);

    const first = queue[0] as { card?: { id: string }; id?: string };
    const cardId = first.card?.id ?? first.id;
    for (const rating of [1, 2, 3, 4]) {
      const { reviewId } = await call<{ reviewId: string }>('post', `/cards/${cardId}/review`, {
        rating,
      });
      const undone = await call<{ alreadyUndone: boolean }>('post', `/cards/${cardId}/restore`, {
        reviewId,
      });
      expect(undone.alreadyUndone).toBe(false);
    }
    const custom = await call<{
      card: { state: string; learningStep: number; intervalDays: number };
    }>('post', `/cards/${cardId}/review`, { rating: 3, customIntervalMinutes: 2880 });
    expect(custom.card).toMatchObject({ state: 'review', learningStep: 0, intervalDays: 2 });
    const again = await call<{ alreadyUndone: boolean }>('post', `/cards/${cardId}/restore`, {
      reviewId: 'otro',
    });
    expect(again.alreadyUndone).toBe(true);
    await expect(call('post', '/cards/nada/review', {})).rejects.toMatchObject({
      response: { status: 404 },
    });
  });

  it('ofrece plantillas e IA de ejemplo y rechaza lo que no existe', async () => {
    const templates = await call<{ id: string }[]>('get', '/templates');
    expect(templates.length).toBeGreaterThan(0);
    const created = await call<Deck>('post', '/templates/import', undefined, {
      type: templates[0].id,
    });
    expect(
      (await call<StudyNotesChunk>('get', `/decks/${created.id}/study-notes`)).total,
    ).toBeGreaterThan(0);
    await expect(call('post', '/templates/import', undefined, { type: 'x' })).rejects.toMatchObject(
      { response: { status: 404 } },
    );

    const chat = await call<{ response: string }>('post', '/ai/chat', { prompt: 'Explícame esto' });
    expect(chat.response).not.toBe('');
    expect(await call('post', '/ai/mass-define', { words: 'casa\nperro' })).toHaveLength(2);

    expect(await call('get', '/version')).toEqual({ version: 'demo' });
    expect(await call('post', '/auth/logout')).toEqual({});
    await expect(call('post', `/decks/${created.id}/document`)).rejects.toMatchObject({
      response: { status: 403 },
    });
    await expect(call('get', '/desconocido')).rejects.toMatchObject({ response: { status: 404 } });
  });

  it('el tutor de ejemplo responde con la tarjeta que se nombra, no con la primera que comparte una palabra', async () => {
    const context =
      'Pregunta: to keep up with\nRespuesta: Seguir el ritmo de.\n' +
      'Pregunta: to put off\nRespuesta: Aplazar.\n' +
      'Pregunta: to look forward to\nRespuesta: Tener ganas de.\n';
    const ask = async (prompt: string) =>
      (await call<{ response: string }>('post', '/ai/chat', { prompt, context })).response;

    const reply = await ask('¿Qué diferencia hay entre put off y put up with?');
    expect(reply).toContain('to put off');
    expect(reply).not.toContain('keep up with');
    expect(await ask('¿Cómo se dice aplazar?')).toContain('to put off');
    expect(await ask('háblame de química')).toContain('No encuentro eso');
  });

  it('devuelve con el repaso los plazos que tendrá la tarjeta la próxima vez', async () => {
    const [deck] = await call<Deck[]>('get', '/decks');
    const { items } = await call<{ items: { card: { id: string } }[] }>(
      'get',
      `/decks/${deck.id}/study/batch?limit=1`,
    );
    const { intervals } = await call<{ intervals: Record<number, string> }>(
      'post',
      `/cards/${items[0].card.id}/review`,
      { rating: 1 },
    );
    expect(Object.keys(intervals)).toEqual(['1', '2', '3', '4']);
  });

  it('da las notas de un mazo grande por tramos, en cualquier orden y sin repetir', async () => {
    const deck = await call<Deck>('post', '/decks', { name: 'Grande' });
    const fieldsJson = JSON.stringify({ front: 'f', back: 'b' });
    await call('post', `/decks/${deck.id}/import`, Array(250).fill({ fieldsJson }));
    const read = async (params: object) => {
      const ids: string[] = [];
      let next: number | null = 0;
      while (next !== null) {
        const chunk: StudyNotesChunk = await call(
          'get',
          `/decks/${deck.id}/study-notes`,
          undefined,
          { ...params, offset: next },
        );
        ids.push(...chunk.notes.map((note) => note.id));
        next = chunk.next;
      }
      return ids;
    };
    const newest = await read({});
    expect(new Set(newest).size).toBe(250);
    expect(await read({ order: 'oldest' })).toEqual([...newest].reverse());
    const shuffled = await read({ seed: 'x' });
    expect(shuffled).not.toEqual(newest);
    expect([...shuffled].sort()).toEqual([...newest].sort());
    expect(await read({ seed: 'x' })).toEqual(shuffled);
  });
});
