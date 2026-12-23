import { expect, it } from 'vitest';
import { replyAsCard, replyHtml } from './tutorReply';

it('never loads an image the AI writes: it could carry the deck to another server', () => {
  const html = replyHtml(
    'Mira ![mapa](https://otro.test/x.png?d=secreto) <img src="https://otro.test/y">',
  );
  expect(html).toContain('mapa');
  expect(html).not.toMatch(/<img|otro\.test/);
});

it('keeps the structure of a reply and turns its links into text', () => {
  expect(replyAsCard('**ATP**: [fuente](https://a.test)\n\n- uno')).toBe(
    '<p><strong>ATP</strong>: fuente</p>\n<ul>\n<li>uno</li>\n</ul>',
  );
});
