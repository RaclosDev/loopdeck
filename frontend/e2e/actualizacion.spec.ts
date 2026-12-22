import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { build } from 'vite';
import { deck, fixture } from './collection';
import { test, expect } from './fixtures';

/**
 * Un despliegue con la app abierta: dos compilaciones distintas de verdad, servidas una detrás de otra
 * desde la misma dirección, con su service worker.
 */
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};
let folder: string;
let server: Server;
let origin: string;
let deployed: 'v1' | 'v2';

test.describe.configure({ mode: 'serial', timeout: 90_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  folder = await mkdtemp(path.join(tmpdir(), 'loopdeck-actualizacion-'));
  for (const version of ['v1', 'v2'])
    await build({
      logLevel: 'error',
      build: { outDir: path.join(folder, version), emptyOutDir: true },
      plugins: [
        {
          name: 'marca-de-version',
          transform: (code, id) =>
            id.endsWith('/src/main.tsx')
              ? `${code}\ndocument.documentElement.dataset.version = '${version}';`
              : undefined,
        },
      ],
    });
  server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost');
    const file = path.extname(pathname) ? pathname : '/index.html';
    try {
      const body = await readFile(path.join(folder, deployed, file));
      response.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
      response.setHeader('Cache-Control', 'no-cache');
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  server?.close();
  if (folder) await rm(folder, { recursive: true, force: true });
});

/**
 * La página da paso a la versión nueva y la estrena. Se comprueba en dos pasos porque Chromium, con el
 * depurador de Playwright conectado al service worker anterior, a veces tarda 5 minutos en retirarlo
 * (sin depurador, un segundo): primero, que la app lo pide; después, que al abrirla de nuevo ya está.
 */
async function expectNewVersion(page: Page) {
  // Lo normal es que la página se recargue enseguida, quizá a mitad de esta consulta.
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('paso-pedido')).catch(() => null), {
      timeout: 15_000,
    })
    .toBe('SKIP_WAITING');
  const url = page.url();
  const next = await page.context().newPage();
  await page.close();
  await expect(async () => {
    await next.goto(url);
    await expect(next.locator('html')).toHaveAttribute('data-version', 'v2', { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

/** Apunta cuándo la página pide al service worker nuevo que se active. */
async function recordActivationRequest(page: Page) {
  await page.addInitScript(() => {
    const send = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (this: ServiceWorker, message: unknown) {
      sessionStorage.setItem('paso-pedido', String((message as { type?: string })?.type));
      send.call(this, message);
    };
  });
}

test('una versión nueva espera a que no haya texto a medias y entonces se estrena', async ({
  page,
}) => {
  deployed = 'v1';
  await fixture(page);
  await recordActivationRequest(page);
  await page.goto(`${origin}/add/${deck.id}`);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-version', 'v1');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const front = page.getByRole('textbox', { name: 'Frente de la tarjeta' });
  await front.fill('Una pregunta a medio escribir');

  deployed = 'v2';
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
  await page.waitForFunction(
    async () => (await navigator.serviceWorker.getRegistration())?.waiting != null,
  );
  // Más de lo que tarda la app en volver a mirar si puede recargar (5 s).
  await page.waitForTimeout(7_000);
  await expect(html).toHaveAttribute('data-version', 'v1');
  await expect(front).toHaveText('Una pregunta a medio escribir');

  expect(await page.evaluate(() => sessionStorage.getItem('paso-pedido'))).toBeNull();

  await front.fill('');
  await expectNewVersion(page);
});

test('sin nada a medias, la versión nueva se estrena sola', async ({ page }) => {
  deployed = 'v1';
  await fixture(page);
  await page.goto(`${origin}/stats`);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-version', 'v1');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  deployed = 'v2';
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
  await expect(html).toHaveAttribute('data-version', 'v2', { timeout: 15_000 });
  await expect(page).toHaveURL(`${origin}/stats`);
});
