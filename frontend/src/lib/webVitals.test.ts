import { describe, expect, it } from 'vitest';
import { buildReport, routePattern } from './webVitals';

function fakeWindow(
  pathname: string,
  opts: { mobile?: boolean; installed?: boolean; net?: string },
) {
  return {
    location: { pathname },
    navigator: opts.net ? { connection: { effectiveType: opts.net } } : {},
    matchMedia: (query: string) => ({
      matches: query.includes('max-width') ? !!opts.mobile : !!opts.installed,
    }),
  } as unknown as Window;
}

describe('routePattern', () => {
  it('conserva las rutas de la app y cambia los identificadores por :id', () => {
    expect(routePattern('/')).toBe('/');
    expect(routePattern('/stats')).toBe('/stats');
    expect(routePattern('/hub/9f1c2d3e-aaaa-bbbb-cccc-000000000000/quiz')).toBe('/hub/:id/quiz');
    expect(routePattern('/demo/study/d-1')).toBe('/demo/study/:id');
  });

  it('no deja pasar nada que el servidor rechazaría', () => {
    for (const path of ['/Reset/ABC', '/x/y?z', '/a/ñ', `/${'a'.repeat(300)}`]) {
      expect(routePattern(path)).toMatch(/^\/[a-z/:]{0,80}$/);
    }
  });
});

describe('buildReport', () => {
  it('resume la medida sin usuario ni parámetros de la dirección', () => {
    const report = buildReport(
      { name: 'LCP', value: 1834.56789, rating: 'good' },
      fakeWindow('/hub/abc123', { mobile: true, installed: true, net: '4g' }),
    );
    expect(report).toEqual({
      name: 'LCP',
      value: 1834.568,
      rating: 'good',
      route: '/hub/:id',
      device: 'mobile',
      connection: '4g',
      installed: true,
    });
  });

  it('marca la conexión como desconocida si el navegador no la da o no es de la lista', () => {
    const metric = { name: 'CLS', value: 0.02, rating: 'good' } as const;
    expect(buildReport(metric, fakeWindow('/', {})).connection).toBe('unknown');
    expect(buildReport(metric, fakeWindow('/', { net: '5g' })).connection).toBe('unknown');
    expect(buildReport(metric, fakeWindow('/', {})).device).toBe('desktop');
  });
});
