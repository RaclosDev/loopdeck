type Rgb = [number, number, number];

const DEFAULT_ACCENT = '#0b5f74';
/** El fondo más oscuro del tema claro y el más claro del oscuro: si ahí se lee, se lee en todos. */
const LIGHT_SURFACE: Rgb = [0xf3, 0xec, 0xdc];
const DARK_SURFACE: Rgb = [0x22, 0x26, 0x2e];
const MIN_CONTRAST = 4.5;

const toRgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const toHex = (rgb: Rgb) =>
  `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;

const shift = (rgb: Rgb, percent: number) =>
  rgb.map((channel) =>
    Math.min(255, Math.max(0, channel + Math.round(255 * (percent / 100)))),
  ) as Rgb;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

/** Contraste WCAG entre dos colores opacos. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Oscurece (`step` negativo) o aclara el color hasta que se lee sobre ese fondo. */
function readableOn(surface: Rgb, color: Rgb, step: number): Rgb {
  let ink = color;
  while (contrastRatio(surface, ink) < MIN_CONTRAST) ink = shift(ink, step);
  return ink;
}

/**
 * Aplica el color principal elegido. Cada tema recibe su propia tinta: el claro usa las variables
 * `--accent-*` y el oscuro toma las suyas de `--accent-on-dark*` (ver app-clean.css). Con el color
 * de serie se quitan estas últimas y el oscuro recupera el suyo.
 */
export function applyThemeColor(hexColor: string) {
  if (!/^#[\da-f]{6}$/i.test(hexColor)) return;
  const { style } = document.documentElement;
  const color = toRgb(hexColor);

  const ink = readableOn(LIGHT_SURFACE, color, -5);
  style.setProperty('--accent-primary', toHex(ink));
  style.setProperty('--accent-primary-light', toHex(ink));
  style.setProperty('--accent-primary-dark', toHex(shift(ink, -15)));
  style.setProperty('--accent-primary-rgb', ink.join(', '));
  style.setProperty('--accent-glow', `rgba(${ink.join(', ')}, 0.15)`);

  if (hexColor.toLowerCase() === DEFAULT_ACCENT) {
    for (const name of ['--accent-on-dark', '--accent-on-dark-strong', '--accent-on-dark-rgb'])
      style.removeProperty(name);
  } else {
    const inkOnDark = readableOn(DARK_SURFACE, color, 5);
    style.setProperty('--accent-on-dark', toHex(inkOnDark));
    style.setProperty('--accent-on-dark-strong', toHex(shift(inkOnDark, 15)));
    style.setProperty('--accent-on-dark-rgb', inkOnDark.join(', '));
  }

  localStorage.setItem('loopdeck_custom_color', hexColor);
}
