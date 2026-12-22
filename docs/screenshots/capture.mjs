import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(
  new URL("../../frontend/package.json", import.meta.url),
);
const { chromium, expect } = require("@playwright/test");
// --play: capturas para la ficha de Google Play, en modo app (sin «Instalar app») y a 1080 × 2160
// (relación 1:2, la más alargada que admite Play), en android/store/screenshots.
const play = process.argv.includes("--play");
const args = process.argv.slice(2).filter((arg) => arg !== "--play");
const output = fileURLToPath(
  new URL(play ? "../../android/store/screenshots/" : "./", import.meta.url),
);
// Por defecto, la demo pública de producción; se puede pasar otro origen (p. ej. el servidor local).
const origin = new URL(args[0] ?? "https://loopdeck.raclos.es").origin;
const demo = `${origin}/demo`;

// Tamaño final de las imágenes del repositorio (la captura se hace a 3× y se reduce).
const FINAL = play ? { width: 1080, height: 2160 } : { width: 804, height: 1748 };
// En Google Play se muestran en este orden.
const PLAY_NAMES = {
  "decks-mobile": "01-mazos",
  "study-mobile": "02-repaso",
  "study-hub-mobile": "03-centro-de-estudio",
  "quiz-mobile": "04-test",
  "tutor-mobile": "05-tutor-ia",
  "stats-mobile": "06-progreso",
};
const VIEWPORT = play ? { width: 400, height: 800 } : { width: 402, height: 874 };

// Mazos de la demo.
const BIO = "d-1z";
const HIS = "d-2p";
// Respuestas del mazo de historia de la demo, para elegir la correcta en el test.
const HIS_ANSWERS = {
  "¿En qué año se proclamó la Segunda República?": "En 1931, el 14 de abril.",
  "¿Entre qué años transcurrió la Guerra Civil?": "De 1936 a 1939.",
  "¿Qué fue el Desastre del 98?": "La pérdida de Cuba, Puerto Rico y Filipinas en 1898.",
  "¿Cuándo se aprobó la Constitución vigente?": "En 1978, por referéndum el 6 de diciembre.",
  "¿Qué ocurrió el 23 de febrero de 1981?": "Un intento fallido de golpe de Estado en el Congreso.",
  "¿En qué año entró España en la Comunidad Económica Europea?": "En 1986.",
  "¿Quién presidió el primer gobierno elegido en las urnas tras la dictadura?":
    "Adolfo Suárez, tras las elecciones de 1977.",
  "¿Qué fue la dictadura de Primo de Rivera?": "El régimen militar de 1923 a 1930, bajo Alfonso XIII.",
  "¿Qué fueron los Pactos de la Moncloa?":
    "Los acuerdos económicos y políticos de 1977 entre gobierno, partidos y sindicatos.",
  "¿Qué dos ciudades acogieron grandes eventos en 1992?":
    "Barcelona, los Juegos Olímpicos, y Sevilla, la Exposición Universal.",
};
const tutorQuestion = "¿Qué función tiene el aparato de Golgi?";
const tutorFollowUp = "¿Y los lisosomas?";

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const errors = [];
try {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    colorScheme: "light",
  });
  await context.addInitScript(({ play }) => {
    // Como la abre la app de Android: sin ofrecer instalarla.
    if (play) sessionStorage.setItem("loopdeck:android-app", "1");
    // Barajado reproducible para el test de opciones.
    let seed = 20261217;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, { play });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));

  async function go(path) {
    await page.goto(`${demo}${path}`, { timeout: 30_000 });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
  }

  const shrinker = await browser.newPage({ viewport: FINAL, deviceScaleFactor: 1 });
  async function capture(name) {
    // Sin la franja «Modo demo. Salir»: las capturas muestran la app como la ve un usuario.
    await page.addStyleTag({ content: ".demo-banner{display:none!important}" });
    await page.evaluate(async () => {
      for (const font of ['400 16px "Anton"', '400 16px "Inter Variable"']) {
        const loaded = await document.fonts.load(font);
        if (!loaded.length || loaded.some((face) => face.status !== "loaded")) {
          throw new Error(`Required app font did not load: ${font}`);
        }
      }
      await document.fonts.ready;
    });
    await expect(page.locator(".spinner, [aria-busy='true'], .skeleton")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            [...document.images].every((img) => img.complete && img.naturalWidth > 0),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);
    await page.waitForTimeout(500);
    const full = await page.screenshot({ fullPage: false, animations: "disabled" });
    // Reducción al tamaño final con el remuestreo de alta calidad de Chromium.
    const dataUrl = await shrinker.evaluate(
      async ({ src, width, height }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, width, height);
        return canvas.toDataURL("image/png");
      },
      { src: `data:image/png;base64,${full.toString("base64")}`, ...FINAL },
    );
    const file = play ? PLAY_NAMES[name] : name;
    await writeFile(`${output}/${file}.png`, Buffer.from(dataUrl.split(",")[1], "base64"));
  }

  // 1. Colección de mazos con lo pendiente para hoy.
  await go("");
  await expect(page.getByText("tarjetas pendientes")).toBeVisible();
  await capture("decks-mobile");

  // 2. Centro de estudio de un mazo.
  await go(`/hub/${BIO}`);
  await expect(page.getByRole("link", { name: "Repasar 11 tarjetas" })).toBeVisible();
  await capture("study-hub-mobile");

  // 3. Repaso espaciado con la respuesta a la vista.
  await go(`/study/${BIO}`);
  await page.getByRole("button", { name: "Mostrar respuesta" }).click();
  await expect(page.getByText("Olvidada", { exact: true })).toBeVisible();
  await capture("study-mobile");

  // 4. Test de cuatro opciones con la respuesta correcta elegida.
  await go(`/hub/${HIS}/quiz`);
  await expect(page.getByRole("heading", { name: "Test", exact: true })).toBeVisible();
  const question = (await page.locator(".card .flashcard-content").first().innerText()).trim();
  const answer = HIS_ANSWERS[question];
  if (!answer) throw new Error(`Unknown quiz question: ${question}`);
  await page.locator(".quiz-option-btn", { hasText: answer }).click();
  await expect(page.getByRole("button", { name: "Siguiente" })).toBeVisible();
  await capture("quiz-mobile");

  // 5. Tutor IA respondiendo sobre el mazo (respuesta de ejemplo del modo demo).
  await go(`/hub/${BIO}/tutor`);
  const input = page.getByRole("textbox").first();
  await input.fill(tutorQuestion);
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Modifica, empaqueta y distribuye", { exact: false })).toBeVisible();
  // Borrador de la siguiente pregunta: evita el placeholder recortado y el botón apagado.
  await input.fill(tutorFollowUp);
  await expect(page.getByRole("button", { name: "Enviar" })).toBeEnabled();
  // Sin la nota del modo demo, como la franja: la captura muestra la app con una cuenta.
  const demoNote = page.locator("p", { hasText: "Respuesta de ejemplo del modo demo" });
  await expect(demoNote).toHaveCount(1);
  await demoNote.evaluate((note) => note.remove());
  await capture("tutor-mobile");

  // 6. Progreso.
  await go("/stats");
  await expect(page.getByRole("region", { name: "Repasos" })).toBeVisible();
  await capture("stats-mobile");

  if (errors.length) throw new Error(`Page errors: ${errors.join(", ")}`);
  console.log(`Captured six mobile screens from ${demo}.`);
} finally {
  await browser.close();
}
