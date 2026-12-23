import type { Page } from '@playwright/test';
import { deck, fixture, notes } from './collection';
import { productionFonts, test, expect } from './fixtures';
import { writeFile } from 'node:fs/promises';

async function noOverflow(page: Page) {
  await productionFonts(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [320, 390, 820, 1440]) {
  test(`separate deck sheets and study states at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fixture(page);
    await page.route('**/api/decks', (route) =>
      route.fulfill({
        json: [
          deck,
          {
            ...deck,
            id: 'history',
            name: 'Historia · La Europa del siglo XX y sus transformaciones',
          },
          { ...deck, id: 'empty', name: 'Inglés' },
        ],
      }),
    );
    await page.route('**/api/decks/stats', (route) =>
      route.fulfill({
        json: {
          [deck.id]: { newCount: 4, learningCount: 2, reviewCount: 3, totalCount: 29 },
          history: { newCount: 0, learningCount: 0, reviewCount: 0, totalCount: 1200 },
          empty: { newCount: 0, learningCount: 0, reviewCount: 0, totalCount: 0 },
        },
      }),
    );
    for (const path of ['/', '/hub']) {
      await page.goto(path);
      const sheets = page.getByRole('article');
      await expect(sheets).toHaveCount(3);
      const biology = sheets.filter({ has: page.getByRole('heading', { name: deck.name }) });
      await expect(biology.locator('.study-tally__item')).toHaveText([
        'Nuevas: 4',
        'Aprendiendo: 2',
        'Revisión: 3',
      ]);
      await expect(biology).toContainText('29 tarjetas');
      await expect(sheets.filter({ hasText: 'Historia' })).toContainText('Al día');
      const empty = sheets.filter({ hasText: 'Inglés' });
      await expect(empty).toContainText('0 tarjetas');
      await expect(empty.getByRole('link', { name: /Añadir/ })).toHaveAttribute(
        'href',
        '/add/empty',
      );
      const first = await sheets.nth(0).boundingBox();
      const second = await sheets.nth(1).boundingBox();
      expect(
        first!.height,
        'El mazo debe poder escanearse sin ocupar una pantalla',
      ).toBeLessThanOrEqual(130);
      const stacked = second!.y >= first!.y + first!.height;
      expect(
        stacked ? second!.y - first!.y - first!.height : second!.x - first!.x - first!.width,
      ).toBeGreaterThanOrEqual(8);
      await noOverflow(page);
      await textContrast(page);
      if (process.env.LOOPDECK_SCREENSHOTS)
        await writeFile(
          `${process.env.LOOPDECK_SCREENSHOTS}/density-${width}-${path === '/' ? 'decks' : 'study'}.json`,
          JSON.stringify({ first, second }),
        );
      if (process.env.LOOPDECK_SCREENSHOTS)
        await page.screenshot({
          path: `${process.env.LOOPDECK_SCREENSHOTS}/sheets-${width}-${path === '/' ? 'decks' : 'study'}.png`,
          fullPage: true,
        });
    }
    await page
      .getByRole('article')
      .first()
      .getByRole('link', { name: deck.name, exact: true })
      .focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/hub\/paper-deck$/);
    await expect(page.getByRole('heading', { name: deck.name, level: 1 })).toBeVisible();
    await expect(page.getByText('Aprendiendo', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Repasar 9 tarjetas' })).toHaveAttribute(
      'href',
      '/study/paper-deck',
    );
    await expect(page.getByRole('link', { name: 'Guía', exact: true })).toHaveAttribute(
      'href',
      '/hub/paper-deck/guide',
    );
    await noOverflow(page);
    await textContrast(page);
    if (process.env.LOOPDECK_SCREENSHOTS)
      await page.screenshot({
        path: `${process.env.LOOPDECK_SCREENSHOTS}/sheets-${width}-methods.png`,
        fullPage: true,
      });
  });
}

test('unavailable counts never claim the deck is up to date', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/decks/stats', (route) => route.fulfill({ status: 500, json: {} }));
  for (const path of ['/', '/hub', '/hub/paper-deck']) {
    await page.goto(path);
    await expect(page.getByText('No se han podido cargar los recuentos.')).toBeVisible();
    await expect(page.getByText('Al día', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reintentar recuentos' })).toBeVisible();
  }
  await page.route('**/api/decks/stats', (route) =>
    route.fulfill({
      json: {
        [deck.id]: { newCount: 4, learningCount: 2, reviewCount: 3, totalCount: 29 },
      },
    }),
  );
  await page.getByRole('button', { name: 'Reintentar recuentos' }).click();
  await expect(page.getByRole('link', { name: 'Repasar 9 tarjetas' })).toBeVisible();
  await expect(page.locator('.study-counts dd')).toHaveText(['4', '2', '3']);
});

test('deck sheet actions and menu target the selected deck', async ({ page }) => {
  await fixture(page);
  await page.goto('/');
  // El puntero arranca en la esquina, sobre el raíl: abierto, aparta la página y saca el botón de
  // la pantalla. Se lleva al contenido antes de pulsar.
  await page.mouse.move(640, 360);
  const sheet = page.getByRole('article', { name: deck.name });
  await expect(sheet.getByRole('link', { name: `Repasar 9 de ${deck.name}` })).toHaveAttribute(
    'href',
    '/study/paper-deck',
  );
  let deleted = false;
  let updatedName = '';
  await page.route('**/api/decks', (route) =>
    route.fulfill({ json: deleted ? [] : [{ ...deck, name: updatedName || deck.name }] }),
  );
  await page.route('**/api/decks/paper-deck', async (route) => {
    if (route.request().method() === 'PUT') {
      updatedName = route.request().postDataJSON().name;
      await route.fulfill({ json: { ...deck, name: updatedName } });
    } else {
      deleted = route.request().method() === 'DELETE';
      await route.fulfill({ status: 204 });
    }
  });
  await sheet.getByRole('button', { name: /Opciones del mazo/ }).click();
  for (const [name, href] of [
    ['Modos de estudio', '/hub/paper-deck'],
    ['Añadir tarjeta', '/add/paper-deck'],
    ['Ver tarjetas', '/browser?deck=paper-deck'],
  ])
    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
  await page.getByRole('button', { name: 'Cambiar nombre' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Nombre del mazo' }).fill('  Biología actualizada  ');
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Biología actualizada' })).toBeVisible();
  await expect.poll(() => updatedName).toBe('Biología actualizada');
  await page
    .getByRole('article')
    .getByRole('button', { name: /Opciones del mazo/ })
    .click();
  await page.getByRole('button', { name: 'Eliminar mazo', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(page.getByText('Mazo eliminado', { exact: true })).toBeVisible();
  expect(deleted).toBe(true);
});

async function textContrast(page: Page) {
  // Incluye las transiciones de color del cambio de tema: medir a mitad daría contrastes falsos.
  await page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map((animation) => animation.finished));
  });
  const failures = await page.evaluate(() => {
    const rgb = (color: string) => {
      const values = color.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0];
      return [values[0], values[1], values[2], values[3] ?? 1];
    };
    const blend = (front: number[], back: number[]) =>
      front.slice(0, 3).map((value, i) => value * front[3] + back[i] * (1 - front[3]));
    const luminance = (color: number[]) =>
      color
        .map((value) => value / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
        .reduce((total, value, i) => total + value * [0.2126, 0.7152, 0.0722][i], 0);
    return [...document.querySelectorAll<HTMLElement>('body *')].flatMap((element) => {
      if (
        !element.checkVisibility() ||
        ![...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        )
      )
        return [];
      const style = getComputedStyle(element);
      if (
        ['SCRIPT', 'STYLE', 'OPTION'].includes(element.tagName) ||
        element.closest('[aria-hidden="true"], :disabled')
      )
        return [];
      const chain: Element[] = [];
      for (let parent: Element | null = element; parent; parent = parent.parentElement)
        chain.unshift(parent);
      let background = [255, 255, 255];
      let opacity = 1;
      for (const parent of chain) {
        const parentStyle = getComputedStyle(parent);
        background = blend(rgb(parentStyle.backgroundColor), background);
        opacity *= Number(parentStyle.opacity);
      }
      // Texto plegado a propósito (las etiquetas del raíl cerrado): no se ve, no se mide.
      if (opacity === 0) return [];
      const foreground = rgb(style.color);
      foreground[3] *= opacity;
      const a = luminance(blend(foreground, background));
      const b = luminance(background);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const large =
        parseFloat(style.fontSize) >= 24 ||
        (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
      return ratio + 0.01 < (large ? 3 : 4.5)
        ? [{ text: element.textContent?.trim().slice(0, 45), ratio: ratio.toFixed(2) }]
        : [];
    });
  });
  expect(failures).toEqual([]);
}

test('empty and unavailable collections have a way forward', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/decks', (route) => route.fulfill({ json: [] }));
  for (const path of ['/browser', '/add']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Crea tu primer mazo' })).toBeVisible();
    await page.getByRole('button', { name: 'Crear mazo' }).click();
    await expect(page.getByRole('dialog', { name: 'Nuevo mazo' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.animate-pulse')).toHaveCount(0);
  }
  await page.route('**/api/decks', (route) => route.fulfill({ status: 500, json: {} }));
  for (const path of ['/browser', '/add', '/stats']) {
    await page.goto(path);
    await expect(page.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible();
    await expect(page.getByText('Sin datos aún', { exact: true })).toHaveCount(0);
  }
});

test('editor fits narrow screens and exposes labelled inputs', async ({ page }) => {
  await fixture(page);
  for (const width of [320, 390, 820]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/add/paper-deck');
    const editor = page.getByRole('textbox', { name: 'Frente de la tarjeta' });
    await expect(editor).toBeVisible();
    const clipped = await page
      .locator('main input, main button, main [contenteditable="true"]')
      .evaluateAll((elements) =>
        elements
          .filter((element) => {
            if (!element.checkVisibility()) return false;
            const rect = element.getBoundingClientRect();
            return rect.left < 0 || rect.right > innerWidth + 1;
          })
          .map(
            (element) =>
              element.getAttribute('aria-label') || element.textContent?.trim().slice(0, 40),
          ),
      );
    expect(clipped).toEqual([]);
    await expect(page.getByRole('button', { name: /^Mazo:/ })).toBeVisible();
    if (width < 768) {
      await editor.focus();
      await expect(page.locator('.mobile-bottom-nav')).toBeHidden();
    }
  }
});

test('statistics describe available cards without mislabelling the whole collection', async ({
  page,
}) => {
  await fixture(page);
  await page.route('**/api/decks/stats', (route) =>
    route.fulfill({
      json: {
        [deck.id]: { newCount: 4, learningCount: 2, reviewCount: 3, totalCount: 29, noteCount: 20 },
      },
    }),
  );
  await page.goto('/stats');
  await expect(page.getByRole('region', { name: 'Repasos' })).toContainText('30 hoy');
  const decks = page.getByRole('region', { name: 'Mazos' });
  // Las de con reversa cuentan una vez, como en la lista de tarjetas.
  await expect(decks.getByRole('listitem')).toContainText('20 tarjetas');
  await expect(decks.locator('.study-counts dd')).toHaveText(['4', '2', '3']);
  await page.route('**/api/decks/stats', (route) => route.fulfill({ status: 500, json: {} }));
  await page.reload();
  await expect(page.getByText('No se han podido cargar los recuentos.')).toBeVisible();
});

test('mobile navigation only exposes visible controls and study stays focused', async ({
  page,
}) => {
  await fixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Mis mazos', exact: true })).toHaveCount(1);
  for (const path of ['/hub/paper-deck/guide', '/hub/paper-deck/explore']) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Navegación inferior' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  }
});

test('study modes recover from failed loads', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/decks/paper-deck/notes', (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await page.route('**/api/decks/paper-deck/study**', (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  for (const path of [
    '/study/paper-deck',
    ...['guide', 'explore', 'quiz', 'chunked', 'tutor'].map((mode) => `/hub/paper-deck/${mode}`),
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole('heading', { name: 'No se han podido cargar las tarjetas' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Volver al mazo' })).toBeVisible();
  }
  await page.unroute('**/api/decks/paper-deck/notes');
  await page.unroute('**/api/decks/paper-deck/study**');
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Tutor IA/ })).toBeVisible();
});

test('empty deck offers adding cards before choosing study modes', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/decks/stats', (route) =>
    route.fulfill({
      json: { [deck.id]: { newCount: 0, learningCount: 0, reviewCount: 0, totalCount: 0 } },
    }),
  );
  await page.goto('/hub/paper-deck');
  await expect(page.getByRole('heading', { name: 'Añade tus primeras tarjetas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Añadir tarjetas', exact: true })).toHaveAttribute(
    'href',
    '/add/paper-deck',
  );
  for (const name of [/Repasar/, 'Guía', 'Test'])
    await expect(page.getByRole('link', { name })).toHaveCount(0);
});

test('browser filters exact tags and keeps the selected deck in its URL', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/decks', (route) =>
    route.fulfill({ json: [deck, { ...deck, id: 'history', name: 'Historia' }] }),
  );
  await page.route('**/api/decks/paper-deck/notes/tags', (route) =>
    route.fulfill({ json: ['bio', 'biología'] }),
  );
  await page.route('**/api/decks/paper-deck/notes/page?**', (route) => {
    const tag = new URL(route.request().url()).searchParams.get('tag');
    const rows = notes
      .map((note, i) => ({ ...note, tags: i === 0 ? 'bio' : 'biología' }))
      .filter((note) => !tag || note.tags === tag);
    return route.fulfill({
      json: {
        items: rows.map((note) => ({ note, state: 'new' })),
        total: rows.length,
        page: 0,
        size: 25,
      },
    });
  });
  await page.goto('/browser?deck=paper-deck');
  await page.getByRole('button', { name: /^Etiqueta:/ }).click();
  await page.getByRole('menuitemradio', { name: 'bio', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('1 resultado');
  await expect(page.getByText('Concepto 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Concepto 2', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Mazo:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Historia', exact: true }).click();
  await expect(page).toHaveURL(/deck=history/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Mazo: Historia' })).toHaveText('Historia');
});

for (const width of [390, 1440]) {
  test(`all paper surfaces at ${width}px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 960 });
    await fixture(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const path of [
      '/',
      '/hub',
      '/add',
      '/add/paper-deck',
      '/stats',
      '/browser',
      '/templates',
      '/settings',
      '/hub/paper-deck',
      '/hub/paper-deck/guide',
      '/hub/paper-deck/explore',
      '/hub/paper-deck/quiz',
      '/hub/paper-deck/chunked',
      '/hub/paper-deck/tutor',
      '/study/paper-deck',
    ]) {
      await page.goto(path);
      await expect(page.locator('.main-content-inner')).toBeVisible();
      await expect(page.locator('.spinner')).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await noOverflow(page);
      await textContrast(page);
      expect(errors, path).toEqual([]);
      // Todas van sobre la pared, sin una hoja grande que envuelva las demás.
      const surface = await page.locator('.main-content-inner').evaluate((el) => ({
        canvas: el.classList.contains('sheet-canvas'),
        study: !!el.closest('.main-content.study-mode'),
        background: getComputedStyle(el).backgroundColor,
      }));
      expect(surface.canvas || surface.study, path).toBe(true);
      expect(surface.background, path).toBe('rgba(0, 0, 0, 0)');
      if (process.env.LOOPDECK_SCREENSHOTS)
        await page.screenshot({
          path: `${process.env.LOOPDECK_SCREENSHOTS}/${width}-${path.replaceAll('/', '_') || 'dashboard'}.png`,
          fullPage: true,
          animations: 'disabled',
        });
    }
  });
}

