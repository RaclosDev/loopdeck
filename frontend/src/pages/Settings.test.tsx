import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Settings from './Settings';
import { AxiosError } from 'axios';
import { queueReview, storedReviews } from '../lib/reviewOutbox';

const logout = vi.fn();
const deleteAccount = vi.hoisted(() => vi.fn());
vi.mock('../services/api', () => ({ accountApi: { deleteAccount } }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'a', email: 'a@x.test', name: 'A' }, logout }),
}));
vi.mock('../components/PasskeySettings', () => ({ default: () => null }));
vi.mock('../components/AccountSecuritySettings', () => ({ default: () => null }));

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
    let finish!: () => void;
    logout.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<Settings />);
    fireEvent.click(screen.getByText('Cuenta'));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe('/ajustes');
    await act(async () => finish());
    expect(window.location.href).toBe('/');
  });

  it('also empties the pending review outbox when the local data is cleared', async () => {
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
    expect(await screen.findByRole('alert')).toHaveTextContent('Hay 1 repaso sin enviar');
    fireEvent.click(await screen.findByRole('button', { name: 'Limpiar' }));
    await vi.waitFor(() => expect(window.location.href).toBe('/'));
    expect(await storedReviews('a')).toEqual([]);
  });

  it('says nothing about pending reviews when there are none', async () => {
    globalThis.indexedDB = new IDBFactory();
    render(<Settings />);
    fireEvent.click(screen.getByText('Cuenta'));
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar datos locales' }));
    await screen.findByRole('dialog');
    await act(async () => void (await storedReviews('a')));
    expect(screen.queryByRole('alert')).toBeNull();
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
