import { useEffect, useRef } from 'react';
import { EMBED } from '../demo/mode';

/**
 * «Atrás» cierra lo que hay abierto encima de la pantalla en vez de abandonarla.
 *
 * Por cada capa abierta hay una entrada más en el historial, con la misma dirección y el estado de
 * React Router intacto (para él no se ha navegado) más la marca de a qué altura está. Las entradas no
 * se tocan al abrir y cerrar, sino un instante después y comparando cuántas hay con cuántas hacen
 * falta. Así, el doble montaje de StrictMode o cerrar un diálogo para abrir otro no mueven el historial.
 *
 * Si se navega desde dentro de la capa, su entrada queda enterrada bajo la pantalla nueva. Al llegar a
 * ella sin nada abierto se pasa de largo en el mismo sentido.
 */
interface Layer {
  close: () => void;
}
type HistoryState = { idx?: number; layer?: number } | null;

const layers: Layer[] = [];
/** Entradas añadidas por las capas justo encima de la pantalla actual. */
const added = () => (window.history.state as HistoryState)?.layer ?? 0;

let scheduled = false;
/** Lo que espera a que se quite la entrada de una capa: cuántas capas debe haber como mucho. */
let afterwards: { depth: number; action: () => void }[] = [];
/** Se ha pedido retroceder para quitar entradas sobrantes y aún no ha ocurrido. */
let removing: ReturnType<typeof setTimeout> | null = null;
/**
 * Si en este tiempo no ha ocurrido, el navegador lo ha descartado (se navegó a otro sitio). Con margen: en un
 * móvil lento puede tardar, y si llegara después se tomaría por un «atrás» y cerraría el diálogo siguiente.
 */
const REMOVE_TIMEOUT_MS = 4000;
/** Último sitio al que se llegó con atrás o adelante, si después no se ha abierto nada. */
let landed: { idx?: number; layer: number } | null = null;

/**
 * Se está cargando otra página («Cerrar sesión» cierra el menú y recarga). Mover el historial ahora
 * cancelaría esa carga, y al irse da igual que sobre una entrada.
 */
let leaving: ReturnType<typeof setTimeout> | null = null;
/** Si en este tiempo la página sigue aquí, la carga no ha llegado a ocurrir. */
const LEAVE_TIMEOUT_MS = 10_000;

function handleBeforeUnload() {
  if (leaving) clearTimeout(leaving);
  leaving = setTimeout(stay, LEAVE_TIMEOUT_MS);
}

/** La página se queda, o vuelve de la caché de atrás y adelante: el historial se pone al día. */
function stay() {
  if (leaving) clearTimeout(leaving);
  leaving = null;
  schedule();
}

function reconcile() {
  scheduled = false;
  // Sin ventana: un temporizador que salta cuando un test ya ha desmontado su página.
  if (removing || leaving || typeof window === 'undefined') return;
  const current = added();
  for (let layer = current + 1; layer <= layers.length; layer++) {
    landed = null;
    window.history.pushState({ ...(window.history.state as object | null), layer }, '');
  }
  if (current > layers.length) {
    removing = setTimeout(removed, REMOVE_TIMEOUT_MS);
    window.history.go(layers.length - current);
    return;
  }
  const ready = afterwards.filter(({ depth }) => layers.length <= depth);
  afterwards = afterwards.filter(({ depth }) => layers.length > depth);
  ready.forEach(({ action }) => action());
}

function removed() {
  if (removing) clearTimeout(removing);
  removing = null;
  schedule();
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(reconcile, 0);
}

function handlePopState() {
  const idx = (window.history.state as HistoryState)?.idx;
  const layer = added();
  const before = landed;
  landed = { idx, layer };
  if (removing) return removed();
  if (layers.length > layer) {
    // De arriba abajo. La capa puede no cerrarse (está guardando, pide confirmar): si sigue abierta,
    // la siguiente pasada le devuelve su entrada.
    layers
      .slice(layer)
      .reverse()
      .forEach((item) => item.close());
    schedule();
  } else if (layer > layers.length) {
    const forward = before !== null && before.idx === idx && before.layer < layer;
    window.history.go(forward ? 1 : -1);
  }
}

if (!EMBED) {
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('pageshow', stay);
  // Si se recargó con algo abierto, su entrada sobra.
  schedule();
}

/**
 * Hace algo cuando la capa de arriba, que se está cerrando, ya no tiene entrada en el historial. Lo que
 * cambia la dirección sin añadir entrada (los filtros de Explorar) cambiaría la de la capa y se perdería.
 */
export function afterLayerCloses(action: () => void) {
  if (layers.length === 0 && added() === 0) return action();
  afterwards.push({ depth: Math.max(0, layers.length - 1), action });
  schedule();
}

export function useBackToClose(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    // En la demo incrustada, el historial es también el de la página que la contiene.
    if (!open || EMBED) return;
    const layer: Layer = { close: () => close.current() };
    layers.push(layer);
    schedule();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      schedule();
    };
  }, [open]);
}
