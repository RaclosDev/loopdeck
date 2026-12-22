/**
 * Por qué pantallas se ha pasado, según la posición que React Router apunta en el historial. Sirve para
 * saber si «volver» es retroceder. Tras recargar se empieza de cero.
 */
const trail: string[] = [];

const position = (): number | undefined =>
  (window.history.state as { idx?: number } | null)?.idx ?? undefined;

export function noteScreen(pathname: string): void {
  const index = position();
  if (index === undefined) return;
  trail.length = Math.min(trail.length, index + 1);
  trail[index] = pathname;
}

/** Si la entrada anterior del historial es esa pantalla. */
export function cameFrom(pathname: string): boolean {
  const index = position();
  return !!index && trail[index - 1] === pathname;
}
