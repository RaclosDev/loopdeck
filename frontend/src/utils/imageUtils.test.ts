import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { compressImageFromPaste, handleCardPaste } from './imageUtils';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }));

const insert = vi.fn();
beforeEach(() => {
  insert.mockReset();
  document.execCommand = insert;
});

const paste = (text: string, html = '') => {
  const getAsFile = vi.fn().mockReturnValue(null);
  const preventDefault = vi.fn();
  const data = { 'text/plain': text, 'text/html': html };
  void handleCardPaste({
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
  paste('París', '<table><tr><td>París</td></tr></table>');
  expect(insert).toHaveBeenCalledOnce();
  expect(insert.mock.calls[0][2]).toContain('<td>París</td>');
  // Una imagen copiada del navegador trae solo su etiqueta.
  expect(paste('', '<img src="https://x.test/a.png">')).toBe(true);
  expect(paste('')).toBe(true);
});

it('leaves behind the colours and the letter of the document it comes from', () => {
  paste(
    'Uno dos',
    '<style>p{color:red}</style><p class="Mso" style="font-family:Calibri;font-size:12pt;color:#000;background:#fff">Uno <span style="font-weight:700;color:rgb(20,20,20)">dos</span></p><ul><li>tres</li></ul>',
  );
  expect(insert).toHaveBeenCalledWith(
    'insertHTML',
    false,
    '<p>Uno <span style="font-weight: 700;">dos</span></p><ul><li>tres</li></ul>',
  );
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

it('says that a pasted image cannot be read, and until then nothing is saved', async () => {
  vi.stubGlobal(
    'FileReader',
    class {
      onerror?: (e: string) => void;
      readAsDataURL() {
        queueMicrotask(() => this.onerror?.('ilegible'));
      }
    },
  );
  const picking = vi.fn();
  await handleCardPaste(
    {
      preventDefault: vi.fn(),
      clipboardData: {
        getData: () => '',
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => new File([], 'a.png') }],
      },
    } as unknown as ClipboardEvent,
    undefined,
    picking,
  );
  expect(toast.error).toHaveBeenCalledWith('No se ha podido leer la imagen.');
  expect(picking.mock.calls).toEqual([[true], [false]]);
});
