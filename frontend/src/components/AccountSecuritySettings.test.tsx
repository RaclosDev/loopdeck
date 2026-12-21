import { AxiosError } from 'axios';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import AccountSecuritySettings, { DeleteAccountDialog } from './AccountSecuritySettings';
import { accountApi } from '../services/api';

const logout = vi.fn();
const updateToken = vi.fn();
const onPasskeysRemoved = vi.fn();
const REMOVE_PASSKEYS = /Quitar también todas las llaves/;
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ logout, updateToken }) }));
vi.mock('../services/api', () => ({
  accountApi: { renewSession: vi.fn(), logoutEverywhere: vi.fn(), deleteAccount: vi.fn() },
}));
vi.mock('../services/reviewSync', () => ({ flushPendingReviews: vi.fn() }));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

const status = (code: number) =>
  new AxiosError('fallo', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: code,
    statusText: '',
    headers: {},
    config: {} as never,
    data: {},
  });

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

function fillPasswords(current: string, next: string, repeat = next) {
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
  fireEvent.change(field('Contraseña actual'), { target: { value: current } });
  fireEvent.change(field('Contraseña nueva'), { target: { value: next } });
  fireEvent.change(field('Repite la contraseña nueva'), { target: { value: repeat } });
}
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }));

beforeEach(() => {
  vi.resetAllMocks();
  render(<AccountSecuritySettings onPasskeysRemoved={onPasskeysRemoved} />);
});

describe('changing the password', () => {
  it('sends both passwords, keeps the new session token and closes', async () => {
    vi.mocked(accountApi.renewSession).mockResolvedValue('jwt-nuevo');
    fillPasswords('vieja123', 'nueva456');
    submit();
    await waitFor(() => expect(updateToken).toHaveBeenCalledWith('jwt-nuevo'));
    expect(accountApi.renewSession).toHaveBeenCalledWith('vieja123', 'nueva456', false);
    expect(onPasskeysRemoved).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('offers to remove the passkeys too', async () => {
    vi.mocked(accountApi.renewSession).mockResolvedValue('jwt-nuevo');
    fillPasswords('vieja123', 'nueva456');
    fireEvent.click(screen.getByLabelText(REMOVE_PASSKEYS));
    submit();
    await waitFor(() => expect(onPasskeysRemoved).toHaveBeenCalled());
    expect(accountApi.renewSession).toHaveBeenCalledWith('vieja123', 'nueva456', true);
  });

  it('does not send a new password longer than the server can use', () => {
    fillPasswords('vieja123', 'ñ'.repeat(40));
    submit();
    expect(screen.getByRole('alert')).toHaveTextContent('demasiado larga');
    expect(accountApi.renewSession).not.toHaveBeenCalled();
  });

  it('does not send a new password that is too short or does not match', () => {
    fillPasswords('vieja123', 'corta');
    submit();
    expect(screen.getByRole('alert')).toHaveTextContent('al menos 6 caracteres');
    fireEvent.change(field('Contraseña nueva'), { target: { value: 'nueva456' } });
    fireEvent.change(field('Repite la contraseña nueva'), { target: { value: 'otra4567' } });
    submit();
    expect(screen.getByRole('alert')).toHaveTextContent('no coinciden');
    expect(accountApi.renewSession).not.toHaveBeenCalled();
  });

  it('says so when the current password is wrong and clears what was typed', async () => {
    vi.mocked(accountApi.renewSession).mockRejectedValue(status(403));
    fillPasswords('mala', 'nueva456');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('contraseña actual no es correcta');
    expect(field('Contraseña actual').value).toBe('');
    expect(field('Contraseña nueva').value).toBe('');
    expect(updateToken).not.toHaveBeenCalled();
  });

  it('explains the attempt limit', async () => {
    vi.mocked(accountApi.renewSession).mockRejectedValue(status(429));
    fillPasswords('mala', 'nueva456');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos');
  });

  it('explains that Google accounts have no password to change', async () => {
    vi.mocked(accountApi.renewSession).mockRejectedValue(status(409));
    fillPasswords('x', 'nueva456');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('entra con Google');
  });
});

describe('closing every session', () => {
  const realLocation = window.location;
  beforeEach(() => {
    Object.defineProperty(window, 'location', { value: { href: '/ajustes' }, writable: true });
  });

  it('asks the server, then ends the local session and leaves', async () => {
    vi.mocked(accountApi.logoutEverywhere).mockResolvedValue(undefined);
    logout.mockResolvedValue(undefined);
    fireEvent.click(
      screen.getByRole('button', { name: 'Cerrar sesión en todos los dispositivos' }),
    );
    fireEvent.click(await screen.findByLabelText(REMOVE_PASSKEYS));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar todas' }));
    await waitFor(() => expect(window.location.href).toBe('/'));
    expect(accountApi.logoutEverywhere).toHaveBeenCalledTimes(1);
    expect(accountApi.logoutEverywhere).toHaveBeenCalledWith(true);
    expect(logout).toHaveBeenCalledTimes(1);
    Object.defineProperty(window, 'location', { value: realLocation, writable: true });
  });

  it('stays signed in and warns when the server cannot do it', async () => {
    vi.mocked(accountApi.logoutEverywhere).mockRejectedValue(status(500));
    fireEvent.click(
      screen.getByRole('button', { name: 'Cerrar sesión en todos los dispositivos' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar todas' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(logout).not.toHaveBeenCalled();
    Object.defineProperty(window, 'location', { value: realLocation, writable: true });
  });
});

describe('deleting the account', () => {
  const onClose = vi.fn();
  const confirm = (password: string) => {
    render(<DeleteAccountDialog open onClose={onClose} />);
    fireEvent.change(field('Contraseña'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Borrar cuenta' }));
  };

  it('keeps everything when the identity is not confirmed', async () => {
    localStorage.setItem('algo', 'mío');
    vi.mocked(accountApi.deleteAccount).mockRejectedValue(status(403));
    confirm('mala');
    expect(await screen.findByRole('alert')).toHaveTextContent('confirmar tu identidad');
    expect(accountApi.deleteAccount).toHaveBeenCalledWith({ password: 'mala' });
    expect(localStorage.getItem('algo')).toBe('mío');
    expect(logout).not.toHaveBeenCalled();
  });

  it('clears this browser once the server has deleted it', async () => {
    localStorage.setItem('algo', 'mío');
    vi.mocked(accountApi.deleteAccount).mockResolvedValue(undefined);
    confirm('buena');
    await waitFor(() => expect(logout).toHaveBeenCalled());
    expect(localStorage.getItem('algo')).toBeNull();
  });
});
