import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { sendPendingReviews } from '../services/reviewSync';
import { invalidateStudyData } from '../lib/queryInvalidation';
import { OUTBOX_EVENT, retryDelay } from '../lib/reviewOutbox';

/**
 * Envía los repasos que quedaron guardados (recarga, pestaña cerrada o sin conexión) al arrancar,
 * cuando se deja una sesión con repasos sin enviar y cada vez que vuelve la red; mientras queden,
 * reintenta con espera creciente. Solo envía los de la cuenta con sesión abierta. Un repaso que el
 * servidor rechaza (409 u otro 4xx permanente) se descarta, igual que en la pantalla de estudio.
 */
export function useReviewOutbox(account: string | undefined) {
  const client = useQueryClient();
  useEffect(() => {
    if (!account) return;
    let stopped = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      clearTimeout(timer);
      const result = await sendPendingReviews(account);
      if (stopped) return;
      if (result.sent || result.conflicts || result.rejected) void invalidateStudyData(client);
      const dropped = result.conflicts + result.rejected;
      if (dropped)
        toast(
          dropped === 1
            ? 'Se ha omitido un repaso guardado que el servidor ya no necesitaba.'
            : `Se han omitido ${dropped} repasos guardados que el servidor ya no necesitaba.`,
        );
      clearTimeout(timer);
      if (result.failed) timer = setTimeout(() => void run(), retryDelay(failures++));
      else failures = 0;
    };
    const runNow = () => {
      failures = 0;
      void run();
    };
    runNow();
    window.addEventListener('online', runNow);
    window.addEventListener(OUTBOX_EVENT, runNow);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('online', runNow);
      window.removeEventListener(OUTBOX_EVENT, runNow);
    };
  }, [account, client]);
}
