import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** Lo que se sirve sin pasar por el JavaScript de la app: las tipografías y las piezas del service worker. */
const ALSO_SERVED = /^(@fontsource|country-flag-emoji-polyfill$|tailwindcss$|workbox-)/;

/** «…/node_modules/@scope/nombre/dist/x.js» → «…/node_modules/@scope/nombre». */
const packageDir = (id: string) =>
  /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id.replace(/^\0/, ''))?.[1];

interface Manifest {
  name: string;
  version: string;
  license?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}
const manifestOf = (dir: string) =>
  JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as Manifest;

/** Emite `licencias.txt` con el aviso de cada librería que acaba en lo que se descarga el navegador. */
export function licenses(root: string): Plugin {
  return {
    name: 'loopdeck-licenses',
    apply: 'build',
    generateBundle(_, bundle) {
      const dirs = new Set<string>();
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue;
        for (const id of Object.keys(file.modules)) {
          const dir = packageDir(id);
          if (dir && existsSync(path.join(dir, 'package.json'))) dirs.add(path.normalize(dir));
        }
      }
      const { dependencies, devDependencies } = manifestOf(root);
      for (const name of Object.keys({ ...dependencies, ...devDependencies }))
        if (ALSO_SERVED.test(name)) dirs.add(path.join(root, 'node_modules', name));
      const notices = [...dirs]
        .map((dir) => {
          const { name, version, license } = manifestOf(dir);
          const text = readdirSync(dir)
            .filter((file) => /^(licen[cs]e|notice)/i.test(file))
            .map((file) => readFileSync(path.join(dir, file), 'utf8').trim())
            .join('\n\n');
          return { name, notice: `${name} ${version} (${license ?? 'ver aviso'})\n\n${text}` };
        })
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ notice }) => notice);
      this.emitFile({
        type: 'asset',
        fileName: 'licencias.txt',
        source: ['LoopDeck usa estas librerías y tipografías de otros autores.', ...notices].join(
          `\n\n${'-'.repeat(80)}\n\n`,
        ),
      });
    },
  };
}
