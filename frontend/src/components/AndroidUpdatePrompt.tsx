import { useState } from 'react';
import { androidAppOutdated, openAndroidStoreListing } from '../services/androidApp';

const DISMISSED_KEY = 'loopdeck:android-update-dismissed';
const DAY_MS = 24 * 60 * 60 * 1000;

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return Number.isFinite(at) && Date.now() - at < DAY_MS;
  } catch {
    return false;
  }
}

/**
 * Aviso de la app de Google Play cuando hay una versión más nueva publicada. Casi todo LoopDeck es
 * la web y se actualiza sola: esto es solo para la parte nativa (acceso con Google, pantalla de
 * arranque, icono). Si se cierra, vuelve como mucho una vez al día.
 */
export default function AndroidUpdatePrompt() {
  const [hidden, setHidden] = useState(() => !androidAppOutdated() || dismissedRecently());
  if (hidden) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // Sin almacenamiento, se cierra solo esta vez.
    }
    setHidden(true);
  };

  return (
    <div
      role="region"
      aria-label="Nueva versión de LoopDeck"
      className="paper-panel fixed bottom-[calc(88px_+_env(safe-area-inset-bottom,_0px))] md:bottom-5 left-1/2 z-[1000] flex w-[90%] max-w-[360px] -translate-x-1/2 flex-col items-center gap-2 rounded-[4px] border border-[var(--border-medium)] px-5 py-4 shadow-[3px_4px_0_#0003]"
    >
      <p className="m-0 text-center font-bold">Hay una versión nueva de LoopDeck</p>
      <p className="m-0 text-center text-sm text-[var(--text-muted)]">
        Actualízala en Google Play para tener las últimas mejoras.
      </p>
      <div className="mt-1 flex gap-2.5">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            dismiss();
            openAndroidStoreListing();
          }}
        >
          Actualizar
        </button>
        <button type="button" className="btn" onClick={dismiss}>
          Ahora no
        </button>
      </div>
    </div>
  );
}
