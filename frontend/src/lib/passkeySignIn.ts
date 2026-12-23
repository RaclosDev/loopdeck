import { isAxiosError } from 'axios';
import { passkeysApi, type PasskeyCeremony } from '../services/api';
import { markDeviceHasPasskey, notePasskeyAutoCancel } from './passkeyDevice';
import { getPasskey, isPasskeyCancel } from './webauthn';

/** Lo que acepta la entrada con llave. */
export interface PasskeySignInArgs {
  /** La abre la app sola (al mostrar el acceso o al tocar «Iniciar sesión»): sin errores a la vista. */
  automatic?: boolean;
  /** Se ofrece en el autocompletado del campo de email. */
  conditional?: boolean;
  /** Para cancelarla. */
  signal?: AbortSignal;
  /**
   * Reto ya pedido: así Face ID se abre en el mismo toque (Safari no lo abre si antes hay que
   * esperar al servidor).
   */
  ceremony?: PasskeyCeremony;
}

/**
 * Entra con una llave del dispositivo y devuelve el token de la sesión, o `null` si la cancelan (no
 * es un error). Los demás errores se lanzan, salvo en la llave abierta sola o en el autocompletado.
 */
export async function signInWithPasskey({
  automatic = false,
  conditional = false,
  signal,
  ceremony,
}: PasskeySignInArgs = {}): Promise<string | null> {
  try {
    const { requestId, options } = ceremony ?? (await passkeysApi.startLogin());
    if (signal?.aborted) return null;
    const credential = await getPasskey(options, { conditional, signal });
    const token = await passkeysApi.finishLogin(requestId, credential);
    // La próxima vez la llave va la primera y se ofrece sola.
    markDeviceHasPasskey();
    return token;
  } catch (error) {
    if (isPasskeyCancel(error) || signal?.aborted) {
      if (automatic) notePasskeyAutoCancel();
      return null;
    }
    // La han borrado de la cuenta: no se pide sola para siempre.
    if (automatic && isAxiosError(error) && error.response?.status === 401) notePasskeyAutoCancel();
    if (automatic || conditional) return null;
    throw error;
  }
}
