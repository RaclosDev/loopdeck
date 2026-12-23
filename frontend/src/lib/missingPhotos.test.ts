import { expect, it } from 'vitest';
import { nameMissingPhotos } from './missingPhotos';

it('names the photo that did not arrive, except in an editor, which would save the text', () => {
  nameMissingPhotos();
  document.body.innerHTML = `
    <div class="flashcard-text"><img id="sola"><img id="descrita" alt="Un gato"></div>
    <div contenteditable="true"><img id="editor"></div>`;
  const alt = (id: string) => document.getElementById(id)!.getAttribute('alt');
  for (const image of document.images) image.dispatchEvent(new Event('error'));
  expect(alt('sola')).toBe('Foto no disponible');
  expect(alt('descrita')).toBe('Un gato');
  expect(alt('editor')).toBeNull();
});
