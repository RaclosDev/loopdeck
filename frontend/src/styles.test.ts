import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

it('no rule makes the browser restyle the whole page on every key', () => {
  // «:has(…) > *» invalida todos los elementos cada vez que cambia algo dentro, también al escribir.
  const slow = readdirSync('src')
    .filter((file) => file.endsWith('.css'))
    .flatMap(
      (file) => readFileSync(`src/${file}`, 'utf8').match(/:has\([^{}]*\)\s*[>~+]?\s*\*/g) ?? [],
    );
  expect(slow).toEqual([]);
});
