import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'html',
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 3000',
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: !process.env.CI,
    },
    {
      // La prueba de móvil lento mide la app compilada, no el servidor de desarrollo. En CI ya está
      // compilada por el paso anterior.
      command: `${process.env.CI ? '' : 'npm run build && '}npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`,
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: [/mobile-slow\.spec\.ts/, /iphone\.spec\.ts/, /imagen\//],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // El motor de Safari con el tamaño, el toque y el agente de un iPhone. No es un iPhone de verdad:
      // no prueba el teclado, la app instalada ni las llaves de acceso.
      name: 'iphone',
      testMatch: /iphone\.spec\.ts/,
      use: { ...devices['iPhone 15'] },
    },
    {
      // Un móvil de gama media en su primera visita: sin service worker que lo tenga ya todo guardado.
      name: 'mobile-slow',
      testMatch: /mobile-slow\.spec\.ts/,
      use: { ...devices['Pixel 7'], baseURL: 'http://127.0.0.1:4173', serviceWorkers: 'block' },
    },
  ],
});
