import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Rolldown } from 'vite';
import bootScript from './public/boot-theme.js?raw';
import { sessionChunks } from './vite-session-preload.ts';

const chunk = (fileName: string, imports: string[] = [], source?: string, isEntry = false) => ({
  type: 'chunk',
  fileName,
  imports,
  facadeModuleId: source ?? null,
  isEntry,
});
const bundle = (...chunks: ReturnType<typeof chunk>[]) =>
  Object.fromEntries(chunks.map((c) => [c.fileName, c])) as unknown as Rolldown.OutputBundle;

it('lists what the signed-in screens need and the page does not already ask for', () => {
  const files = sessionChunks(
    bundle(
      chunk('index.js', ['react.js'], 'C:\\app\\index.html', true),
      chunk('react.js'),
      chunk('Layout.js', ['react.js', 'ui.js'], 'C:\\app\\src\\components\\Layout.tsx'),
      chunk('ui.js', ['cn.js']),
      chunk('cn.js', ['ui.js']),
      chunk('Dashboard.js', ['ui.js'], '/app/src/pages/Dashboard.tsx'),
      chunk('Study.js', ['ui.js'], '/app/src/pages/Study.tsx'),
    ),
  );
  expect(files.sort()).toEqual(['Dashboard.js', 'Layout.js', 'cn.js', 'ui.js']);
});

it('fails the build if one of those screens is gone', () => {
  expect(() => sessionChunks(bundle(chunk('index.js', [], undefined, true)))).toThrow('pantalla');
});

const preloads = () =>
  [...document.head.querySelectorAll('link[rel=modulepreload]')].map((l) => l.getAttribute('href'));
const boot = (path: string) => {
  history.replaceState(null, '', path);
  const script = document.createElement('script');
  script.dataset.session = '/assets/a.js /assets/b.js';
  vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
  new Function(bootScript)();
};
beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '';
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

it('asks for them with a session and in the demo, not for a visitor', () => {
  boot('/');
  boot('/demografia');
  expect(preloads()).toEqual([]);
  boot('/demo');
  expect(preloads()).toEqual(['/assets/a.js', '/assets/b.js']);
  document.head.innerHTML = '';
  localStorage.setItem('loopdeck_jwt_token', 'x');
  boot('/');
  expect(preloads()).toHaveLength(2);
});
