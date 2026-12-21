import { useEffect } from 'react';
import api from '../api/client';
import { checkForUpdate } from '../lib/appUpdate';

let firstVersion: string | null = null;

/** Al volver a la app, mira si el servidor ha cambiado de versión desde que se abrió. */
export function useVersionCheck(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const { data } = await api.get<{ version: string }>('/version');
        firstVersion ??= data.version;
        if (data.version !== firstVersion) await checkForUpdate();
      } catch {
        // Sin red o sin respuesta: se mirará la próxima vez.
      }
    };
    void check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [active]);
}
