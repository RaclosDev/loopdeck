import { marked } from 'marked';
import { cleanPastedHtml, sanitizeHtml } from './utils';

/**
 * Lo que ha escrito la IA, listo para enseñarse. Sin imágenes: el navegador las pediría al pintarlas, y un
 * mazo preparado para engañarla podría sacar así su contenido a otro servidor.
 */
export function replyHtml(markdown: string): string {
  const { body } = new DOMParser().parseFromString(
    sanitizeHtml(marked.parse(markdown, { async: false })),
    'text/html',
  );
  body.querySelectorAll('img').forEach((image) => image.replaceWith(image.alt));
  return body.innerHTML.trim();
}

/** La respuesta como contenido de una tarjeta: solo estructura y énfasis; los enlaces, como texto. */
export function replyAsCard(markdown: string): string {
  const { body } = new DOMParser().parseFromString(
    cleanPastedHtml(replyHtml(markdown)),
    'text/html',
  );
  body.querySelectorAll('a').forEach((link) => link.replaceWith(...link.childNodes));
  return body.innerHTML.trim();
}
