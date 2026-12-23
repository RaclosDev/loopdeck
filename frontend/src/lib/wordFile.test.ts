import { expect, it } from 'vitest';
import { wordFileProblem } from './wordFile';

const START = [0x50, 0x4b, 0x03, 0x04];
const END = [0x50, 0x4b, 0x05, 0x06, ...new Array<number>(18).fill(0)];
const file = (bytes: number[]) => new File([new Uint8Array(bytes)], 'apuntes.docx');

it('accepts a whole Word file, also with a comment after its index', async () => {
  expect(await wordFileProblem(file([...START, 1, 2, 3, ...END]))).toBeNull();
  expect(await wordFileProblem(file([...START, ...END, 65, 66]))).toBeNull();
});

it('rejects what is not Word, what arrived cut and what is empty', async () => {
  for (const bytes of [[60, 104, 116, 109, 108], [...START, 1, 2, 3], []])
    expect(await wordFileProblem(file(bytes))).toMatch('dañado');
});

it('says the limit before uploading a file that is too big', async () => {
  const big = file(START);
  Object.defineProperty(big, 'size', { value: 16 * 1024 * 1024 });
  expect(await wordFileProblem(big)).toMatch('15 MB');
});