test('login, registration and safe errors', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page, false);
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('fixture@example.invalid');
  await page.getByLabel('Contraseña', { exact: true }).fill('fixture-only');
  await page.locator('button[type=submit]').click();
  // Puede ser la primera vez: se ofrece crear la cuenta en vez de darlo por error.
  const offer = page.getByRole('group', { name: /No se ha podido entrar con estos datos/ });
  await expect(offer).toBeFocused();
  await expect(offer.getByRole('button', { name: 'Crear cuenta nueva' })).toBeVisible();
  await noOverflow(page);
  if (process.env.LOOPDECK_SCREENSHOTS)
    await page.screenshot({
      path: `${process.env.LOOPDECK_SCREENSHOTS}/login-mobile.png`,
      fullPage: true,
    });
});

test('dialog keyboard, themes and reduced motion', async ({ page }) => {
  await fixture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Nuevo mazo' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nuevo mazo' })).toBeFocused();
  await page.getByRole('button', { name: `Opciones del mazo ${deck.name}` }).click();
  await page.keyboard.press('Escape');
  // Cerrar retrocede en el historial: navegar antes de que termine cortaría la carga.
  await expect.poll(() => page.evaluate(() => window.history.state?.layer)).toBeUndefined();
  await page.goto('/settings');
  await page.getByRole('button', { name: /Claro/ }).click();
  await expect(page.locator('body')).toHaveClass('light-mode');
  await textContrast(page);
  await page.getByRole('button', { name: /Oscuro/ }).click();
  await expect(page.locator('body')).toHaveClass('dark-mode');
  await textContrast(page);
  await noOverflow(page);
});

