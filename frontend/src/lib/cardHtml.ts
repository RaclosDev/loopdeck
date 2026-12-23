import { Marked } from 'marked';
import { sanitizeHtml } from './utils';

/** Asteriscos pegados por los dos lados, que son una multiplicación, y nombres como `__init__`. «des**ha**cer» no. */
const SIGNS = /\p{N}\*+(?=[\p{L}\p{N}])|\p{L}\*(?=[\p{L}\p{N}])|__\w+__(?!\w)/u;

/**
 * Markdown que no cambia el dato de una tarjeta: «1999. Año…» no es el punto 1 de una lista, ni «- 5 grados» pierde
 * el menos, ni «5*3*2» el producto, ni `__init__` o «~10~» sus signos.
 */
const markdown = new Marked({
  tokenizer: {
    list(src) {
      const [first, next = ''] = src.split(/\n(?=\s*\S)/, 2);
      const number = /^ {0,3}(\d+)[.)] /.exec(first)?.[1];
      if (number) return Number(number) === 1 || /^\s*\d+[.)] /.test(next) ? false : undefined;
      return /^ {0,3}[-+] \d/.test(first) && !/^\s*[-+*] /.test(next) ? undefined : false;
    },
    del: (src) => (src.startsWith('~~') ? false : undefined),
  },
  extensions: [
    {
      name: 'signs',
      level: 'inline',
      start: (src) => SIGNS.exec(src)?.index,
      tokenizer(src) {
        const match = SIGNS.exec(src);
        if (match?.index === 0) return { type: 'text', raw: match[0], text: match[0] };
      },
    },
  ],
});
const parse = (text: string, breaks = false) => markdown.parse(text, { breaks }) as string;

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

const CODE = /```[\s\S]*?(?:```|$)|`[^`\n]+`/g;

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
        .replace(CODE, asCode)
        // El editor guarda como `&nbsp;` la sangría y el espacio tras el guion.
        .replace(
          /^((?:&nbsp;| )*)([-*+]|\d+[.)])(?:&nbsp;| )/gm,
          (_, indent: string, mark: string) => `${indent.replace(/&nbsp;/g, ' ')}${mark} `,
        );
      return sanitizeHtml(parse(text, true));
    }
  }
  return sanitizeHtml(parse(source));
}

/** Lo que se ve, sin espacios, y sus etiquetas: para comparar dos versiones de una cara. */
function outline(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const tags = [...body.querySelectorAll('*:not(br):not(p):not(div)')].map((node) => node.tagName);
  return `${(body.textContent ?? '').replace(/\s+/g, '')}|${tags.join()}`;
}

/**
 * Una cara para el editor. El markdown se pone como lo habría escrito el propio editor, un `<div>` por renglón y los
 * signos del código escapados: metido tal cual, `List<String>` perdería `<String>` y todo quedaría en una línea. Si
 * así no se viera igual, se edita ya maquetado.
 */
export function editableHtml(source: string): string {
  const whole = /^\s*</.test(source) && isWholeHtml(source);
  if (whole || (!source.includes('\n') && !source.includes('`'))) return sanitizeHtml(source);
  if (!source.includes('\n') && /<(div|br)\b|&(nbsp|lt|gt|amp);/i.test(source))
    return sanitizeHtml(source);
  const lines = source
    .replace(/\r\n?/g, '\n')
    .replace(CODE, escaped)
    .split('\n')
    .map((line) => line.replace(/^ +| {2,}/g, (spaces) => '&nbsp;'.repeat(spaces.length)));
  const [first, ...rest] = lines;
  const written = sanitizeHtml(first + rest.map((line) => `<div>${line || '<br>'}</div>`).join(''));
  const shown = cardHtml(source);
  return outline(cardHtml(written)) === outline(shown) ? written : shown;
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
