import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export interface Cuenta {
  id: string;
  token: string;
}

/** Consulta la base de datos de la prueba: lo que cuenta es lo guardado, no lo que diga la pantalla. */
export function sql(query: string): string {
  const container = process.env.LOOPDECK_DB_CONTAINER;
  if (!container) throw new Error('Falta LOOPDECK_DB_CONTAINER: usa «npm run e2e:imagen»');
  return execFileSync(
    'docker',
    ['exec', container, 'psql', '-U', 'loopdeck', '-d', 'loopdeck', '-tAc', query],
    { encoding: 'utf8' },
  ).trim();
}

/** Repasos guardados de cada tarjeta del mazo, de menor a mayor: «1,1,0» es una sin repasar. */
export function repasosPorTarjeta(deckId: string): number[] {
  if (!/^[0-9a-f-]{36}$/.test(deckId)) throw new Error('Identificador de mazo no válido');
  const rows = sql(
    `SELECT count(r.id) FROM cards c LEFT JOIN reviews r ON r.card_id = c.id
     WHERE c.deck_id = '${deckId}' GROUP BY c.id ORDER BY 1`,
  );
  return rows.split('\n').filter(Boolean).map(Number);
}

/** Cuenta nueva con la sesión abierta en el navegador, sin pasar por el formulario. */
export async function entrarConCuentaNueva(page: Page): Promise<Cuenta> {
  const response = await page.request.post('/api/auth/register', {
    data: {
      email: `prueba-${randomUUID()}@example.com`,
      name: 'Prueba',
      password: `clave-${randomUUID()}`,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { token } = (await response.json()) as { token: string };
  await page.goto('/privacidad');
  await page.evaluate((value) => localStorage.setItem('loopdeck_jwt_token', value), token);
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as {
    sub: string;
  };
  return { id: claims.sub, token };
}

/** Un mazo con `count` tarjetas básicas («Pregunta 1», «Respuesta 1»…). Devuelve su id. */
export async function crearMazo(page: Page, { token }: Cuenta, count: number): Promise<string> {
  const headers = { Authorization: `Bearer ${token}` };
  const deck = await page.request.post('/api/decks', { headers, data: { name: 'Mazo de prueba' } });
  expect(deck.ok(), await deck.text()).toBe(true);
  const { id } = (await deck.json()) as { id: string };
  for (let i = 1; i <= count; i++) {
    const note = await page.request.post('/api/notes', {
      headers,
      data: {
        deckId: id,
        noteType: 'basic',
        fieldsJson: JSON.stringify({ front: `Pregunta ${i}`, back: `Respuesta ${i}` }),
        tags: '',
      },
    });
    expect(note.ok(), await note.text()).toBe(true);
  }
  return id;
}

/** Abre la app y espera a que el service worker la controle: desde ahí puede abrirse sin conexión. */
export async function abrirConServiceWorker(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
      );
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mazo de prueba' })).toBeVisible();
}

/** Gira la tarjeta y la valora como quien la lee: sin tocar los botones nada más aparecer. */
export async function valorar(page: Page, nota: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Mostrar respuesta', exact: true }).click();
  const boton = page.getByRole('button', { name: nota });
  await expect(boton).toBeVisible();
  await page.waitForTimeout(500);
  await boton.click();
}
