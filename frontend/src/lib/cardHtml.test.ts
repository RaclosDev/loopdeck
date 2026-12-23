import { describe, expect, it } from 'vitest';
import { cardExcerpt, cardHtml } from './cardHtml';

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
