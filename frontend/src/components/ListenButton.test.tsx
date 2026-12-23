import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { saveDeckVoices, speak, stopSpeaking } from '../lib/speech';
import ListenButton from './ListenButton';

vi.mock('../lib/speech', async (original) => ({
  ...(await original<typeof import('../lib/speech')>()),
  spokenLanguages: () => 'en-GB,es-ES',
  speak: vi.fn(),
  stopSpeaking: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  saveDeckVoices('deck', { front: 'en-GB', back: '' });
});
const button = (
  html = 'dog',
  side: 'front' | 'back' = 'front',
  deckId = 'deck',
  face = `${html}-${side}`,
) => <ListenButton deckId={deckId} html={html} side={side} face={face} />;

it('is only there when the side has a voice and something to read', () => {
  const { rerender } = render(button());
  expect(screen.getByRole('button', { name: 'Escuchar la tarjeta' })).toBeInTheDocument();
  rerender(button('perro', 'back'));
  expect(screen.queryByRole('button')).toBeNull();
  rerender(button('<img src="/x.png">'));
  expect(screen.queryByRole('button')).toBeNull();
});

it('is not there in a deck without voices', () => {
  render(button('dog', 'front', 'otro'));
  expect(screen.queryByRole('button')).toBeNull();
});

it('reads, stops when pressed again and goes silent on the next card', () => {
  const { rerender } = render(button());
  fireEvent.click(screen.getByRole('button'));
  expect(speak).toHaveBeenCalledWith('dog', 'en-GB', expect.any(Function));
  fireEvent.click(screen.getByRole('button', { name: 'Dejar de escuchar' }));
  expect(stopSpeaking).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Escuchar la tarjeta' }));
  const endOfDog = vi.mocked(speak).mock.calls[1][2];
  rerender(button('cat'));
  expect(stopSpeaking).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', { name: 'Escuchar la tarjeta' }));
  // El navegador avisa tarde de que se cortó la anterior.
  act(() => endOfDog());
  expect(screen.getByRole('button', { name: 'Dejar de escuchar' })).toBeInTheDocument();
});

it('listens to R, but not to reloading nor while writing', () => {
  render(
    <>
      {button()}
      <input aria-label="texto" />
    </>,
  );
  fireEvent.keyDown(window.document.body, { key: 'r', ctrlKey: true });
  fireEvent.keyDown(window.document.body, { key: 'r', metaKey: true });
  fireEvent.keyDown(screen.getByLabelText('texto'), { key: 'r' });
  expect(speak).not.toHaveBeenCalled();
  fireEvent.keyDown(window.document.body, { key: 'r' });
  expect(speak).toHaveBeenCalledOnce();
});

it('goes silent when the card turns, even if both sides say the same', () => {
  const { rerender } = render(button('hotel'));
  fireEvent.click(screen.getByRole('button'));
  rerender(button('hotel', 'front', 'deck', 'la otra cara'));
  expect(stopSpeaking).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Escuchar la tarjeta' })).toBeInTheDocument();
});
