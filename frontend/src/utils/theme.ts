import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';

const KEY = 'loopdeck_theme';
const EVENT = 'loopdeck:theme';

/** Sin elección guardada: papel claro, también en la demo. */
export function getTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  document.body.classList.remove('dark-mode', 'light-mode');
  document.body.classList.add(theme === 'light' ? 'light-mode' : 'dark-mode');
  // El fondo inicial de index.html sigue al tema elegido.
  document.documentElement.classList.toggle('boot-light', theme === 'light');
  window.dispatchEvent(new Event(EVENT));
}

/** Color de la barra del sistema (Android, app instalada) igual al fondo del tema elegido. */
export function syncThemeColor(theme: Theme) {
  const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  const [first, ...rest] = metas;
  if (!first) return;
  rest.forEach((m) => m.remove());
  first.removeAttribute('media');
  first.content = theme === 'light' ? '#f4f3f0' : '#0e1014';
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

/** El tema activo; se actualiza lo cambie quien lo cambie (cabecera o Configuración). */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme);
}
