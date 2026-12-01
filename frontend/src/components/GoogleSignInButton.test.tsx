import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CredentialResponse } from '@react-oauth/google';
import GoogleSignInButton from './GoogleSignInButton';
import type { NativeGoogleResult } from '../services/androidGoogleSignIn';

const native = vi.hoisted(() => ({
  available: false,
  result: null as NativeGoogleResult | null,
  start: vi.fn(),
}));

vi.mock('../services/androidGoogleSignIn', () => ({
  nativeGoogleSignInAvailable: () => native.available,
  takeNativeGoogleResult: () => {
    const result = native.result;
    native.result = null;
    return result;
  },
  onNativeGoogleResult: () => () => {},
  startNativeGoogleSignIn: native.start,
}));

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: ({ onSuccess }: { onSuccess: (response: CredentialResponse) => void }) => (
    <>
      <button onClick={() => onSuccess({ credential: 'test-id-credential' })}>
        Elegir cuenta de prueba
      </button>
      <button onClick={() => onSuccess({})}>Respuesta vacía de prueba</button>
    </>
  ),
}));

describe('Google sign-in parity with PorrApp', () => {
  it('renders Google’s button inline and delivers the identity credential', async () => {
    const onCredential = vi.fn().mockResolvedValue(undefined);
    render(<GoogleSignInButton onCredential={onCredential} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Elegir cuenta de prueba'));
    await waitFor(() => expect(onCredential).toHaveBeenCalledWith('test-id-credential'));
  });
  it('does not submit a missing Google credential', async () => {
    const onCredential = vi.fn();
    render(<GoogleSignInButton onCredential={onCredential} />);
    fireEvent.click(screen.getByText('Respuesta vacía de prueba'));
    expect(await screen.findByRole('alert')).toHaveTextContent('ninguna credencial');
    expect(onCredential).not.toHaveBeenCalled();
  });
  it('shows a safe error when the application rejects sign-in', async () => {
    render(
      <GoogleSignInButton
        onCredential={vi.fn().mockRejectedValue(new Error('private diagnostic'))}
      />,
    );
    fireEvent.click(screen.getByText('Elegir cuenta de prueba'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido iniciar sesión');
    expect(screen.queryByText('private diagnostic')).not.toBeInTheDocument();
  });
});

describe('Google sign-in inside the Google Play app', () => {
  afterEach(() => {
    native.available = false;
    native.result = null;
    native.start.mockReset();
  });

  it('opens the native Android account picker instead of Google’s web button', () => {
    native.available = true;
    render(<GoogleSignInButton onCredential={vi.fn()} />);
    expect(screen.queryByText('Elegir cuenta de prueba')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));
    expect(native.start).toHaveBeenCalledTimes(1);
  });

  it('signs in with the token the native picker sends back', async () => {
    native.available = true;
    native.result = { credential: 'native-id-token' };
    const onCredential = vi.fn().mockResolvedValue(undefined);
    render(<GoogleSignInButton onCredential={onCredential} />);
    await waitFor(() => expect(onCredential).toHaveBeenCalledWith('native-id-token'));
  });

  it('falls back to Google’s web button when the native picker is unavailable', async () => {
    native.available = true;
    native.result = { error: 'unavailable' };
    render(<GoogleSignInButton onCredential={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('no está disponible');
    expect(screen.getByText('Elegir cuenta de prueba')).toBeInTheDocument();
  });
});
