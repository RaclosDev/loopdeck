/**
 * Genera las imágenes de la ficha de Google Play a partir del icono y de las capturas de
 * android/store/screenshots (que salen de `node docs/screenshots/capture.mjs --play`):
 *
 * - icon-512.png: el icono de la app a 512 × 512 (Play le pone las esquinas redondeadas).
 * - feature-graphic.png: el gráfico destacado de 1024 × 500.
 *
 * Usa el Playwright del frontend y las fuentes de la app (Google Fonts), así que necesita red:
 *
 *   node android/store/make_graphics.mjs
 */
import { createRequire } from "node:module";
import { copyFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(
  new URL("../../frontend/package.json", import.meta.url),
);
const { chromium } = require("@playwright/test");

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const dataUrl = (path, type = "image/png") =>
  `data:${type};base64,${readFileSync(here(path)).toString("base64")}`;

copyFileSync(
  here("../../frontend/public/loopdeck-deck-512.png"),
  here("./icon-512.png"),
);

const icon = dataUrl("../../frontend/public/loopdeck-deck-512.png");
const decks = dataUrl("./screenshots/01-mazos.png");
const review = dataUrl("./screenshots/02-repaso.png");

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;700&display=block" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1024px; height: 500px; overflow: hidden; background: #e6dfcf; color: #0f172a;
         font-family: Inter, sans-serif; position: relative; }
  .copy { position: absolute; left: 64px; top: 0; bottom: 0; width: 470px; display: flex;
          flex-direction: column; justify-content: center; gap: 22px; }
  .brand { display: flex; align-items: center; gap: 18px; }
  .brand img { width: 84px; height: 84px; border-radius: 18px; border: 2px solid #0f172a;
               box-shadow: 4px 4px 0 #0f172a; }
  .brand span { font-family: Anton, sans-serif; font-size: 64px; letter-spacing: 0.5px;
                text-transform: uppercase; line-height: 1; }
  .brand span b { color: #1d5f73; font-weight: 400; }
  h1 { font-family: Anton, sans-serif; font-weight: 400; font-size: 46px; line-height: 1.05;
       text-transform: uppercase; }
  p { font-size: 21px; line-height: 1.4; font-weight: 500; color: #333a44; }
  .phone { position: absolute; width: 238px; border: 3px solid #0f172a; border-radius: 26px;
           overflow: hidden; box-shadow: 6px 6px 0 #0f172a; background: #0f172a; }
  .phone img { display: block; width: 100%; }
  .a { left: 560px; top: 46px; transform: rotate(-4deg); }
  .b { left: 772px; top: 80px; transform: rotate(3deg); }
</style>
</head>
<body>
  <div class="copy">
    <div class="brand"><img src="${icon}" alt=""><span><b>Loop</b>Deck</span></div>
    <h1>Estudia con tarjetas.<br>Repasa cuando toca.</h1>
    <p>Repetición espaciada FSRS, tests y tutor IA para preparar cualquier temario.</p>
  </div>
  <div class="phone a"><img src="${decks}" alt=""></div>
  <div class="phone b"><img src="${review}" alt=""></div>
</body>
</html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 500 },
    deviceScaleFactor: 1,
  });
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    for (const font of ['400 46px "Anton"', '500 21px "Inter"']) {
      const faces = await document.fonts.load(font);
      if (!faces.length) throw new Error(`No ha cargado la fuente ${font}`);
    }
  });
  await page.screenshot({ path: here("./feature-graphic.png"), type: "png" });
  console.log("Listo: icon-512.png y feature-graphic.png");
} finally {
  await browser.close();
}
