import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './colorHelper';

type Vars = Record<string, string>;
type Rgba = [number, number, number, number];

const read = (file: string) =>
  readFileSync(resolve('src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Bloques de primer nivel de una hoja: `[selector, contenido]`. */
function blocks(css: string): [string, string][] {
  const found: [string, string][] = [];
  let depth = 0;
  let start = 0;
  let selector = '';
  for (let i = 0; i < css.length; i++) {
    if (css[i] === ';' && depth === 0) start = i + 1;
    if (css[i] === '{' && depth++ === 0) {
      selector = css.slice(start, i).trim().replace(/\s+/g, ' ');
      start = i + 1;
    }
    if (css[i] === '}' && --depth === 0) {
      found.push([selector, css.slice(start, i)]);
      start = i + 1;
    }
  }
  return found;
}

const variables = (body: string): Vars =>
  Object.fromEntries(
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)].map(([, name, value]) => [
      name,
      value.trim(),
    ]),
  );

const collect = (from: string[], selectors: string[]) =>
  from
    .flatMap((sheet) => blocks(sheet))
    .filter(([selector]) => selectors.includes(selector))
    .reduce<Vars>((all, [, body]) => ({ ...all, ...variables(body) }), {});

function resolveVars(own: Vars, inherited: Vars = {}): Vars {
  const value = (raw: string): string =>
    raw.replace(
      /var\((--[\w-]+)(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g,
      (_all, name, fallback) =>
        own[name] !== undefined ? value(own[name]) : (inherited[name] ?? value(fallback ?? '')),
    );
  return {
    ...inherited,
    ...Object.fromEntries(Object.entries(own).map(([name, raw]) => [name, value(raw)])),
  };
}

function parse(color: string): Rgba {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).concat(1) as Rgba;
  }
  const rgba = /^rgba\(([^)]+)\)$/.exec(color)?.[1].split(',').map(Number);
  if (rgba?.length === 4) return rgba as Rgba;
  throw new Error(`Color sin interpretar: «${color}»`);
}

/** Pinta los fondos de abajo arriba y devuelve el color que queda. */
const paint = (...layers: string[]) =>
  layers
    .map(parse)
    .reduce<[number, number, number]>(
      (under, [r, g, b, a]) =>
        [r, g, b].map((channel, i) => channel * a + under[i] * (1 - a)) as [number, number, number],
      [255, 255, 255],
    );

const APP = [
  'tailwind.css',
  'index.css',
  'paper.css',
  'study-sheets.css',
  'ux-polish.css',
  'app-paper.css',
];
const appSheets = [...APP, 'app-clean.css'].map(read);
const root = resolveVars(collect(appSheets, ['@theme', ':root']));
const theme = (mode: 'light' | 'dark') =>
  resolveVars(collect(appSheets, [`body.${mode}-mode`]), root);

const landing = read('pages/landing.css');
const landingLight = collect([landing], ['.ld-page']);
const landingDark = blocks(landing)
  .filter(([selector]) => selector === '@media (prefers-color-scheme: dark)')
  .reduce<Vars>((all, [, body]) => ({ ...all, ...collect([body], ['.ld-page']) }), landingLight);

/** Texto y las capas de fondo sobre las que va. */
const TEXT: [name: string, ink: string, ...surface: string[]][] = [
  ['texto sobre hoja', '--text-primary', '--app-sheet'],
  ['texto secundario sobre pared', '--text-secondary', '--wall'],
  ['texto discreto sobre hoja', '--text-muted', '--app-sheet'],
  ['texto discreto sobre pared', '--text-muted', '--wall'],
  ['«Olvidada»', '--rate-again-ink', '--app-sheet'],
  ['«Difícil»', '--rate-hard-ink', '--app-sheet'],
  ['«Bien»', '--rate-good-ink', '--app-sheet'],
  ['«Fácil»', '--rate-easy-ink', '--app-sheet'],
  ['«Olvidada» pulsada', '--app-sheet', '--rate-again'],
  ['«Difícil» pulsada', '--rate-hard-on', '--rate-hard'],
  ['«Bien» pulsada', '--rate-good-on', '--rate-good'],
  ['«Fácil» pulsada', '--app-sheet', '--rate-easy'],
  ['mensaje propio del Tutor', '--color-primary-foreground', '--accent-primary'],
  ['error sobre hoja', '--color-danger', '--app-sheet'],
  ['error sobre su fondo', '--color-danger', '--app-sheet', '--color-danger-bg'],
  ['acierto sobre su fondo', '--color-success', '--app-sheet', '--color-success-bg'],
  ['acento sobre hoja', '--accent-primary', '--app-sheet'],
  ['acento sobre pared', '--accent-primary', '--wall'],
  ['botón principal', '--paper', '--app-ink'],
];
const CONTROLS: [name: string, line: string, ...surface: string[]][] = [
  ['borde de campo sobre hoja', '--border-field', '--app-sheet'],
  ['borde de campo sobre pared', '--border-field', '--wall'],
  ['interruptor apagado en su fila', '--border-field', '--app-sheet', '--bg-glass-strong'],
];

describe.each(['light', 'dark'] as const)('contraste de la app en %s', (mode) => {
  const vars = theme(mode);
  const ratio = (ink: string, surface: string[]) => {
    const background = surface.map((name) => vars[name]);
    return contrastRatio(paint(...background, vars[ink]), paint(...background));
  };
  it.each(TEXT)('%s llega a 4,5:1', (_name, ink, ...surface) => {
    expect(ratio(ink, surface)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(CONTROLS)('%s llega a 3:1', (_name, line, ...surface) => {
    expect(ratio(line, surface)).toBeGreaterThanOrEqual(3);
  });
  it('el botón del interruptor se distingue apagado y encendido', () => {
    expect(contrastRatio(paint('#ffffff'), paint(vars['--border-field']))).toBeGreaterThanOrEqual(
      3,
    );
    expect(ratio('--color-primary-foreground', ['--accent-primary'])).toBeGreaterThanOrEqual(3);
  });
});

describe.each([
  ['claro', landingLight],
  ['oscuro', landingDark],
])('contraste de la portada en %s', (_mode, own) => {
  const vars = resolveVars(own);
  const ratio = (ink: string, surface: string) =>
    contrastRatio(paint(vars[surface], vars[ink]), paint(vars[surface]));
  it.each(['again', 'hard', 'good', 'easy'])('la nota «%s» se lee', (rate) => {
    expect(ratio(`--ld-${rate}-ink`, '--ld-sheet')).toBeGreaterThanOrEqual(4.5);
    const on = vars[`--ld-${rate}-on`] ? `--ld-${rate}-on` : '--ld-sheet';
    expect(ratio(on, `--ld-${rate}`)).toBeGreaterThanOrEqual(4.5);
  });
  it('los campos y los errores del acceso también', () => {
    expect(ratio('--ld-field', '--ld-sheet')).toBeGreaterThanOrEqual(3);
    expect(ratio('--fam-danger', '--ld-sheet')).toBeGreaterThanOrEqual(4.5);
    expect(ratio('--ld-muted', '--ld-wall')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('visor de documentos', () => {
  it('pinta letra negra sobre folio blanco en los dos temas', () => {
    const [, body] = blocks(read('index.css')).find(
      ([selector]) => selector === '.docx-viewer-container',
    )!;
    const value = (name: string) => new RegExp(`(?:^|[\\s;])${name}:\\s*([^;]+);`).exec(body)![1];
    expect(contrastRatio(paint(value('background')), paint(value('color')))).toBeGreaterThan(15);
  });
});