test('mobile bottom navigation reaches every section without a menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Navegación inferior' });
  await expect(page.getByRole('button', { name: 'Más opciones' })).toHaveCount(0);
  await nav.getByRole('button', { name: 'Tarjetas', exact: true }).click();
  await expect(page).toHaveURL(/\/browser$/);
  await expect(nav.getByRole('button', { name: 'Tarjetas', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await noOverflow(page);
});

test.describe('tablet with touch', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
  test('touching the side menu does not leave it open over the page', async ({ page }) => {
    await fixture(page);
    await page.goto('/');
    const menu = page.getByRole('navigation', { name: 'Secciones' });
    await menu.getByRole('button', { name: 'Progreso' }).tap();
    await expect(page).toHaveURL(/\/stats$/);
    await expect(page.getByRole('region', { name: 'Repasos' })).toBeVisible();
    // Lo que tardaría en abrirse.
    await page.waitForTimeout(500);
    const main = (await page.getByRole('main').boundingBox())!;
    expect(main.x + main.width).toBeLessThanOrEqual(820);
    expect((await page.locator('.sidebar').boundingBox())!.width).toBeLessThanOrEqual(76);
  });
});

test('the side menu opens over the page, opaque and readable in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page);
  for (const theme of ['Claro', 'Oscuro']) {
    await page.goto('/settings');
    await page.getByRole('button', { name: theme, exact: true }).click();
    const heading = page.getByRole('heading', { name: 'Ajustes', level: 1 });
    const before = await heading.boundingBox();
    const item = page.locator('.sidebar').getByRole('button', { name: 'Añadir tarjeta' });
    await item.hover();
    const menu = page.locator('.sidebar');
    await expect.poll(async () => (await menu.boundingBox())!.width).toBeGreaterThan(200);
    expect(await heading.boundingBox()).toEqual(before);
    expect(await menu.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/^rgb\(/);
    await textContrast(page);
    await page.mouse.move(900, 400);
  }
});

