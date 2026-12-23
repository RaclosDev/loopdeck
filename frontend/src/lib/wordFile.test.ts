import { expect, it } from 'vitest';
import { wordFileProblem } from './wordFile';

const START = [0x50, 0x4b, 0x03, 0x04];
const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
/** El final de un zip: la lista de sus archivos y el índice que dice dónde está. */
const listing = (name: string, start = START.length) => [
  ...letters(name),
  ...[0x50, 0x4b, 0x05, 0x06, ...new Array<number>(8).fill(0)],
  ...[name.length, 0, 0, 0, start, 0, 0, 0, 0, 0],
];
const END = listing('word/document.xml');
const file = (bytes: number[]) => new File([new Uint8Array(bytes)], 'apuntes.docx');

it('accepts a whole Word file, also with a comment after its index', async () => {
  expect(
    await wordFileProblem(file([...START, 1, 2, 3, ...listing('word/document.xml', 7)])),
  ).toBeNull();
  expect(await wordFileProblem(file([...START, ...END, 65, 66]))).toBeNull();
});

it('rejects what is not Word, what arrived cut and what is empty', async () => {
  for (const bytes of [[60, 104, 116, 109, 108], [...START, 1, 2, 3], []])
    expect(await wordFileProblem(file(bytes))).toMatch('dañado');
});

it('rejects a zip that is not a Word document', async () => {
  const zip = file([...START, ...listing('fotos/playa.jpg')]);
  expect(await wordFileProblem(zip)).toMatch('no es de Word');
});

it('says the limit before uploading a file that is too big', async () => {
  const big = file(START);
  Object.defineProperty(big, 'size', { value: 16 * 1024 * 1024 });
  expect(await wordFileProblem(big)).toMatch('15 MB');
});
