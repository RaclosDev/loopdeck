import { deck, fixture } from './collection';
import { test, expect } from './fixtures';

/** El gesto de atrás del móvil: cierra lo que está abierto encima y no devuelve a lo ya terminado. */
test.use({ viewport: { width: 390, height: 844 } });

test('atrás no vuelve a meter en un repaso del que ya se ha salido', async ({ page }) => {
  await fixture(page);
  await page.goto('/stats');
  const nav = page.getByRole('navigation', { name: 'Navegación inferior' });
  await nav.getByRole('button', { name: 'Mis mazos' }).click();
  await page
    .getByRole('article', { name: deck.name })
    .getByRole('link', { name: /Repasar/ })
    .click();
  await expect(page.getByRole('button', { name: 'Mostrar respuesta', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Volver a Mazos', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goBack();
  await expect(page).toHaveURL(/\/stats$/);
});

test('atrás cierra el diálogo abierto y se queda en la pantalla', async ({ page }) => {
  await fixture(page);
  await page.goto('/stats');
  await page
    .getByRole('navigation', { name: 'Navegación inferior' })
    .getByRole('button', { name: 'Mis mazos' })
    .click();
  await page.getByRole('button', { name: 'Crear un mazo' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: deck.name })).toBeVisible();
});

test('atrás cierra el menú del mazo y se queda en la pantalla', async ({ page }) => {
  await fixture(page);
  await page.goto('/stats');
  await page
    .getByRole('navigation', { name: 'Navegación inferior' })
    .getByRole('button', { name: 'Mis mazos' })
    .click();
  await page.getByRole('button', { name: `Opciones del mazo ${deck.name}` }).click();
  await expect(page.getByRole('button', { name: 'Editar nombre' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Editar nombre' })).toBeHidden();
  await expect(page).toHaveURL('/');
});
