import type { Plugin } from 'vite';

/** Las dos tipografías de lo primero que se ve, solo con las letras latinas. */
const FIRST_FONTS = [
  /(^|\/)anton-latin-400-normal-[\w-]+\.woff2$/,
  /(^|\/)inter-latin-wght-normal-[\w-]+\.woff2$/,
];

/**
 * Pide las tipografías a la vez que el CSS, y no cuando el JavaScript ya ha pintado y el navegador descubre que le
 * hacen falta: el texto no cambia de letra a la vista. La compilación falla si no las encuentra con ese nombre.
 */
export function fontPreload(): Plugin {
  return {
    name: 'loopdeck-font-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_, { bundle }) {
        if (!bundle) return;
        return FIRST_FONTS.map((name) => {
          const file = Object.keys(bundle).find((candidate) => name.test(candidate));
          if (!file) throw new Error(`No se encuentra la tipografía ${name}`);
          return {
            tag: 'link',
            attrs: {
              rel: 'preload',
              as: 'font',
              type: 'font/woff2',
              href: `/${file}`,
              crossorigin: '',
            },
            injectTo: 'head',
          };
        });
      },
    },
  };
}
