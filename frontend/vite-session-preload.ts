import type { Plugin, Rolldown } from 'vite';

/** Lo que hace falta para ver los mazos y la portada no usa. */
const SCREENS = [/\/src\/components\/Layout\.tsx$/, /\/src\/pages\/Dashboard\.tsx$/];
const BOOT = '<script src="/boot-theme.js"';

/** Los archivos de esas pantallas y los que importan, sin los que la página ya pide de entrada. */
export function sessionChunks(bundle: Rolldown.OutputBundle): string[] {
  const chunks = Object.values(bundle).filter((item) => item.type === 'chunk');
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const reach = (from: string[]) => {
    const seen = new Set<string>();
    const add = (name: string) => {
      const chunk = byName.get(name);
      if (!chunk || seen.has(name)) return;
      seen.add(name);
      chunk.imports.forEach(add);
    };
    from.forEach(add);
    return seen;
  };
  const screens = SCREENS.map((screen) => {
    const chunk = chunks.find((c) => screen.test((c.facadeModuleId ?? '').replaceAll('\\', '/')));
    if (!chunk) throw new Error(`No se encuentra la pantalla ${screen}`);
    return chunk.fileName;
  });
  const initial = reach(chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName));
  return [...reach(screens)].filter((name) => !initial.has(name));
}

/**
 * Apunta en index.html los archivos de la app con sesión. public/boot-theme.js los pide a la vez que los demás si hay
 * sesión o es la demo; quien llega a la portada no se los descarga.
 */
export function sessionPreload(): Plugin {
  return {
    name: 'loopdeck-session-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return;
        if (!html.includes(BOOT)) throw new Error('index.html no carga boot-theme.js');
        const files = sessionChunks(bundle as Rolldown.OutputBundle).map((name) => `/${name}`);
        if (!files.some((file) => file.includes('vendor-ui')))
          throw new Error('La portada vuelve a cargar los diálogos y los menús (vendor-ui)');
        return html.replace(BOOT, `${BOOT} data-session="${files.join(' ')}"`);
      },
    },
  };
}
