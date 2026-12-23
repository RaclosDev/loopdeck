import { marked } from 'marked';
import { sanitizeHtml } from './utils';

/** Con estas etiquetas la tarjeta ya trae su propia maquetación: no la ha escrito el editor. */
const LAID_OUT = 'p, ul, ol, pre, table, blockquote, h1, h2, h3, h4, h5, h6, hr';

/**
 * Todo es HTML ya maquetado, como lo que se guarda del tutor. Pasarlo por markdown partiría el código en su
 * primera línea en blanco y leería el resto como títulos y listas.
 */
function isWholeHtml(source: string): boolean {
  const { body } = new DOMParser().parseFromString(source, 'text/html');
  const nodes = [...body.childNodes].filter(
    (node) => node.textContent?.trim() || node instanceof Element,
  );
  return (
    nodes.some((node) => node instanceof Element && node.matches(LAID_OUT)) &&
    nodes.every((node) => node instanceof Element && node.matches(`${LAID_OUT}, div`))
  );
}

const escaped = (text: string) => {
  const holder = document.createElement('i');
  holder.textContent = text;
  return holder.innerHTML;
};

/** Lo escrito en el editor, en renglones: un `<div>` por línea y `<br>` pasan a ser saltos. */
function linesOf(parent: Node): string {
  let text = '';
  for (const node of parent.childNodes) {
    if (node instanceof HTMLBRElement) text += '\n';
    else if (node instanceof HTMLDivElement) {
      const plain = node.attributes.length === 0;
      // El navegador representa un renglón vacío con un `<br>` dentro de su `<div>`.
      const line = plain ? linesOf(node).replace(/\n$/, '') : `${node.outerHTML}\n`;
      text += text && !text.endsWith('\n') ? `\n${line}` : line;
      text += '\n';
    } else if (node instanceof HTMLElement) text += node.outerHTML;
    else text += escaped(node.textContent ?? '');
  }
  return text;
}

/** Dentro del código no hay HTML: los signos vuelven a ser los que se escribieron. */
const asCode = (code: string) =>
  (new DOMParser().parseFromString(code, 'text/html').body.textContent ?? '').replace(
    /\u00a0/g,
    ' ',
  );

/**
 * El HTML que se enseña de una cara, que puede ser markdown (la IA, una importación), HTML ya
 * maquetado o lo que guarda el editor de la app. Este último es markdown metido en `<div>` y con los
 * signos escapados: sin deshacerlo, las listas y el código salían rotos.
 */
export function cardHtml(source: string): string {
  if (!source) return '';
  if (/^\s*</.test(source) && isWholeHtml(source)) return sanitizeHtml(source);
  const fromEditor = !source.includes('\n') && /<(div|br)\b|&(nbsp|lt|gt|amp);/i.test(source);
  if (fromEditor) {
    const { body } = new DOMParser().parseFromString(source, 'text/html');
    if (!body.querySelector(LAID_OUT)) {
      const text = linesOf(body)
        .replace(/```[\s\S]*?(?:```|$)|`[^`\n]+`/g, asCode)
        .replace(/^((?:[-*+]|\d+[.)]))&nbsp;/gm, '$1 ');
      return sanitizeHtml(marked.parse(text, { breaks: true }) as string);
    }
  }
  return sanitizeHtml(marked.parse(source) as string);
}

/** Entre dos celdas o dos párrafos hay un espacio que el HTML no lleva escrito. */
const SEPARATE =
  'p, div, table, img, li, tr, th, td, pre, blockquote, br, hr, h1, h2, h3, h4, h5, h6';

/** Una cara resumida para una lista: solo su texto seguido y sus imágenes, sin marcas ni maquetación. */
export function cardExcerpt(source: string): string {
  const { body } = new DOMParser().parseFromString(cardHtml(source), 'text/html');
  body.querySelectorAll(SEPARATE).forEach((element) => {
    element.before(' ');
    element.after(' ');
  });
  const out = document.createElement('div');
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child instanceof HTMLImageElement) out.append(child.cloneNode());
      else if (child.nodeType === Node.TEXT_NODE) out.append(child.textContent ?? '');
      else walk(child);
    }
  };
  walk(body);
  return out.innerHTML.replace(/\s+/g, ' ').trim();
}
