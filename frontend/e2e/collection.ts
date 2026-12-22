import type { Page } from '@playwright/test';

export const deck = {
  id: 'paper-deck',
  userId: 'fixture',
  name: 'Biología · Cuaderno de repaso',
  description: 'Datos locales de prueba',
  parentId: null,
  presetId: null,
  createdAt: '2026-10-30',
};
export const notes = Array.from({ length: 4 }, (_, index) => ({
  id: `note-${index}`,
  deckId: deck.id,
  userId: 'fixture',
  noteType: 'basic',
  fieldsJson: JSON.stringify({
    front: `Concepto ${index + 1}`,
    back: `Explicación del concepto ${index + 1}`,
  }),
  tags: 'biología',
  createdAt: '2026-10-30',
  updatedAt: '2026-10-30',
}));

/** Una cuenta con un mazo de cuatro tarjetas, servida entera desde la prueba. */
export async function fixture(page: Page, authenticated = true) {
  const decks = [deck];
  if (authenticated)
    await page.addInitScript(() => {
      const token = `e30.${btoa(JSON.stringify({ sub: 'fixture', name: 'Prueba local', email: 'fixture@example.invalid', exp: 4102444800 }))}.fixture`;
      localStorage.setItem('loopdeck_jwt_token', token);
    });
  // En el contexto: con service worker, las peticiones salen de él y no de la página.
  await page.context().route(/^http:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api', '');
    let body: unknown;
    let status = 200;
    if (path === '/auth/refresh' || path === '/auth/login' || path === '/auth/register') {
      status = 401;
      body = {};
    } else if (path === '/version') body = { version: 'fixture' };
    else if (path === '/decks') {
      if (route.request().method() === 'POST') {
        const created = { ...deck, id: 'created', ...route.request().postDataJSON() };
        decks.push(created);
        body = created;
      } else body = decks;
    } else if (path === '/decks/stats')
      body = {
        [deck.id]: { newCount: 4, learningCount: 2, reviewCount: 3, totalCount: 9, noteCount: 4 },
      };
    else if (path.endsWith('/notes/page')) {
      const url = new URL(route.request().url());
      const q = (url.searchParams.get('search') || '').toLowerCase();
      const tag = url.searchParams.get('tag');
      const filtered = notes.filter(
        (note) =>
          note.fieldsJson.toLowerCase().includes(q) && (!tag || note.tags.split(',').includes(tag)),
      );
      body = {
        items: filtered.map((note) => ({ note, state: 'new' })),
        total: filtered.length,
        page: 0,
        size: 25,
      };
    } else if (path.endsWith('/notes/tags')) body = ['biología'];
    else if (path.endsWith('/study/batch'))
      body = {
        items: notes.map((note, index) => ({
          note,
          card: {
            id: `card-${index}`,
            noteId: note.id,
            state: 'new',
            intervalDays: 0,
            easeFactor: 2.5,
          },
          intervals: { 1: '1m', 2: '6m', 3: '10m', 4: '4d' },
        })),
        counts: { newCount: 4, learningCount: 2, reviewCount: 3 },
        hasMore: false,
      };
    else if (path.endsWith('/notes')) body = notes;
    else if (path === '/decks/activity')
      body = {
        streak: 3,
        accuracy: 88,
        days: Array.from({ length: 7 }, (_, index) => ({
          date: `2026-10-${24 + index}`,
          reviews: index * 5,
        })),
      };
    else if (path === '/users/me/passkeys') body = [];
    // Los modos de estudio leen el mazo por tramos.
    else if (path.endsWith('/study-notes')) body = { notes, total: notes.length, next: null };
    else if (path.endsWith('/card-states')) body = {};
    else if (path.endsWith('/study'))
      body = notes.map((note, index) => ({
        note,
        card: {
          id: `card-${index}`,
          noteId: note.id,
          state: 'new',
          intervalDays: 0,
          easeFactor: 2.5,
        },
        intervals: { 1: '1m', 2: '6m', 3: '10m', 4: '4d' },
      }));
    else if (path.endsWith('/document/info')) body = { hasDocument: false };
    else if (path === '/templates')
      body = [
        { id: 'biology', name: 'Biología', description: 'Plantilla local de prueba', cardCount: 4 },
      ];
    // Sin nada preparado de antemano: el repaso pide su tanda al abrirse.
    else if (path === '/study/prepare') body = {};
    // Lo que no está previsto aquí ni en la propia prueba la hace fallar (e2e/fixtures.ts).
    else return route.fallback();
    await route.fulfill({ status, json: body });
  });
}
