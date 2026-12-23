import type { Page } from '@playwright/test';
import { productionFonts, test, expect } from './fixtures';

/**
 * Primera visita desde un móvil de gama media con mala cobertura: procesador cuatro veces más lento
 * y una conexión «4G lenta» (150 ms de latencia, 1,6 Mbps de bajada), las mismas condiciones que usa
 * Lighthouse para móvil. Corre contra la app compilada.
 *
 * El peso de la primera carga es exacto y se vigila de cerca. Los tiempos dependen de la máquina que
 * ejecuta la prueba, así que sus topes son holgados: avisan de una regresión seria, no de un 10 %.
 */
const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const CPU_SLOWDOWN = 4;
const GOOGLE_SIGN_IN = 'https://accounts.google.com';

/** Lo que pesa hoy la primera carga de la portada, con margen para crecer un poco. */
const FIRST_LOAD_BUDGET_KB = { script: 700, stylesheet: 200, font: 110 };
const LCP_BUDGET_MS = 6_000;
const DEMO_READY_BUDGET_MS = 8_000;

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', SLOW_4G);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
}

test('first visit on a slow phone stays within its weight and time budgets', async ({
  page,
  baseURL,
}) => {
  const ORIGIN = new URL(baseURL!).origin;
  const weight: Record<string, number> = { script: 0, stylesheet: 0, font: 0 };
  const external: string[] = [];
  const vitals: unknown[] = [];

  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/vitals/batch', (route) => {
    vitals.push(...route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  page.on('request', (request) => {
    const { origin } = new URL(request.url());
    if (origin !== ORIGIN) external.push(origin);
  });
  const weighing: Promise<void>[] = [];
  page.on('response', (response) => {
    const type = response.request().resourceType();
    if (!(type in weight) || new URL(response.url()).origin !== ORIGIN) return;
    weighing.push(
      response
        .body()
        .then((body) => void (weight[type] += body.byteLength))
        .catch(() => {}),
    );
  });

  await throttle(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Deja de empollar.');

  const lcp = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          resolve(entries[entries.length - 1].startTime);
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      }),
  );
  expect(lcp, 'lo principal de la portada tarda demasiado en verse').toBeLessThan(LCP_BUDGET_MS);

  // Las tipografías salen de la propia app. Lo único ajeno que carga la portada es el acceso con Google.
  await productionFonts(page);
  expect([...new Set(external)].filter((origin) => origin !== GOOGLE_SIGN_IN)).toEqual([]);

  await page.waitForLoadState('networkidle');
  await Promise.all(weighing);
  const firstLoad = { ...weight };
  for (const [type, budget] of Object.entries(FIRST_LOAD_BUDGET_KB)) {
    expect(
      Math.round(weight[type] / 1024),
      `peso de ${type} en la primera carga (KB)`,
    ).toBeLessThan(budget);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // La velocidad real se envía al propio servidor, junta al salir y sin identificadores.
  expect(vitals).toHaveLength(0);
  // Playwright no ve lo que sale al cerrar la página: se le hace creer que ha pasado a segundo plano.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
  await expect.poll(() => vitals.length).toBeGreaterThan(0);
  expect(vitals).toContainEqual(
    expect.objectContaining({ name: 'FCP', route: '/', device: 'mobile' }),
  );
  expect(Object.keys(vitals[0] as object).sort()).toEqual(
    ['connection', 'device', 'installed', 'name', 'rating', 'route', 'value'].sort(),
  );
  await page.evaluate(() => Reflect.deleteProperty(document, 'visibilityState'));

  const started = Date.now();
  await page.getByRole('link', { name: 'Probar la demo' }).click();
  await expect(page.getByRole('heading', { name: 'Mis mazos' })).toBeVisible({
    timeout: DEMO_READY_BUDGET_MS,
  });
  expect(Date.now() - started, 'la demo tarda demasiado en poder usarse').toBeLessThan(
    DEMO_READY_BUDGET_MS,
  );
  console.log(
    `[mobile-slow] LCP ${Math.round(lcp)} ms · demo ${Date.now() - started} ms · primera carga: ` +
      Object.entries(firstLoad)
        .map(([type, bytes]) => `${type} ${Math.round(bytes / 1024)} KB`)
        .join(' · '),
  );
});
