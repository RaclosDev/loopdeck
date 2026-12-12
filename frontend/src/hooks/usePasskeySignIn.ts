import { useCallback, useEffect, useRef, useState } from 'react';
import { passkeysApi, type PasskeyCeremony } from '../services/api';
import { CEREMONY_FRESH_MS, shouldOpenPasskeyAutomatically } from '../lib/passkeyDevice';
import { signInWithPasskey } from '../lib/passkeySignIn';
import { conditionalPasskeysAvailable, passkeysNeedTap, passkeysSupported } from '../lib/webauthn';

/** Lo que se hace con el token al entrar con llave (abrir la sesión). */
type OnToken = (token: string) => void;

/**
 * La llave se abre sola al mostrar el acceso: el dispositivo ya entró con una y el navegador lo
 * permite sin un toque (Safari no: allí se ofrece en el teclado y con el botón).
 */
function opensAutomatically(): boolean {
  return passkeysSupported() && shouldOpenPasskeyAutomatically() && !passkeysNeedTap();
}

/**
 * Si este dispositivo ya entró con una llave, la pide en cuanto aparece el acceso (huella, PIN o
 * Windows Hello) sin pulsar nada. Una vez cada vez que se muestra: si la cierran, quedan los botones.
 *
 * @param active el acceso está a la vista
 */
export function usePasskeyAutoSignIn(active: boolean, onToken: OnToken) {
  const tried = useRef(false);
  const latest = useRef(onToken);
  useEffect(() => {
    latest.current = onToken;
  });

  useEffect(() => {
    if (!active) {
      // Al volver a abrirse el acceso se puede ofrecer otra vez.
      tried.current = false;
      return;
    }
    if (tried.current || !opensAutomatically()) return;
    tried.current = true;
    let cancelled = false;
    void signInWithPasskey({ automatic: true }).then((token) => {
      if (token && !cancelled) latest.current(token);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);
}

/**
 * Ofrece las llaves en el autocompletado del campo de email (mediación condicional) donde no se
 * abren solas: por ejemplo, una llave sincronizada desde otro dispositivo. Devuelve cómo cancelarla
 * antes de enviar el formulario (el navegador solo admite una petición a la vez).
 *
 * @param active el formulario está a la vista
 */
export function useConditionalPasskey(active: boolean, onToken: OnToken): () => void {
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(onToken);
  useEffect(() => {
    latest.current = onToken;
  });

  useEffect(() => {
    if (!active || opensAutomatically()) return;
    const current = new AbortController();
    controller.current = current;
    void conditionalPasskeysAvailable().then(async (available) => {
      if (!available || current.signal.aborted) return;
      const token = await signInWithPasskey({ conditional: true, signal: current.signal });
      if (token) latest.current(token);
    });
    return () => current.abort();
  }, [active]);

  return useCallback(() => controller.current?.abort(), []);
}

/**
 * Tiene un reto del servidor listo mientras `active`, para pedir la llave sin esperar a la red:
 * Safari solo abre Face ID si se pide en el mismo toque. `take` lo gasta (uno por intento) y pide otro.
 */
function usePrefetchedCeremony(active: boolean) {
  const ready = useRef<{ ceremony: PasskeyCeremony; at: number } | null>(null);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });

  const prefetch = useCallback(() => {
    void Promise.resolve()
      .then(() => passkeysApi.startLogin())
      .then((ceremony) => {
        ready.current = ceremony?.requestId ? { ceremony, at: Date.now() } : null;
      })
      .catch(() => {
        ready.current = null;
      });
  }, []);

  useEffect(() => {
    if (!active) return;
    prefetch();
    const timer = setInterval(prefetch, CEREMONY_FRESH_MS);
    return () => clearInterval(timer);
  }, [active, prefetch]);

  return useCallback((): PasskeyCeremony | undefined => {
    const fresh =
      ready.current && Date.now() - ready.current.at < CEREMONY_FRESH_MS
        ? ready.current.ceremony
        : undefined;
    ready.current = null;
    if (activeRef.current) prefetch();
    return fresh;
  }, [prefetch]);
}

/**
 * El botón de la llave: pide el reto en cuanto se ve, para que al tocarlo Face ID o la huella se
 * abran en ese mismo toque. Mientras espera, tocarlo otra vez la cancela. `signIn` devuelve el
 * token, `null` si se cancela, y lanza los demás errores.
 *
 * @param active el botón está a la vista
 */
export function usePasskeyButton(active: boolean) {
  const takeCeremony = usePrefetchedCeremony(active);
  const running = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);

  const signIn = async (): Promise<string | null> => {
    if (running.current) {
      running.current.abort(new DOMException('Cancelada', 'AbortError'));
      return null;
    }
    const ceremony = takeCeremony();
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    try {
      return await signInWithPasskey({ ceremony, signal: controller.signal });
    } finally {
      running.current = null;
      setBusy(false);
    }
  };

  return { busy, signIn };
}
