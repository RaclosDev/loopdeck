import { AxiosError } from 'axios';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePasskeyAutoSignIn } from './usePasskeySignIn';
import { DEVICE_KEY } from '../lib/passkeyDevice';

const { startLogin, finishLogin } = vi.hoisted(() => ({
  startLogin: vi.fn(),
  finishLogin: vi.fn(),
}));
vi.mock('../services/api', () => ({ passkeysApi: { startLogin, finishLogin } }));

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const get = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get } });
  get.mockReset().mockReturnValue(new Promise(() => {}));
  startLogin.mockResolvedValue({
    requestId: 'reto',
    options: { publicKey: { challenge: 'AAAA' } },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'credentials');
});

describe('usePasskeyAutoSignIn', () => {
  it('con llave en el dispositivo, la pide nada más abrirse el acceso', async () => {
    localStorage.setItem(DEVICE_KEY, '1');
    renderHook(() => usePasskeyAutoSignIn(true, vi.fn()));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  });

  it('sin llave en el dispositivo no pide nada', async () => {
    renderHook(() => usePasskeyAutoSignIn(true, vi.fn()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(startLogin).not.toHaveBeenCalled();
  });

  it('en el iPhone no la pide sin un toque (se quedaría colgada)', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
    localStorage.setItem(DEVICE_KEY, '1');
    renderHook(() => usePasskeyAutoSignIn(true, vi.fn()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(startLogin).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('si la cuenta ya no tiene la llave, deja de pedirla sola', async () => {
    localStorage.setItem(DEVICE_KEY, '1');
    const encoder = new ArrayBuffer(1);
    get.mockResolvedValue({
      id: 'x',
      rawId: encoder,
      type: 'public-key',
      response: { clientDataJSON: encoder, authenticatorData: encoder, signature: encoder },
      getClientExtensionResults: () => ({}),
    });
    finishLogin.mockRejectedValue(
      new AxiosError('no', 'ERR', undefined, undefined, { status: 401 } as never),
    );
    for (const seen of ['2', '3']) {
      const { unmount } = renderHook(() => usePasskeyAutoSignIn(true, vi.fn()));
      await waitFor(() => expect(localStorage.getItem(DEVICE_KEY)).toBe(seen));
      unmount();
    }
    startLogin.mockClear();
    renderHook(() => usePasskeyAutoSignIn(true, vi.fn()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(startLogin).not.toHaveBeenCalled();
  });
});
