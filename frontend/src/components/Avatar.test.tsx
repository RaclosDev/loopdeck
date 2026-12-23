import { fireEvent, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import Avatar from './Avatar';

const draw = (picture?: string) => {
  const view = render(<Avatar name="ana" picture={picture} />);
  return { ...view, image: () => view.container.querySelector('img') };
};

it('shows the initial until the photo arrives', () => {
  const { container, image } = draw('https://fotos.example/a.jpg');
  expect(container).toHaveTextContent('A');
  fireEvent.load(image()!);
  expect(container).toHaveTextContent('');
  expect(image()).toBeInTheDocument();
});

it('keeps the initial when the photo fails and tries again with another one', () => {
  const { container, image, rerender } = draw('https://fotos.example/a.jpg');
  fireEvent.error(image()!);
  expect(container).toHaveTextContent('A');
  expect(image()).toBeNull();
  rerender(<Avatar name="ana" picture="https://fotos.example/b.jpg" />);
  expect(container).toHaveTextContent('A');
  expect(image()).toHaveAttribute('src', 'https://fotos.example/b.jpg');
});
