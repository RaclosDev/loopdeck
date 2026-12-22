import { StrictMode, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, Link, Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, expect, it } from 'vitest';
import { useBackToClose } from './useBackToClose';
import { useReturnTo } from './useReturnTo';
import ScreenChange from '../components/ScreenChange';

function Layer({ name, onClose }: { name: string; onClose: () => void }) {
  useBackToClose(true, onClose);
  return <p>{name}</p>;
}

function Decks() {
  const [open, setOpen] = useState<'menu' | 'edit' | null>(null);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <h1>Mazos</h1>
      <button onClick={() => setOpen('menu')}>Abrir menú</button>
      {open === 'menu' && <Layer name="Menú" onClose={() => setOpen(null)} />}
      {open === 'menu' && (
        <>
          <button onClick={() => setOpen('edit')}>Editar</button>
          <Link to="/study" onClick={() => setOpen(null)}>
            Estudiar
          </Link>
          <button onClick={() => setOpen(null)}>Cerrar</button>
        </>
      )}
      {/* Como una edición con cambios: pide confirmar en vez de cerrarse. */}
      {open === 'edit' && <Layer name="Edición" onClose={() => setConfirming(true)} />}
      {confirming && <Layer name="¿Descartar?" onClose={() => setConfirming(false)} />}
    </>
  );
}

function Study() {
  const returnTo = useReturnTo();
  return (
    <>
      <h1>Repaso</h1>
      <button onClick={() => returnTo('/decks')}>Volver</button>
    </>
  );
}

function Start() {
  const navigate = useNavigate();
  return <button onClick={() => navigate('/decks')}>Inicio</button>;
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 40)));
const back = async () => {
  act(() => window.history.back());
  await settle();
};
const click = async (name: string) => {
  fireEvent.click(screen.getByText(name));
  await settle();
};

beforeEach(async () => {
  window.history.pushState(null, '', '/start');
  render(
    <StrictMode>
      <BrowserRouter>
        <ScreenChange />
        <Routes>
          <Route path="/start" element={<Start />} />
          <Route path="/decks" element={<Decks />} />
          <Route path="/study" element={<Study />} />
        </Routes>
      </BrowserRouter>
    </StrictMode>,
  );
  await click('Inicio');
});

it('back closes what is open and stays on the screen; the next one leaves it', async () => {
  await click('Abrir menú');
  await back();
  expect(screen.queryByText('Menú')).toBeNull();
  expect(screen.getByText('Mazos')).toBeInTheDocument();
  await back();
  expect(screen.getByText('Inicio')).toBeInTheDocument();
});

it('closing it by hand leaves no extra entry behind', async () => {
  await click('Abrir menú');
  await click('Cerrar');
  await click('Abrir menú');
  await click('Cerrar');
  expect(screen.getByText('Mazos')).toBeInTheDocument();
  await back();
  expect(screen.getByText('Inicio')).toBeInTheDocument();
});

it('swaps one layer for another without closing the new one', async () => {
  const entries = window.history.length;
  await click('Abrir menú');
  await click('Editar');
  expect(screen.getByText('Edición')).toBeInTheDocument();
  expect(window.history.length).toBe(entries + 1);
});

it('keeps a layer that refuses to close, and back can still close the one above', async () => {
  await click('Abrir menú');
  await click('Editar');
  await back();
  expect(screen.getByText('Edición')).toBeInTheDocument();
  expect(screen.getByText('¿Descartar?')).toBeInTheDocument();
  await back();
  expect(screen.queryByText('¿Descartar?')).toBeNull();
  expect(screen.getByText('Edición')).toBeInTheDocument();
  await back();
  expect(screen.getByText('¿Descartar?')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/decks');
});

it('navigating from inside a layer does not undo the navigation nor need two backs', async () => {
  await click('Abrir menú');
  await click('Estudiar');
  expect(screen.getByText('Repaso')).toBeInTheDocument();
  await back();
  expect(screen.getByText('Mazos')).toBeInTheDocument();
  await back();
  expect(screen.getByText('Inicio')).toBeInTheDocument();
  act(() => window.history.forward());
  await settle();
  act(() => window.history.forward());
  await waitFor(() => expect(screen.getByText('Repaso')).toBeInTheDocument());
});

it('returning from study goes back instead of leaving an entry that reopens it', async () => {
  await click('Abrir menú');
  await click('Estudiar');
  await click('Volver');
  expect(screen.getByText('Mazos')).toBeInTheDocument();
  await back();
  expect(screen.getByText('Inicio')).toBeInTheDocument();
});

it('leaves the history alone while another page is loading, and tidies it up if it stays', async () => {
  await click('Abrir menú');
  // «Cerrar sesión» cierra el menú y recarga: retroceder ahora cancelaría la recarga.
  fireEvent(window, new Event('beforeunload'));
  await click('Cerrar');
  expect(window.history.state).toMatchObject({ layer: 1 });
  fireEvent(window, new Event('pageshow'));
  await settle();
  expect(window.history.state.layer).toBeUndefined();
  expect(screen.getByText('Mazos')).toBeInTheDocument();
});
