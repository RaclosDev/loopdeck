import { afterEach, expect, it, vi } from 'vitest';
import { preloadNoteImages } from './preloadImages';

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
