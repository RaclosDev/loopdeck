import { useEffect } from 'react';
import { accountApi } from '../services/api';

const SENT_KEY = 'loopdeck_time_zone:';

/**
 * Dice al servidor la zona horaria de este dispositivo si no es la última que se envió para la cuenta.
 * En segundo plano y sin avisar de los fallos: se vuelve a intentar al abrir la app.
 */
export function useTimeZoneSync(account: string | undefined) {
  useEffect(() => {
    if (!account) return;
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    const key = SENT_KEY + account;
    if (!timeZone || localStorage.getItem(key) === timeZone) return;
    accountApi.setTimeZone(timeZone).then(
      () => localStorage.setItem(key, timeZone),
      () => undefined,
    );
  }, [account]);
}
