import '@testing-library/jest-dom';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Solo cuenta si algo tarda: en la CI, con pocos procesadores, un segundo no siempre basta.
configure({ asyncUtilTimeout: 5_000 });

// jsdom no trae la API Popover: se simula un navegador moderno. Las pruebas del respaldo sin
// Popover la quitan a propósito.
for (const method of ['showPopover', 'hidePopover'] as const)
  if (!HTMLElement.prototype[method]) HTMLElement.prototype[method] = () => undefined;

afterEach(() => {
  cleanup();
});
