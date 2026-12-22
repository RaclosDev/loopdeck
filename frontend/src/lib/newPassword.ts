/** Lo mismo que pide el servidor para una contraseña nueva. */
export const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_BYTES = 72;

/** Por qué no vale una contraseña nueva, o `null` si vale. */
export function newPasswordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  // El cifrado del servidor solo mira los primeros 72 bytes, y una tilde o un emoji ocupan varios.
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES)
    return 'La contraseña es demasiado larga. Usa una más corta (como mucho, 72 letras sin tildes).';
  return null;
}
