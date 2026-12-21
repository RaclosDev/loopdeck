import { jwtDecode } from 'jwt-decode';
import { TOKEN_KEY, revokeRefreshCookie } from './session';

const LOCK_NAME = 'loopdeck-refresh';
/** Margen para no devolver como «fresco» un token que está a punto de caducar. */
const EXPIRY_LEEWAY_MS = 10_000;

const isFresh = (token: string): boolean => {
  try {
    const { exp } = jwtDecode<{ exp?: number }>(token);
    return !!exp && exp * 1000 > Date.now() + EXPIRY_LEEWAY_MS;
  } catch {
    return false;
  }
};

/** La sesión se cerró en este navegador mientras se renovaba: el token que llega ya no es de nadie. */
export class SessionClosed extends Error {}

/** Lo que espera como mucho una petición a que termine una renovación en marcha. */
const WAIT_FOR_REFRESH_MS = 4_000;
let refreshing: Promise<unknown> | null = null;

/**
 * Espera a la renovación en curso, si la hay, para no pedir nada con un token que se sabe caducado.
 * Con mala cobertura no espera indefinidamente: la petición sale y usa la copia guardada.
 */
export async function refreshSettled(): Promise<void> {
  if (!refreshing) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, WAIT_FOR_REFRESH_MS);
  });
  await Promise.race([refreshing.catch(() => undefined), limit]);
  clearTimeout(timer);
}

/**
 * Renueva la sesión una sola vez entre todas las pestañas del navegador.
 *
 * El refresh token rota en cada uso y las pestañas comparten cookie: si dos refrescan a la vez, la
 * segunda llegaría con una cookie ya gastada. Con Web Locks se hacen de una en una, y la que entra
 * después comprueba si otra ya dejó un token válido distinto del que ella tenía (`staleToken`): en
 * ese caso lo usa y no llama al servidor. Sin Web Locks (navegadores antiguos) se refresca directo y
 * el servidor tolera ese cruce durante unos segundos.
 *
 * `refresh` hace la llamada y devuelve el JWT nuevo; esta función lo guarda antes de soltar el
 * bloqueo para que la siguiente pestaña lo vea. Solo lo guarda si la sesión sigue siendo la misma: si
 * se cerró mientras tanto, guardarlo la reviviría.
 */
export async function refreshAcrossTabs(
  staleToken: string | null,
  refresh: () => Promise<string>,
): Promise<string> {
  const run = async (): Promise<string> => {
    const current = localStorage.getItem(TOKEN_KEY);
    if (current && current !== staleToken && isFresh(current)) return current;
    const token = await refresh();
    const now = localStorage.getItem(TOKEN_KEY);
    if (now === current) {
      localStorage.setItem(TOKEN_KEY, token);
      return token;
    }
    // Han entrado con otra sesión mientras tanto: vale la suya.
    if (now) return now;
    // La respuesta ha dejado una cookie nueva, posterior a la que anuló «Cerrar sesión».
    await revokeRefreshCookie();
    throw new SessionClosed('La sesión se cerró mientras se renovaba');
  };
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  const task: Promise<string> = locks?.request ? locks.request(LOCK_NAME, run) : run();
  refreshing = task;
  try {
    return await task;
  } finally {
    if (refreshing === task) refreshing = null;
  }
}
