import { afterEach, expect, it, vi } from 'vitest';
import { keepPhotos, preloadNoteImages } from './preloadImages';

const asked: string[] = [];
class FakeImage {
  set src(value: string) {
    asked.push(value);
  }
}
const note = (fields: Record<string, string>) => ({ fieldsJson: JSON.stringify(fields) });
const saveData = (value: boolean) =>
  Object.defineProperty(navigator, 'connection', {
    value: { saveData: value },
    configurable: true,
  });

afterEach(() => {
  asked.length = 0;
  vi.unstubAllGlobals();
  saveData(false);
});

it('asks for the photos on both sides, and only for web ones', () => {
  vi.stubGlobal('Image', FakeImage);
  preloadNoteImages(
    note({
      front: '<img src="https://fotos.example/a.jpg"> ¿Qué es?',
      back: '![b](https://fotos.example/b.jpg) <img src="data:image/png;base64,AAAA"> https://web.example',
    }),
  );
  preloadNoteImages(undefined);
  expect(asked).toEqual(['https://fotos.example/a.jpg', 'https://fotos.example/b.jpg']);
});

it('downloads nothing ahead with data saver on', () => {
  vi.stubGlobal('Image', FakeImage);
  saveData(true);
  preloadNoteImages(note({ front: '<img src="https://fotos.example/a.jpg">' }));
  expect(asked).toEqual([]);
});

it('keeps the photos of a whole batch for later, once each and only the ones it lacks', async () => {
  class LoadedImage {
    onload?: () => void;
    onerror?: () => void;
    set src(value: string) {
      asked.push(value);
      // Una que falla no detiene a las demás.
      queueMicrotask(() => (value.endsWith('rota.jpg') ? this.onerror?.() : this.onload?.()));
    }
  }
  vi.stubGlobal('Image', LoadedImage);
  vi.stubGlobal('caches', {
    match: async (url: string) => (url.endsWith('ya.jpg') ? new Response() : undefined),
  });
  const photo = (name: string) => note({ front: `<img src="https://fotos.example/${name}.jpg">` });
  const batch = ['rota', 'a', 'ya', 'a', 'b'].map(photo);
  await keepPhotos(batch);
  expect(asked).toEqual([]); // Sin service worker no hay dónde guardarlas.
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { controller: {} },
    configurable: true,
  });
  await keepPhotos(batch);
  expect(asked.map((url) => url.split('/').pop())).toEqual(['rota.jpg', 'a.jpg', 'b.jpg']);
  asked.length = 0;
  saveData(true);
  await keepPhotos(batch);
  expect(asked).toEqual([]);
  Reflect.deleteProperty(navigator, 'serviceWorker');
});
