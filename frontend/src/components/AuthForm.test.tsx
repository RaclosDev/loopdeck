import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CredentialResponse } from '@react-oauth/google';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AuthForm, { nameFromEmail } from './AuthForm';
import { DEVICE_KEY } from '../lib/passkeyDevice';

const { post, login, startLogin, finishLogin } = vi.hoisted(() => ({
  post: vi.fn(),
  login: vi.fn(),
  startLogin: vi.fn(),
  finishLogin: vi.fn(),
}));
vi.mock('../api/client', () => ({ default: { post } }));
vi.mock('../services/api', () => ({ passkeysApi: { startLogin, finishLogin } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ login }) }));
vi.mock('@react-oauth/google', () => ({
  GoogleLogin: ({ onSuccess }: { onSuccess: (response: CredentialResponse) => void }) => (
    <button onClick={() => onSuccess({ credential: 'google-id-credential' })}>Elegir cuenta</button>
  ),
}));

const withRouter = (ui: React.ReactElement) => <MemoryRouter>{ui}</MemoryRouter>;

const httpError = (status: number) =>
  new AxiosError('fallo', String(status), undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

const fill = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
});

describe('fields left empty or badly written', () => {
  it.each([
    ['', 'x', 'Escribe tu email.', 'Email'],
    ['ana@', 'x', 'Ese email no es válido.', 'Email'],
    ['ana@example.com', '', 'Escribe tu contraseña.', 'Contraseña'],
  ])('«%s» / «%s»: %s', (email, password, message, label) => {
    render(withRouter(<AuthForm />));
    fill(email, password);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    const field = screen.getByLabelText(label);
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'otra' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Google authentication contract', () => {
  it('exchanges the Google identity credential for an application session', async () => {
    post.mockResolvedValue({ data: { token: 'application-session' } });
    render(withRouter(<AuthForm googleEnabled />));
    fireEvent.click(screen.getByRole('button', { name: 'Elegir cuenta' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith('application-session'));
    expect(post).toHaveBeenCalledWith('/auth/google', { credential: 'google-id-credential' });
  });

  it('does not establish a session when the backend omits its token', async () => {
    post.mockResolvedValue({ data: {} });
    render(withRouter(<AuthForm googleEnabled />));
    fireEvent.click(screen.getByRole('button', { name: 'Elegir cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido iniciar sesión');
    expect(login).not.toHaveBeenCalled();
  });
});

describe('acceso único con email', () => {
  it('entra si el email y la contraseña son de una cuenta', async () => {
    post.mockResolvedValue({ data: { token: 'sesion' } });
    render(withRouter(<AuthForm />));
    fill('  ana@example.com ', 'secreta');
    await waitFor(() => expect(login).toHaveBeenCalledWith('sesion'));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/auth/login', {
      email: 'ana@example.com',
      password: 'secreta',
    });
  });

  it('si no entra, no crea nada: enseña el email y ofrece crear la cuenta', async () => {
    post.mockRejectedValueOnce(httpError(400));
    render(withRouter(<AuthForm />));
    fill('ana@exmaple.com', 'secreta');
    expect(await screen.findByRole('button', { name: 'Crear cuenta nueva' })).toBeInTheDocument();
    expect(screen.getByText('ana@exmaple.com')).toBeInTheDocument();
    // Lo mismo tanto si el email existe como si no.
    // No es un error en rojo, porque puede ser la primera vez; el foco va al aviso para que se lea.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toHaveTextContent('ana@exmaple.com');
    expect(screen.getByRole('button', { name: 'Volver a intentar entrar' })).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
    expect(login).not.toHaveBeenCalled();
  });

  it('al corregir los datos retira la oferta de crear la cuenta', async () => {
    post.mockRejectedValueOnce(httpError(400));
    render(withRouter(<AuthForm />));
    fill('ana@exmaple.com', 'secreta');
    await screen.findByRole('button', { name: 'Crear cuenta nueva' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@example.com' } });
    expect(screen.queryByRole('button', { name: 'Crear cuenta nueva' })).toBeNull();
  });

  it('si se confirma, crea la cuenta con los mismos datos y un nombre sacado del email', async () => {
    post
      .mockRejectedValueOnce(httpError(400))
      .mockResolvedValueOnce({ data: { token: 'cuenta-nueva' } });
    render(withRouter(<AuthForm />));
    fill('ana.garcia@example.com', 'secreta');
    fireEvent.click(await screen.findByRole('button', { name: 'Crear cuenta nueva' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith('cuenta-nueva'));
    expect(post).toHaveBeenLastCalledWith('/auth/register', {
      email: 'ana.garcia@example.com',
      name: 'Ana',
      password: 'secreta',
    });
  });

  it('con una contraseña corta no intenta crear la cuenta y explica por qué', async () => {
    post.mockRejectedValueOnce(httpError(401));
    render(withRouter(<AuthForm />));
    fill('ana@example.com', '123');
    expect(await screen.findByRole('alert')).toHaveTextContent('al menos 6 caracteres');
    expect(post).toHaveBeenCalledTimes(1);
    expect(login).not.toHaveBeenCalled();
  });

  it('si el email ya tenía cuenta, el alta también falla y pide revisar los datos', async () => {
    post.mockRejectedValueOnce(httpError(400)).mockRejectedValueOnce(httpError(400));
    render(withRouter(<AuthForm />));
    fill('ana@example.com', 'equivocada');
    fireEvent.click(await screen.findByRole('button', { name: 'Crear cuenta nueva' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se ha podido entrar. Revisa el email y la contraseña.',
    );
    expect(login).not.toHaveBeenCalled();
  });

  it('no ofrece crear una cuenta con una contraseña de más de 72 bytes', async () => {
    post.mockRejectedValueOnce(httpError(400));
    render(withRouter(<AuthForm />));
    fill('ana@example.com', 'ñ'.repeat(40));
    expect(await screen.findByRole('alert')).toHaveTextContent('demasiado larga');
    expect(screen.queryByRole('button', { name: 'Crear cuenta nueva' })).toBeNull();
  });

  it('con demasiados intentos no prueba a crear la cuenta', async () => {
    post.mockRejectedValueOnce(httpError(429));
    render(withRouter(<AuthForm />));
    fill('ana@example.com', 'secreta');
    expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('lleva a recuperar la contraseña y enlaza a la privacidad', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<AuthForm />} />
          <Route path="/recuperar" element={<p>Recuperar</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'privacidad' })).toHaveAttribute('href', '/privacidad');
    expect(screen.getByRole('link', { name: 'condiciones de uso' })).toHaveAttribute(
      'href',
      '/condiciones',
    );
    fireEvent.click(screen.getByRole('button', { name: '¿Has olvidado tu contraseña?' }));
    expect(screen.getByText('Recuperar')).toBeInTheDocument();
  });

  it('muestra y oculta la contraseña sin cambiar el nombre del campo', () => {
    render(withRouter(<AuthForm />));
    const password = screen.getByLabelText('Contraseña');
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar contraseña' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(/al menos 6 caracteres/)).not.toBeInTheDocument();
  });
});

describe('nameFromEmail', () => {
  it.each([
    ['ana.garcia@example.com', 'Ana'],
    ['JOSE_luis@example.com', 'Jose'],
    ['x1@example.com', 'Estudiante'],
    ['m.perez@example.com', 'Perez'],
  ])('%s → %s', (email, name) => expect(nameFromEmail(email)).toBe(name));
});

describe('botón de la llave de acceso', () => {
  const ceremony = { requestId: 'reto', options: { publicKey: { challenge: 'AAAA' } } };
  const get = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get } });
    get.mockReset();
    startLogin.mockResolvedValue(ceremony);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'credentials');
  });

  it('pide el reto en cuanto se ve y, al tocarlo, abre la llave sin esperar a la red', async () => {
    get.mockReturnValue(new Promise(() => {}));
    render(withRouter(<AuthForm />));
    await waitFor(() => expect(startLogin).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(screen.getByRole('button', { name: /llave de acceso/ }));
    // El diálogo del sistema se pide en el mismo toque, con el reto que ya estaba listo.
    expect(get).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: /Toca para cancelar/ })).toBeInTheDocument();
  });

  it('tocarlo otra vez mientras espera lo cancela', async () => {
    get.mockImplementation(
      (options: { signal: AbortSignal }) =>
        new Promise((_, reject) =>
          options.signal.addEventListener('abort', () =>
            reject(new DOMException('Cancelada', 'AbortError')),
          ),
        ),
    );
    render(withRouter(<AuthForm />));
    await waitFor(() => expect(startLogin).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /llave de acceso/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Toca para cancelar/ }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /llave de acceso/ })).not.toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(login).not.toHaveBeenCalled();
  });

  it('si el dispositivo ya entró con llave, su botón va el primero', () => {
    localStorage.setItem(DEVICE_KEY, '1');
    render(withRouter(<AuthForm googleEnabled />));
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName(/llave de acceso|Face ID|Windows Hello/);
  });
});
