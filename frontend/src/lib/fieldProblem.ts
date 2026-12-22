/** Qué le falta a un campo obligatorio, con nuestras palabras y no con el globo del navegador. */
export function emailProblem(input: HTMLInputElement | null): string | null {
  if (!input || input.validity.valid) return null;
  return input.value.trim() ? 'Ese email no es válido.' : 'Escribe tu email.';
}
