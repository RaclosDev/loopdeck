import { isAxiosError } from 'axios';

export interface Attempt {
  content: string;
  key: string;
}

/**
 * Clave de idempotencia de un «crear». Si la respuesta se pierde y el usuario repite lo mismo, va con
 * la misma clave y el servidor devuelve lo que ya guardó. Con otro contenido, o después de un guardado
 * confirmado (`done`), la clave es nueva: crear dos iguales a propósito sigue siendo posible.
 */
export function createRequestKey(previous: Attempt | null = null) {
  let attempt = previous;
  return {
    for(content: string): string {
      if (attempt?.content !== content) attempt = { content, key: crypto.randomUUID() };
      return attempt.key;
    },
    done() {
      attempt = null;
    },
    /** Si el servidor rechaza la clave (lo creado con ella ya no existe), el siguiente intento lleva otra. */
    failed(error: unknown) {
      if (isAxiosError(error) && error.response?.status === 409) attempt = null;
    },
    pending: () => attempt,
  };
}