test('the keys keep working after using a button with the mouse', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/cards/*/review', (route) =>
    route.fulfill({ json: { card: { id: 'card-0' }, reviewId: 'saved' } }),
  );
  await page.goto('/hub/paper-deck/explore');
  await page.getByRole('button', { name: 'Tarjeta siguiente' }).click();
  await expect(page.getByLabel('Tarjeta 2 de 4')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Tarjeta 3 de 4')).toBeVisible();

  await page.goto('/study/paper-deck');
  await page.getByRole('button', { name: 'Mostrar respuesta', exact: true }).click();
  await page.getByRole('button', { name: /Elegir otro momento/ }).click();
  // Dentro del diálogo un número no califica la tarjeta de debajo.
  await page.getByRole('button', { name: 'Uno más' }).press('3');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Explicación del concepto 1', { exact: true })).toBeVisible();
  await page.keyboard.press('3');
  await expect(page.getByText('Concepto 2', { exact: true })).toBeVisible();
});

test('mobile account menu opens from the avatar with settings and logout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto('/');
  const avatar = page.getByRole('button', { name: 'Cuenta y ajustes' });
  await avatar.click();
  const menu = page.getByRole('menu', { name: 'Cuenta' });
  await expect(menu.getByRole('menuitem', { name: 'Cerrar sesión' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await avatar.click();
  await menu.getByRole('menuitem', { name: 'Ajustes' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(menu).toHaveCount(0);
});

test('study cards retain readable dimensions and keyboard interaction', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page);
  await page.goto('/hub/paper-deck/explore');
  const card = page.getByRole('button', { name: 'Voltear tarjeta', exact: true });
  await expect(card).toBeVisible();
  const bounds = await card.boundingBox();
  expect(bounds!.width).toBeGreaterThanOrEqual(250);
  expect(bounds!.height).toBeGreaterThanOrEqual(300);
  expect(
    await page
      .locator('.flashcard-frame .card')
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration)),
  ).toBeLessThanOrEqual(0.01);
  await card.focus();
  await page.keyboard.press('Enter');
  const back = page.getByRole('button', { name: 'Volver al frente' });
  await expect(back).toBeVisible();
  // En el paseo no hay nada que valorar: se puede volver a mirar la pregunta.
  await page.locator('.flashcard-frame').click();
  await expect(card).toBeVisible();
  await page.locator('.flashcard-frame').click();
  await expect(back).toBeVisible();
  await page.getByRole('button', { name: 'Tarjeta siguiente' }).click();
  await expect(page.getByRole('button', { name: 'Voltear tarjeta', exact: true })).toBeVisible();
  await noOverflow(page);
});

test('loading, empty and error surfaces remain usable', async ({ page }) => {
  await fixture(page);
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/decks', async (route) => {
    await pending;
    await route.fulfill({ json: [] });
  });
  await page.goto('/');
  await expect(page.locator('.animate-pulse').first()).toBeVisible();
  release();
  await expect(page.getByText('Crea tu primer mazo', { exact: true })).toBeVisible();
  await page.route('**/api/decks', (route) => route.fulfill({ status: 500, json: {} }));
  await page.reload();
  await expect(page.getByText('No se han podido cargar tus mazos')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nuevo mazo' })).toBeVisible();
});

