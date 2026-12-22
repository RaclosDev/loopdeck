import { isAxiosError } from 'axios';

/** Un fallo cuyo texto está escrito para el usuario y se puede enseñar tal cual. */
export class UserError extends Error {}

/**
 * El único sitio que convierte un error en un mensaje para el usuario. `what` dice qué no se ha podido
 * hacer («No se ha podido guardar la tarjeta.»); se le añade la causa si se conoce. El texto de Axios
 * o del navegador, que está en inglés, no se enseña nunca.
 */
export function errorMessage(error: unknown, what: string): string {
  if (error instanceof UserError) return error.message;
  if (!isAxiosError(error)) return what;
  const status = error.response?.status;
  if (!status) {
    if (navigator.onLine === false) return `${what} No tienes conexión.`;
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
      return `${what} El servidor tarda demasiado en responder.`;
    return `${what} No se ha podido conectar con el servidor.`;
  }
  if (status === 401) return 'Tu sesión ha caducado. Vuelve a entrar.';
  // El servidor explica en español lo que rechaza; un 500 no dice nada útil.
  const reason: unknown = (error.response?.data as { error?: unknown } | undefined)?.error;
  if (status !== 500 && typeof reason === 'string' && reason) return `${what} ${reason}`;
  if (status === 429) return `${what} Demasiados intentos: espera unos minutos.`;
  if (status >= 500) return `${what} Inténtalo de nuevo en un momento.`;
  return what;
}
