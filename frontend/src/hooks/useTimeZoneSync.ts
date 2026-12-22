import { useEffect } from 'react';
import { accountApi } from '../services/api';

/**
 * Dice al servidor la zona horaria de este dispositivo cada vez que se abre la app. Siempre, y no solo si ha
 * cambiado: la cuenta puede tener la de otro dispositivo, y este no lo sabe. En segundo plano y sin avisar de los
 * fallos: se vuelve a intentar en la siguiente apertura.
 */
export function useTimeZoneSync(account: string | undefined) {
  useEffect(() => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    if (account && timeZone) accountApi.setTimeZone(timeZone).catch(() => undefined);
  }, [account]);
}
