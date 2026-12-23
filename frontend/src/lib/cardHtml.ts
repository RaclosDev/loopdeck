import { Marked } from 'marked';
import { sanitizeHtml } from './utils';

/**
 * Asteriscos pegados por los dos lados, que son una multiplicación o una potencia, y nombres como `__init__`.
 * «des**ha**cer», «5**x**» y «__Nota__» sí son énfasis.
 */
const SIGNS =
  /[\p{L}\p{N}]\*(?=[\p{L}\p{N}])|\p{N}\*\*(?=[\p{L}\p{N}])(?![^*\s]+\*\*(?![\p{L}\p{N}]))|__(?:[a-z][a-z0-9_]*|[A-Z][A-Z0-9_]*)__(?!\w)/u;

const ITEM = /^\s*(?:[-+*]|\d+[.)]) /;
/** Si tras la primera línea de una lista hay otro punto, suyo o de dentro. */
function hasMoreItems(src: string): boolean {
  let blank = false;
  for (const line of src.split('\n').slice(1)) {
    if (ITEM.test(line)) return true;
    if (blank && /^\S/.test(line)) return false;
    blank = !line.trim();
  }
  return false;
}

/**
 * Markdown que no cambia el dato de una tarjeta: «1999. Año…» no es el punto 1 de una lista, ni «- 5 grados» pierde
 * el menos, ni «5*3*2» el producto, ni `__init__` o «~10~» sus signos.
 */
const markdown = new Marked({
  tokenizer: {
    list(src) {
      const first = /^ {0,3}(?:(\d+)[.)] |[-+] \d)/.exec(src);
      // Dentro de otra lista, un solo punto también es una lista.
      if (!first || Number(first[1]) === 1 || !this.lexer.state.top) return false;
      return hasMoreItems(src) ? false : undefined;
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

/**
 * Lo ha escrito el editor: es HTML que el navegador escribiría igual. «¿Qué hace `<div>`?» no: le faltaría el cierre,
 * y el editor habría escapado la etiqueta.
 */
function isFromEditor(source: string): boolean {
  if (source.includes('\n') || !/<(div|br)\b|&(nbsp|lt|gt|amp);/i.test(source)) return false;
  if (/`<\/?\w[^`<>]*>`/.test(source)) return false;
  return new DOMParser().parseFromString(source, 'text/html').body.innerHTML === source;
}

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
  if (isFromEditor(source)) {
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
  if (isFromEditor(source) || (/^\s*</.test(source) && isWholeHtml(source)))
    return sanitizeHtml(source);
  const written = (text: string) => {
    const [first, ...rest] = text
      .split('\n')
      .map((line) => line.replace(/^ +| {2,}/g, (spaces) => '&nbsp;'.repeat(spaces.length)));
    const html = sanitizeHtml(first + rest.map((line) => `<div>${line || '<br>'}</div>`).join(''));
    // Como saldrá del editor: con los signos escapados.
    return new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  };
  const lines = source.replace(/\r\n?/g, '\n');
  const shown = cardHtml(source);
  const same = outline(shown);
  // Con sus etiquetas o, si un «<» suelto se tomaría por una («i<n»), todo como texto.
  return (
    [lines.replace(CODE, escaped), escaped(lines)]
      .map(written)
      .find((html) => outline(cardHtml(html)) === same) ?? shown
  );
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
