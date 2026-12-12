import { useState } from 'react';
import { Link } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { KeyRound } from 'lucide-react';
import GoogleSignInButton from './GoogleSignInButton';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePasskeyButton, useConditionalPasskey } from '../hooks/usePasskeySignIn';
import { AUTH_PATHS, PRIVACY_PATH } from '../lib/authRedirect';
import { deviceHasPasskey } from '../lib/passkeyDevice';
import { passkeyButtonLabel, passkeysSupported } from '../lib/webauthn';

/** Lo mismo que pide el servidor para una cuenta nueva. */
const MIN_PASSWORD_LENGTH = 6;
const MAX_NAME_LENGTH = 80;

const SIGN_IN_FAILED = 'No se ha podido entrar. Revisa el email y la contraseña.';

/**
 * Nombre con el que empieza una cuenta creada desde el acceso único, sacado del email («ana.garcia@…»
 * → «Ana»). Se puede cambiar después en los ajustes.
 */
export function nameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? '';
  const word = local.split(/[._+\-\d]+/).find((part) => part.length >= 2) ?? '';
  const name = word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : 'Estudiante';
  return name.slice(0, MAX_NAME_LENGTH);
}

/** El servidor rechazó los datos (credenciales o alta): no es un fallo de red ni de límite. */
const rejected = (error: unknown) =>
  isAxiosError(error) && (error.response?.status === 400 || error.response?.status === 401);

/**
 * Acceso único de /login y /registro: la llave del dispositivo, Google y el email con contraseña.
 * «Continuar» entra si el email y la contraseña son de una cuenta y, si no, la crea con ellos.
 *
 * @param active el acceso está a la vista: solo entonces se pide el reto de la llave y se ofrece en
 *   el autocompletado del email
 */
export default function AuthForm({
  googleEnabled = false,
  active = true,
}: {
  googleEnabled?: boolean;
  active?: boolean;
}) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();

  const withPasskeys = passkeysSupported();
  const passkeyVisible = active && withPasskeys;
  const stopPasskeyAutofill = useConditionalPasskey(passkeyVisible, login);
  const passkey = usePasskeyButton(passkeyVisible);
  // Si este dispositivo ya entró con una llave, su botón va el primero y destacado.
  const [passkeyFirst] = useState(deviceHasPasskey);

  const handleGoogleSuccess = async (credential: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.post<{ token?: string }>('/auth/google', { credential });
      if (!res.data.token) throw new Error('Invalid authentication response');
      login(res.data.token);
    } finally {
      setLoading(false);
    }
  };

  // Sin nada que esperar antes del diálogo: Safari solo abre Face ID si se pide en el mismo toque.
  const handlePasskey = async () => {
    setError('');
    try {
      const token = await passkey.signIn();
      if (token) login(token);
    } catch {
      setError('No se ha podido entrar con la llave de acceso. Prueba con tu email y contraseña.');
    }
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };

  /**
   * Entra con el email y la contraseña. Si el servidor no los acepta (no dice si el email existe),
   * con una contraseña válida para una cuenta nueva la crea; si ese email ya tenía cuenta, el alta
   * también se rechaza y queda el aviso de revisar los datos.
   */
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    stopPasskeyAutofill();
    setError('');
    setLoading(true);
    const email = form.email.trim();
    try {
      try {
        const res = await api.post('/auth/login', { email, password: form.password });
        login(res.data.token);
        return;
      } catch (loginError) {
        if (!rejected(loginError)) throw loginError;
      }
      if (form.password.length < MIN_PASSWORD_LENGTH) {
        setError(
          `${SIGN_IN_FAILED} Para crear una cuenta nueva, la contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        );
        return;
      }
      try {
        const res = await api.post('/auth/register', {
          email,
          name: nameFromEmail(email),
          password: form.password,
        });
        login(res.data.token);
      } catch (registerError) {
        if (!rejected(registerError)) throw registerError;
        setError(SIGN_IN_FAILED);
      }
    } catch (failure) {
      setError(
        isAxiosError(failure) && failure.response?.status === 429
          ? 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.'
          : 'No se ha podido entrar ahora mismo. Inténtalo de nuevo en un momento.',
      );
    } finally {
      setLoading(false);
    }
  };

  const passkeyButton = withPasskeys && (
    <button
      type="button"
      className={`fam-btn fam-btn--block${passkeyFirst ? ' fam-btn--ink' : ''}`}
      aria-busy={passkey.busy}
      onClick={() => void handlePasskey()}
    >
      <KeyRound size={18} aria-hidden="true" />
      {passkey.busy ? 'Esperando a la llave… Toca para cancelar' : passkeyButtonLabel()}
    </button>
  );

  return (
    <div className="flex w-full flex-col gap-3">
      {passkeyFirst && passkeyButton}
      {googleEnabled && <GoogleSignInButton onCredential={handleGoogleSuccess} />}
      {(googleEnabled || passkeyFirst) && <p className="fam-divider">o con tu email</p>}
      <form onSubmit={handleSubmit} aria-busy={loading} className="flex flex-col gap-3">
        <label htmlFor="auth-email" className="fam-label">
          Email
        </label>
        <input
          id="auth-email"
          type="email"
          name="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          autoComplete={withPasskeys ? 'username webauthn' : 'username'}
          value={form.email}
          onChange={handleChange}
          required
          maxLength={255}
          className="fam-input"
        />
        <div className="fam-field-head">
          <label htmlFor="auth-password" className="fam-label">
            Contraseña
          </label>
          <Link className="fam-textlink fam-textlink--sm" to={AUTH_PATHS.forgot}>
            ¿Has olvidado la contraseña?
          </Link>
        </div>
        <div className="fam-password">
          <input
            id="auth-password"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            value={form.password}
            onChange={handleChange}
            required
            maxLength={100}
            aria-describedby="auth-password-hint"
            className="fam-input"
          />
          <button
            type="button"
            className="fam-password__toggle"
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            onClick={() => setShowPassword((shown) => !shown)}
          >
            {showPassword ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
        <p id="auth-password-hint" className="fam-hint">
          Si es tu primera vez, elige una de al menos {MIN_PASSWORD_LENGTH} caracteres.
        </p>
        {error && (
          <p role="alert" className="text-sm text-[#b91c1c]">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="fam-btn fam-btn--ink fam-btn--block fam-btn--lg mt-1"
          disabled={loading}
        >
          {loading ? 'Un momento…' : 'Continuar'}
        </button>
      </form>
      {!passkeyFirst && passkeyButton}
      <p className="fam-legal">
        Al continuar aceptas la <Link to={PRIVACY_PATH}>política de privacidad</Link>.
      </p>
    </div>
  );
}
