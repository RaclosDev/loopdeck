import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';
import { reportClientError } from '../lib/clientErrors';

vi.mock('../lib/clientErrors', () => ({ reportClientError: vi.fn() }));

const reload = vi.fn();
const realLocation = window.location;
let online = true;

function show(message: string) {
  function Broken(): never {
    throw new Error(message);
  }
  return render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  online = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  Object.defineProperty(window, 'location', { value: { reload }, configurable: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(window, 'location', { value: realLocation, configurable: true });
});

it('offers recovery without exposing internal exception details, and reports it', () => {
  show('internal database diagnostic');
  expect(screen.getByRole('alert')).toHaveTextContent('Recarga la aplicación');
  expect(screen.queryByText('internal database diagnostic')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Recargar la aplicación' })).toBeVisible();
  expect(reportClientError).toHaveBeenCalledWith('render', expect.any(Error));
  expect(reload).not.toHaveBeenCalled();
});

it('does not call any failure a new version, even if it mentions a request', () => {
  show('fetch result is undefined');
  expect(screen.getByRole('heading')).toHaveTextContent('Algo ha salido mal');
  expect(reload).not.toHaveBeenCalled();
});

const CHUNK = 'Failed to fetch dynamically imported module: https://x.test/assets/Stats-a.js';

it('reloads once for a missing chunk and then asks, instead of looping', () => {
  show(CHUNK).unmount();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(reportClientError).not.toHaveBeenCalled();
  show(CHUNK);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading')).toHaveTextContent('Hay una versión nueva');
  expect(reportClientError).toHaveBeenCalledTimes(1);
});

it('blames the connection, not a version, when there is no network', () => {
  online = false;
  show(CHUNK);
  expect(reload).not.toHaveBeenCalled();
  expect(screen.getByRole('heading')).toHaveTextContent('Sin conexión');
});
