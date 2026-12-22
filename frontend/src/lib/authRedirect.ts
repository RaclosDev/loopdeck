/** Política de privacidad: pública, con o sin sesión (la enlaza la ficha de Google Play). */
export const PRIVACY_PATH = '/privacidad';
/** Condiciones de uso: públicas, con o sin sesión (las enlaza el acceso). */
export const TERMS_PATH = '/condiciones';

export const AUTH_PATHS = {
  login: '/login',
  register: '/registro',
  forgot: '/recuperar',
  reset: '/reset-password',
} as const;

/** Pantallas que se ven sin sesión: la portada, el acceso y los textos legales. */
export const isPublicPath = (path: string) =>
  ['/', PRIVACY_PATH, TERMS_PATH, ...Object.values(AUTH_PATHS)].includes(path);

const isAuthPath = (path: string) =>
  Object.values(AUTH_PATHS).some((p) => path === p || path.startsWith(`${p}?`));

/**
 * Valida el destino de ?next= para no abrir redirecciones a otros dominios: solo rutas
 * internas absolutas ("/algo"), nunca "//host", "/\host" ni URLs con esquema.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return '/';
  }
  if ([...next].some((c) => c.charCodeAt(0) < 32) || isAuthPath(next)) return '/';
  return next;
}

/** /login con el destino actual como ?next= (sin él si es la portada). */
export function loginPathFor(path: string): string {
  const next = safeNext(path);
  return next === '/' ? AUTH_PATHS.login : `${AUTH_PATHS.login}?next=${encodeURIComponent(next)}`;
}
