import type { Page } from '@playwright/test';
import { deck, fixture } from './collection';
import { productionFonts, test, expect } from './fixtures';

/** Los cuatro recorridos principales con el motor de Safari y el tamaño de un iPhone. */
async function fits(page: Page) {
  await productionFonts(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('portada: se lee entera y lleva al acceso', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Deja de empollar.');
  await fits(page);
  await page.getByRole('link', { name: 'Empezar a estudiar' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Entra en LoopDeck' });
  await expect(dialog.getByLabel('Email', { exact: true })).toBeInViewport();
  await fits(page);
});

test('acceso: el formulario se ve en cada carga directa', async ({ page }) => {
  // Fallaba solo algunas veces: dependía de cuándo se retiraba la pantalla de arranque.
  for (let load = 0; load < 12; load++) {
    await page.goto('/login');
    await expect(page.locator('.ld-reveal').first(), `carga ${load + 1}`).toHaveCSS('opacity', '1');
  }
});

test('acceso: entra con email y contraseña y abre los mazos', async ({ page }) => {
  await fixture(page, false);
  let body: unknown;
  await page.route('**/api/auth/login', (route) => {
    body = route.request().postDataJSON();
    const claims = {
      sub: 'fixture',
      name: 'Prueba local',
      email: 'fixture@example.invalid',
      exp: 4102444800,
    };
    const token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64')}.fixture`;
    return route.fulfill({ json: { token } });
  });
  await page.goto('/login');
  const email = page.getByLabel('Email', { exact: true });
  // Con menos de 16 px, Safari amplía la página al tocar el campo.
  expect(
    await email.evaluate((input) => parseFloat(getComputedStyle(input).fontSize)),
  ).toBeGreaterThanOrEqual(16);
  await email.fill('fixture@example.invalid');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Continuar', exact: true }).tap();
  await expect(page.getByRole('heading', { name: deck.name })).toBeVisible();
  expect(body).toEqual({ email: 'fixture@example.invalid', password: 'clave-de-prueba' });
  await fits(page);
});

test('añadir: escribe una tarjeta y la envía', async ({ page }) => {
  await fixture(page);
  const created: { deckId?: string; fieldsJson?: string }[] = [];
  await page.route('**/api/notes', (route) => {
    const body = route.request().postDataJSON();
    created.push(body);
    return route.fulfill({ json: { id: 'nueva', ...body } });
  });
  await page.goto(`/add/${deck.id}`);
  await page.getByRole('textbox', { name: 'Frente de la tarjeta' }).tap();
  await page.keyboard.type('¿Qué es la mitosis?');
  await page.getByRole('textbox', { name: 'Dorso de la tarjeta' }).tap();
  await page.keyboard.type('División de una célula');
  await fits(page);
  await page.getByRole('button', { name: /^Añadir( Ctrl\+Intro)?$/ }).tap();
  await expect.poll(() => created.length).toBe(1);
  expect(created[0].deckId).toBe(deck.id);
  const fields = JSON.parse(created[0].fieldsJson!);
  expect(fields.front).toContain('¿Qué es la mitosis?');
  expect(fields.back).toContain('División de una célula');
});

test('repaso: gira la tarjeta, la valora y pasa a la siguiente', async ({ page }) => {
  await fixture(page);
  const ratings: number[] = [];
  await page.route('**/api/cards/*/review', (route) => {
    const body = route.request().postDataJSON();
    ratings.push(body.rating);
    return route.fulfill({ json: { card: { id: 'card-0' }, reviewId: body.requestId } });
  });
  await page.goto(`/study/${deck.id}`);
  await page.getByRole('button', { name: 'Mostrar respuesta', exact: true }).tap();
  await expect(page.getByText('Explicación del concepto 1', { exact: true })).toBeVisible();
  const good = page.getByRole('button', { name: /Bien/ });
  await expect(good).toBeInViewport({ ratio: 1 });
  // Quien estudia lee la respuesta antes de valorar; un toque inmediato puede ser un doble toque.
  await page.waitForTimeout(500);
  await good.tap();
  await expect(page.getByText('Concepto 2', { exact: true })).toBeVisible();
  await expect.poll(() => ratings).toEqual([3]);
  await fits(page);
});
