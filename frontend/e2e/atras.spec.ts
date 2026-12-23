import { deck, fixture, notes } from './collection';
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
  await page.getByRole('button', { name: 'Volver a mis mazos', exact: true }).click();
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
  await page.getByRole('button', { name: 'Nuevo mazo' }).click();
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
  await expect(page.getByRole('button', { name: 'Cambiar nombre' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Cambiar nombre' })).toBeHidden();
  await expect(page).toHaveURL('/');
});

test('atrás cierra un desplegable, y lo elegido se conserva', async ({ page }) => {
  await fixture(page);
  await page.goto('/browser');
  const layer = () => page.evaluate(() => history.state?.layer ?? 0);
  const tag = page.getByRole('button', { name: 'Etiqueta: Todas las etiquetas' });
  await tag.click();
  const option = page.getByRole('menuitemradio', { name: 'biología' });
  await expect(option).toBeVisible();
  // La entrada del historial se añade un instante después de abrirse.
  await expect.poll(layer).toBe(1);
  await page.goBack();
  await expect(option).toBeHidden();
  await expect(page).toHaveURL(/\/browser$/);

  await tag.click();
  await option.click();
  await expect(page).toHaveURL(/tag=biolog/);
  await expect(page.getByRole('button', { name: 'Etiqueta: biología' })).toBeVisible();
});

test('tras borrar la única tarjeta de la última página, atrás sale a la primera', async ({
  page,
}) => {
  await fixture(page);
  let all = Array.from({ length: 26 }, (_, index) => ({ ...notes[0], id: `n${index}` }));
  await page.context().route(/\/api\/notes\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'DELETE') {
      all = all.filter(({ id }) => !url.pathname.endsWith(`/${id}`));
      return route.fulfill({ status: 204 });
    }
    if (!url.pathname.endsWith('/page')) return route.fallback();
    const index = Number(url.searchParams.get('page'));
    const items = all.slice(index * 25, index * 25 + 25).map((note) => ({ note, state: 'new' }));
    return route.fulfill({ json: { items, total: all.length, page: index, size: 25 } });
  });
  await page.goto('/stats');
  await page
    .getByRole('navigation', { name: 'Navegación inferior' })
    .getByRole('button', { name: 'Tarjetas' })
    .click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Página 2 de 2')).toBeVisible();
  await page.getByRole('button', { name: /^Editar/ }).click();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  await page
    .getByRole('dialog', { name: 'Eliminar tarjeta' })
    .getByRole('button', { name: 'Eliminar' })
    .click();
  await expect(page.getByRole('button', { name: /^Editar/ })).toHaveCount(25);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/page=0/);
  await page.goBack();
  await expect(page).toHaveURL(/\/stats$/);
});

test('si la sesión caduca, el acceso dice que se sigue donde se estaba', async ({ page }) => {
  await fixture(page);
  // El simulacro pone la sesión en cada carga; en el acceso ya no la hay.
  await page.addInitScript(() => {
    if (location.pathname === '/login') localStorage.clear();
  });
  await page.context().route(/\/api\/notes\/page/, (route) => route.fulfill({ status: 401 }));
  await page.goto('/browser?q=mito');
  await expect(page).toHaveURL('/login?next=%2Fbrowser%3Fq%3Dmito');
  await expect(page.getByText('Entra para seguir donde estabas.')).toBeVisible();
});
