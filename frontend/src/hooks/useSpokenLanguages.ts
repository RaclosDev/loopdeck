import { useMemo, useSyncExternalStore } from 'react';
import { onVoicesChange, spokenLanguages } from '../lib/speech';

/** Los idiomas que este dispositivo sabe leer sin enviar el texto a ninguna parte. */
export function useSpokenLanguages(): string[] {
  const languages = useSyncExternalStore(onVoicesChange, spokenLanguages);
  return useMemo(() => (languages ? languages.split(',') : []), [languages]);
}
