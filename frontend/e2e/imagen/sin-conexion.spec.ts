import { test, expect, type BrowserContext } from '@playwright/test';
import {
  abrirConServiceWorker,
  crearMazo,
  entrarConCuentaNueva,
  repasosPorTarjeta,
  valorar,
} from './servidor';

/**
 * El servidor atiende la primera petición a `url`, pero su respuesta no llega al teléfono. Devuelve la
 * clave de cada petición que ha salido. Se intercepta en el contexto y no en la página porque las
 * escrituras pasan por el service worker.
 */
async function perderPrimeraRespuesta(
  context: BrowserContext,
  url: string,
  clave: (body: Record<string, unknown>, headers: Record<string, string>) => unknown,
) {
  const enviadas: unknown[] = [];
  await context.route(url, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    enviadas.push(clave(request.postDataJSON(), request.headers()));
    if (enviadas.length > 1) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  return enviadas;
}

test('repasar sin conexión, recargar y volver a tener red guarda cada respuesta una vez', async ({
  page,
  context,
}) => {
  const deckId = await crearMazo(page, await entrarConCuentaNueva(page), 4);
  await abrirConServiceWorker(page);
  await page.goto(`/study/${deckId}`);
  await expect(page.getByRole('button', { name: 'Mostrar respuesta', exact: true })).toBeVisible();

  // Sin red se sigue estudiando con las tarjetas ya cargadas: tras cada nota aparece la siguiente.
  await context.setOffline(true);
  for (let i = 0; i < 3; i++) await valorar(page, /Fácil/);
  await expect(page.getByRole('button', { name: 'Mostrar respuesta', exact: true })).toBeVisible();
  expect(repasosPorTarjeta(deckId)).toEqual([0, 0, 0, 0]);

  // La app abre sin conexión y enseña los mazos guardados, no una colección vacía.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mazo de prueba' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mazo de prueba' })).toBeVisible();

  await context.setOffline(false);
  await expect.poll(() => repasosPorTarjeta(deckId), { timeout: 30_000 }).toEqual([0, 1, 1, 1]);

  // Otra apertura no reenvía nada.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mazo de prueba' })).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(repasosPorTarjeta(deckId)).toEqual([0, 1, 1, 1]);
});

test('si se pierde la respuesta de un repaso ya guardado, se reintenta solo y no se duplica', async ({
  page,
  context,
}) => {
  const deckId = await crearMazo(page, await entrarConCuentaNueva(page), 2);
  await page.goto(`/study/${deckId}`);
  const enviados = await perderPrimeraRespuesta(
    context,
    '**/api/cards/*/review',
    (body) => body.requestId,
  );
  await valorar(page, /Fácil/);
  await expect.poll(() => repasosPorTarjeta(deckId)).toEqual([0, 1]);

  // El repaso no se detiene: la siguiente tarjeta está ahí.
  await valorar(page, /Fácil/);
  await expect.poll(() => repasosPorTarjeta(deckId), { timeout: 30_000 }).toEqual([1, 1]);
  // El primero se repitió con la misma clave, y el servidor lo reconoció.
  await expect.poll(() => enviados.length, { timeout: 30_000 }).toBe(3);
  expect(enviados.filter((id) => id === enviados[0])).toHaveLength(2);
  expect(repasosPorTarjeta(deckId)).toEqual([1, 1]);
});

test('si se pierde la respuesta al añadir una tarjeta, repetir no la duplica', async ({
  page,
  context,
}) => {
  const deckId = await crearMazo(page, await entrarConCuentaNueva(page), 0);
  await page.goto(`/add/${deckId}`);
  await page.getByRole('textbox', { name: 'Frente de la tarjeta' }).fill('Mitosis');
  await page.getByRole('textbox', { name: 'Dorso de la tarjeta' }).fill('División celular');
  const enviadas = await perderPrimeraRespuesta(
    context,
    '**/api/notes',
    (_, headers) => headers['idempotency-key'],
  );
  const guardar = page.getByRole('button', { name: 'Añadir y cerrar', exact: true });
  await guardar.click();
  await expect.poll(() => repasosPorTarjeta(deckId)).toEqual([0]);
  // Lo escrito sigue ahí para repetirlo.
  await expect(page.getByRole('textbox', { name: 'Frente de la tarjeta' })).toHaveText('Mitosis');
  await guardar.click();
  await expect.poll(() => enviadas.length).toBe(2);
  expect(enviadas[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(enviadas[1]).toBe(enviadas[0]);
  await expect(page).not.toHaveURL(/\/add\//);
  expect(repasosPorTarjeta(deckId)).toEqual([0]);
});
