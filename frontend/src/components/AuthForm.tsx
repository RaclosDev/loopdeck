import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import GoogleSignInButton from './GoogleSignInButton';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePasskeyButton, useConditionalPasskey } from '../hooks/usePasskeySignIn';
import { AUTH_PATHS, PRIVACY_PATH, TERMS_PATH } from '../lib/authRedirect';
import { emailProblem } from '../lib/fieldProblem';
import { errorMessage } from '../lib/errorMessage';
import { newPasswordProblem } from '../lib/newPassword';
import { deviceHasPasskey } from '../lib/passkeyDevice';
import { passkeyButtonLabel, passkeysSupported } from '../lib/webauthn';

/** Lo mismo que pide el servidor para una cuenta nueva. */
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
 * «Continuar» entra si el email y la contraseña son de una cuenta; si no, ofrece crearla con ellos, sin
 * hacerlo por su cuenta: con una letra equivocada en el email aparecería una cuenta vacía.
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
  /** El servidor no ha aceptado estos datos; un fallo de red no los marca como erróneos. */
  const [refused, setRefused] = useState(false);
  /** Campo vacío o mal escrito, visto antes de enviar nada. */
  const [wrong, setWrong] = useState<'email' | 'password' | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  /** No se ha podido entrar con estos datos: se ofrece crear una cuenta con ellos. */
  const [offerAccount, setOfferAccount] = useState(false);
  const offerRef = useRef<HTMLDivElement>(null);
  // Aparece encima del botón que se acaba de pulsar: el foco va al aviso, que así también se lee.
  useEffect(() => {
    if (offerAccount) offerRef.current?.focus();
  }, [offerAccount]);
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
    setRefused(false);
    if (wrong) {
      setWrong(null);
      setError('');
    }
    setOfferAccount(false);
  };

  /** Lo común a entrar y a crear la cuenta: abre la sesión o devuelve `false` si los datos no valen. */
  const openSession = async (path: string, data: Record<string, string>): Promise<boolean> => {
    stopPasskeyAutofill();
    setError('');
    setWrong(null);
    setRefused(false);
    setOfferAccount(false);
    setLoading(true);
    try {
      const res = await api.post<{ token: string }>(path, data);
      login(res.data.token);
      return true;
    } catch (failure) {
      if (rejected(failure)) {
        setRefused(true);
        return false;
      }
      setError(errorMessage(failure, 'No se ha podido entrar ahora mismo.'));
      return true;
    } finally {
      setLoading(false);
    }
  };

  /** Si el servidor no acepta los datos no dice si el email existe, y aquí tampoco se da a entender. */
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const emailInput = emailRef.current;
    const emailWrong = emailProblem(emailInput);
    if (emailWrong || !form.password) {
      setOfferAccount(false);
      setWrong(emailWrong ? 'email' : 'password');
      setError(emailWrong ?? 'Escribe tu contraseña.');
      (emailWrong ? emailInput : passwordRef.current)?.focus();
      return;
    }
    const { password } = form;
    if (await openSession('/auth/login', { email: form.email.trim(), password })) return;
    const problem = newPasswordProblem(password);
    if (problem) setError(`${SIGN_IN_FAILED} Para crear una cuenta nueva: ${problem}`);
    else setOfferAccount(true);
  };

  const handleRegister = async () => {
    const email = form.email.trim();
    const data = { email, name: nameFromEmail(email), password: form.password };
    if (!(await openSession('/auth/register', data))) setError(SIGN_IN_FAILED);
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

  /** Junto al campo si es de uno; si es de los dos, al final. */
  const problem = error && (
    <p role="alert" id="auth-error" className="fam-access__error">
      {error}
    </p>
  );

  // Va dentro de la tarjeta `.fam-access` (acceso común de las cuatro apps): cada pieza es hija
  // directa para que tome sus medidas y su separación.
  return (
    <>
      {passkeyFirst && passkeyButton}
      {googleEnabled && <GoogleSignInButton onCredential={handleGoogleSuccess} />}
      {(googleEnabled || passkeyFirst) && <p className="fam-access__divider">o con tu email</p>}
      <form onSubmit={handleSubmit} noValidate aria-busy={loading} className="fam-access__form">
        <label className="fam-access__field">
          Email
          <input
            ref={emailRef}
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
            aria-invalid={refused || wrong === 'email'}
            aria-describedby={error ? 'auth-error' : undefined}
            className="fam-access__input"
          />
        </label>
        {wrong === 'email' && problem}
        <label className="fam-access__field">
          {/* El nombre del campo es solo «Contraseña», sin el texto del botón que va dentro. */}
          <span id="auth-password-label">Contraseña</span>
          <span className="fam-access__password">
            <input
              ref={passwordRef}
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              value={form.password}
              onChange={handleChange}
              required
              maxLength={100}
              aria-labelledby="auth-password-label"
              aria-invalid={refused || wrong === 'password'}
              aria-describedby={error ? 'auth-error' : undefined}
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
        {wrong === 'password' && problem}
        <button
          type="button"
          className="fam-access__forgot"
          onClick={() => navigate(AUTH_PATHS.forgot)}
        >
          ¿Has olvidado tu contraseña?
        </button>
        {!wrong && problem}
        {offerAccount && (
          <div
            ref={offerRef}
            tabIndex={-1}
            role="group"
            aria-labelledby="auth-offer"
            className="fam-access__offer"
          >
            <p id="auth-offer">
              No se ha podido entrar con estos datos. Si aún no tienes cuenta, créala con{' '}
              <strong className="break-all">{form.email.trim()}</strong>
            </p>
            <button
              type="button"
              className="fam-access__btn fam-access__btn--primary"
              disabled={loading}
              onClick={() => void handleRegister()}
            >
              Crear cuenta nueva
            </button>
          </div>
        )}
        <button
          type="submit"
          className={`fam-access__btn${offerAccount ? '' : ' fam-access__btn--primary'}`}
          disabled={loading}
        >
          {loading ? 'Un momento…' : offerAccount ? 'Volver a intentar entrar' : 'Continuar'}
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
