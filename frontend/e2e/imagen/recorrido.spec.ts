import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { crearMazo, entrarConCuentaNueva, repasosPorTarjeta, sql, valorar } from './servidor';

test('registro, mazo, tarjeta, repaso y recarga contra el servidor real', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const failures: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`);
  });
  const email = `prueba-${randomUUID()}@example.com`;

  // Registro: el acceso es único y crea la cuenta si el correo no existe, con o sin confirmarlo antes.
  await page.goto('/registro');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(`clave-${randomUUID()}`);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  const decks = page.getByRole('heading', { name: 'Mis mazos', exact: true });
  const confirm = page.getByRole('button', { name: /crear (la |una |mi )?cuenta/i });
  await expect(decks.or(confirm).first()).toBeVisible();
  if (await confirm.isVisible()) await confirm.click();
  await expect(decks).toBeVisible();
  expect(sql(`SELECT count(*) FROM users WHERE email = '${email}'`)).toBe('1');

  // Mazo.
  await page.getByRole('button', { name: 'Nuevo mazo' }).click();
  await page.getByRole('textbox', { name: 'Nombre del mazo' }).fill('Biología');
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Biología' })).toBeVisible();

  // Tarjeta.
  // El mazo se ve en cuanto se pulsa «Crear», antes de que el servidor lo haya guardado.
  let deckId = '';
  await expect
    .poll(() => {
      deckId = sql(
        `SELECT d.id FROM decks d JOIN users u ON u.id = d.user_id WHERE u.email = '${email}'`,
      );
      return deckId;
    })
    .not.toBe('');
  await page.goto(`/add/${deckId}`);
  await page.getByRole('textbox', { name: 'Frente de la tarjeta' }).fill('¿Qué es la mitosis?');
  await page.getByRole('textbox', { name: 'Dorso de la tarjeta' }).fill('División de una célula');
  await page.getByRole('button', { name: 'Añadir y cerrar', exact: true }).click();
  await expect.poll(() => repasosPorTarjeta(deckId)).toEqual([0]);

  // Repaso.
  await page.goto(`/study/${deckId}`);
  await expect(page.getByText('¿Qué es la mitosis?')).toBeVisible();
  await valorar(page, /Fácil/);
  await expect(page.getByRole('heading', { name: '¡Sesión completada!' })).toBeVisible();
  expect(repasosPorTarjeta(deckId)).toEqual([1]);

  // Recarga: la sesión sigue abierta y el repaso, guardado una sola vez.
  await page.reload();
  await expect(page.getByRole('heading', { name: /¡Al día!|¡Sesión completada!/ })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Biología' })).toBeVisible();
  expect(repasosPorTarjeta(deckId)).toEqual([1]);
  expect(errors).toEqual([]);
  expect(failures).toEqual([]);
});

test('la sesión se renueva con la cookie cuando ya no queda token de acceso', async ({ page }) => {
  await crearMazo(page, await entrarConCuentaNueva(page), 1);
  await page.evaluate(() => localStorage.removeItem('loopdeck_jwt_token'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mazo de prueba' })).toBeVisible();
});
