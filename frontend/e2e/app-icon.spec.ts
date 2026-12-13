import { test, expect } from '@playwright/test';

test('installation uses one manifest and correctly sized app icons', async ({ page, request }) => {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(href!)).json();
  expect(manifest.name).toBe('LoopDeck');
  // Claro, como el tema por defecto: la pantalla de arranque no se ve oscura antes de una app clara.
  expect(manifest.theme_color).toBe('#f4f3f0');
  expect(manifest.background_color).toBe('#f4f3f0');
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.ok()).toBe(true);
    const png = await response.body();
    const size = Number(icon.sizes.split('x')[0]);
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/apple-touch-icon-deck.png',
  );
  for (const [scheme, href] of [
    ['light', '/favicon-deck.png'],
    ['dark', '/favicon-deck-dark.png'],
  ]) {
    const link = page.locator(`link[rel="icon"][media="(prefers-color-scheme: ${scheme})"]`);
    await expect(link).toHaveAttribute('href', href);
    const png = await (await request.get(href)).body();
    expect(png.readUInt32BE(16)).toBe(64);
  }
});
