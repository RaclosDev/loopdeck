/**
 * Si este dispositivo tiene una llave de acceso de LoopDeck. Sin dependencias: lo lee también la
 * cabecera de la portada, que no carga el código de la llave hasta que hace falta.
 */
export const DEVICE_KEY = 'loopdeck:passkey-on-device';
/** Cancelaciones seguidas de la llave abierta sola tras las que se deja de abrir sola. */
const MAX_AUTO_CANCELS = 2;

/** Un reto vale 5 minutos en el servidor: el que se pide de antemano se renueva antes. */
export const CEREMONY_FRESH_MS = 4 * 60_000;

/** En `state` del acceso: ya se pidió la llave al tocar «Iniciar sesión», no se vuelve a pedir. */
export const PASSKEY_TRIED_STATE = 'passkeyTried';

function read(): number {
  try {
    return Number(localStorage.getItem(DEVICE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function write(value: number): void {
  try {
    localStorage.setItem(DEVICE_KEY, String(value));
  } catch {
    // Sin almacenamiento (modo privado estricto): la llave sigue en su botón de siempre.
  }
}

/** Este dispositivo ya entró o añadió una llave: el botón de la llave va el primero. */
export function deviceHasPasskey(): boolean {
  return read() > 0;
}

export function markDeviceHasPasskey(): void {
  write(1);
}

/**
 * Cerraron la llave que se abrió sola: quizá prefieren otra forma de entrar, o la llave ya no
 * existe. Tras varias seguidas deja de abrirse sola hasta que vuelvan a entrar con una llave.
 */
export function notePasskeyAutoCancel(): void {
  const value = read();
  if (value > 0) write(value + 1);
}

/**
 * Este dispositivo tiene una llave de LoopDeck (se añadió o se entró con ella aquí) y no la han
 * cerrado varias veces seguidas: el acceso puede pedirla nada más abrirse.
 */
export function shouldOpenPasskeyAutomatically(): boolean {
  const value = read();
  return value > 0 && value <= MAX_AUTO_CANCELS;
}

/** El navegador admite llaves y este dispositivo ya entró con una. */
export function quickPasskeyWanted(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential === 'function' &&
    shouldOpenPasskeyAutomatically()
  );
}
