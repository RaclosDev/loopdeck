import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Settings from './Settings';
import { AxiosError } from 'axios';
import { queueReview, storedReviews } from '../lib/reviewOutbox';

const logout = vi.fn();
const { deleteAccount, reviewCard, listPasskeys } = vi.hoisted(() => ({
  deleteAccount: vi.fn(),
  reviewCard: vi.fn(),
  listPasskeys: vi.fn(),
}));
vi.mock('../services/api', () => ({ accountApi: { deleteAccount }, studyApi: { reviewCard } }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'a', email: 'a@x.test', name: 'A' }, logout }),
}));
vi.mock('../components/PasskeySettings', async () => {
  const { useEffect } = await import('react');
  return {
    default: function Passkeys() {
      useEffect(() => void listPasskeys(), []);
      return null;
    },
  };
});
vi.mock('../components/AccountSecuritySettings', () => ({
  default: ({ onPasskeysRemoved }: { onPasskeysRemoved: () => void }) => (
    <button onClick={onPasskeysRemoved}>Quitar llaves</button>
  ),
}));

describe('Settings logout', () => {
  const realLocation = window.location;
  beforeEach(() => {
    logout.mockReset();
    Object.defineProperty(window, 'location', { value: { href: '/ajustes' }, writable: true });
  });
  afterEach(() => {
    Object.defineProperty(window, 'location', { value: realLocation, writable: true });
  });

  it('waits for logout() to clear the session before navigating away', async () => {
    globalThis.indexedDB = new IDBFactory();
    let finish!: () => void;
    logout.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<Settings />);
    fireEvent.click(screen.getByText('Cuenta'));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    await vi.waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(window.location.href).toBe('/ajustes');
    await act(async () => finish());
    expect(window.location.href).toBe('/');
  });

  const clearWithPending = async () => {
    globalThis.indexedDB = new IDBFactory();
    await queueReview({
      requestId: 'pending',
      account: 'a',
      deckId: 'deck',
      cardId: 'card',
      body: { rating: 3, timeTakenMs: 1, requestId: 'pending' },
    });
    logout.mockResolvedValue(undefined);
    render(<Settings />);
    fireEvent.click(screen.getByText('Cuenta'));
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar datos locales' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Limpiar' }));
  };

  it('sends the pending reviews before clearing the local data', async () => {
    reviewCard.mockReset().mockResolvedValue({});
    await clearWithPending();
    await vi.waitFor(() => expect(window.location.href).toBe('/'));
    expect(reviewCard).toHaveBeenCalledTimes(1);
    expect(reviewCard.mock.invocationCallOrder[0]).toBeLessThan(logout.mock.invocationCallOrder[0]);
    expect(await storedReviews('a')).toEqual([]);
  });

  it('warns about the reviews it could not send, and clears only if confirmed', async () => {
    reviewCard.mockReset().mockRejectedValue(new AxiosError('offline', 'ERR_NETWORK'));
    await clearWithPending();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido enviar 1 repaso');
    expect(logout).not.toHaveBeenCalled();
    expect(await storedReviews('a')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar igualmente' }));
    await vi.waitFor(() => expect(window.location.href).toBe('/'));
    expect(await storedReviews('a')).toEqual([]);
  });

  it('sends the pending reviews before closing the session, and warns if it cannot', async () => {
    globalThis.indexedDB = new IDBFactory();
    await queueReview({
      requestId: 'pending',
      account: 'a',
      deckId: 'deck',
      cardId: 'card',
      body: { rating: 3, timeTakenMs: 1, requestId: 'pending' },
    });
    reviewCard.mockReset().mockRejectedValue(new AxiosError('offline', 'ERR_NETWORK'));
    logout.mockResolvedValue(undefined);
    render(<Settings />);
    fireEvent.click(screen.getByText('Cuenta'));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Queda 1 repaso sin enviar');
    expect(logout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar igualmente' }));
    await vi.waitFor(() => expect(window.location.href).toBe('/'));
    // Se queda guardado para cuando vuelva a entrar.
    expect(await storedReviews('a')).toHaveLength(1);
  });

  it('asks for the passkeys again when they are all removed', () => {
    listPasskeys.mockClear();
    render(<Settings />);
    fireEvent.click(screen.getByText('Cuenta'));
    expect(listPasskeys).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Quitar llaves'));
    expect(listPasskeys).toHaveBeenCalledTimes(2);
  });

  it('confirms the identity before deleting the account and sends it', async () => {
    logout.mockResolvedValue(undefined);
    deleteAccount.mockReset();
    deleteAccount
      .mockRejectedValueOnce(
        new AxiosError('no', 'ERR', undefined, undefined, { status: 403 } as never),
      )
      .mockResolvedValueOnce(undefined);
    render(<Settings />);
    fireEvent.click(screen.getByText('Cuenta'));
    fireEvent.click(screen.getByRole('button', { name: 'Borrar mi cuenta' }));
    fireEvent.change(await screen.findByLabelText(/Escribe/), { target: { value: 'borrar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(deleteAccount).not.toHaveBeenCalled();
    const confirm = async (password: string) => {
      fireEvent.change(await screen.findByLabelText('Contraseña'), { target: { value: password } });
      fireEvent.click(screen.getByRole('button', { name: 'Borrar cuenta' }));
    };
    await confirm('mala');
    expect(await screen.findByRole('alert')).toHaveTextContent('confirmar tu identidad');
    expect(window.location.href).toBe('/ajustes');
    await confirm('buena');
    await vi.waitFor(() => expect(window.location.href).toBe('/'));
    expect(deleteAccount).toHaveBeenLastCalledWith({ password: 'buena' });
  });
});
