import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanMessage } from './clientErrors';

const send = vi.fn();
const load = async () => {
  vi.resetModules();
  const module = await import('./clientErrors');
  module.startErrorReporting();
  return module.reportClientError;
};
const body = (call = 0) => JSON.parse(send.mock.calls[call][1].body);

beforeEach(() => {
  sessionStorage.clear();
  send.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
});
afterEach(() => vi.unstubAllGlobals());

describe('what is sent about an error', () => {
  it('has the shape the server expects, with the route without ids', async () => {
    const report = await load();
    window.history.pushState(null, '', '/hub/3f2a-91/quiz');
    report('render', new TypeError("Cannot read properties of undefined (reading 'noteType')"));
    expect(send.mock.calls[0][0]).toBe('/api/client-errors');
    expect(Object.keys(body()).sort()).toEqual(['device', 'kind', 'message', 'route', 'version']);
    expect(body()).toMatchObject({ kind: 'render', route: '/hub/:id/quiz', device: 'mobile' });
    expect(body().message).toContain('TypeError');
    expect(body().message).toContain('propiedad noteType');
  });

  it('never carries card contents, emails, addresses or tokens', () => {
    const secret = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';
    for (const text of [
      'Unexpected token \'M\', "Mi "diario" secreto" is not valid JSON',
      'No existe la cuenta ana@example.com',
      `Sesión rechazada ${secret}`,
      'Fallo al pedir https://loopdeck.test/reset-password?token=abc',
    ]) {
      const clean = cleanMessage(new Error(text));
      expect(clean).not.toMatch(/diario|secreto|ana@|eyJ|token=/);
    }
    expect(cleanMessage('texto de una tarjeta')).not.toContain('tarjeta');
  });
});

describe('it cannot become a flood', () => {
  it('sends each error once and a few per session, also across reloads', async () => {
    let report = await load();
    const repeated = new Error('uno');
    report('error', repeated);
    report('error', repeated);
    expect(send).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 30; i++) report('error', new RangeError(`fallo ${i}`));
    expect(send).toHaveBeenCalledTimes(10);
    report = await load();
    report('error', new Error('otro'));
    expect(send).toHaveBeenCalledTimes(10);
  });

  it('does not report its own failure nor what is not a failure of the app', async () => {
    const report = await load();
    send.mockRejectedValue(new TypeError('Failed to fetch'));
    // Si su fallo quedara sin capturar, Vitest daría la ejecución por fallida.
    report('error', new Error('real'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(send).toHaveBeenCalledTimes(1);
    send.mockClear();
    report('rejection', new DOMException('cancelado', 'AbortError'));
    report('rejection', Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    report('error', new Error('Script error.'));
    expect(send).not.toHaveBeenCalled();
  });

  it('listens to the errors nobody caught', async () => {
    await load();
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('suelto') }));
    expect(body()).toMatchObject({ kind: 'error' });
  });
});
