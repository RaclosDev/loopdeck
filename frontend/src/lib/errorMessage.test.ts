import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, expect, it, vi } from 'vitest';
import { UserError, errorMessage } from './errorMessage';

const WHAT = 'No se ha podido guardar.';
const http = (status: number, data: unknown = {}) =>
  new AxiosError('Request failed with status code', 'ERR', undefined, undefined, {
    status,
    data,
  } as AxiosResponse);

afterEach(() => vi.restoreAllMocks());

it('never shows the English text of Axios or the browser', () => {
  for (const error of [
    new AxiosError('Network Error', 'ERR_NETWORK'),
    new AxiosError('timeout of 30000ms exceeded', 'ECONNABORTED'),
    http(400),
    http(500, { error: 'Internal server error' }),
    http(502, '<html>Bad gateway</html>'),
    new TypeError('Failed to fetch'),
    'x',
  ]) {
    const message = errorMessage(error, WHAT);
    expect(message.startsWith(WHAT), message).toBe(true);
    expect(message).not.toMatch(/error|failed|timeout|gateway/i);
  }
});

it('gives the cause when it is known', () => {
  expect(errorMessage(new AxiosError('x', 'ERR_NETWORK'), WHAT)).toContain('conectar');
  expect(errorMessage(new AxiosError('x', 'ECONNABORTED'), WHAT)).toContain('tarda demasiado');
  expect(errorMessage(http(429), WHAT)).toContain('Demasiados intentos');
  expect(errorMessage(http(413, { error: 'El archivo supera el límite de 15 MB' }), WHAT)).toBe(
    `${WHAT} El archivo supera el límite de 15 MB`,
  );
  expect(errorMessage(new UserError('Una tarjeta es demasiado grande.'), WHAT)).toBe(
    'Una tarjeta es demasiado grande.',
  );
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(errorMessage(new AxiosError('x', 'ERR_NETWORK'), WHAT)).toContain('No tienes conexión');
});
