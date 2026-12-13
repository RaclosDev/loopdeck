import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepFixedLayoutOnResume } from './iosResumeLayout';

const IPHONE = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15',
  platform: 'iPhone',
  maxTouchPoints: 5,
};
const ANDROID = {
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0',
  platform: 'Linux armv8l',
  maxTouchPoints: 5,
};

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('keepFixedLayoutOnResume', () => {
  let stop = () => {};

  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    setVisibility('visible');
  });

  function mockFrames() {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 0;
    });
    return vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  }

  it('al volver a la app mueve la página un píxel y la devuelve a su sitio', () => {
    const scrollTo = mockFrames();
    stop = keepFixedLayoutOnResume(window, IPHONE);
    scrollTo.mockClear();

    setVisibility('visible');

    expect(scrollTo.mock.calls).toEqual([
      [window.scrollX, window.scrollY + 1],
      [window.scrollX, window.scrollY],
    ]);
  });

  it('al salir suelta el campo activo para que no quede el teclado a medias', () => {
    mockFrames();
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    stop = keepFixedLayoutOnResume(window, IPHONE);

    setVisibility('hidden');

    expect(document.activeElement).not.toBe(input);
  });

  it('fuera de iOS no hace nada', () => {
    const scrollTo = mockFrames();
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    stop = keepFixedLayoutOnResume(window, ANDROID);

    setVisibility('hidden');
    setVisibility('visible');

    expect(document.activeElement).toBe(input);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('deja de escuchar al desmontar', () => {
    const scrollTo = mockFrames();
    keepFixedLayoutOnResume(window, IPHONE)();

    setVisibility('visible');

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
