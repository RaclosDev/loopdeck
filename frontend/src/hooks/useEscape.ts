import { useEffect, useRef } from 'react';

/** Escape sale de la pantalla, salvo si lo usa antes un diálogo o un menú, o si se está escribiendo. */
export function useEscape(onEscape: () => void) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat) return;
      if ((event.target as Element).closest?.('input, textarea, select, [contenteditable="true"]'))
        return;
      latest.current();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}
