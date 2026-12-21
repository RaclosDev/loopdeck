const AUTO_RELOAD_KEY = 'loopdeck:chunk-reload';
const AUTO_RELOAD_EVERY_MS = 5 * 60_000;

/** Un trozo de la app que no se ha podido descargar: hay versión nueva en el servidor o no hay red. */
export function isChunkError(error: unknown): boolean {
  const { name, message } = (error ?? {}) as { name?: string; message?: string };
  return (
    name === 'ChunkLoadError' ||
    /dynamically imported module|importing a module script failed|unable to preload css/i.test(
      message ?? '',
    )
  );
}

/** Si toca recargar sola la página: una vez cada varios minutos, para no entrar en un bucle. */
export function takeAutoReload(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY)) || 0;
    if (now - last < AUTO_RELOAD_EVERY_MS) return false;
    sessionStorage.setItem(AUTO_RELOAD_KEY, String(now));
    return true;
  } catch {
    // Sin dónde apuntarlo no se puede garantizar que no se repita: que decida el usuario.
    return false;
  }
}
