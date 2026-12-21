import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas contra la imagen de Docker en marcha, con su base de datos: sin nada simulado. No se lanza
 * directamente, sino con `npm run e2e:imagen` desde la raíz, que levanta todo y lo borra al acabar.
 */
export default defineConfig({
  testDir: './e2e/imagen',
  outputDir: './test-results/imagen',
  forbidOnly: !!process.env.CI,
  // Sin reintentos: un repaso duplicado o perdido una vez de cada tres sigue siendo un fallo.
  retries: 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report/imagen' }]]
    : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: process.env.LOOPDECK_URL,
    trace: 'retain-on-failure',
  },
});
