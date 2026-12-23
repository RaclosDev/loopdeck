import { describe, expect, it } from 'vitest';
import { formatTermHeading, hasCardContent, htmlToText, sanitizeHtml } from './utils';

describe('htmlToText', () => {
  it('quita las etiquetas y conserva el texto', () => {
    expect(htmlToText('<div><strong>Hola</strong> mundo</div>')).toBe('Hola mundo');
  });

  it('no deja etiquetas reconstruidas a partir de fragmentos anidados', () => {
    const text = htmlToText('<scr<script>ipt>alert(1)</script>');
    expect(text).not.toContain('<script');
  });

  it('devuelve cadena vacía sin contenido', () => {
    expect(htmlToText('')).toBe('');
  });
});

describe('formatTermHeading', () => {
  it('pone el término en mayúsculas, negrita y centrado', () => {
    const html = formatTermHeading('<p>fotosíntesis  vegetal</p>');
    expect(html).toContain('<strong>FOTOSÍNTESIS VEGETAL</strong>');
    expect(html).toContain('text-align: center');
    expect(html).toContain('data-auto="true"');
  });

  it('escapa el texto y no interpreta HTML del término', () => {
    expect(formatTermHeading('R&amp;D <b>x</b>')).toContain('<strong>R&amp;D X</strong>');
    expect(formatTermHeading('&lt;img src=x onerror=alert(1)&gt;')).toContain(
      '&lt;IMG SRC=X ONERROR=ALERT(1)&gt;',
    );
  });

  it('devuelve vacío si no hay texto', () => {
    expect(formatTermHeading('<br>')).toBe('');
  });
});

describe('sanitizeHtml', () => {
  it('quita lo que ejecuta código y conserva el resto', () => {
    const clean = sanitizeHtml(
      '<b onclick="x()">Hola</b><script>x()</script><iframe src="https://x.test"></iframe>' +
        '<img src="/a.png" onerror="x()"><a href="javascript:x()">enlace</a>',
    );
    expect(clean).toBe('<b>Hola</b><img src="/a.png"><a>enlace</a>');
  });

  it('solo deja las clases de las tarjetas, no las de la app', () => {
    expect(
      sanitizeHtml('<div class="fixed inset-0 z-50"><span class="cloze x">a</span></div>'),
    ).toBe('<div><span class="cloze">a</span></div>');
  });

  it('no deja que el contenido se salga de la tarjeta, pero respeta su formato', () => {
    const div = document.createElement('div');
    div.innerHTML = sanitizeHtml(
      '<div style="position:fixed; inset:0; z-index:99; color:red; text-align:center">x</div>',
    );
    const style = (div.firstElementChild as HTMLElement).style;
    expect([style.position, style.zIndex, style.inset, style.top]).toEqual(['', '', '', '']);
    expect([style.color, style.textAlign]).toEqual(['red', 'center']);
  });
});

describe('hasCardContent', () => {
  it.each([
    ['', false],
    ['<div><br></div>', false],
    ['&nbsp; <p> </p>', false],
    ['<b>a</b>', true],
    ['<img src="/a.png">', true],
  ])('%s → %s', (html, expected) => expect(hasCardContent(html)).toBe(expected));
});

describe('cards saved with the look of another document', () => {
  const style = (css: string) => {
    const holder = document.createElement('div');
    holder.innerHTML = sanitizeHtml(`<span style="${css}">x</span>`);
    return holder.querySelector('span')!.style;
  };

  it('follows the theme instead of its black on white', () => {
    const plain = style('color:#111;background-color:#fff;font-family:Calibri;font-size:11pt');
    expect(plain.cssText).toBe('');
    expect(style('color:black').color).toBe('');
  });

  it('keeps what was chosen on purpose', () => {
    expect(style('color:rgb(200, 30, 30)').color).toBe('rgb(200, 30, 30)');
    expect(style('font-size:0.85em').fontSize).toBe('0.85em');
    expect(style('border-left:4px solid rgb(9, 99, 200)').borderLeftWidth).toBe('4px');
  });

  it('writes on a highlight with a colour that can be read', () => {
    expect(style('background-color:rgb(255, 255, 0);color:#000').color).toBe('black');
    expect(style('background-color:rgb(20, 40, 160)').color).toBe('white');
  });
});
