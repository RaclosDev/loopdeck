import { test, expect } from '@playwright/test';

test('la versión es el commit que da la plataforma al ejecutar', async ({ request }) => {
  const response = await request.get('/api/version');
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ version: process.env.LOOPDECK_COMMIT });
});
