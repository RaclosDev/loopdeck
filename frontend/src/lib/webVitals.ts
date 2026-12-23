/**
 * Velocidad de carga medida en el dispositivo de quien usa la app (Core Web Vitals): cuánto tarda en
 * verse lo principal (LCP), en responder a un toque (INP), cuánto se mueve la pantalla al cargar
 * (CLS), y los tiempos de primer pintado y de respuesta del servidor (FCP, TTFB).
 *
 * Las medidas de una visita van juntas al propio servidor cuando se deja la página: sueltas y al abrir competían
 * con la sesión y los mazos en un servidor con muy poca CPU. Se escriben en su registro. No lleva usuario ni contenido:
 * solo la métrica, la ruta con los identificadores sustituidos por «:id», si es móvil u ordenador,
 * el tipo de conexión y si la app está instalada. No hay servicios de terceros.
 */
import type { Metric } from 'web-vitals';

const ENDPOINT = '/api/vitals/batch';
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
  pathname = win.location.pathname,
): VitalReport {
  const effectiveType = (win.navigator as Navigator & { connection?: { effectiveType?: string } })
    .connection?.effectiveType;
  return {
    name: metric.name,
    value: Math.round(metric.value * 1000) / 1000,
    rating: metric.rating,
    route: routePattern(pathname),
    device: win.matchMedia('(max-width: 768px)').matches ? 'mobile' : 'desktop',
    connection: effectiveType && CONNECTIONS.has(effectiveType) ? effectiveType : 'unknown',
    installed: win.matchMedia('(display-mode: standalone)').matches,
  };
}

let pending: VitalReport[] = [];
/** Lo que admite el servidor en un envío. */
const MAX_BATCH = 20;

function sendPending(): void {
  if (!pending.length) return;
  const body = new Blob([JSON.stringify(pending.slice(0, MAX_BATCH))], {
    type: 'application/json',
  });
  pending = [];
  // sendBeacon sobrevive al cierre de la pestaña, que es cuando se conocen LCP, INP y CLS.
  if (!navigator.sendBeacon?.(ENDPOINT, body)) {
    void fetch(ENDPOINT, { method: 'POST', body, keepalive: true }).catch(() => {});
  }
}

/** Empieza a medir. La librería se carga aparte para no pesar en el arranque. */
export function reportWebVitals(): void {
  // Lo que se tarda en abrir es de la pantalla por la que se entró, aunque se sepa ya en otra.
  const entry = window.location.pathname;
  void import('web-vitals')
    .then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      const report = (metric: Metric) => void pending.push(buildReport(metric));
      const reportLoad = (metric: Metric) => void pending.push(buildReport(metric, window, entry));
      onCLS(report);
      onFCP(reportLoad);
      onINP(report);
      onLCP(reportLoad);
      onTTFB(reportLoad);
      // Después de los de la librería: al ocultarse la página, ella cierra antes sus medidas.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') sendPending();
      });
      // Safari no siempre avisa de que se oculta al cambiar de página.
      window.addEventListener('pagehide', sendPending);
    })
    .catch(() => {});
}
