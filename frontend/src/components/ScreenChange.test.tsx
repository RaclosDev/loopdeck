import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Link, Route, Routes } from 'react-router-dom';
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

const titleAt = (path: string, home?: string) => {
  const { unmount } = render(
    <MemoryRouter initialEntries={[path]}>
      <ScreenChange home={home} />
    </MemoryRouter>,
  );
  unmount();
  return document.title;
};

it.each([
  ['/study/x', 'Repaso espaciado'],
  ['/hub/x', 'Mazo'],
  ['/hub/x/guide', 'Guía de estudio'],
  ['/add', 'Añadir tarjeta'],
  ['/add/x', 'Añadir tarjeta'],
  ['/stats/', 'Estadísticas'],
  ['/login', 'Entrar'],
  ['/privacidad', 'Política de privacidad'],
  ['/no-existe', 'Página no encontrada'],
  ['/hub/x/no-existe', 'Página no encontrada'],
])('names %s', (path, title) => {
  expect(titleAt(path, 'Mis mazos')).toBe(`${title} · LoopDeck`);
});

it('gives the landing page the title of index.html', () => {
  const [, title] = /<title>([^<]*)<\/title>/.exec(readFileSync('index.html', 'utf8'))!;
  expect(titleAt('/')).toBe(title);
});
