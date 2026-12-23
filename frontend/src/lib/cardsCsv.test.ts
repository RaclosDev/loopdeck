import { describe, expect, it } from 'vitest';
import type { ImportNoteBody } from '../types';
import { cardsToCsv, pastedCards, readTextFile } from './cardsCsv';

const sides = (text: string, fromFile = false) =>
  pastedCards(text, fromFile)?.notes.map(
    ({ fieldsJson }) => Object.values(JSON.parse(fieldsJson) as object) as string[],
  );

describe('what is pasted', () => {
  it('takes a card per line, with a semicolon or as Excel copies it', () => {
    expect(sides('gato;cat\nperro ; dog\n\n')).toEqual([
      ['gato', 'cat'],
      ['perro', 'dog'],
    ]);
    expect(sides('gato\tcat; feline')).toEqual([['gato', 'cat; feline']]);
  });

  it('is a list of concepts when there are no answers, or almost none', () => {
    expect(pastedCards('Mitosis\nMeiosis, fases')).toBeNull();
    expect(pastedCards('Mitosis\nMeiosis\nHerencia; genética')).toBeNull();
    expect(pastedCards('')).toBeNull();
  });

  it('counts what it leaves out', () => {
    const found = pastedCards('gato;cat\nperro;dog\nsin respuesta\n;solo dorso')!;
    expect([found.notes.length, found.skipped]).toEqual([2, 2]);
  });

  it('keeps quotes, line breaks and signs as text', () => {
    expect(sides('"dijo ""hola""; y ya";"uno\n  dos"')).toEqual([
      ['dijo "hola"; y ya', 'uno<div>&nbsp;&nbsp;dos</div>'],
    ]);
    expect(sides('List<String>;a < b & c')).toEqual([['List&lt;String&gt;', 'a &lt; b &amp; c']]);
    // Unas comillas sin cerrar no se tragan el resto.
    expect(sides('"hola;hello\nadiós;bye')).toHaveLength(2);
  });

  it('splits by commas only in a file, and skips its titles', () => {
    expect(pastedCards('gato,cat')).toBeNull();
    expect(sides('Question,Answer\ngato,cat', true)).toEqual([['gato', 'cat']]);
  });

  it('does not take for cards a list copied from Word', () => {
    expect(pastedCards('1.\tMitosis\n2.\tMeiosis')).toBeNull();
    expect(pastedCards('•\tMitosis\n•\tMeiosis')).toBeNull();
    expect(sides('1.\tgato\tcat')).toEqual([['gato', 'cat']]);
  });

  it('prefers the separator of the titles', () => {
    expect(sides('front,back\na,x; y', true)).toEqual([['a', 'x; y']]);
  });

  it('stops reading a file with far more rows than it can add', () => {
    expect(pastedCards('a;b\n'.repeat(30_000))!.notes).toHaveLength(20_000);
  });

  it('reads files that Excel does not save in UTF-8', async () => {
    const latin = new File([new Uint8Array([0x61, 0xf1, 0x6f])], 'a.csv');
    expect(await readTextFile(latin)).toBe('año');
  });
});

describe('what is downloaded', () => {
  const back = (notes: ImportNoteBody[]) => pastedCards(cardsToCsv(notes), true)!.notes;
  const note = (front: string, answer: string, noteType = 'basic', tags = '') => ({
    noteType,
    fieldsJson: JSON.stringify({ front, back: answer }),
    tags,
  });

  it('comes back the same: types, tags, lines, code and formulas', () => {
    const notes = [
      note('=SUM(A1)', '- 5 grados'),
      note("'=x", "'hola"),
      note('uno<div><br></div><div>dos; "tres"</div>', 'a &lt; b', 'reverse', 'historia,siglo XX'),
      note('```<div>&nbsp;&nbsp;x</div><div>```</div>', '5*3'),
      {
        noteType: 'cloze',
        fieldsJson: JSON.stringify({ text: 'La {{c1::mitocondria::orgánulo}} respira', back: '' }),
        tags: '',
      },
      {
        noteType: 'cloze',
        fieldsJson: JSON.stringify({ text: '{{c1::\\frac{a}{b} = c}}', back: '' }),
        tags: '',
      },
      note('Diferencia entre `&lt;br&gt;` y `&lt;p&gt;`', 'Si a&lt;b, gana b'),
    ];
    expect(back(notes)).toEqual(notes);
  });

  it('keeps the order of the steps and the signs of raw text', () => {
    const [steps, raw] = back([
      note('<ol><li>leer</li><li>repetir</li></ol>', 'x'),
      note('`<br>` y `<p>`', 'Si a<b, entonces gana b'),
    ]).map(({ fieldsJson }) => JSON.parse(fieldsJson) as { front: string; back: string });
    expect(steps.front).toBe('1. leer<div>2. repetir</div>');
    expect(raw).toEqual({
      front: '`&lt;br&gt;` y `&lt;p&gt;`',
      back: 'Si a&lt;b, entonces gana b',
    });
  });

  it('never leaves a cell that Excel would run', () => {
    for (const start of ['=', '+', '-', '@', "'="])
      expect(cardsToCsv([note(`${start}1`, 'x')])).toContain(`\n"'${start}1";`);
  });

  it('leaves markdown as it was written, and laid out HTML as its text', () => {
    const [markdown, laidOut] = back([
      note('**uno**\n\n`List<String>`', 'b'),
      note('<p>Así:</p>\n<ul>\n<li>uno</li>\n<li>dos</li>\n</ul>', '<p>x</p><img src="/a.png">'),
    ]).map(({ fieldsJson }) => JSON.parse(fieldsJson) as { front: string; back: string });
    expect(markdown.front).toBe('**uno**<div><br></div><div>`List&lt;String&gt;`</div>');
    expect(laidOut).toEqual({ front: 'Así:<div>- uno</div><div>- dos</div>', back: 'x' });
  });
});

it('reads back a deck of thousands of cards in one go', () => {
  const notes = Array.from({ length: 5000 }, (_, index) => ({
    noteType: 'basic' as const,
    fieldsJson: JSON.stringify({ front: `a &lt; ${index}`, back: 'b &amp; c' }),
    tags: 'bio',
  }));
  const again = pastedCards(cardsToCsv(notes), true);
  expect(again?.notes).toHaveLength(5000);
  expect(again?.notes[4999]).toEqual(notes[4999]);
});
