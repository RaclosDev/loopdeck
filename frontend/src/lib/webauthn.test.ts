import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MODAL_TIMEOUT_MS,
  base64UrlToBuffer,
  bufferToBase64Url,
  cancelPendingPasskey,
  deviceName,
  getPasskey,
  isPasskeyCancel,
  passkeyButtonLabel,
  passkeysNeedTap,
} from './webauthn';

describe('webauthn', () => {
  it('convierte base64url de ida y vuelta, sin relleno', () => {
    const bytes = new Uint8Array([0, 251, 255, 62, 63, 1]);
    const encoded = bufferToBase64Url(bytes.buffer);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(new Uint8Array(base64UrlToBuffer(encoded))).toEqual(bytes);
  });

  it('cancelar el diálogo del sistema no es un error', () => {
    expect(isPasskeyCancel(new DOMException('x', 'NotAllowedError'))).toBe(true);
    expect(isPasskeyCancel(new DOMException('x', 'AbortError'))).toBe(true);
    expect(isPasskeyCancel(new Error('x'))).toBe(false);
  });

  it('nombra la llave según el dispositivo', () => {
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe('iPhone');
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows');
    expect(deviceName('curl')).toBe('Llave de acceso');
  });
});

describe('pedir la llave', () => {
  const options = { publicKey: { challenge: 'AAAA' } };
  const get = vi.fn();

  beforeEach(() => {
    get.mockReset();
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get } });
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'credentials');
  });

  const pending = () =>
    get.mockImplementation(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    );

  it('una petición nueva cancela la que había en curso', async () => {
    pending();
    const first = getPasskey(options, { conditional: true });
    const second = getPasskey(options);
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    cancelPendingPasskey();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('sin respuesta del sistema, se cancela sola a los 2 minutos', async () => {
    vi.useFakeTimers();
    pending();
    const request = getPasskey(options);
    const outcome = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(MODAL_TIMEOUT_MS);
    await outcome;
  });

  it('la del autocompletado no caduca: espera a que la elijan', async () => {
    vi.useFakeTimers();
    pending();
    let settled = false;
    void getPasskey(options, { conditional: true }).catch(() => (settled = true));
    await vi.advanceTimersByTimeAsync(MODAL_TIMEOUT_MS * 2);
    expect(settled).toBe(false);
    cancelPendingPasskey();
  });
});

describe('según el dispositivo', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const MAC_SAFARI =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  const MAC_CHROME =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const ANDROID =
    'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const WINDOWS =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0';

  it('Safari y el iPhone solo abren la llave tras un toque', () => {
    expect(passkeysNeedTap(IPHONE)).toBe(true);
    expect(passkeysNeedTap(MAC_SAFARI)).toBe(true);
    expect(passkeysNeedTap(MAC_CHROME)).toBe(false);
    expect(passkeysNeedTap(ANDROID)).toBe(false);
    expect(passkeysNeedTap(WINDOWS)).toBe(false);
  });

  it('el botón dice lo que va a pedir', () => {
    expect(passkeyButtonLabel(IPHONE)).toBe('Entrar con Face ID o Touch ID');
    expect(passkeyButtonLabel(ANDROID)).toBe('Entrar con huella o llave de acceso');
    expect(passkeyButtonLabel(MAC_CHROME)).toBe('Entrar con Touch ID o llave de acceso');
    expect(passkeyButtonLabel(WINDOWS)).toBe('Entrar con Windows Hello o llave de acceso');
  });
});
