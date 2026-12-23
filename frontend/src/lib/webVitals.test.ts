import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReport, reportWebVitals, routePattern } from './webVitals';

const measure = vi.hoisted(() => ({ LCP: undefined as undefined | ((metric: object) => void) }));
vi.mock('web-vitals', () => ({
  onCLS: vi.fn(),
  onFCP: vi.fn(),
  onINP: vi.fn(),
  onTTFB: vi.fn(),
  onLCP: (report: (metric: object) => void) => (measure.LCP = report),
}));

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

describe('reportWebVitals', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the whole visit at once, and only when the page is left', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const beacon = vi.fn<(url: string, body: Blob) => boolean>(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
    reportWebVitals();
    await vi.waitFor(() => expect(measure.LCP).toBeDefined());
    for (const value of [1200, 1500]) measure.LCP!({ name: 'LCP', value, rating: 'good' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(beacon).not.toHaveBeenCalled();

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    expect(beacon).toHaveBeenCalledOnce();
    const [url, body] = beacon.mock.calls[0];
    expect(url).toBe('/api/vitals/batch');
    expect(JSON.parse(await body.text())).toMatchObject([{ value: 1200 }, { value: 1500 }]);
    visibility.mockRestore();
    vi.unstubAllGlobals();
  });
});
