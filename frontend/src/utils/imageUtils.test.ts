import { afterEach, expect, it, vi } from 'vitest';
import { compressImageFromPaste, handleImagePaste } from './imageUtils';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const paste = (text: string, html = '') => {
  const getAsFile = vi.fn().mockReturnValue(null);
  const preventDefault = vi.fn();
  const data = { 'text/plain': text, 'text/html': html };
  void handleImagePaste({
    preventDefault,
    clipboardData: {
      getData: (type: keyof typeof data) => data[type],
      items: [{ kind: 'file', type: 'image/png', getAsFile }],
    },
  } as unknown as ClipboardEvent);
  return preventDefault.mock.calls.length > 0;
};

it('pastes the text of Excel or Word, not the picture they add of it', () => {
  expect(paste('Capital\tParís')).toBe(false);
  expect(paste('', '<table><td>París</td></table>')).toBe(false);
  // Una imagen copiada del navegador trae solo su etiqueta.
  expect(paste('', '<img src="https://x.test/a.png">')).toBe(true);
  expect(paste('')).toBe(true);
});

it('paints a white background first, because JPEG has no transparency', async () => {
  const steps: string[] = [];
  const context = {
    fillStyle: '',
    fillRect: () => steps.push(`fondo ${context.fillStyle}`),
    drawImage: () => steps.push('imagen'),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg,x');
  vi.stubGlobal(
    'Image',
    class {
      width = 10;
      height = 10;
      onload = () => undefined;
      set src(_: string) {
        setTimeout(() => this.onload());
      }
    },
  );
  await compressImageFromPaste(new File(['x'], 'a.png', { type: 'image/png' }));
  expect(steps).toEqual(['fondo #ffffff', 'imagen']);
});
