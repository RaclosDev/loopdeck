import { useLayoutEffect } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnline } from '../hooks/useOnline';

/**
 * Aviso de «Sin conexión», pequeño y arriba del todo para no tapar los controles. La región existe
 * siempre: un lector de pantalla solo anuncia lo que cambia dentro de una que ya estaba.
 */
export default function OfflineNotice() {
  const online = useOnline();
  // Baja la página lo que ocupa el aviso (index.css).
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('is-offline', !online);
    return () => document.documentElement.classList.remove('is-offline');
  }, [online]);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[1001] flex justify-center"
      style={{ top: 'env(safe-area-inset-top, 0px)' }}
    >
      {!online && (
        <p className="m-0 flex items-center gap-1.5 rounded-b-md border border-t-0 border-[var(--border-medium)] bg-card px-3 py-0.5 text-xs font-semibold text-foreground">
          <WifiOff size={12} aria-hidden="true" />
          Sin conexión
        </p>
      )}
    </div>
  );
}
