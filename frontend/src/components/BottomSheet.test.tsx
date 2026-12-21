import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import BottomSheet from './BottomSheet';

function open() {
  const onClose = vi.fn();
  render(
    <BottomSheet isOpen onClose={onClose} title="Opciones">
      <button className="bottom-sheet-item">Primera</button>
      <button className="bottom-sheet-item">Segunda</button>
    </BottomSheet>,
  );
  const sheet = document.querySelector<HTMLElement>('.bottom-sheet-content')!;
  const drag = (from: number, to: number) => {
    const at = (clientY: number) => {
      const touch = { clientX: 0, clientY };
      return { touches: [touch], changedTouches: [touch] };
    };
    fireEvent.touchStart(sheet, at(from));
    fireEvent.touchMove(sheet, at(to));
    fireEvent.touchEnd(sheet, { touches: [], changedTouches: at(to).changedTouches });
  };
  return { onClose, sheet, drag };
}

describe('BottomSheet', () => {
  it('closes when it is dragged down from the top', () => {
    const { onClose, drag } = open();
    drag(100, 150);
    expect(onClose).not.toHaveBeenCalled();
    drag(100, 220);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open while its content is being scrolled back up', () => {
    const { onClose, sheet, drag } = open();
    sheet.scrollTop = 200;
    drag(100, 400);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes once with Escape', () => {
    const { onClose, sheet } = open();
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('starts on the first option and moves with the arrows', () => {
    open();
    const first = screen.getByRole('button', { name: 'Primera' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: 'Segunda' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(first).toHaveFocus();
  });

  it('closes with the back gesture', async () => {
    const { onClose } = open();
    await waitFor(() => expect(window.history.state).toMatchObject({ layer: 1 }));
    window.history.back();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
