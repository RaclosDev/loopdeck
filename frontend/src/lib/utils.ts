import DOMPurify from 'dompurify';

/** Texto plano de un fragmento HTML: quita todas las etiquetas y conserva su contenido. */
export function htmlToText(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: [], KEEP_CONTENT: true });
}

/** El contenido de una tarjeta no puede salirse de ella y tapar la pantalla. */
const LAYER_STYLES = ['position', 'z-index', 'inset', 'top', 'right', 'bottom', 'left'];

/** Componentes de un `rgb()`; el navegador normaliza así cualquier color salvo los nombres. */
function rgbOf(color: string): number[] | null {
  if (color === 'black' || color === 'windowtext') return [0, 0, 0];
  if (color === 'white' || color === 'window') return [255, 255, 255];
  const parts = /^rgba?\(([^)]+)\)$/
    .exec(color)?.[1]
    .split(/[\s,/]+/)
    .map(Number);
  return parts && parts.length >= 3 && !parts.some(Number.isNaN) ? parts : null;
}
const isGrey = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b) <= 24;

/**
 * Lo copiado de un documento o de una web trae su negro sobre blanco, su letra y su tamaño: con el
 * tema oscuro no se leería. Los colores elegidos a propósito se quedan, y lo que va sobre un fondo de
 * color lleva siempre un texto que contraste con él.
 */
function followTheme(style: CSSStyleDeclaration) {
  style.removeProperty('font-family');
  if (/(px|pt)$/.test(style.fontSize)) style.removeProperty('font-size');
  const text = rgbOf(style.color);
  if (text && isGrey(text)) style.removeProperty('color');
  const back = rgbOf(style.backgroundColor);
  if (!back) return;
  if (isGrey(back)) style.removeProperty('background-color');
  else if (!style.color && (back[3] ?? 1) > 0.5) {
    const [r, g, b] = back;
    style.color = r * 0.299 + g * 0.587 + b * 0.114 > 140 ? 'black' : 'white';
  }
}

const CARD_CLASSES = /^(?:cloze|cloze-revealed|language-[\w+#-]+)$/;

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (!(node instanceof HTMLElement)) return;
  // Una clase de la propia app («fixed inset-0») también taparía la pantalla: solo las de las tarjetas.
  if (node.hasAttribute('class')) {
    const kept = [...node.classList].filter((name) => CARD_CLASSES.test(name));
    if (kept.length) node.className = kept.join(' ');
    else node.removeAttribute('class');
  }
  if (!node.hasAttribute('style')) return;
  for (const name of LAYER_STYLES) node.style.removeProperty(name);
  followTheme(node.style);
});

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'b',
      'i',
      'em',
      'strong',
      'a',
      'p',
      'br',
      'ul',
      'ol',
      'li',
      'code',
      'pre',
      'span',
      'blockquote',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'img',
      'hr',
      'div',
      'del',
      's',
    ],
    ALLOWED_ATTR: ['href', 'target', 'class', 'style', 'src', 'alt', 'title', 'start'],
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  });
}

/** De lo que se pega se conserva la estructura y el énfasis; el aspecto lo pone la tarjeta. */
const KEPT_STYLES = ['font-weight', 'font-style', 'text-decoration', 'text-align'];
export function cleanPastedHtml(html: string): string {
  const { body } = new DOMParser().parseFromString(sanitizeHtml(html), 'text/html');
  for (const element of body.querySelectorAll<HTMLElement>('*')) {
    const kept = KEPT_STYLES.map((name) => [name, element.style.getPropertyValue(name)]);
    element.removeAttribute('class');
    element.removeAttribute('style');
    for (const [name, value] of kept) if (value) element.style.setProperty(name, value);
  }
  return body.innerHTML.trim();
}

/** Si una cara enseña algo: texto que no sean espacios (`&nbsp;` incluido) o una imagen. */
export function hasCardContent(html: string): boolean {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  return (body.textContent ?? '').trim() !== '' || body.querySelector('img') !== null;
}

/**
 * Título del dorso cuando el término del frente pasa a la otra cara (definición IA, foto
 * automática o al escribir en el dorso): en mayúsculas, negrita y centrado.
 * `data-auto` marca el bloque para el editor; la sanitización lo elimina al mostrarlo.
 */
export function formatTermHeading(html: string): string {
  const doc = new DOMParser().parseFromString(htmlToText(html), 'text/html');
  const text = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const strong = document.createElement('strong');
  strong.textContent = text.toLocaleUpperCase('es');
  return `<div style="font-size: 1.25em; text-align: center; letter-spacing: 0.02em;" data-auto="true">${strong.outerHTML}</div>`;
}
