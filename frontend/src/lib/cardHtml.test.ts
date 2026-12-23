import { describe, expect, it } from 'vitest';
import { cardExcerpt, cardHtml, editableHtml } from './cardHtml';

const dom = (source: string) => new DOMParser().parseFromString(cardHtml(source), 'text/html').body;

describe('what the editor saves', () => {
  it('keeps the signs of inline code', () => {
    expect(dom('Doble: `x =&gt; x * 2 &amp;&amp; y`').querySelector('code')!.textContent).toBe(
      'x => x * 2 && y',
    );
  });

  it('shows a code block with its lines and its indentation', () => {
    const code = dom(
      '```<div>def f(x):</div><div>&nbsp; &nbsp; return x &lt; 2</div><div>```</div>',
    ).querySelector('pre code')!;
    expect(code.textContent!.trimEnd()).toBe('def f(x):\n    return x < 2');
  });

  it.each([
    ['ul', '- uno<div>- dos</div><div>-&nbsp;tres</div>'],
    ['ol', '1. uno<div>2. dos</div><div>3. tres</div>'],
    ['ul', '- uno<br>- dos<br>- tres'],
    ['ul', '<div>- uno</div><div>- dos</div><div>- tres</div>'],
  ])('makes a %s of «%s»', (list, source) => {
    const items = [...dom(source).querySelectorAll(`${list} > li`)];
    expect(items.map((item) => item.textContent!.trim())).toEqual(['uno', 'dos', 'tres']);
  });

  it('keeps the line breaks, the empty lines and the formatting', () => {
    const body = dom('Uno<div><b>Dos</b></div><div><br></div><div>Tres</div>');
    expect(body.querySelectorAll('p')).toHaveLength(2);
    expect(body.querySelectorAll('br')).toHaveLength(1);
    expect(body.querySelector('b')!.textContent).toBe('Dos');
  });

  it('keeps the automatic heading and the image next to what is written', () => {
    const heading = '<div style="text-align: center" data-auto="true"><strong>GATO</strong></div>';
    const body = dom(`${heading}<div>- uno</div><div>- dos</div><div><img src="/x.png"></div>`);
    expect(body.querySelector('div[style] strong')!.textContent).toBe('GATO');
    expect(body.querySelectorAll('li')).toHaveLength(2);
    expect(body.querySelector('img')).not.toBeNull();
  });

  it('does not turn written signs into tags', () => {
    const body = dom('&lt;img src=x onerror=alert(1)&gt;<div>`&lt;b&gt;`</div>');
    expect(body.querySelector('img, b')).toBeNull();
    expect(body.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(body.querySelector('code')!.textContent).toBe('<b>');
    const nested = dom('`&lt;scr<b>&lt;script&gt;</b>ipt&gt;x&lt;/script&gt;`<div>fin</div>');
    expect(nested.querySelector('script')).toBeNull();
    expect(nested.querySelector('code')!.textContent).toBe('<scr<script>ipt>x</script>');
  });
});

describe('what comes from elsewhere', () => {
  it('leaves markdown and laid out HTML as they were', () => {
    expect(dom('| a |\n| - |\n| b<br>c |').querySelector('td')!.innerHTML).toBe('b<br>c');
    expect(dom('**uno**\n\n- dos').querySelector('li')!.textContent).toBe('dos');
    const laidOut = '<div style="text-align:left"><p>A &amp; B</p><ul><li>uno</li></ul></div>';
    expect(cardHtml(laidOut).trim()).toBe(laidOut);
  });
});

it('keeps a block of code with blank lines and comments when everything is already HTML', () => {
  const code = 'def f():\n    # prueba\n\n    return 1\n\n# fin';
  const body = dom(`<p>Así:</p>\n<pre><code class="language-python">${code}\n</code></pre>`);
  expect(body.querySelector('h1')).toBeNull();
  expect(body.querySelector('pre code')!.textContent!.trimEnd()).toBe(code);
  // Con texto suelto alrededor sigue siendo markdown.
  expect(dom('<p>uno</p>\n\n**dos**').querySelector('strong')!.textContent).toBe('dos');
});

describe('what is text and not a mark', () => {
  it.each([
    ['1999. Año de la crisis', '1999. Año de la crisis'],
    ['5*3*2 = 30', '5*3*2 = 30'],
    ['5**2**3', '5**2**3'],
    ['- 5 grados', '- 5 grados'],
    ['Mínima:<div>-&nbsp;5 grados</div>', 'Mínima:- 5 grados'],
    ['__init__ y __main__', '__init__ y __main__'],
    ['~10~', '~10~'],
  ])('«%s» is read as it was written', (source, text) => {
    expect(dom(source).textContent!.trim()).toBe(text);
    expect(dom(source).querySelector('li, em, strong')).toBeNull();
  });

  it('keeps lists, emphasis and struck text', () => {
    expect(dom('3. tres\n4. cuatro').querySelector('ol')!.getAttribute('start')).toBe('3');
    expect(dom('- 5\n- 6').querySelectorAll('li')).toHaveLength(2);
    expect(dom('des**ha**cer *ya* **eso**').querySelectorAll('strong, em')).toHaveLength(3);
    expect(dom('__Importante__ 5**x**').querySelectorAll('strong')).toHaveLength(2);
    expect(dom('- Compra:\n  - 5 huevos\n- Cena').querySelectorAll('li li')).toHaveLength(1);
    expect(dom('- 2 pasos:\n  1. leer\n  2. repetir').querySelectorAll('li')).toHaveLength(3);
    expect(dom('2. dos\n   detalle\n3. tres').querySelectorAll('li')).toHaveLength(2);
    expect(dom('- 5 huevos\n  frescos\n- 3 tomates').querySelectorAll('li')).toHaveLength(2);
    expect(dom('~~no~~').querySelector('del')!.textContent).toBe('no');
    expect(dom('- uno<div>&nbsp; - dos</div>').querySelector('li li')!.textContent).toBe('dos');
  });
});

describe('the text given to the editor', () => {
  const code = '```java\nList<String> x = new ArrayList<>();\n  if (a < b)\n\n  y();\n```';
  it.each([
    `Así:\n\n${code}\n\n- uno\n  - dos`,
    'Usa `List<String>`',
    '| a | b |\n| - | - |\n| x<br>y | z |',
    '    List<String> z\n\nfin',
    '# Título\n\n> cita\n\n1. a\n2. b',
    '<p>uno</p>\n\n**dos**',
    'for (i=0; i<n; i++) suma += i',
    'Si a<b, entonces **gana** b',
    '¿Qué hace `<div>` en HTML?',
    'Diferencia entre `<br>` y `<p>`',
    '> cita',
  ])('shows the same card once saved: %j', (source) => {
    const holder = document.createElement('div');
    holder.innerHTML = editableHtml(source);
    const shape = (html: string) => {
      const { body } = new DOMParser().parseFromString(html, 'text/html');
      return [
        body.textContent!.replace(/\s+/g, ' ').trim(),
        body.querySelectorAll('li, blockquote, code, td, h1, blockquote, strong').length,
      ];
    };
    expect(shape(cardHtml(holder.innerHTML))).toEqual(shape(cardHtml(source)));
  });

  it('does not lose what looks like a tag', () => {
    const text = (html: string) =>
      new DOMParser().parseFromString(html, 'text/html').body.textContent;
    expect(text(editableHtml('for (i=0; i<n; i++)'))).toBe('for (i=0; i<n; i++)');
    expect(dom('¿Qué hace `<div>` en HTML?').textContent!.trim()).toBe('¿Qué hace <div> en HTML?');
  });

  it('is what it was when the editor wrote it', () => {
    const own = 'Uno<div>`a &lt; b`</div>';
    expect(editableHtml(own)).toBe(own);
  });
});

describe('the excerpt of a list', () => {
  it('has no marks and does not glue cells or paragraphs together', () => {
    expect(cardExcerpt('**uno** `dos`\n\n- tres\n- cuatro')).toBe('uno dos tres cuatro');
    expect(cardExcerpt('uno<table><tr><td>dos</td></tr></table>')).toBe('uno dos');
    expect(cardExcerpt('| a | b |\n| - | - |\n| c | d |')).toBe('a b c d');
  });

  it('keeps the images and the written signs', () => {
    expect(cardExcerpt('<p>x &lt; 2</p><img src="/x.png" onerror="x()">')).toBe(
      'x &lt; 2 <img src="/x.png">',
    );
  });
});
