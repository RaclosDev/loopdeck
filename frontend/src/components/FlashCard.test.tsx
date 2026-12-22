import { act, render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FlashCard from './FlashCard';
import useStore from '../store/useStore';

describe('FlashCard Component', () => {
  it('exposes only the visible side to assistive technology', () => {
    const { rerender } = render(
      <FlashCard
        front="<h2>Question</h2>"
        back="<h2>Answer</h2>"
        isFlipped={false}
        onFlip={() => {}}
        cardState="new"
      />,
    );
    expect(screen.getByRole('heading', { name: 'Question' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Answer' })).not.toBeInTheDocument();
    rerender(
      <FlashCard
        front="<h2>Question</h2>"
        back="<h2>Answer</h2>"
        isFlipped
        onFlip={() => {}}
        cardState="new"
      />,
    );
    expect(screen.getByRole('heading', { name: 'Answer' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Question' })).not.toBeInTheDocument();
  });
  it('renders front text when not flipped', () => {
    render(
      <FlashCard
        front="Question"
        back="Answer"
        isFlipped={false}
        onFlip={() => {}}
        cardState="new"
      />,
    );
    expect(screen.getByText('Question')).toBeInTheDocument();
    expect(screen.queryByText('Toca para voltear')).not.toBeInTheDocument();
  });

  it('calls onFlip when clicked and not flipped', () => {
    const onFlipMock = vi.fn();
    render(
      <FlashCard
        front="Question"
        back="Answer"
        isFlipped={false}
        onFlip={onFlipMock}
        cardState="new"
      />,
    );

    // Using test-id or text to click
    const frontSide = screen.getByText('Question').parentElement;
    fireEvent.click(frontSide!);

    expect(onFlipMock).toHaveBeenCalled();
  });

  it('does not call onFlip when clicked and already flipped', () => {
    const onFlipMock = vi.fn();
    render(
      <FlashCard
        front="Question"
        back="Answer"
        isFlipped={true}
        onFlip={onFlipMock}
        cardState="new"
      />,
    );

    const card = screen.getByText('Question').closest('div[style*="perspective"]');
    fireEvent.click(card!);

    expect(onFlipMock).not.toHaveBeenCalled();
  });

  it('keeps the card text outside the button so screen readers can read it', () => {
    render(
      <FlashCard
        front="<p>Capital de Francia</p>"
        back="París"
        isFlipped={false}
        onFlip={() => {}}
        cardState="new"
      />,
    );
    const button = screen.getByRole('button', { name: 'Voltear tarjeta' });
    expect(button.textContent).toBe('');
    expect(button.contains(screen.getByText('Capital de Francia'))).toBe(false);
    expect(screen.getByText('Capital de Francia').closest('[role="button"]')).toBeNull();
    expect(screen.getByText('Capital de Francia').closest('[aria-hidden="true"]')).toBeNull();
  });

  it('flips from the button, which a keyboard activates with Enter or Space', () => {
    const onFlip = vi.fn();
    render(
      <FlashCard
        front="Question"
        back="Answer"
        isFlipped={false}
        onFlip={onFlip}
        cardState="new"
      />,
    );
    const button = screen.getByRole('button', { name: 'Voltear tarjeta' });
    expect(button.tagName).toBe('BUTTON');
    fireEvent.click(button);
    expect(onFlip).toHaveBeenCalledTimes(1);
  });

  it('keeps a disabled button named after the state once flipped, without flipping again', () => {
    const onFlip = vi.fn();
    render(<FlashCard front="Question" back="Answer" isFlipped onFlip={onFlip} cardState="new" />);
    const button = screen.getByRole('button', { name: 'Tarjeta volteada' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(onFlip).not.toHaveBeenCalled();
    expect(screen.getByText('Answer').closest('[aria-hidden="true"]')).toBeNull();
  });

  it('goes back to the front where it is not a review, but not when following a link', () => {
    const onFlip = vi.fn();
    render(
      <FlashCard
        front="Question"
        back='Answer <a href="#x">source</a>'
        isFlipped
        reversible
        onFlip={onFlip}
        cardState="new"
      />,
    );
    fireEvent.click(screen.getByRole('link', { name: 'source' }));
    expect(onFlip).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(/Answer/));
    fireEvent.click(screen.getByRole('button', { name: 'Volver al frente' }));
    expect(onFlip).toHaveBeenCalledTimes(2);
  });
});

describe('changing cards', () => {
  const card = (front: string, back: string, isFlipped: boolean) => (
    <FlashCard front={front} back={back} isFlipped={isFlipped} onFlip={() => {}} cardState="new" />
  );
  const faceOf = (text: string) => screen.getByText(text).closest<HTMLElement>('.flashcard-face')!;

  it('never reuses the faces that are still turning for the next card', () => {
    const { rerender } = render(card('Uno', 'Respuesta uno', true));
    const turning = [faceOf('Uno'), faceOf('Respuesta uno')];
    rerender(card('Dos', 'Respuesta dos', false));
    // Un elemento recién creado no hace la transición: aparece ya del derecho.
    expect(turning).not.toContain(faceOf('Dos'));
    expect(turning).not.toContain(faceOf('Respuesta dos'));
    expect(faceOf('Respuesta dos').style.visibility).toBe('hidden');
  });

  it('keeps the same faces while one card turns, so the flip is animated', () => {
    const { rerender } = render(card('Uno', 'Respuesta uno', false));
    const front = faceOf('Uno');
    rerender(card('Uno', 'Respuesta uno', true));
    expect(faceOf('Uno')).toBe(front);
    expect(faceOf('Respuesta uno').style.visibility).toBe('visible');
  });

  it('follows the 3D animation setting', () => {
    const { rerender } = render(card('Uno', 'Respuesta uno', false));
    expect(faceOf('Uno')).not.toHaveClass('is-still');
    act(() => useStore.getState().updateSettings({ animationsEnabled: false }));
    rerender(card('Uno', 'Respuesta uno', true));
    expect(faceOf('Uno')).toHaveClass('is-still');
    expect(faceOf('Respuesta uno')).toHaveClass('is-still');
    act(() => useStore.getState().updateSettings({ animationsEnabled: true }));
  });

  it('takes the lost focus to the visible side so it is read, but never steals it', () => {
    const { rerender } = render(
      <>
        {card('Uno', 'Respuesta uno', false)}
        <button type="button">Fuera</button>
      </>,
    );
    rerender(
      <>
        {card('Uno', 'Respuesta uno', true)}
        <button type="button">Fuera</button>
      </>,
    );
    expect(faceOf('Respuesta uno')).toHaveFocus();
    screen.getByRole('button', { name: 'Fuera' }).focus();
    rerender(
      <>
        {card('Dos', 'Respuesta dos', false)}
        <button type="button">Fuera</button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Fuera' })).toHaveFocus();
  });
});

it('sanitizes both sides', () => {
  const hostile = '<img src="/x.png" onerror="x()"><script>x()</script>';
  const { container } = render(
    <FlashCard
      front={hostile}
      back={hostile}
      isFlipped={false}
      onFlip={() => {}}
      cardState="new"
    />,
  );
  expect(container.querySelectorAll('img')).toHaveLength(2);
  expect(container.querySelector('script, [onerror]')).toBeNull();
});
