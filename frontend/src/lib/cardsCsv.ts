import type { ImportNoteBody } from '../types';
import { editableHtml } from './cardHtml';

/** Tarjetas en texto: «pregunta;respuesta» por línea, lo que copia Excel o el archivo que descarga la app. */

/** Tope de una importación: con más, lo que falta por guardar no cabría en el borrador y no se podría retomar. */
export const MAX_PASTED = 10_000;

const HEADERS = ['Frente', 'Dorso', 'Etiquetas', 'Tipo'];
const FRONT = /^(frente|pregunta|anverso|t[ée]rmino|front|question|term)$/i;
const BACK = /^(dorso|respuesta|reverso|definici[óo]n|back|answer|definition)$/i;
const TYPES: Record<string, string> = { reverse: 'Con reversa', cloze: 'Huecos' };
/** «1.» o «•» en la primera columna: así copia Word una lista. */
const MARK = /^(?:\d+[.)]|[-*•·–—▪o§])$/;
/** Con más no se añade ninguna: no hace falta leer el resto. */
const MAX_ROWS = 2 * MAX_PASTED;

/** Si hay un hueco con algo dentro, con las reglas del servidor: acaba en el primer `}}`. */
function hasHole(text: string): boolean {
  for (let open = text.indexOf('{{c'); open >= 0; open = text.indexOf('{{c', open + 1)) {
    const start = /^\{\{c[1-9]\d*::/.exec(text.slice(open, open + 16))?.[0].length;
    if (!start) continue;
    const close = text.indexOf('}}', open + start);
    if (close < 0) return false;
    if (text.slice(open + start, close).trim()) return true;
  }
  return false;
}

/** Las filas de un texto separado; `null` si unas comillas no se cierran. */
function rowsOf(text: string, separator: string, quotes: boolean): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let wasQuoted = false;
  const endCell = () => {
    row.push(wasQuoted ? cell : cell.trim());
    cell = '';
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
  };
  for (let at = 0; at < text.length && rows.length < MAX_ROWS; at++) {
    const char = text[at];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[at + 1] === '"') cell += text[++at];
      else quoted = false;
    } else if (quotes && char === '"' && !cell.trim() && !wasQuoted) {
      cell = '';
      quoted = wasQuoted = true;
    } else if (char === separator) endCell();
    else if (char === '\n') endRow();
    // Entre las comillas y el separador puede haber espacios, que no son de la celda.
    else if (!wasQuoted || char.trim()) cell += char;
  }
  endRow();
  return quoted ? null : rows;
}

