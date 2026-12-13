/**
 * Velocidad de carga medida en el dispositivo de quien usa la app (Core Web Vitals): cuánto tarda en
 * verse lo principal (LCP), en responder a un toque (INP), cuánto se mueve la pantalla al cargar
 * (CLS), y los tiempos de primer pintado y de respuesta del servidor (FCP, TTFB).
 *
 * Cada medida va al propio servidor, que la escribe en su registro. No lleva usuario ni contenido:
 * solo la métrica, la ruta con los identificadores sustituidos por «:id», si es móvil u ordenador,
 * el tipo de conexión y si la app está instalada. No hay servicios de terceros.
 */
import type { Metric } from 'web-vitals';

const ENDPOINT = '/api/vitals';
const CONNECTIONS = new Set(['slow-2g', '2g', '3g', '4g']);

export interface VitalReport {
  name: string;
  value: number;
  rating: string;
  route: string;
  device: 'mobile' | 'desktop';
  connection: string;
  installed: boolean;
}

/**
 * La ruta sin nada que identifique a nadie: cada tramo que no sea una palabra corta en minúsculas
 * (ids de mazo, tokens) se cambia por «:id», y los parámetros no se leen.
 */
export function routePattern(pathname: string): string {
  const parts = pathname
    .split('/')
    .filter(Boolean)
    .map((part) => (/^[a-z]{2,12}$/.test(part) ? part : ':id'));
  return `/${parts.join('/')}`.slice(0, 80);
}

export function buildReport(
  metric: Pick<Metric, 'name' | 'value' | 'rating'>,
  win: Window = window,
): VitalReport {
  const effectiveType = (win.navigator as Navigator & { connection?: { effectiveType?: string } })
    .connection?.effectiveType;
  return {
    name: metric.name,
    value: Math.round(metric.value * 1000) / 1000,
    rating: metric.rating,
    route: routePattern(win.location.pathname),
    device: win.matchMedia('(max-width: 768px)').matches ? 'mobile' : 'desktop',
    connection: effectiveType && CONNECTIONS.has(effectiveType) ? effectiveType : 'unknown',
    installed: win.matchMedia('(display-mode: standalone)').matches,
  };
}

function send(report: VitalReport): void {
  const body = new Blob([JSON.stringify(report)], { type: 'application/json' });
  // sendBeacon sobrevive al cierre de la pestaña, que es cuando se conocen LCP, INP y CLS.
  if (!navigator.sendBeacon?.(ENDPOINT, body)) {
    void fetch(ENDPOINT, { method: 'POST', body, keepalive: true }).catch(() => {});
  }
}

/** Empieza a medir. La librería se carga aparte para no pesar en el arranque. */
export function reportWebVitals(): void {
  void import('web-vitals')
    .then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      const report = (metric: Metric) => send(buildReport(metric));
      onCLS(report);
      onFCP(report);
      onINP(report);
      onLCP(report);
      onTTFB(report);
    })
    .catch(() => {});
}
