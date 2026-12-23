import { productionFonts, test, expect } from './fixtures';

for (const width of [320, 390, 1440]) {
  test(`public landing and demo phone at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Deja de empollar.');
    await productionFonts(page);
    // La demo no se carga hasta que se está cerca: no compite con el titular.
    await page.locator('.ld-live').scrollIntoViewIfNeeded();
    // En el ordenador el móvil lleva la demo de verdad; en móviles y tabletas, la captura que la abre.
    await expect(
      page.locator(width >= 1024 ? '.ld-live__frame' : '.ld-live__poster'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Empezar a estudiar' }).click();
    await expect(page).toHaveURL(/\/registro$/);
    // El acceso único se abre encima de la portada, que sigue montada debajo.
    const dialog = page.getByRole('dialog', { name: 'Entra en LoopDeck' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Email', { exact: true })).toBeInViewport();
    await expect(page.locator('#landing-title')).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Deja de empollar.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (process.env.LOOPDECK_SCREENSHOTS)
      await page.screenshot({
        path: `${process.env.LOOPDECK_SCREENSHOTS}/landing-${width}.png`,
        fullPage: true,
      });
  });
}

test('Entrar opens /login over the landing and the back button closes it', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto('/');
  await page.getByRole('link', { name: 'Entrar', exact: true }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  const dialog = page.getByRole('dialog', { name: 'Entra en LoopDeck' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Continuar', exact: true })).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#landing-title')).toContainText('Deja de empollar.');
  // Quien entra directamente en /login ve la página de acceso sola.
  await page.goto('/login');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entra en LoopDeck');
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
});

test('si el email no entra, solo crea la cuenta después de confirmarlo', async ({ page }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  const calls: string[] = [];
  await page.route('**/api/auth/login', (route) => {
    calls.push('login');
    return route.fulfill({
      status: 400,
      json: { message: 'La solicitud contiene datos no válidos' },
    });
  });
  await page.route('**/api/auth/register', (route) => {
    calls.push(`register:${(route.request().postDataJSON() as { name: string }).name}`);
    return route.fulfill({ status: 400, json: {} });
  });
  await page.goto('/registro');
  await page.getByLabel('Email', { exact: true }).fill('ana.garcia@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('secreta');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  // Un email mal escrito no crea otra cuenta: antes se enseña entero para revisarlo.
  await expect(page.getByText('ana.garcia@example.com', { exact: true })).toBeVisible();
  expect(calls).toEqual(['login']);
  await page.getByRole('button', { name: 'Crear cuenta nueva', exact: true }).click();
  await expect.poll(() => calls).toEqual(['login', 'register:Ana']);
  await expect(page.getByRole('alert')).toContainText('Revisa el email y la contraseña');
});

test('a private route without a session opens /login and returns there after signing in', async ({
  page,
}) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto('/stats');
  await expect(page).toHaveURL(/\/login\?next=%2Fstats$/);
  // Sin foco automático en el email, como en las otras apps: en el móvil no salta el teclado.
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entra en LoopDeck');
});
