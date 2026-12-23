import { QueryCache, QueryClient } from '@tanstack/react-query';
import { cameFromDevice } from '../api/client';
import { SAVED_AT, SAVED_KEYS } from './savedDecks';

/** Sin red no se reintenta (ya lo hace al volver); un 4xx dará lo mismo la segunda vez. */
function shouldRetry(failures: number, error: unknown): boolean {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return failures < 1 && navigator.onLine !== false && !(status && status < 500);
}

/**
 * `networkMode: 'always'`: con el modo por defecto, sin conexión las consultas se quedan en pausa sin
 * llegar a pedir nada (ni a la copia del service worker) y las escrituras esperan calladas. Con
 * `offlineFirst` pasa lo mismo desde el primer reintento. Así una consulta usa la copia guardada o
 * falla, y la pantalla puede decirlo.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      // Con el servidor parado o sin red, el service worker responde con su copia: sigue siendo antigua.
      onSuccess: (data, query) => {
        if (SAVED_KEYS.includes(String(query.queryKey[0])) && cameFromDevice(data))
          query.setState({ dataUpdatedAt: SAVED_AT });
      },
    }),
    defaultOptions: {
      queries: {
        networkMode: 'always',
        refetchOnReconnect: true,
        refetchOnWindowFocus: true,
        retry: shouldRetry,
        staleTime: 120_000,
      },
      mutations: { networkMode: 'always' },
    },
  });
}
