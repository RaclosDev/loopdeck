import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';
/** Lo elegido en Ajustes: «auto» sigue al sistema. */
export type ThemeChoice = Theme | 'auto';

const KEY = 'loopdeck_theme';
const EVENT = 'loopdeck:theme';
const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)');

/** Sin elección guardada: papel claro, también en la demo. */
export function getThemeChoice(): ThemeChoice {
  const saved = localStorage.getItem(KEY);
  return saved === 'dark' || saved === 'auto' ? saved : 'light';
}

/** El que se ve. La misma regla que public/boot-theme.js, que pinta el fondo antes que la app. */
export function getTheme(): Theme {
  const choice = getThemeChoice();
  if (choice !== 'auto') return choice;
  return systemDark()?.matches ? 'dark' : 'light';
}

export function setTheme(choice: ThemeChoice) {
  localStorage.setItem(KEY, choice);
  applyTheme();
}

function applyTheme() {
  const theme = getTheme();
  document.body.classList.remove('dark-mode', 'light-mode');
  document.body.classList.add(theme === 'light' ? 'light-mode' : 'dark-mode');
  // El fondo inicial de index.html sigue al tema elegido.
  document.documentElement.classList.toggle('boot-light', theme === 'light');
  window.dispatchEvent(new Event(EVENT));
}

/** Con el tema automático, la app cambia cuando cambia el sistema, sin recargar. */
export function followSystemTheme() {
  systemDark()?.addEventListener?.('change', () => {
    if (getThemeChoice() === 'auto') applyTheme();
  });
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

/** El tema que se ve; se actualiza lo cambie quien lo cambie (cabecera, Ajustes o el sistema). */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme);
}

/** Lo elegido, que puede ser «auto». */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, getThemeChoice);
}
