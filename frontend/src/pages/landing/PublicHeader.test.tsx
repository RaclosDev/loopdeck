import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PublicHeader from './PublicHeader';
import { DEVICE_KEY, PASSKEY_TRIED_STATE } from '../../lib/passkeyDevice';

const { login, startLogin, finishLogin } = vi.hoisted(() => ({
  login: vi.fn(),
  startLogin: vi.fn(),
  finishLogin: vi.fn(),
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ login }) }));
vi.mock('../../services/api', () => ({ passkeysApi: { startLogin, finishLogin } }));

const ceremony = { requestId: 'reto', options: { publicKey: { challenge: 'AAAA' } } };
const get = vi.fn();
let seenState: Record<string, unknown> | null = null;

function LoginRoute() {
  seenState = useLocation().state as Record<string, unknown> | null;
  return <h2>Acceso</h2>;
}

const renderHeader = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<PublicHeader />} />
        <Route path="/login" element={<LoginRoute />} />
      </Routes>
    </MemoryRouter>,
  );

/** Espera a que el módulo de la llave se cargue y el reto llegue. */
const ready = async () => {
  await waitFor(() => expect(startLogin).toHaveBeenCalled());
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  seenState = null;
  vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get } });
  get.mockReset();
  startLogin.mockResolvedValue(ceremony);
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'credentials');
});

describe('«Iniciar sesión» con llave en el mismo toque', () => {
  it('sin llave en el dispositivo, solo abre el acceso y no pide nada', async () => {
    renderHeader();
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Acceso' })).toBeInTheDocument();
    expect(startLogin).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('con llave, abre Face ID o la huella en el toque y entra', async () => {
    localStorage.setItem(DEVICE_KEY, '1');
    get.mockResolvedValue({
      type: 'public-key',
      id: 'id',
      rawId: new Uint8Array([1]).buffer,
      response: {
        clientDataJSON: new Uint8Array([1]).buffer,
        authenticatorData: new Uint8Array([1]).buffer,
        signature: new Uint8Array([1]).buffer,
        userHandle: null,
      },
      getClientExtensionResults: () => ({}),
    });
    finishLogin.mockResolvedValue('sesion');
    renderHeader();
    await ready();
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
    expect(get).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(login).toHaveBeenCalledWith('sesion'));
    expect(finishLogin).toHaveBeenCalledWith('reto', expect.objectContaining({ id: 'id' }));
  });

  it('si la cierran, abre el acceso sin volver a pedirla', async () => {
    localStorage.setItem(DEVICE_KEY, '1');
    get.mockRejectedValue(new DOMException('Cancelada', 'NotAllowedError'));
    renderHeader();
    await ready();
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Acceso' })).toBeInTheDocument();
    expect(seenState?.[PASSKEY_TRIED_STATE]).toBe(true);
    expect(login).not.toHaveBeenCalled();
    // Cuenta como una cancelación de la llave abierta sola.
    expect(localStorage.getItem(DEVICE_KEY)).toBe('2');
  });
});