test('deck creation, notification and study rating use local fixtures', async ({ page }) => {
  await fixture(page);
  const reviews: { path: string; body: Record<string, unknown> }[] = [];
  await page.route('**/api/cards/*/review', (route) => {
    const body = route.request().postDataJSON();
    reviews.push({ path: new URL(route.request().url()).pathname, body });
    return route.fulfill({ json: { card: { id: 'card-0' }, reviewId: body.requestId } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Nuevo mazo' }).click();
  await page.getByRole('textbox', { name: 'Nombre del mazo' }).fill('Mazo de prueba');
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  // Un mazo nuevo está vacío: se pasa directamente a escribir su primera tarjeta.
  await expect(page).toHaveURL(/\/add\/created$/);
  await expect(page.getByRole('button', { name: 'Mazo: Mazo de prueba' })).toBeVisible();
  await page.goto('/study/paper-deck');
  const card = page.getByRole('button', { name: 'Voltear tarjeta', exact: true });
  await card.click();
  await expect(page.getByRole('button', { name: /Bien/ })).toBeVisible();
  await page.getByRole('button', { name: /Bien/ }).click();
  await expect(page.getByText('Concepto 2', { exact: true })).toBeVisible();
  // Lo que se envía: la tarjeta que se veía, la nota pulsada y una clave para no duplicarlo.
  await expect.poll(() => reviews.length).toBe(1);
  expect(reviews[0].path).toBe('/api/cards/card-0/review');
  expect(reviews[0].body).toMatchObject({
    rating: 3,
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    timeTakenMs: expect.any(Number),
  });
});

test('image search dialog uses paper and closes with keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.route('https://commons.wikimedia.org/**', (route) => route.fulfill({ json: {} }));
  await page.route('https://es.wikipedia.org/**', (route) => route.fulfill({ json: {} }));
  await page.goto('/add/paper-deck');
  await page.getByRole('button', { name: 'Buscar una imagen para el frente' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Buscar imágenes' }).fill('biología');
  await dialog.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(dialog.getByText(/No hay imágenes/)).toBeVisible();
  await noOverflow(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('auto image offers several photos and builds an image card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  const photo = (name: string) => ({
    title: `File:${name}.jpg`,
    imageinfo: [
      {
        url: `https://upload.wikimedia.org/${name}.jpg`,
        thumburl: `https://upload.wikimedia.org/thumb/${name}.jpg`,
        mime: 'image/jpeg',
        width: 1200,
        extmetadata: { Artist: { value: 'Ana' }, LicenseShortName: { value: 'CC BY 4.0' } },
      },
    ],
  });
  await page.route('https://es.wikipedia.org/**', (route) => route.fulfill({ json: {} }));
  await page.route('https://commons.wikimedia.org/**', (route) =>
    route.fulfill({ json: { query: { pages: { a: photo('Perro uno'), b: photo('Perro dos') } } } }),
  );
  await page.route('https://upload.wikimedia.org/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  await page.goto('/add/paper-deck');
  await page.locator('[contenteditable="true"]').first().fill('perro');
  await page.getByRole('button', { name: 'Foto', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Elige una foto de «perro»' });
  await expect(dialog.getByRole('button', { name: /Seleccionar imagen/ })).toHaveCount(2);
  await noOverflow(page);
  await expect(dialog.getByText('Ana · CC BY 4.0')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Seleccionar imagen: Perro dos' }).click();
  await expect(dialog).toHaveCount(0);
  const editors = page.locator('[contenteditable="true"]');
  await expect(editors.first().locator('img')).toHaveAttribute(
    'src',
    'https://upload.wikimedia.org/thumb/Perro dos.jpg',
  );
  await expect(editors.first().locator('img')).toHaveAttribute('title', /Ana · CC BY 4\.0/);
  await expect(editors.nth(1)).toHaveText('PERRO');
  await expect(editors.nth(1).locator('strong')).toHaveText('PERRO');
});

/** El principio de un zip y un índice que nombra el documento: lo mínimo que la app da por un Word entero. */
function smallestWord() {
  const start = Buffer.from('PK\x03\x04', 'latin1');
  const index = Buffer.from('word/document.xml', 'latin1');
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(start.length, 16);
  return Buffer.concat([start, index, end]);
}

test('the notes of a deck fill the screen on a phone and can be retried, replaced or removed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await fixture(page);
  const calls: string[] = [];
  await page.route('**/api/decks/paper-deck/document/info', (route) =>
    route.fulfill({ json: { hasDocument: true } }),
  );
  await page.route('**/api/decks/paper-deck/document', (route) => {
    const method = route.request().method();
    calls.push(method);
    if (method === 'GET') return route.fulfill({ status: 404, body: '' });
    return method === 'POST'
      ? route.fulfill({ json: { hasDocument: true } })
      : route.fulfill({ status: 204 });
  });
  await page.goto('/hub/paper-deck');
  await page.getByRole('button', { name: 'Apuntes', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Apuntes' });
  await expect(dialog.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 568 });
  const title = dialog.getByRole('heading', { name: 'Apuntes' });
  expect(await title.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await noOverflow(page);

  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Cambiar' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'otro.docx',
    mimeType: 'application/zip',
    buffer: smallestWord(),
  });
  await expect(page.getByText('Apuntes cambiados')).toBeVisible();
  // Al cambiarlos se vuelven a descargar.
  await expect.poll(() => calls.slice(-2)).toEqual(['POST', 'GET']);

  await page.setViewportSize({ width: 1366, height: 768 });
  await dialog.getByRole('button', { name: 'Pantalla completa' }).click();
  await expect(dialog.getByRole('button', { name: 'Contraer' })).toBeVisible();
  await expect.poll(async () => (await dialog.boundingBox())!.width).toBe(1366);

  await dialog.getByRole('button', { name: 'Quitar los apuntes' }).click();
  await page.getByRole('button', { name: 'Quitar', exact: true }).click();
  await expect(page.getByRole('button', { name: /Añadir apuntes/ })).toBeVisible();
  expect(calls.at(-1)).toBe('DELETE');
});

test('browser requests bounded pages and searches the whole deck on the server', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await fixture(page);
  const rows = Array.from({ length: 68 }, (_, i) => ({
    ...notes[0],
    id: `large-${i}`,
    fieldsJson: JSON.stringify({ front: `Pregunta ${i + 1}`, back: `Respuesta ${i + 1}` }),
  }));
  await page.route('**/api/decks/paper-deck/notes/page?**', (route) => {
    const url = new URL(route.request().url());
    const p = Number(url.searchParams.get('page'));
    expect(url.searchParams.get('size')).toBe('25');
    const q = url.searchParams.get('search') || '';
    const filtered = rows.filter((row) => row.fieldsJson.includes(q));
    return route.fulfill({
      json: {
        items: filtered.slice(p * 25, (p + 1) * 25).map((note) => ({ note, state: 'new' })),
        total: filtered.length,
        page: p,
        size: 25,
      },
    });
  });
  await page.goto('/browser?deck=paper-deck');
  await expect(page.getByRole('button', { name: /^Editar «/ })).toHaveCount(25);
  const pagination = page.getByRole('navigation', { name: 'Páginas de notas' });
  expect((await pagination.getByRole('status').boundingBox())!.height).toBeLessThan(40);
  await noOverflow(page);
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(page.getByText('Pregunta 26', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/page=1/);
  // La página nueva empieza por arriba, no donde estaba el botón.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole('searchbox', { name: 'Buscar tarjetas' }).fill('Pregunta 68');
  await expect(page.getByText('Pregunta 68', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Editar «/ })).toHaveCount(1);
  await expect(page).not.toHaveURL(/page=/);
  await page.getByRole('searchbox', { name: 'Buscar tarjetas' }).fill('no existe');
  await page.getByRole('button', { name: 'Quitar filtros' }).click();
  await expect(page.getByRole('button', { name: /^Editar «/ })).not.toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Buscar tarjetas' })).toHaveValue('');
});

test('study continues after fifty cards and completes only after the last confirmed write', async ({
  page,
}) => {
  // Son 102 toques, y tras cada uno los botones esperan 300 ms por si es un doble toque.
  test.slow();
  await fixture(page);
  const pending = Array.from({ length: 51 }, (_, i) => ({
    note: {
      ...notes[0],
      id: `large-${i}`,
      fieldsJson: JSON.stringify({ front: `Pregunta ${i + 1}`, back: `Respuesta ${i + 1}` }),
    },
    card: { id: `large-card-${i}`, state: 'new', cardOrdinal: 0, intervalDays: 0, easeFactor: 2.5 },
    intervals: { 1: '1m', 2: '6m', 3: '10m', 4: '4d' },
  }));
  let batchRequests = 0;
  const actions = new Set<string>();
  await page.route('**/api/decks/paper-deck/study/batch?**', (route) => {
    batchRequests++;
    expect(new URL(route.request().url()).searchParams.get('limit')).toBe('50');
    return route.fulfill({
      json: {
        items: pending.slice(0, 50),
        counts: { newCount: pending.length, learningCount: 0, reviewCount: 0 },
        hasMore: pending.length > 50,
      },
    });
  });
  await page.route('**/api/cards/*/review', async (route) => {
    const body = route.request().postDataJSON();
    expect(actions.has(body.requestId)).toBe(false);
    actions.add(body.requestId);
    const [reviewed] = pending.splice(0, 1);
    await route.fulfill({ json: { card: reviewed.card, reviewId: body.requestId } });
  });
  await page.goto('/study/paper-deck');
  for (let i = 0; i < 51; i++) {
    await page.getByRole('button', { name: 'Mostrar respuesta', exact: true }).click();
    await page.getByRole('button', { name: /Fácil/ }).click();
  }
  await expect(page.getByRole('heading', { name: 'Sesión completada' })).toBeVisible();
  expect(actions.size).toBe(51);
  expect(batchRequests).toBe(3);
});

for (const width of [320, 390]) {
  test(`iPhone safe areas keep the floating navigation clear of content at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await fixture(page);
    for (const path of [
      '/',
      '/hub',
      '/hub/paper-deck',
      '/browser?deck=paper-deck',
      '/add/paper-deck',
      '/settings',
      '/stats',
      '/templates',
    ]) {
      await page.goto(path);
      await page.addStyleTag({ content: ':root { --safe-top: 47px; --safe-bottom: 34px; }' });
      const nav = page.getByRole('navigation', { name: 'Navegación inferior' });
      await expect(nav).toBeVisible();
      const bounds = (await nav.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(12);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(844 - 34 - 12);
      // La barra superior se desplaza con el contenido: se mide desde el inicio del documento.
      const topBarTop = await page
        .locator('.mobile-top-bar')
        .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
      expect(topBarTop).toBeGreaterThanOrEqual(47);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect
        .poll(() =>
          page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
            return document.querySelector('.main-content-inner')!.getBoundingClientRect().bottom;
          }),
        )
        .toBeLessThanOrEqual(bounds.y - 16);
      await noOverflow(page);
      if (path === '/' && process.env.LOOPDECK_SCREENSHOTS)
        await page.screenshot({
          path: `${process.env.LOOPDECK_SCREENSHOTS}/iphone-safe-${width}.png`,
          fullPage: true,
        });
    }
    await page.goto('/study/paper-deck');
    await page.addStyleTag({ content: ':root { --safe-top: 47px; --safe-bottom: 34px; }' });
    await expect(
      page.getByRole('button', { name: 'Mostrar respuesta', exact: true }),
    ).toBeVisible();
    expect((await page.locator('.study-title').boundingBox())!.y).toBeGreaterThanOrEqual(47);
    await expect(page.getByRole('navigation', { name: 'Navegación inferior' })).toHaveCount(0);
  });
}

test('prepares two cards after the collection paints and fills the rest without blocking study', async ({
  page,
}) => {
  await fixture(page);
  let preparations = 0;
  let release!: () => void;
  const remaining = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/study/prepare', async (route) => {
    preparations++;
    expect(route.request().postDataJSON().deckIds).toEqual([deck.id]);
    await route.fulfill({
      json: {
        [deck.id]: {
          batch: {
            items: notes.slice(0, 2).map((note, i) => ({
              note,
              card: { id: `prepared-${i}`, state: 'new', cardOrdinal: 0 },
            })),
            counts: { newCount: 4, learningCount: 0, reviewCount: 0 },
            hasMore: true,
          },
          validForMs: 60_000,
        },
      },
    });
  });
  await page.route('**/api/decks/paper-deck/study/batch?**', async (route) => {
    await remaining;
    await route.fulfill({
      json: {
        items: notes.map((note, i) => ({
          note,
          card: { id: `prepared-${i}`, state: 'new', cardOrdinal: 0 },
        })),
        counts: { newCount: 4, learningCount: 0, reviewCount: 0 },
        hasMore: false,
      },
    });
  });
  const prepared = page.waitForResponse((response) => response.url().endsWith('/study/prepare'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: deck.name, exact: true })).toBeVisible();
  await prepared;
  await page
    .getByRole('article')
    .first()
    .getByRole('link', { name: /Repasar/ })
    .click();
  await expect(page.getByRole('button', { name: 'Mostrar respuesta', exact: true })).toBeVisible();
  await expect(page.getByText('Concepto 1', { exact: true })).toBeVisible();
  expect(preparations).toBe(1);
  const restResponse = page.waitForResponse((response) => response.url().includes('/study/batch?'));
  release();
  await restResponse;
});

test('background preparation groups many decks instead of downloading full study queues', async ({
  page,
}) => {
  await fixture(page);
  const collection = Array.from({ length: 25 }, (_, i) => ({
    ...deck,
    id: `group-${i}`,
    name: `Mazo ${i}`,
  }));
  await page.route('**/api/decks', (route) => route.fulfill({ json: collection }));
  await page.route('**/api/decks/stats', (route) =>
    route.fulfill({
      json: Object.fromEntries(
        collection.map((item) => [
          item.id,
          { newCount: 4, learningCount: 0, reviewCount: 0, totalCount: 4 },
        ]),
      ),
    }),
  );
  const sizes: number[] = [];
  const ids = new Set<string>();
  let fullQueues = 0;
  page.on('request', (request) => {
    if (request.url().includes('/study/batch?')) fullQueues++;
  });
  await page.route('**/api/study/prepare', (route) => {
    const body = route.request().postDataJSON();
    sizes.push(body.deckIds.length);
    for (const id of body.deckIds) ids.add(id);
    return route.fulfill({
      json: Object.fromEntries(
        body.deckIds.map((id: string) => [
          id,
          {
            batch: {
              items: [],
              counts: { newCount: 0, learningCount: 0, reviewCount: 0, totalCount: 4 },
              hasMore: false,
            },
            validForMs: 60_000,
          },
        ]),
      ),
    });
  });
  await page.goto('/');
  await expect(page.getByRole('article')).toHaveCount(25);
  await expect.poll(() => sizes).toEqual([12, 12, 1]);
  expect(ids.size).toBe(25);
  expect(fullQueues).toBe(0);
});

test('review returns to decks and advances before a delayed save completes', async ({ page }) => {
  await fixture(page);
  let release!: () => void;
  const saved = new Promise<void>((resolve) => {
    release = resolve;
  });
  let writes = 0;
  await page.route('**/api/cards/*/review', async (route) => {
    writes++;
    await saved;
    await route.fulfill({ json: { card: { id: 'card-0' }, reviewId: 'saved' } });
  });
  await page.goto('/');
  await page
    .getByRole('article')
    .first()
    .getByRole('link', { name: /Repasar/ })
    .click();
  await page.getByRole('button', { name: 'Mostrar respuesta', exact: true }).click();
  await page.getByRole('button', { name: /Fácil/ }).click();
  await expect(page.getByText('Concepto 2', { exact: true })).toBeVisible();
  await expect(page.getByText('Guardando revisión…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mostrar respuesta', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Volver a mis mazos', exact: true }).click();
  await expect(page).toHaveURL('/');
  release();
  await expect.poll(() => writes).toBe(1);
});

test('review entered from studying returns to its deck hub with Escape', async ({ page }) => {
  await fixture(page);
  await page.goto('/hub/paper-deck');
  await page.getByRole('link', { name: 'Hacer 9 repasos' }).click();
  await expect(page.getByRole('button', { name: 'Mostrar respuesta', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/hub/paper-deck');
});

test('a failed background save retries by itself without stopping the session', async ({
  page,
}) => {
  await fixture(page);
  const requests: unknown[] = [];
  await page.route('**/api/cards/*/review', async (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) await route.fulfill({ status: 503, json: {} });
    else await route.fulfill({ json: { card: { id: 'card-0' }, reviewId: 'saved' } });
  });
  await page.goto('/study/paper-deck');
  await page.getByRole('button', { name: 'Mostrar respuesta', exact: true }).click();
  await page.getByRole('button', { name: /Fácil/ }).click();
  const notice = page.getByText('Respuestas sin enviar: están guardadas y se reintenta solo.', {
    exact: true,
  });
  await expect(notice).toBeVisible();
  await expect(page.getByText('Concepto 2', { exact: true })).toBeVisible();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1]).toEqual(requests[0]);
  await expect(notice).toBeHidden();
  await expect(page.getByRole('button', { name: 'Mostrar respuesta', exact: true })).toBeEnabled();
});

test('wide or long content never hides the buttons of the edit dialog', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/demo/browser');
  await page
    .getByRole('button', { name: /^Editar «/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Editar tarjeta' });
  await dialog.getByRole('textbox', { name: 'Frente de la tarjeta' }).evaluate((editor) => {
    editor.innerHTML = `https://x.test/${'a'.repeat(200)}<pre>${'const x = 1; '.repeat(30)}</pre>${'<p>más</p>'.repeat(40)}`;
  });
  await expect(dialog.getByRole('button', { name: 'Guardar' })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('button', { name: 'Eliminar' })).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('a long talk with the tutor scrolls inside, with the header always in place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/demo');
  await page
    .getByRole('link', { name: /Phrasal verbs/ })
    .first()
    .click();
  await page.getByRole('link', { name: 'Tutor IA' }).click();
  const field = page.getByLabel('Pregunta al tutor IA');
  for (let turn = 1; turn <= 4; turn++) {
    await field.fill('Resume el mazo');
    await field.press('Enter');
    await expect(page.getByRole('button', { name: 'Denunciar respuesta' })).toHaveCount(turn);
  }
  await expect(page.getByRole('heading', { name: /Tutor IA/ })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Denunciar respuesta' }).last()).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
  ).toBeLessThanOrEqual(0);
});

test('with a mouse the deck menu opens next to its button', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/demo');
  const button = page.getByRole('button', { name: /Opciones del mazo/ }).last();
  const from = (await button.boundingBox())!;
  await button.click();
  const menu = (await page.getByRole('dialog').boundingBox())!;
  expect(menu.width).toBeLessThan(300);
  expect(Math.abs(menu.x + menu.width - (from.x + from.width))).toBeLessThan(2);
  expect(menu.y).toBeGreaterThanOrEqual(0);
  expect(menu.y + menu.height).toBeLessThanOrEqual(768);
});

test('a saved card gets a photo from its own editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://*.wikipedia.org/**', (route) => route.fulfill({ json: {} }));
  await page.route('https://commons.wikimedia.org/**', (route) => {
    const url = 'https://upload.wikimedia.org/perro.jpg';
    const info = { url, thumburl: url, mime: 'image/jpeg', width: 1200, extmetadata: {} };
    return route.fulfill({
      json: { query: { pages: { a: { title: 'File:Perro.jpg', imageinfo: [info] } } } },
    });
  });
  await page.route('https://upload.wikimedia.org/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  await page.goto('/demo/browser');
  await page
    .getByRole('button', { name: /^Editar «/ })
    .first()
    .click();
  const editor = page.getByRole('dialog', { name: 'Editar tarjeta' });
  const search = editor.getByRole('button', { name: 'Buscar una imagen para el dorso' });
  // Escape cierra solo la búsqueda: lo que se estaba editando sigue ahí.
  await search.click();
  await expect(page.getByRole('dialog', { name: 'Buscar imagen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Buscar imagen' })).toHaveCount(0);
  await expect(editor).toBeVisible();
  await search.click();
  // La tarjeta es una pregunta: no se busca entera, se espera a que se escriba qué se quiere.
  const field = page.getByRole('textbox', { name: 'Buscar imágenes' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await field.fill('perro');
  await field.press('Enter');
  await page
    .getByRole('button', { name: /Seleccionar imagen/ })
    .first()
    .click();
  await expect(editor.getByRole('textbox', { name: 'Dorso' }).locator('img')).toHaveCount(1);
  await editor.getByRole('button', { name: 'Guardar' }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.note-row').first().locator('img')).toHaveCount(1);
});

test('adding a card from a deck goes back to that deck', async ({ page }) => {
  await page.goto('/demo');
  await page
    .getByRole('link', { name: /Phrasal verbs/ })
    .first()
    .click();
  const deckPage = page.url();
  await page.getByRole('link', { name: 'Añadir', exact: true }).last().click();
  await page.getByRole('textbox', { name: 'Frente de la tarjeta' }).fill('to carry on');
  await page.getByRole('textbox', { name: 'Dorso de la tarjeta' }).fill('Continuar');
  await page.getByRole('button', { name: 'Añadir y cerrar' }).click();
  await expect(page).toHaveURL(deckPage);
});

test('a wide table scrolls inside its card and keeps the words whole', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const table =
    '| Infinitivo | Pasado | Participio | Traducción |\n| - | - | - | - |\n| understand | understood | understood | comprender |';
  await fixture(page);
  await page.route('**/api/decks/paper-deck/study-notes**', (route) =>
    route.fulfill({
      json: {
        notes: [1, 2, 3, 4].map((id) => ({
          id: `n${id}`,
          noteType: 'basic',
          fieldsJson: JSON.stringify({ front: `${id}\n\n${table}`, back: `${id}\n\n${table}` }),
          tags: '',
        })),
        total: 4,
        next: null,
      },
    }),
  );
  for (const mode of ['guide', 'quiz', 'chunked', 'explore']) {
    await page.goto(`/hub/paper-deck/${mode}`);
    const cell = page.locator('td:visible', { hasText: /^understand$/ }).first();
    await expect(cell).toBeVisible();
    await noOverflow(page);
    // Una sola línea: la palabra no se parte.
    expect((await cell.boundingBox())!.height).toBeLessThan(48);
  }
});
