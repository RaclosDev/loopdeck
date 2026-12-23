import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { findImages } from '../utils/imageSearch';
import ImageSearchModal from './ImageSearchModal';

vi.mock('../utils/imageSearch', () => ({ findImages: vi.fn(async () => []) }));

it('keeps what was searched when the page behind is painted again', async () => {
  const modal = () => (
    <ImageSearchModal isOpen initialQuery="célula" onClose={() => undefined} onSelect={vi.fn()} />
  );
  const { rerender } = render(modal());
  const box = screen.getByRole('textbox', { name: 'Buscar imágenes' });
  await waitFor(() => expect(findImages).toHaveBeenCalledTimes(1));
  fireEvent.change(box, { target: { value: 'mitocondria' } });
  rerender(modal());
  expect(box).toHaveValue('mitocondria');
  expect(findImages).toHaveBeenCalledTimes(1);
});
