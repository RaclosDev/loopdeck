import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import bootTheme from '../../public/boot-theme.js?raw';
import { followSystemTheme, getTheme, getThemeChoice, setTheme } from './theme';

let dark: boolean;
let changed: () => void;
const system = (isDark: boolean) => {
  dark = isDark;
  changed?.();
};
beforeEach(() => {
  localStorage.clear();
  dark = false;
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return dark;
    },
    addEventListener: (_: string, listener: () => void) => (changed = listener),
  }));
});
afterEach(() => vi.unstubAllGlobals());

it('is light unless something else is chosen', () => {
  system(true);
  expect(getTheme()).toBe('light');
  localStorage.setItem('loopdeck_theme', 'otra cosa');
  expect(getThemeChoice()).toBe('light');
});

it('automatic follows the system, also while the app is open; a fixed one does not', () => {
  followSystemTheme();
  setTheme('auto');
  expect(document.body.classList.contains('light-mode')).toBe(true);
  system(true);
  expect(document.body.classList.contains('dark-mode')).toBe(true);
  expect(document.documentElement.classList.contains('boot-light')).toBe(false);
  setTheme('light');
  system(true);
  expect(document.body.classList.contains('light-mode')).toBe(true);
});

it.each([
  ['light', true],
  ['dark', false],
  ['auto', true],
  ['auto', false],
  [null, true],
])('the first paint and the app agree: %s, dark system %s', (choice, isDark) => {
  if (choice) localStorage.setItem('loopdeck_theme', choice);
  system(isDark);
  document.documentElement.classList.remove('boot-light');
  new Function(bootTheme)();
  expect(document.documentElement.classList.contains('boot-light')).toBe(getTheme() === 'light');
});
