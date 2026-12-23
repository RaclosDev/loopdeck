import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { accountApi } from '../services/api';

/** Última zona que el servidor confirmó desde este dispositivo, con su cuenta. */
const SENT_KEY = 'loopdeck_zone_sent';
/** Lo que se deja pasar para que los mazos y sus recuentos no compitan con este aviso. */
export const UNCHANGED_ZONE_DELAY_MS = 5_000;

/**
 * Dice al servidor la zona horaria de este dispositivo cada vez que se abre la app. Siempre, y no solo si ha
 * cambiado: la cuenta puede tener la de otro dispositivo, y este no lo sabe. Si aquí es nueva sale al momento; si es
 * la de siempre, cuando la primera pantalla ya ha pedido lo suyo. Si la cuenta tenía otra, se vuelven a pedir los
 * recuentos, que dependen de ella. En segundo plano y sin avisar de los fallos: se reintenta al volver a abrir.
 */
export function useTimeZoneSync(account: string | undefined) {
  const client = useQueryClient();
  useEffect(() => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    if (!account || !timeZone) return;
    const mark = JSON.stringify([account, timeZone]);
    const send = () =>
      accountApi
        .setTimeZone(timeZone)
        .then((changed) => {
          localStorage.setItem(SENT_KEY, mark);
          if (!changed) return;
          const queryKey = ['deckStats', account];
          // Una primera petición aún en marcha contaría con la zona anterior: se empieza otra.
          if (client.getQueryData(queryKey) === undefined) void client.resetQueries({ queryKey });
          else void client.invalidateQueries({ queryKey });
        })
        .catch(() => undefined);
    if (localStorage.getItem(SENT_KEY) !== mark) {
      void send();
      return;
    }
    const timer = setTimeout(send, UNCHANGED_ZONE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [account, client]);
}
