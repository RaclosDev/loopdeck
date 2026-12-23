import { cardExcerpt } from './cardHtml';

/** El texto de una cara tal como se ve. El hueco sin rellenar es una pausa; con pista, se lee la pista. */
export function spokenText(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll('.cloze').forEach((gap) => {
    const hint = (gap.textContent ?? '').replace(/^\[|\]$/g, '');
    gap.textContent = hint === '…' ? ' … ' : hint;
  });
  const plain = new DOMParser().parseFromString(cardExcerpt(body.innerHTML), 'text/html').body;
  return (plain.textContent ?? '').replace(/\s+/g, ' ').trim();
}