/** Excel ejecutaría como fórmula lo que empieza así: al descargar se le antepone un apóstrofo, y al leer se quita. */
const guarded = (text: string) => (/^'*[=+\-@\t\r]/.test(text) ? `'${text}` : text);
const unguarded = (text: string) => text.replace(/^'(?='*[=+\-@\t\r])/, '');

/** Un texto como lo guarda el editor: un `<div>` por renglón y los signos escapados. */
function textHtml(text: string): string {
  const [first, ...rest] = text.split('\n').map((line) =>
    line
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/^ +| {2,}/g, (spaces) => '\u00a0'.repeat(spaces.length))
      .replace(/\u00a0/g, '&nbsp;'),
  );
  return first + rest.map((line) => `<div>${line || '<br>'}</div>`).join('');
}

const BLOCK = 'div, p, li, tr, pre, h1, h2, h3, h4, h5, h6, blockquote, table, ul, ol';

/** El texto de una cara, con sus renglones y sin maquetación ni imágenes. */
function plainText(source: string): string {
  const { body } = new DOMParser().parseFromString(editableHtml(source), 'text/html');
  let text = '';
  const breakLine = () => {
    if (text && !text.endsWith('\n')) text += '\n';
  };
  const walk = (parent: Node) => {
    for (const node of parent.childNodes) {
      if (node instanceof HTMLBRElement) text += '\n';
      else if (node instanceof Element && node.matches(BLOCK)) {
        breakLine();
        if (node instanceof HTMLLIElement) {
          const list = node.parentElement;
          const place = list ? [...list.children].indexOf(node) : 0;
          text += list instanceof HTMLOListElement ? `${list.start + place}. ` : '- ';
        }
        const before = text;
        walk(node);
        // Un renglón vacío se escribe `<div><br></div>`.
        if (text !== before) breakLine();
      } else if (node instanceof Element) {
        walk(node);
        if (node.matches('td, th') && node.nextElementSibling) text += ' ';
      } else if (parent instanceof Element && parent.closest('pre')) text += node.textContent ?? '';
      // El HTML maquetado trae saltos entre etiquetas que no se ven.
      else
        text += (node.textContent ?? '').replace(/[\r\n]+/g, node.textContent?.trim() ? ' ' : '');
    }
  };
  walk(body);
  return text.replace(/\u00a0/g, ' ').replace(/^\n+|\s+$/g, '');
}

export interface PastedCards {
  notes: ImportNoteBody[];
  /** Líneas con algo escrito que no dan una tarjeta entera. */
  skipped: number;
}

function cardsIn(rows: string[][]): PastedCards & { titled: boolean } {
  const [first] = rows;
  const titled = !!first && FRONT.test(first[0]) && BACK.test(first[1] ?? '');
  const notes: ImportNoteBody[] = [];
  let skipped = 0;
  for (const cells of titled ? rows.slice(1) : rows) {
    const [front = '', back = '', tags = '', kind = ''] = cells.map(unguarded);
    const type = titled && Object.keys(TYPES).find((id) => TYPES[id] === kind.trim());
    const cloze = type === 'cloze' && hasHole(front);
    if (!front.trim() || (!back.trim() && !cloze)) {
      skipped++;
      continue;
    }
    const [question, answer] = [textHtml(front), textHtml(back)];
    notes.push({
      noteType: cloze ? 'cloze' : type === 'reverse' ? type : 'basic',
      fieldsJson: JSON.stringify(
        cloze ? { text: question, back: answer } : { front: question, back: answer },
      ),
      tags: tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)
        .join(','),
    });
  }
  return { notes, skipped, titled };
}

/**
 * Las tarjetas de un texto, o `null` si no lo parece: es una lista de conceptos. La coma solo separa en un archivo,
 * porque al escribir es puntuación.
 */
export function pastedCards(text: string, fromFile = false): PastedCards | null {
  const clean = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  let best: PastedCards | null = null;
  for (const separator of fromFile ? ['\t', ';', ','] : ['\t', ';']) {
    if (!clean.includes(separator)) continue;
    const rows = rowsOf(clean, separator, true) ?? rowsOf(clean, separator, false) ?? [];
    const found = cardsIn(
      separator === '\t'
        ? rows.map((cells) => (MARK.test(cells[0]) ? cells.slice(1) : cells))
        : rows,
    );
    if (found.titled && found.notes.length) return found;
    if (found.notes.length > (best?.notes.length ?? 0)) best = found;
  }
  return best && best.notes.length >= best.skipped ? best : null;
}

/** Un archivo de texto: Excel en Windows no siempre guarda en UTF-8. */
export async function readTextFile(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** El archivo que abre Excel y vuelve a leer `pastedCards`. */
export function cardsToCsv(notes: ImportNoteBody[]): string {
  const rows = notes.map(({ noteType = 'basic', fieldsJson, tags }) => {
    const { front, back, text } = JSON.parse(fieldsJson) as Record<string, string | undefined>;
    return [
      plainText((noteType === 'cloze' ? text : front) ?? ''),
      plainText(back ?? ''),
      tags ?? '',
      TYPES[noteType] ?? '',
    ];
  });
  return `\ufeff${[HEADERS, ...rows]
    .map((cells) => cells.map((cell) => `"${guarded(cell).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n')}\r\n`;
}
