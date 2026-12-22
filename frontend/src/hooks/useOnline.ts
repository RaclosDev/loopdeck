import { useSyncExternalStore } from 'react';

function subscribe(notify: () => void) {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
}

/** Si el dispositivo tiene red. Un «sí» no garantiza que el servidor responda; un «no» es seguro. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine !== false);
