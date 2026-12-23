import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

it('no rule makes the browser restyle the whole page on every key', () => {
  // «:has(…) > *» invalida todos los elementos cada vez que cambia algo dentro, también al escribir.
  const slow = /:has\([^{}]*\)\s*[>~+]?\s*\*/g;
  expect('.a:has(.b) > * {}'.match(slow)).toHaveLength(1);
  const sheets = readdirSync('src').filter((file) => file.endsWith('.css'));
  expect(sheets).toContain('screens.css');
  for (const file of sheets)
    expect(readFileSync(`src/${file}`, 'utf8').match(slow), file).toBeNull();
});
