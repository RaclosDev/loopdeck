import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import GoogleSignInButton from './GoogleSignInButton';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePasskeyButton, useConditionalPasskey } from '../hooks/usePasskeySignIn';
import { AUTH_PATHS, PRIVACY_PATH, TERMS_PATH } from '../lib/authRedirect';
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
  const navigate = useNavigate();

  const withPasskeys = passkeysSupported();
  const passkeyVisible = active && withPasskeys;
  const stopPasskeyAutofill = useConditionalPasskey(passkeyVisible, login);
  const passkey = usePasskeyButton(passkeyVisible);
  // Si este dispositivo ya entró con una llave, su botón va el primero (con el mismo aspecto).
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
      className="fam-access__btn"
      aria-busy={passkey.busy}
      onClick={() => void handlePasskey()}
    >
      <KeyRound size={16} aria-hidden="true" />
      {passkey.busy ? 'Esperando a la llave… Toca para cancelar' : passkeyButtonLabel()}
    </button>
  );

  // Va dentro de la tarjeta `.fam-access` (acceso común de las cuatro apps): cada pieza es hija
  // directa para que tome sus medidas y su separación.
  return (
    <>
      {passkeyFirst && passkeyButton}
      {googleEnabled && <GoogleSignInButton onCredential={handleGoogleSuccess} />}
      {(googleEnabled || passkeyFirst) && <p className="fam-access__divider">o con tu email</p>}
      <form onSubmit={handleSubmit} aria-busy={loading} className="fam-access__form">
        <label className="fam-access__field">
          Email
          <input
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
            className="fam-access__input"
          />
        </label>
        <label className="fam-access__field">
          {/* El nombre del campo es solo «Contraseña», sin el texto del botón que va dentro. */}
          <span id="auth-password-label">Contraseña</span>
          <span className="fam-access__password">
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              value={form.password}
              onChange={handleChange}
              required
              maxLength={100}
              aria-labelledby="auth-password-label"
              className="fam-access__input"
            />
            <button
              type="button"
              className="fam-access__btn fam-access__toggle"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              onClick={() => setShowPassword((shown) => !shown)}
            >
              {showPassword ? (
                <EyeOff size={16} aria-hidden="true" />
              ) : (
                <Eye size={16} aria-hidden="true" />
              )}
              {showPassword ? 'Ocultar' : 'Mostrar'}
            </button>
          </span>
        </label>
        <button
          type="button"
          className="fam-access__forgot"
          onClick={() => navigate(AUTH_PATHS.forgot)}
        >
          ¿Has olvidado tu contraseña?
        </button>
        {error && (
          <p role="alert" className="fam-access__error">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="fam-access__btn fam-access__btn--primary"
          disabled={loading}
        >
          {loading ? 'Un momento…' : 'Continuar'}
        </button>
      </form>
      {!passkeyFirst && passkeyButton}
      <p className="fam-access__legal">
        Al continuar aceptas las <Link to={TERMS_PATH}>condiciones de uso</Link> y la{' '}
        <Link to={PRIVACY_PATH}>privacidad</Link>.
      </p>
    </>
  );
}
