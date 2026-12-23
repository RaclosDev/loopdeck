import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { deckVoices, saveDeckVoices } from '../lib/speech';
import type { Deck } from '../types';
import DeckMenu from './DeckMenu';

const device = vi.hoisted(() => ({ languages: '' }));
vi.mock('../lib/speech', async (original) => ({
  ...(await original<typeof import('../lib/speech')>()),
  spokenLanguages: () => device.languages,
}));
const limit = vi.hoisted(() => vi.fn());
vi.mock('../hooks/useDecks', () => ({
  useDeleteDeck: () => ({}),
  useUpdateDeck: () => ({}),
  useLimitNewCards: () => ({ mutateAsync: limit }),
}));

const open = () => {
  render(
    <MemoryRouter>
      <DeckMenu deck={{ id: 'deck', name: 'Inglés' } as Deck} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Opciones del mazo Inglés' }));
};
beforeEach(() => {
  localStorage.clear();
  // Con el desplegable nativo: el de la app se prueba en select-menu.test.tsx.
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
});

it('does not offer to listen on a device without voices', () => {
  device.languages = '';
  open();
  expect(screen.getByText('Cambiar nombre')).toBeInTheDocument();
  expect(screen.queryByText('Escuchar las tarjetas')).toBeNull();
});

it('chooses a language for each side and remembers it, also one no longer installed', async () => {
  // «not_valid» no tiene nombre: se enseña tal cual, sin romper la pantalla.
  device.languages = 'en-GB,es-ES,not_valid';
  saveDeckVoices('deck', { front: 'fr-FR', back: '' });
  open();
  fireEvent.click(screen.getByText('Escuchar las tarjetas'));
  const front = await screen.findByRole('combobox', { name: 'Frente' });
  expect(front).toHaveDisplayValue(/^Francés.*no disponible/);
  const options = within(front).getAllByRole('option');
  expect(options).toHaveLength(5);
  expect(options.at(-1)).toHaveTextContent('Not_valid');
  fireEvent.change(front, { target: { value: 'en-GB' } });
  expect(deckVoices('deck')).toEqual({ front: 'en-GB', back: '' });
});

it('limits the new cards of a day with one touch', async () => {
  device.languages = '';
  open();
  fireEvent.click(screen.getByRole('button', { name: /Nuevas por día.*Sin límite/ }));
  expect(await screen.findByRole('button', { name: 'Sin límite' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: '20' }));
  expect(limit).toHaveBeenCalledWith({ id: 'deck', limit: 20 });
  expect(screen.queryByRole('dialog')).toBeNull();
});
