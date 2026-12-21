import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Link, Route, Routes } from 'react-router-dom';
import { useEffect } from 'react';
import { expect, it } from 'vitest';
import ScreenChange from './ScreenChange';

it('changes the title, moves the focus to the content and announces the screen', async () => {
  render(
    <MemoryRouter initialEntries={['/']}>
      <ScreenChange home="Mis mazos" />
      <Link to="/hub/a1/quiz">Test</Link>
      <main>
        <Routes>
          <Route path="*" element={<p>Contenido</p>} />
        </Routes>
      </main>
    </MemoryRouter>,
  );
  expect(document.title).toBe('Mis mazos · LoopDeck');
  // Al abrir la página no se toca el foco: de eso se encarga el navegador.
  expect(document.body).toHaveFocus();
  fireEvent.click(screen.getByText('Test'));
  await waitFor(() => expect(document.title).toBe('Test de opciones · LoopDeck'));
  expect(screen.getByRole('main')).toHaveFocus();
  expect(document.querySelector('[aria-live]')).toHaveTextContent('Test de opciones');
});

it('keeps the title a page sets for itself, and does not name an unknown address as the home', () => {
  const Own = () => {
    useEffect(() => {
      document.title = 'Página no encontrada · LoopDeck';
    }, []);
    return null;
  };
  const at = (path: string, page: React.ReactNode) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <ScreenChange home="Mis mazos" />
        {page}
      </MemoryRouter>,
    );
  const { unmount } = at('/no-existe', null);
  expect(document.title).toMatch(/^LoopDeck · /);
  unmount();
  at('/privacidad', <Own />);
  expect(document.title).toBe('Página no encontrada · LoopDeck');
});
